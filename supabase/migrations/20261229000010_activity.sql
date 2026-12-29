-- The teacher's Activity page: who is using Kizbo, how well, and who to look at more closely.

-- When a student was first and last here. A table of its own, because the row in students is locked
-- while a test starts.
create table public.student_seen (
  student_id uuid primary key references public.students (id) on delete cascade,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
revoke all on public.student_seen from public, anon, authenticated;
alter table public.student_seen enable row level security;
grant all on public.student_seen to service_role;

create function public.mark_seen(p_student uuid) returns void
language sql set search_path = ''
as $$
  insert into public.student_seen (student_id) values (p_student)
    on conflict (student_id) do update set last_at = now();
$$;

-- As before, but a blocked student is found too, so the login page can say why the PIN does not work.
drop function public.begin_login(text, integer);
create function public.begin_login(p_section text, p_roll_no integer)
returns table (student_id uuid, pin_hash text, session_version integer, locked_until timestamptz, active boolean)
language plpgsql set search_path = ''
as $$
declare s public.students;
begin
  select * into s from public.students st
    where st.section = p_section and st.roll_no = p_roll_no for update;
  if not found then return; end if;

  if s.locked_until > clock_timestamp() then
    return query select s.id, null::text, s.session_version, s.locked_until, s.active;
    return;
  end if;

  s.failed_count := case when s.failed_count >= 5 then 1 else s.failed_count + 1 end;
  if s.failed_count = 5 then
    s.locked_until := clock_timestamp() + make_interval(mins => least(30, 2 * (2 ^ least(s.lock_level, 5))::integer));
    s.lock_level := s.lock_level + 1;
  else
    s.locked_until := null;
  end if;
  update public.students st
    set failed_count = s.failed_count, locked_until = s.locked_until, lock_level = s.lock_level
    where st.id = s.id;
  return query select s.id, s.pin_hash, s.session_version, null::timestamptz, s.active;
end $$;

-- One short row for each student. With the mark of the last answer, an unchanged list is not sent again.
create function public.admin_activity(p_mark text default null) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare list jsonb; mark text;
begin
  with best as (
    select student_id, test_id, max(100.0 * score / nullif(total, 0)) as pct
    from public.attempts where status <> 'in_progress' group by student_id, test_id
  ), marks as (
    select student_id, count(*) as tests, round(avg(pct))::integer as average from best group by student_id
  ), tries as (
    select a.student_id,
      count(*) filter (where a.end_reason = 'left_test') as stopped,
      count(*) filter (where a.end_reason is null and a.leave_count >= 2) as left_twice,
      -- Under 5 seconds for each answer, as on the Fair play page.
      count(*) filter (where a.status <> 'in_progress' and n.answered >= 5
        and extract(epoch from a.submitted_at - a.started_at) < 5 * n.answered) as fast,
      max(coalesce(a.submitted_at, a.started_at)) as last_at,
      max('Ch ' || c.number || ', ' || t.title) filter (where a.status = 'in_progress') as now_in
    from public.attempts a
    join public.tests t on t.id = a.test_id
    join public.chapters c on c.id = t.chapter_id
    cross join lateral (select count(*) as answered from public.answers an where an.attempt_id = a.id) n
    group by a.student_id
  ), learn as (
    select student_id, count(*) as opened, count(finished_at) as finished, max(opened_at) as last_at
    from public.lesson_progress group by student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'section', s.section, 'roll_no', s.roll_no, 'active', s.active,
      'wrong_pin', s.failed_count > 0,
      'seen_at', v.last_at,
      'last_at', greatest(v.last_at, y.last_at, l.last_at),
      'lessons', coalesce(l.opened, 0), 'lessons_done', coalesce(l.finished, 0),
      'tests', coalesce(m.tests, 0), 'average', m.average, 'now_in', y.now_in,
      'stopped', coalesce(y.stopped, 0), 'left_twice', coalesce(y.left_twice, 0), 'fast', coalesce(y.fast, 0)
    ) order by s.section, s.roll_no), '[]') into list
  from public.students s
  left join public.student_seen v on v.student_id = s.id
  left join marks m on m.student_id = s.id
  left join tries y on y.student_id = s.id
  left join learn l on l.student_id = s.id;
  mark := md5(list::text);
  return jsonb_build_object('now', clock_timestamp(), 'mark', mark,
    'students', case when mark is distinct from p_mark then list end);
end $$;

-- The wrong answers of every first attempt, as short as possible. Compared in src/lib/fair-play.ts.
create function public.admin_wrong_answers() returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'correct', q.correct_option_id,
        'options', (select jsonb_agg(jsonb_build_object('id', o ->> 'id')) from jsonb_array_elements(q.options) o)))
      from public.questions q where q.test_id = x.test_id),
    'attempts', x.attempts)), '[]')
  from (
    select a.test_id, jsonb_agg(jsonb_build_object(
      'student_id', s.id, 'section', s.section, 'roll_no', s.roll_no, 'attempt_no', 1, 'status', a.status,
      'answers', coalesce((select jsonb_object_agg(an.question_id, an.selected_option_id)
        from public.answers an where an.attempt_id = a.id and not an.is_correct), '{}'))) as attempts
    from public.attempts a join public.students s on s.id = a.student_id
    where a.attempt_no = 1 and a.status <> 'in_progress'
    group by a.test_id having count(*) > 1
  ) x;
$$;

-- Blocks students or lets them back in, and ends their sessions. Marks and progress are kept.
-- p_only_idle leaves out anyone who has opened a lesson or a test in the meantime.
create function public.set_active(p_students uuid[], p_active boolean, p_only_idle boolean default false) returns integer
language plpgsql set search_path = ''
as $$
declare n integer;
begin
  update public.students s set active = p_active, session_version = s.session_version + 1
    where s.id = any (p_students) and s.active <> p_active
      and not (p_only_idle and (exists (select 1 from public.attempts a where a.student_id = s.id)
        or exists (select 1 from public.lesson_progress l where l.student_id = s.id)));
  get diagnostics n = row_count;
  return n;
end $$;
