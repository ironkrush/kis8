-- Rules against cheating.
--
-- A website cannot lock a computer. The student's browser reports when the student leaves the
-- test, and the database keeps the count, so closing or reloading the page does not clear it.
-- The third time, the test is submitted. The teacher can let a student carry on.

alter table public.attempts
  add column runner uuid,          -- the one browser tab that may answer; the last one to open the test
  add column leave_count integer not null default 0 check (leave_count >= 0),
  add column away_since timestamptz,
  add column end_reason text check (end_reason in ('left_test'));

create table public.attempt_leaves (
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  id uuid not null, -- made by the browser, so a report that is sent twice counts once
  -- moved: opened again in another tab or computer. allowed: the teacher cleared the warnings.
  reason text not null check (reason in ('tab', 'window', 'fullscreen', 'closed', 'moved', 'allowed')),
  left_at timestamptz not null default clock_timestamp(),
  away_ms integer not null default 0 check (away_ms >= 0),
  is_back boolean not null default false,
  counted boolean not null default false,
  primary key (attempt_id, id)
);
alter table public.attempt_leaves enable row level security;
create policy "admins can read" on public.attempt_leaves
  for select to authenticated using ((select private.is_admin()));
revoke all on public.attempt_leaves from public, anon, authenticated;
grant select on public.attempt_leaves to authenticated;
grant all on public.attempt_leaves to service_role;

-- Answers stay hidden until the teacher shows them to a section. A test cannot be open while
-- its answers are showing.
update public.test_access set answers_released = false where is_open;
alter table public.test_access add constraint closed_before_answers check (not (is_open and answers_released));
comment on column public.test_access.answers_released is 'Set with release_answers().';

-- How long a student may be away before it counts. A pop-up can take the screen for a moment,
-- and loading the page again takes a few seconds.
create function public.leave_grace_ms(p_reason text) returns integer
language sql immutable set search_path = ''
as $$
  select case p_reason when 'fullscreen' then 10000 when 'closed' then 15000 else 3000 end;
$$;

-- Counts what is due, and submits the test the third time. Lock the attempt first.
create function public.count_leaves(p_attempt uuid) returns void
language plpgsql set search_path = ''
as $$
declare n integer; total integer; since timestamptz;
begin
  update public.attempt_leaves l set counted = true
    where l.attempt_id = p_attempt and not l.counted and l.reason not in ('moved', 'allowed')
      and (l.away_ms >= public.leave_grace_ms(l.reason)
        -- No word from the browser. 5 seconds more, because the report may be on its way.
        or (not l.is_back and l.left_at
          + make_interval(secs => public.leave_grace_ms(l.reason) / 1000.0 + 5) <= clock_timestamp()));
  get diagnostics n = row_count;
  select min(left_at) into since from public.attempt_leaves where attempt_id = p_attempt and not is_back;
  update public.attempts set leave_count = leave_count + n, away_since = since
    where id = p_attempt and status = 'in_progress' and (n > 0 or away_since is distinct from since)
    returning leave_count into total;
  if total >= 3 then
    perform public.grade_attempt(p_attempt, 'auto_submitted');
    update public.attempts set end_reason = 'left_test', away_since = null where id = p_attempt;
  end if;
end $$;

create function private.watch_reply(p_attempt uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('result', case when status = 'in_progress' then 'ok' else 'finished' end,
    'leaves', leave_count,
    'remaining_ms', greatest(0, floor(extract(epoch from deadline_at - clock_timestamp()) * 1000)))
  from public.attempts where id = p_attempt;
$$;
revoke all on function private.watch_reply(uuid) from public;
grant execute on function private.watch_reply(uuid) to service_role;

-- A browser tab takes over the test. Any other tab or computer stops being able to answer.
-- p_previous is the tab's own earlier id, so loading the page again is not reported as a move.
create function public.open_attempt(p_student uuid, p_attempt uuid, p_runner uuid, p_previous uuid default null)
returns jsonb
language plpgsql set search_path = ''
as $$
declare a public.attempts;
begin
  select * into a from public.attempts where id = p_attempt and student_id = p_student for update;
  if not found then return '{"result": "not_found"}'; end if;
  if a.status = 'in_progress' and a.runner is distinct from p_runner then
    if a.runner is not null and a.runner is distinct from p_previous then
      insert into public.attempt_leaves (attempt_id, id, reason, is_back)
        values (a.id, gen_random_uuid(), 'moved', true);
    end if;
    -- The student is back, so every open absence ends now.
    update public.attempt_leaves set is_back = true,
        away_ms = greatest(away_ms, extract(epoch from clock_timestamp() - left_at) * 1000)::integer
      where attempt_id = a.id and not is_back;
    update public.attempts set runner = p_runner where id = a.id;
    perform public.count_leaves(a.id);
  end if;
  return private.watch_reply(a.id);
end $$;

-- One absence, reported when it starts, when it has lasted too long, and when it ends.
create function public.record_leave(p_student uuid, p_attempt uuid, p_runner uuid,
  p_leave uuid, p_reason text, p_away_ms integer, p_back boolean) returns jsonb
language plpgsql set search_path = ''
as $$
declare a public.attempts; ms integer;
begin
  select * into a from public.attempts where id = p_attempt and student_id = p_student for update;
  if not found then return '{"result": "not_found"}'; end if;
  if a.status <> 'in_progress' then return '{"result": "finished"}'; end if;
  if a.runner is distinct from p_runner then return '{"result": "moved"}'; end if;
  if p_reason not in ('tab', 'window', 'fullscreen', 'closed') then return '{"result": "invalid"}'; end if;
  if (select count(*) from public.attempt_leaves where attempt_id = a.id) >= 500 then
    return private.watch_reply(a.id);
  end if;
  ms := least(greatest(p_away_ms, 0), extract(epoch from clock_timestamp() - a.started_at) * 1000);
  insert into public.attempt_leaves as l (attempt_id, id, reason, left_at, away_ms, is_back)
    values (a.id, p_leave, p_reason, clock_timestamp() - make_interval(secs => ms / 1000.0), ms, p_back)
    on conflict (attempt_id, id) do update
    set away_ms = greatest(l.away_ms, excluded.away_ms), is_back = l.is_back or excluded.is_back;
  perform public.count_leaves(a.id);
  return private.watch_reply(a.id);
end $$;

-- The teacher clears the warnings, or reopens a test that was stopped for leaving. The student
-- then has as much time as was left when it stopped.
create function public.allow_continue(p_attempt uuid) returns text
language plpgsql set search_path = ''
as $$
declare a public.attempts; sid uuid; stopped boolean;
begin
  -- Same lock order as start_attempt: the student first.
  select student_id into sid from public.attempts where id = p_attempt;
  perform 1 from public.students where id = sid for update;
  select * into a from public.attempts where id = p_attempt for update;
  if not found then return 'not_found'; end if;
  stopped := a.status <> 'in_progress';
  if stopped then
    if a.end_reason is distinct from 'left_test' then return 'finished'; end if;
    if exists (select 1 from public.test_access ta join public.students s on s.section = ta.section
        where s.id = sid and ta.test_id = a.test_id and ta.answers_released) then return 'answers_shown'; end if;
    if exists (select 1 from public.attempts where student_id = sid and status = 'in_progress') then
      return 'other_test';
    end if;
    update public.answers set is_correct = null where attempt_id = a.id;
  end if;
  update public.attempt_leaves set is_back = true, counted = true where attempt_id = a.id and not is_back;
  insert into public.attempt_leaves (attempt_id, id, reason, is_back) values (a.id, gen_random_uuid(), 'allowed', true);
  update public.attempts set leave_count = 0, away_since = null, end_reason = null,
    status = 'in_progress', submitted_at = null, score = null, total = null,
    runner = case when stopped then null else runner end,
    deadline_at = case when stopped then clock_timestamp() + (deadline_at - submitted_at) else deadline_at end
    where id = a.id;
  return 'ok';
end $$;

-- Shows or hides the correct answers for a section. Returns how many students are still taking
-- the test; while that is not 0, nothing is shown. Showing the answers also closes the test.
create function public.release_answers(p_test uuid, p_section text, p_show boolean) returns integer
language plpgsql set search_path = ''
as $$
declare busy integer := 0;
begin
  -- This lock makes a student who is starting right now wait, and then find the test closed.
  perform 1 from public.test_access where test_id = p_test and section = p_section for update;
  if p_show then
    select count(*) into busy from public.attempts a join public.students s on s.id = a.student_id
      where a.test_id = p_test and s.section = p_section and a.status = 'in_progress';
  end if;
  if busy = 0 then
    update public.test_access set answers_released = p_show, is_open = is_open and not p_show
      where test_id = p_test and section = p_section;
  end if;
  return busy;
end $$;

-- Everything the fair play page needs for one test. The comparing is done in src/lib/fair-play.ts.
create function public.admin_fair_play(p_test uuid, p_section text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'position', q.position,
        'prompt', q.prompt, 'correct', q.correct_option_id, 'options', q.options) order by q.position)
      from public.questions q where q.test_id = p_test), '[]'),
    'attempts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'student_id', s.id, 'name', s.name, 'section', s.section, 'roll_no', s.roll_no,
        'attempt_no', a.attempt_no, 'status', a.status, 'end_reason', a.end_reason,
        'score', a.score, 'total', a.total,
        'seconds', round(extract(epoch from a.submitted_at - a.started_at)),
        'answers', coalesce((select jsonb_object_agg(an.question_id, an.selected_option_id)
          from public.answers an where an.attempt_id = a.id), '{}'),
        'leaves', coalesce((select jsonb_agg(jsonb_build_object('reason', l.reason, 'left_at', l.left_at,
            'away_ms', l.away_ms, 'is_back', l.is_back, 'counted', l.counted) order by l.left_at)
          from public.attempt_leaves l where l.attempt_id = a.id), '[]')
      ) order by s.section, s.roll_no, a.attempt_no)
      from public.attempts a join public.students s on s.id = a.student_id
      where a.test_id = p_test and (p_section is null or s.section = p_section)), '[]'));
$$;

-- ---------------------------------------------------------------- changed functions

-- Only the tab that holds the test may save or submit.
drop function public.submit_attempt(uuid, uuid, jsonb, boolean);
drop function public.save_answers(uuid, uuid, jsonb);

create function public.save_answers(p_student uuid, p_attempt uuid, p_runner uuid, p_answers jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare a public.attempts; result text := 'saved';
begin
  select * into a from public.attempts where id = p_attempt and student_id = p_student for update;
  if not found then return '{"result": "not_found"}'; end if;
  if a.status <> 'in_progress' then return '{"result": "finished"}'; end if;
  if a.runner is distinct from p_runner then return '{"result": "moved"}'; end if;
  if clock_timestamp() > a.deadline_at + interval '5 seconds' then return '{"result": "late"}'; end if;

  if exists (
    select 1 from jsonb_to_recordset(p_answers) as r (question_id uuid, option_id text)
    where not exists (
      select 1 from public.questions q where q.id = r.question_id and q.test_id = a.test_id
        and q.options @> jsonb_build_array(jsonb_build_object('id', r.option_id)))
  ) then
    result := 'invalid';
  else
    insert into public.answers (attempt_id, question_id, selected_option_id, updated_at)
      select a.id, r.question_id, r.option_id, clock_timestamp()
      from jsonb_to_recordset(p_answers) as r (question_id uuid, option_id text)
      on conflict (attempt_id, question_id)
      do update set selected_option_id = excluded.selected_option_id, updated_at = excluded.updated_at;
  end if;
  return jsonb_build_object('result', result,
    'remaining_ms', greatest(0, floor(extract(epoch from a.deadline_at - clock_timestamp()) * 1000)));
end $$;

create function public.submit_attempt(p_student uuid, p_attempt uuid, p_runner uuid, p_answers jsonb, p_auto boolean)
returns text
language plpgsql set search_path = ''
as $$
declare saved text; late boolean;
begin
  saved := public.save_answers(p_student, p_attempt, p_runner, p_answers) ->> 'result';
  if saved in ('not_found', 'invalid', 'moved') then return saved; end if;
  select clock_timestamp() > deadline_at + interval '5 seconds' into late from public.attempts where id = p_attempt;
  perform public.grade_attempt(p_attempt, case when p_auto or late then 'auto_submitted' else 'submitted' end);
  return 'done';
end $$;

create or replace function public.attempt_clock(p_student uuid, p_attempt uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('status', status, 'runner', runner, 'leaves', leave_count,
    'remaining_ms', greatest(0, floor(extract(epoch from deadline_at - clock_timestamp()) * 1000)))
  from public.attempts where id = p_attempt and student_id = p_student;
$$;

create or replace function public.finalise_expired(p_student uuid default null) returns integer
language plpgsql set search_path = ''
as $$
declare r record; n integer := 0;
begin
  for r in select id from public.attempts
    where status = 'in_progress' and deadline_at + interval '5 seconds' < clock_timestamp()
      and (p_student is null or student_id = p_student)
    order by id for update skip locked
  loop
    perform public.grade_attempt(r.id, 'auto_submitted');
    n := n + 1;
  end loop;
  -- Students who are away now. This works even when their own browser has gone silent.
  for r in select id from public.attempts
    where status = 'in_progress' and away_since is not null and (p_student is null or student_id = p_student)
    order by id for update skip locked
  loop
    perform public.count_leaves(r.id);
  end loop;
  return n;
end $$;

-- A student sees the correct answers only after the teacher has shown them to the section.
create or replace function public.attempt_result(p_attempt uuid, p_student uuid default null, p_reveal boolean default false)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'status', a.status, 'score', a.score, 'total', a.total, 'attempt_no', a.attempt_no,
    'started_at', a.started_at, 'submitted_at', a.submitted_at, 'end_reason', a.end_reason,
    'title', t.title, 'chapter_number', c.number, 'chapter_title', c.title,
    'released', r.show,
    'questions', case when r.show then (
      select jsonb_agg(jsonb_build_object(
          'id', q.id, 'prompt', q.prompt, 'code', q.code, 'explanation', q.explanation,
          'selected', an.selected_option_id, 'correct', q.correct_option_id,
          'options', (
            select jsonb_agg(opt.value order by oo.ordinality)
            from jsonb_array_elements_text(a.option_order -> q.id::text) with ordinality oo
            join jsonb_array_elements(q.options) opt on opt.value ->> 'id' = oo.value)
        ) order by qo.ordinality)
      from jsonb_array_elements_text(a.question_order) with ordinality qo
      join public.questions q on q.id = qo.value::uuid
      left join public.answers an on an.attempt_id = a.id and an.question_id = q.id) end)
  from public.attempts a
  join public.students s on s.id = a.student_id
  join public.tests t on t.id = a.test_id
  left join public.test_access ta on ta.test_id = t.id and ta.section = s.section
  join public.chapters c on c.id = t.chapter_id
  cross join lateral (
    select p_reveal or (a.status <> 'in_progress' and coalesce(ta.answers_released, false)) as show) r
  where a.id = p_attempt and (p_student is null or a.student_id = p_student);
$$;

create or replace function public.admin_dashboard(p_section text, p_chapter uuid, p_test uuid) returns jsonb
language sql stable set search_path = ''
as $$
  with att as (
    select a.*, s.name, s.section, s.roll_no, t.title, t.chapter_id, c.number as chapter_number, t.number as test_number
    from public.attempts a
    join public.students s on s.id = a.student_id
    join public.tests t on t.id = a.test_id
    join public.chapters c on c.id = t.chapter_id
    where (p_section is null or s.section = p_section)
      and (p_chapter is null or t.chapter_id = p_chapter)
      and (p_test is null or t.id = p_test)
  ), best as (
    select distinct on (student_id, test_id) student_id, section, chapter_id, chapter_number,
      score, total, 100.0 * score / nullif(total, 0) as pct
    from att where status <> 'in_progress' order by student_id, test_id, score desc
  )
  select jsonb_build_object(
    'live', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'section', section, 'roll_no', roll_no,
        'chapter_number', chapter_number, 'title', title,
        'answered', (select count(*) from public.answers an where an.attempt_id = att.id),
        'total', jsonb_array_length(question_order),
        'remaining_ms', greatest(0, floor(extract(epoch from deadline_at - clock_timestamp()) * 1000)),
        'leaves', leave_count,
        'away_ms', floor(extract(epoch from clock_timestamp() - away_since) * 1000)
      ) order by section, roll_no) from att where status = 'in_progress'), '[]'),
    -- Stopped for leaving in the last 3 hours, while the teacher can still let them carry on.
    'stopped', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'name', x.name, 'section', x.section, 'roll_no', x.roll_no,
        'chapter_number', x.chapter_number, 'title', x.title,
        'left_ms', floor(extract(epoch from x.deadline_at - x.submitted_at) * 1000)
      ) order by x.submitted_at desc)
      from att x left join public.test_access ta on ta.test_id = x.test_id and ta.section = x.section
      where x.end_reason = 'left_test' and x.submitted_at > now() - interval '3 hours'
        and not coalesce(ta.answers_released, false)
        and not exists (select 1 from public.attempts later
          where later.student_id = x.student_id and later.started_at > x.started_at)), '[]'),
    'recent', coalesce((select jsonb_agg(to_jsonb(r) order by r.submitted_at desc) from (
        select id, student_id, name, section, roll_no, chapter_number, title, score, total, status, end_reason, submitted_at
        from att where status <> 'in_progress' order by submitted_at desc limit 15) r), '[]'),
    'strength', (select count(*) from public.students where active and (p_section is null or section = p_section)),
    'attempted', (select count(distinct b.student_id) from best b
        join public.students s on s.id = b.student_id where s.active),
    'average', (select round(avg(pct), 1) from best),
    'highest', (select round(max(pct), 1) from best),
    'lowest', (select round(min(pct), 1) from best),
    'by_section', coalesce((select jsonb_agg(jsonb_build_object('label', '8-' || section, 'pct', p, 'n', n) order by section)
        from (select section, round(avg(pct), 1) p, count(distinct student_id) n from best group by section) x), '[]'),
    'by_chapter', coalesce((select jsonb_agg(jsonb_build_object('label', 'Chapter ' || chapter_number, 'pct', p, 'n', n) order by chapter_number)
        from (select chapter_number, round(avg(pct), 1) p, count(distinct student_id) n from best group by chapter_number) x), '[]')
  );
$$;
