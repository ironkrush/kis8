-- Home practice, unfinished tests, homework, practising mistakes, stars and the report for parents.

-- ---------------------------------------------------------------- new columns and tables

alter table public.attempts
  add column counts boolean not null default true, -- false: home practice, which is never a mark
  add column answered integer check (answered >= 0);
update public.attempts a set answered = (select count(*) from public.answers an where an.attempt_id = a.id)
  where a.status <> 'in_progress';
-- Fewer than half of the questions answered: the bell rang, or the computer stopped. It says nothing
-- about what the student knows, so it is shown by itself and left out of every average.
alter table public.attempts add column unfinished boolean not null
  generated always as (coalesce(status <> 'in_progress' and answered * 2 < total, false)) stored;

alter table public.test_access
  add column mode text not null default 'class' check (mode in ('class', 'practice')),
  add column closes_at timestamptz; -- empty: open until the teacher locks it
-- In home practice, a student sees the answers after each try, so there is nothing to hide.
alter table public.test_access drop constraint closed_before_answers;
alter table public.test_access add constraint closed_before_answers
  check (not (is_open and answers_released and mode = 'class'));

create table public.homework (
  id uuid primary key default gen_random_uuid(),
  section text not null check (section in ('A', 'B', 'C')),
  lesson_id uuid references public.lessons (id) on delete cascade,
  test_id uuid references public.tests (id) on delete cascade,
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(lesson_id, test_id) = 1),
  unique (section, lesson_id),
  unique (section, test_id)
);

-- Questions a student got wrong in a test and practised afterwards. Never changes a mark.
create table public.fixed_mistakes (
  student_id uuid not null references public.students (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  tries integer not null default 1,
  right_at timestamptz, -- when the student got it right
  last_at timestamptz not null default now(),
  primary key (student_id, question_id)
);

do $$
declare t text;
begin
  foreach t in array array['homework', 'fixed_mistakes'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- taking a test

create function private.open_now(ta public.test_access) returns boolean
language sql stable set search_path = ''
as $$ select coalesce(ta.is_open and (ta.closes_at is null or ta.closes_at > clock_timestamp()), false); $$;

-- May the student see the correct answers of a finished attempt? Practice answers are hidden again
-- while the same test is open as a class test.
create function private.answers_visible(p_counts boolean, ta public.test_access) returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(ta.answers_released, false)
    or (not p_counts and not (coalesce(ta.mode, 'class') = 'class' and private.open_now(ta)));
$$;

create or replace function public.grade_attempt(p_attempt uuid, p_status text) returns void
language plpgsql set search_path = ''
as $$
declare a public.attempts;
begin
  select * into a from public.attempts where id = p_attempt for update;
  if not found or a.status <> 'in_progress' then return; end if;

  update public.answers an set is_correct = (an.selected_option_id = q.correct_option_id)
    from public.questions q where q.id = an.question_id and an.attempt_id = a.id;
  update public.attempts set
    status = p_status,
    submitted_at = least(clock_timestamp(), deadline_at),
    score = (select count(*) from public.answers where attempt_id = a.id and is_correct),
    total = (select count(*) from public.questions where test_id = a.test_id),
    answered = (select count(*) from public.answers where attempt_id = a.id)
    where id = a.id;
end $$;

-- Also locks the tests whose time is over. The start of a test checks the time by itself.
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
  if p_student is null then
    update public.test_access set is_open = false, closes_at = null where is_open and closes_at <= clock_timestamp();
  end if;
  return n;
end $$;

-- Class tests use up attempts. Home practice has its own, generous limit.
create or replace function public.start_attempt(p_student uuid, p_test uuid) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  s public.students; t public.tests; acc public.test_access; a public.attempts;
  used integer; extra integer; last_no integer; class_test boolean; new_id uuid; started timestamptz;
begin
  -- The lock makes a double click wait, so the second one finds the first one's attempt.
  select * into s from public.students where id = p_student and active for update;
  if not found then return '{"error": "no_student"}'; end if;
  perform public.finalise_expired(p_student);

  select * into a from public.attempts where student_id = p_student and status = 'in_progress';
  if found then
    return jsonb_build_object('attempt_id', a.id, 'other_test', a.test_id <> p_test);
  end if;

  select * into t from public.tests where id = p_test and status = 'published' for share;
  if not found then return '{"error": "not_open"}'; end if;
  select * into acc from public.test_access where test_id = p_test and section = s.section for share;
  if not found or not private.open_now(acc) then return '{"error": "not_open"}'; end if;

  class_test := acc.mode = 'class';
  select count(*) filter (where x.counts = class_test), coalesce(max(x.attempt_no), 0) into used, last_no
    from public.attempts x where x.student_id = p_student and x.test_id = p_test;
  select coalesce(sum(extra_attempts), 0) into extra from public.attempt_grants
    where student_id = p_student and test_id = p_test;
  if used >= (case when class_test then acc.attempts_allowed + extra else 20 end) then return '{"error": "no_attempts_left"}'; end if;
  if not exists (select 1 from public.questions where test_id = p_test) then
    return '{"error": "not_open"}';
  end if;

  started := clock_timestamp();
  insert into public.attempts
    (student_id, test_id, attempt_no, counts, started_at, deadline_at, question_order, option_order)
  select p_student, p_test, last_no + 1, class_test, started, started + make_interval(mins => t.duration_minutes),
    public.question_order(p_test, s.section, s.roll_no),
    jsonb_object_agg(q.id, (
      select jsonb_agg(o.value ->> 'id' order by
        case when q.type in ('true_false', 'assertion_reason') then o.ordinality::float8 else random() end)
      from jsonb_array_elements(q.options) with ordinality o))
    from public.questions q where q.test_id = p_test
    returning id into new_id;
  return jsonb_build_object('attempt_id', new_id, 'other_test', false);
end $$;

create or replace function public.attempt_view(p_student uuid, p_attempt uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'status', a.status, 'counts', a.counts,
    'title', t.title, 'chapter_number', c.number, 'chapter_title', c.title,
    'remaining_ms', greatest(0, floor(extract(epoch from a.deadline_at - clock_timestamp()) * 1000)),
    'questions', (
      select jsonb_agg(jsonb_build_object(
          'id', q.id, 'type', q.type, 'prompt', q.prompt, 'code', q.code,
          'selected', an.selected_option_id,
          'options', (
            select jsonb_agg(jsonb_build_object('id', opt.value ->> 'id', 'text', opt.value ->> 'text') order by oo.ordinality)
            from jsonb_array_elements_text(a.option_order -> q.id::text) with ordinality oo
            join jsonb_array_elements(q.options) opt on opt.value ->> 'id' = oo.value)
        ) order by qo.ordinality)
      from jsonb_array_elements_text(a.question_order) with ordinality qo
      join public.questions q on q.id = qo.value::uuid
      left join public.answers an on an.attempt_id = a.id and an.question_id = q.id))
  from public.attempts a
  join public.tests t on t.id = a.test_id
  join public.chapters c on c.id = t.chapter_id
  where a.id = p_attempt and a.student_id = p_student;
$$;

-- Home practice has no warnings, so nothing is written down.
create or replace function public.record_leave(p_student uuid, p_attempt uuid, p_runner uuid,
  p_leave uuid, p_reason text, p_away_ms integer, p_back boolean) returns jsonb
language plpgsql set search_path = ''
as $$
declare a public.attempts; ms integer;
begin
  select * into a from public.attempts where id = p_attempt and student_id = p_student for update;
  if not found then return '{"result": "not_found"}'; end if;
  if a.status <> 'in_progress' then return '{"result": "finished"}'; end if;
  if a.runner is distinct from p_runner then return '{"result": "moved"}'; end if;
  if not a.counts then return private.watch_reply(a.id); end if;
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

create or replace function public.allow_continue(p_attempt uuid) returns text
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
    status = 'in_progress', submitted_at = null, score = null, total = null, answered = null,
    runner = case when stopped then null else runner end,
    deadline_at = case when stopped then clock_timestamp() + (deadline_at - submitted_at) else deadline_at end
    where id = a.id;
  return 'ok';
end $$;

-- Home practice may stay open while a section sees the answers.
create or replace function public.release_answers(p_test uuid, p_section text, p_show boolean) returns integer
language plpgsql set search_path = ''
as $$
declare busy integer := 0;
begin
  -- This lock makes a student who is starting right now wait, and then find the test closed.
  perform 1 from public.test_access where test_id = p_test and section = p_section for update;
  if p_show then
    select count(*) into busy from public.attempts a join public.students s on s.id = a.student_id
      where a.test_id = p_test and s.section = p_section and a.counts and a.status = 'in_progress';
  end if;
  if busy = 0 then
    update public.test_access set answers_released = p_show, is_open = is_open and not (p_show and mode = 'class')
      where test_id = p_test and section = p_section;
  end if;
  return busy;
end $$;

create or replace function public.attempt_result(p_attempt uuid, p_student uuid default null, p_reveal boolean default false)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'status', a.status, 'score', a.score, 'total', a.total, 'attempt_no', a.attempt_no,
    'started_at', a.started_at, 'submitted_at', a.submitted_at, 'end_reason', a.end_reason,
    'counts', a.counts, 'unfinished', a.unfinished, 'answered', a.answered,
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
    select p_reveal or (a.status <> 'in_progress' and private.answers_visible(a.counts, ta)) as show) r
  where a.id = p_attempt and (p_student is null or a.student_id = p_student);
$$;

create or replace function public.student_home(p_student uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(ch order by ch ->> 'n'), '[]') from (
    select jsonb_build_object('n', lpad(c.number::text, 3, '0'), 'number', c.number, 'title', c.title,
      'tests', jsonb_agg(jsonb_build_object(
        'id', t.id, 'number', t.number, 'title', t.title, 'level', t.level,
        'duration_minutes', t.duration_minutes,
        'question_count', (select count(*) from public.questions q where q.test_id = t.id),
        'is_open', private.open_now(ta) and t.status = 'published',
        'mode', coalesce(ta.mode, 'class'), 'closes_at', case when private.open_now(ta) then ta.closes_at end,
        'answers_released', coalesce(ta.answers_released, false),
        'attempts_left', case when ta.mode = 'practice' then greatest(0, 20 - used.practice) else used.class_left end,
        'class_left', used.class_left,
        'attempts', coalesce((
          select jsonb_agg(jsonb_build_object('id', x.id, 'status', x.status, 'score', x.score, 'total', x.total,
              'counts', x.counts, 'unfinished', x.unfinished)
            order by x.attempt_no)
          from public.attempts x where x.test_id = t.id and x.student_id = s.id), '[]')
      ) order by t.number)) as ch
    from public.students s
    cross join public.tests t
    join public.chapters c on c.id = t.chapter_id
    left join public.test_access ta on ta.test_id = t.id and ta.section = s.section
    left join public.attempt_grants g on g.test_id = t.id and g.student_id = s.id
    cross join lateral (
      select count(*) filter (where not x.counts) as practice,
        greatest(0, coalesce(ta.attempts_allowed, 1) + coalesce(g.extra_attempts, 0) - count(*) filter (where x.counts)) as class_left
      from public.attempts x where x.test_id = t.id and x.student_id = s.id) used
    where s.id = p_student and (t.status = 'published'
      or exists (select 1 from public.attempts x where x.test_id = t.id and x.student_id = s.id))
    group by c.id
  ) x;
$$;

-- ---------------------------------------------------------------- practising mistakes

-- What the student got wrong or left out in the last try of each test whose answers they may see,
-- and has not got right since.
create function private.mistakes(p_student uuid)
returns table (question_id uuid, test_id uuid, last_at timestamptz)
language sql stable set search_path = ''
as $$
  with latest as (
    select distinct on (a.test_id) a.id, a.test_id, a.submitted_at
    from public.attempts a
    join public.students s on s.id = a.student_id
    left join public.test_access ta on ta.test_id = a.test_id and ta.section = s.section
    where a.student_id = p_student and a.status <> 'in_progress' and private.answers_visible(a.counts, ta)
    order by a.test_id, a.submitted_at desc
  )
  select q.id, q.test_id, f.last_at
  from latest l
  join public.questions q on q.test_id = l.test_id
  left join public.answers an on an.attempt_id = l.id and an.question_id = q.id
  left join public.fixed_mistakes f on f.student_id = p_student and f.question_id = q.id
  where an.is_correct is not true and (f.right_at is null or f.right_at < l.submitted_at);
$$;

-- Never add the correct option here: the student has not answered yet.
create function public.mistakes_to_practise(p_student uuid, p_limit integer default 10) returns jsonb
language sql volatile set search_path = ''
as $$
  with m as materialized (select * from private.mistakes(p_student))
  select jsonb_build_object(
    'locked', private.in_test(p_student),
    'left', (select count(*) from m),
    'questions', coalesce((select jsonb_agg(x.q) from (
      select jsonb_build_object('id', q.id, 'prompt', q.prompt, 'code', q.code,
        'place', 'Chapter ' || c.number || ', ' || t.title,
        'options', (select jsonb_agg(jsonb_build_object('id', o.value ->> 'id', 'text', o.value ->> 'text') order by
            case when q.type in ('true_false', 'assertion_reason') then o.ordinality::float8 else random() end)
          from jsonb_array_elements(q.options) with ordinality o)) as q
      from m join public.questions q on q.id = m.question_id
      join public.tests t on t.id = q.test_id
      join public.chapters c on c.id = t.chapter_id
      where not private.in_test(p_student)
      order by m.last_at nulls first, random() limit p_limit) x), '[]'));
$$;

create function public.practise_mistake(p_student uuid, p_question uuid, p_option text) returns jsonb
language plpgsql set search_path = ''
as $$
declare q public.questions; is_right boolean;
begin
  if private.in_test(p_student) then return '{"result": "locked"}'; end if;
  if not exists (select 1 from private.mistakes(p_student) m where m.question_id = p_question) then
    return '{"result": "gone"}';
  end if;
  select * into q from public.questions where id = p_question;
  if not q.options @> jsonb_build_array(jsonb_build_object('id', p_option)) then return '{"result": "invalid"}'; end if;
  is_right := p_option = q.correct_option_id;
  insert into public.fixed_mistakes as f (student_id, question_id, right_at)
    values (p_student, p_question, case when is_right then clock_timestamp() end)
    on conflict (student_id, question_id) do update
    set tries = f.tries + 1, last_at = now(), right_at = coalesce(excluded.right_at, f.right_at);
  return jsonb_build_object('result', 'ok', 'right', is_right, 'correct', q.correct_option_id, 'explanation', q.explanation);
end $$;

-- ---------------------------------------------------------------- homework

-- Sets it again when it was set before. A test that is not open is opened as home practice, so that
-- students can do it. Returns how many sections that was needed for.
create function public.set_homework(p_sections text[], p_lesson uuid, p_test uuid, p_due timestamptz) returns integer
language plpgsql set search_path = ''
as $$
declare n integer := 0;
begin
  if p_lesson is not null then
    insert into public.homework (section, lesson_id, due_at) select s, p_lesson, p_due from unnest(p_sections) s
      on conflict (section, lesson_id) do update set due_at = excluded.due_at, created_at = now();
    insert into public.lesson_access (lesson_id, section, visible) select p_lesson, s, true from unnest(p_sections) s
      on conflict (lesson_id, section) do update set visible = true;
  else
    insert into public.homework (section, test_id, due_at) select s, p_test, p_due from unnest(p_sections) s
      on conflict (section, test_id) do update set due_at = excluded.due_at, created_at = now();
    update public.test_access ta set is_open = true, mode = 'practice', closes_at = null
      where ta.test_id = p_test and ta.section = any (p_sections) and not private.open_now(ta);
    get diagnostics n = row_count;
  end if;
  return n;
end $$;

-- One student's homework. Done means the lesson was finished, or a full try of the test handed in.
create function private.homework_of(p_student uuid)
returns table (id uuid, due_at timestamptz, done_at timestamptz, started boolean)
language sql stable set search_path = ''
as $$
  select h.id, h.due_at,
    case when h.lesson_id is not null then p.finished_at else a.done_at end,
    case when h.lesson_id is not null then p.student_id is not null else a.tries > 0 end
  from public.students s
  join public.homework h on h.section = s.section
  left join public.lesson_progress p on p.lesson_id = h.lesson_id and p.student_id = s.id
  left join lateral (
    select count(*) as tries, min(x.submitted_at) filter (where x.status <> 'in_progress' and not x.unfinished) as done_at
    from public.attempts x where x.test_id = h.test_id and x.student_id = s.id) a on true
  where s.id = p_student;
$$;

-- What the student still has to do, and what was due in the last week.
create function public.student_homework(p_student uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'lesson_id', h.lesson_id, 'test_id', h.test_id,
      'title', coalesce(l.title, t.title), 'chapter_number', c.number,
      'due_at', w.due_at, 'done_at', w.done_at, 'started', w.started
    ) order by w.due_at, c.number), '[]')
  from private.homework_of(p_student) w
  join public.homework h on h.id = w.id
  left join public.lessons l on l.id = h.lesson_id
  left join public.tests t on t.id = h.test_id
  join public.chapters c on c.id = coalesce(l.chapter_id, t.chapter_id)
  where w.due_at > now() - interval '7 days' or (w.done_at is null and w.due_at > now() - interval '30 days');
$$;

create function public.admin_homework() returns jsonb
language sql stable set search_path = ''
as $$
  with mine as materialized (
    select s.id as student_id, s.name, s.roll_no, w.*
    from public.students s cross join lateral private.homework_of(s.id) w where s.active
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'section', h.section, 'kind', case when h.test_id is null then 'lesson' else 'test' end,
      'title', coalesce(l.title, t.title), 'chapter_number', c.number, 'due_at', h.due_at,
      'students', coalesce((select jsonb_agg(jsonb_build_object('id', m.student_id, 'name', m.name, 'roll_no', m.roll_no,
          'done_at', m.done_at, 'started', m.started) order by m.roll_no) from mine m where m.id = h.id), '[]')
    ) order by h.due_at desc, h.section), '[]')
  from public.homework h
  left join public.lessons l on l.id = h.lesson_id
  left join public.tests t on t.id = h.test_id
  join public.chapters c on c.id = coalesce(l.chapter_id, t.chapter_id);
$$;

-- ---------------------------------------------------------------- stars and badges

-- What the stars and badges are worked out from, in src/lib/rewards.ts. Only the first full try of a
-- test is sent, so doing the same test again and again earns nothing.
create function public.student_rewards(p_student uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('now', now(),
    'lessons', coalesce((select jsonb_agg(jsonb_build_object('chapter', c.number, 'at', p.finished_at) order by p.finished_at)
      from public.lesson_progress p join public.lessons l on l.id = p.lesson_id join public.chapters c on c.id = l.chapter_id
      where p.student_id = p_student and p.finished_at is not null), '[]'),
    'tests', coalesce((select jsonb_agg(jsonb_build_object('chapter', x.chapter, 'pct', x.pct, 'at', x.at) order by x.at) from (
      select distinct on (a.test_id) c.number as chapter, round(100.0 * a.score / a.total)::integer as pct, a.submitted_at as at
      from public.attempts a join public.tests t on t.id = a.test_id join public.chapters c on c.id = t.chapter_id
      where a.student_id = p_student and a.status <> 'in_progress' and not a.unfinished and a.total > 0
      order by a.test_id, a.attempt_no) x), '[]'),
    'fixed', coalesce((select jsonb_agg(f.right_at order by f.right_at) from public.fixed_mistakes f
      where f.student_id = p_student and f.right_at is not null), '[]'),
    'homework', coalesce((select jsonb_agg(w.done_at order by w.done_at) from private.homework_of(p_student) w
      where w.done_at <= w.due_at), '[]'),
    'chapter_lessons', coalesce((select jsonb_object_agg(x.number, x.n) from (
      select c.number, count(*) as n from public.lessons l join public.chapters c on c.id = l.chapter_id
      where private.can_see_lesson(p_student, l.id) group by c.number) x), '{}'));
$$;

-- ---------------------------------------------------------------- the report for parents

create function public.admin_reports(p_section text default null, p_student uuid default null) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'name', s.name, 'section', s.section, 'roll_no', s.roll_no,
    'chapters', coalesce((select jsonb_agg(jsonb_build_object('number', c.number, 'title', c.title,
        'lessons', (select count(*) from public.lessons l where l.chapter_id = c.id and private.can_see_lesson(s.id, l.id)),
        'lessons_done', (select count(*) from public.lessons l join public.lesson_progress p on p.lesson_id = l.id
          where l.chapter_id = c.id and p.student_id = s.id and p.finished_at is not null and private.can_see_lesson(s.id, l.id)),
        'tests', y.tests, 'average', y.average, 'practice', y.practice, 'unfinished', y.unfinished) order by c.number)
      from public.chapters c cross join lateral (
        select count(*) filter (where b.best is not null) as tests, round(avg(b.best))::integer as average,
          count(*) filter (where b.practised) as practice, count(*) filter (where b.best is null and b.broken) as unfinished
        from (select max(100.0 * a.score / nullif(a.total, 0)) filter (where a.counts and not a.unfinished) as best,
            bool_or(not a.counts and not a.unfinished) as practised, bool_or(a.counts and a.unfinished) as broken
          from public.attempts a join public.tests t on t.id = a.test_id
          where a.student_id = s.id and t.chapter_id = c.id and a.status <> 'in_progress' group by a.test_id) b) y), '[]'),
    'homework', (select jsonb_build_object('due', count(*) filter (where w.due_at <= now() or w.done_at is not null),
        'on_time', count(*) filter (where w.done_at <= w.due_at), 'late', count(*) filter (where w.done_at > w.due_at))
      from private.homework_of(s.id) w),
    'revise', coalesce((select jsonb_agg(x.prompt) from (
      select q.prompt from private.mistakes(s.id) m join public.questions q on q.id = m.question_id
      order by q.test_id, q.position limit 5) x), '[]'),
    'rewards', public.student_rewards(s.id)
  ) order by s.section, s.roll_no), '[]')
  from public.students s
  where case when p_student is not null then s.id = p_student else s.active and s.section = p_section end;
$$;

-- ---------------------------------------------------------------- the teacher's pages

-- One more attempt for every unfinished test that the student cannot start again yet.
create function private.needs_chance(p_student uuid) returns table (test_id uuid)
language sql stable set search_path = ''
as $$
  select a.test_id
  from public.attempts a
  join public.students s on s.id = a.student_id
  left join public.test_access ta on ta.test_id = a.test_id and ta.section = s.section
  left join public.attempt_grants g on g.test_id = a.test_id and g.student_id = s.id
  where a.student_id = p_student and a.counts
  group by a.test_id, ta.attempts_allowed, g.extra_attempts
  having bool_and(a.unfinished) and count(*) >= coalesce(ta.attempts_allowed, 1) + coalesce(g.extra_attempts, 0);
$$;

create function public.second_chance(p_student uuid) returns jsonb
language plpgsql set search_path = ''
as $$
declare list jsonb;
begin
  perform 1 from public.students where id = p_student for update; -- a double click gives one chance, not two
  with need as materialized (select n.test_id from private.needs_chance(p_student) n), given as (
    insert into public.attempt_grants as g (student_id, test_id, extra_attempts)
      select p_student, n.test_id, 1 from need n
      on conflict (student_id, test_id) do update set extra_attempts = g.extra_attempts + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('title', 'Chapter ' || c.number || ', ' || t.title,
      'open', private.open_now(ta) and ta.mode = 'class') order by c.number, t.number), '[]') into list
    from need n join public.tests t on t.id = n.test_id join public.chapters c on c.id = t.chapter_id
    join public.students s on s.id = p_student
    left join public.test_access ta on ta.test_id = t.id and ta.section = s.section;
  return list;
end $$;

create or replace function public.admin_activity(p_mark text default null) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare list jsonb; mark text;
begin
  with best as (
    select student_id, test_id, max(100.0 * score / nullif(total, 0)) as pct
    from public.attempts where counts and not unfinished and status <> 'in_progress' group by student_id, test_id
  ), marks as (
    select student_id, count(*) as tests, round(avg(pct))::integer as average from best group by student_id
  ), tries as (
    select a.student_id,
      count(*) filter (where a.counts and a.end_reason = 'left_test') as stopped,
      count(*) filter (where a.counts and a.end_reason is null and a.leave_count >= 2) as left_twice,
      -- Under 5 seconds for each answer, as on the Fair play page.
      count(*) filter (where a.counts and a.status <> 'in_progress' and n.answered >= 5
        and extract(epoch from a.submitted_at - a.started_at) < 5 * n.answered) as fast,
      count(distinct a.test_id) filter (where not a.counts and a.status <> 'in_progress' and not a.unfinished) as practice,
      max(coalesce(a.submitted_at, a.started_at)) as last_at,
      max('Ch ' || c.number || ', ' || t.title) filter (where a.status = 'in_progress') as now_in
    from public.attempts a
    join public.tests t on t.id = a.test_id
    join public.chapters c on c.id = t.chapter_id
    cross join lateral (select count(*) as answered from public.answers an where an.attempt_id = a.id) n
    group by a.student_id
  ), broken as (
    select student_id, count(*) as tests from (
      select student_id, test_id from public.attempts where counts group by student_id, test_id having bool_and(unfinished)) x
    group by student_id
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
      'practice', coalesce(y.practice, 0), 'unfinished', coalesce(b.tests, 0),
      'needs_chance', case when b.tests > 0 then (select count(*) from private.needs_chance(s.id)) else 0 end,
      'stopped', coalesce(y.stopped, 0), 'left_twice', coalesce(y.left_twice, 0), 'fast', coalesce(y.fast, 0)
    ) order by s.section, s.roll_no), '[]') into list
  from public.students s
  left join public.student_seen v on v.student_id = s.id
  left join marks m on m.student_id = s.id
  left join tries y on y.student_id = s.id
  left join learn l on l.student_id = s.id
  left join broken b on b.student_id = s.id;
  mark := md5(list::text);
  return jsonb_build_object('now', clock_timestamp(), 'mark', mark,
    'students', case when mark is distinct from p_mark then list end);
end $$;

create or replace function public.admin_wrong_answers() returns jsonb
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
    where a.counts and a.status <> 'in_progress' and not exists (select 1 from public.attempts e
      where e.student_id = a.student_id and e.test_id = a.test_id and e.counts and e.attempt_no < a.attempt_no)
    group by a.test_id having count(*) > 1
  ) x;
$$;

-- Class tests only. The first one is number 1, also when the student practised before it.
create or replace function public.admin_fair_play(p_test uuid, p_section text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'position', q.position,
        'prompt', q.prompt, 'correct', q.correct_option_id, 'options', q.options) order by q.position)
      from public.questions q where q.test_id = p_test), '[]'),
    'attempts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'student_id', s.id, 'name', s.name, 'section', s.section, 'roll_no', s.roll_no,
        'attempt_no', 1 + (select count(*) from public.attempts e
          where e.student_id = a.student_id and e.test_id = a.test_id and e.counts and e.attempt_no < a.attempt_no), 'status', a.status, 'end_reason', a.end_reason,
        'score', a.score, 'total', a.total,
        'seconds', round(extract(epoch from a.submitted_at - a.started_at)),
        'answers', coalesce((select jsonb_object_agg(an.question_id, an.selected_option_id)
          from public.answers an where an.attempt_id = a.id), '{}'),
        'leaves', coalesce((select jsonb_agg(jsonb_build_object('reason', l.reason, 'left_at', l.left_at,
            'away_ms', l.away_ms, 'is_back', l.is_back, 'counted', l.counted) order by l.left_at)
          from public.attempt_leaves l where l.attempt_id = a.id), '[]')
      ) order by s.section, s.roll_no, a.attempt_no)
      from public.attempts a join public.students s on s.id = a.student_id
      where a.test_id = p_test and a.counts and (p_section is null or s.section = p_section)), '[]'));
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
    from att where counts and not unfinished and status <> 'in_progress' order by student_id, test_id, score desc
  )
  select jsonb_build_object(
    'live', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'section', section, 'roll_no', roll_no,
        'chapter_number', chapter_number, 'title', title, 'counts', counts,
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
        select id, student_id, name, section, roll_no, chapter_number, title, score, total, status, end_reason, counts, unfinished, submitted_at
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

create or replace function public.admin_marks(p_section text, p_chapter uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'tests', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'number', t.number, 'title', t.title,
        'total', (select count(*) from public.questions q where q.test_id = t.id)) order by t.number)
      from public.tests t where t.chapter_id = p_chapter and (t.status = 'published'
        or exists (select 1 from public.attempts a where a.test_id = t.id))), '[]'),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'roll_no', s.roll_no,
        'active', s.active, 'scores', coalesce((
          select jsonb_object_agg(x.test_id, x.v) from (
            select a.test_id, jsonb_build_object('best', max(a.score) filter (where not a.unfinished),
              'unfinished', max(a.score) filter (where a.unfinished),
              'in_progress', bool_or(a.status = 'in_progress')) v
            from public.attempts a join public.tests t on t.id = a.test_id
            where a.student_id = s.id and t.chapter_id = p_chapter and a.counts group by a.test_id) x), '{}'))
        order by s.roll_no)
      from public.students s where s.section = p_section and (s.active
        or exists (select 1 from public.attempts a where a.student_id = s.id))), '[]'));
$$;

create or replace function public.admin_analysis(p_test uuid, p_section text) returns jsonb
language sql stable set search_path = ''
as $$
  with fin as (
    select a.id from public.attempts a join public.students s on s.id = a.student_id
    where a.test_id = p_test and a.status <> 'in_progress' and a.counts and not a.unfinished and (p_section is null or s.section = p_section)
  )
  select jsonb_build_object('attempts', (select count(*) from fin), 'questions', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.pct nulls last, x.position) from (
      select q.id, q.position, q.prompt, q.code, q.options, q.correct_option_id,
        count(an.*) filter (where an.is_correct) as right_count,
        round(100.0 * count(an.*) filter (where an.is_correct) / nullif((select count(*) from fin), 0)) as pct
      from public.questions q
      left join public.answers an on an.question_id = q.id and an.attempt_id in (select id from fin)
      where q.test_id = p_test group by q.id) x), '[]'));
$$;

-- The public functions get their rights from the default rules of the second migration.
do $$
declare f text;
begin
  foreach f in array array['private.open_now(public.test_access)', 'private.answers_visible(boolean, public.test_access)',
      'private.mistakes(uuid)', 'private.homework_of(uuid)', 'private.needs_chance(uuid)'] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
