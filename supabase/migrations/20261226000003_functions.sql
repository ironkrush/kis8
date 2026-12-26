-- Every function here is for the server key only. Browser roles cannot run them
-- (see the default privileges in the security migration). The server checks who
-- the student or admin is before calling.
-- clock_timestamp() is used for deadlines because now() stands still while waiting for a lock.

-- ---------------------------------------------------------------- login

-- Counts the try BEFORE the PIN is compared, under a row lock. Requests sent in
-- parallel therefore share the same 5 tries. login_succeeded gives them back.
create function public.begin_login(p_section text, p_roll_no integer)
returns table (student_id uuid, pin_hash text, session_version integer, locked_until timestamptz)
language plpgsql set search_path = ''
as $$
declare s public.students;
begin
  select * into s from public.students st
    where st.section = p_section and st.roll_no = p_roll_no and st.active for update;
  if not found then return; end if;

  if s.locked_until > clock_timestamp() then
    return query select s.id, null::text, s.session_version, s.locked_until;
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
  return query select s.id, s.pin_hash, s.session_version, null::timestamptz;
end $$;

create function public.login_succeeded(p_student uuid) returns void
language sql set search_path = ''
as $$
  update public.students set failed_count = 0, lock_level = 0, locked_until = null where id = p_student;
$$;

-- p_rows: [{"id": "...", "pin_hash": "..."}]. Also ends the students' sessions and unlocks them.
create function public.set_pins(p_rows jsonb) returns integer
language plpgsql set search_path = ''
as $$
declare n integer;
begin
  update public.students s
    set pin_hash = r.pin_hash, session_version = s.session_version + 1,
        failed_count = 0, lock_level = 0, locked_until = null
    from jsonb_to_recordset(p_rows) as r (id uuid, pin_hash text)
    where s.id = r.id;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------- grading

-- Safe to run twice: a finished attempt is returned as it is.
create function public.grade_attempt(p_attempt uuid, p_status text) returns void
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
    total = (select count(*) from public.questions where test_id = a.test_id)
    where id = a.id;
end $$;

-- Finishes attempts whose time and 5 second grace are over. No argument means everyone.
create function public.finalise_expired(p_student uuid default null) returns integer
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
  return n;
end $$;

-- ---------------------------------------------------------------- taking a test

-- Returns {"attempt_id"} or {"error"}.
create function public.start_attempt(p_student uuid, p_test uuid) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  s public.students; t public.tests; acc public.test_access; a public.attempts;
  used integer; extra integer; new_id uuid; started timestamptz;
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
  if not found or not acc.is_open then return '{"error": "not_open"}'; end if;
  if acc.answers_released then return '{"error": "answers_released"}'; end if;

  select count(*) into used from public.attempts where student_id = p_student and test_id = p_test;
  select coalesce(sum(extra_attempts), 0) into extra from public.attempt_grants
    where student_id = p_student and test_id = p_test;
  if used >= acc.attempts_allowed + extra then return '{"error": "no_attempts_left"}'; end if;
  if not exists (select 1 from public.questions where test_id = p_test) then
    return '{"error": "not_open"}';
  end if;

  started := clock_timestamp();
  insert into public.attempts
    (student_id, test_id, attempt_no, started_at, deadline_at, question_order, option_order)
  select p_student, p_test, used + 1, started, started + make_interval(mins => t.duration_minutes),
    jsonb_agg(q.id order by random()),
    jsonb_object_agg(q.id, (
      select jsonb_agg(o.value ->> 'id' order by
        case when q.type in ('true_false', 'assertion_reason') then o.ordinality::float8 else random() end)
      from jsonb_array_elements(q.options) with ordinality o))
    from public.questions q where q.test_id = p_test
    returning id into new_id;
  return jsonb_build_object('attempt_id', new_id, 'other_test', false);
end $$;

-- What the student's browser gets during a test. Never add the correct option or
-- the explanation here.
create function public.attempt_view(p_student uuid, p_attempt uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'status', a.status,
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

-- p_answers: [{"question_id": "...", "option_id": "..."}]
-- Returns {"result": "saved" | "late" | "finished" | "not_found" | "invalid", "remaining_ms"}
create function public.save_answers(p_student uuid, p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare a public.attempts; result text := 'saved';
begin
  select * into a from public.attempts where id = p_attempt and student_id = p_student for update;
  if not found then return '{"result": "not_found"}'; end if;
  if a.status <> 'in_progress' then return '{"result": "finished"}'; end if;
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

-- Saves any last answers, then grades, in one transaction. Running it twice gives one result.
create function public.submit_attempt(p_student uuid, p_attempt uuid, p_answers jsonb, p_auto boolean)
returns text
language plpgsql set search_path = ''
as $$
declare saved text; late boolean;
begin
  saved := public.save_answers(p_student, p_attempt, p_answers) ->> 'result';
  if saved in ('not_found', 'invalid') then return saved; end if;
  select clock_timestamp() > deadline_at + interval '5 seconds' into late from public.attempts where id = p_attempt;
  perform public.grade_attempt(p_attempt, case when p_auto or late then 'auto_submitted' else 'submitted' end);
  return 'done';
end $$;

create function public.student_home(p_student uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(ch order by ch ->> 'n'), '[]') from (
    select jsonb_build_object('n', lpad(c.number::text, 3, '0'), 'number', c.number, 'title', c.title,
      'tests', jsonb_agg(jsonb_build_object(
        'id', t.id, 'number', t.number, 'title', t.title, 'level', t.level,
        'duration_minutes', t.duration_minutes,
        'question_count', (select count(*) from public.questions q where q.test_id = t.id),
        'is_open', coalesce(ta.is_open and t.status = 'published', false),
        'answers_released', coalesce(ta.answers_released, false),
        'attempts_left', greatest(0, coalesce(ta.attempts_allowed, 1) + coalesce(g.extra_attempts, 0)
          - (select count(*) from public.attempts x where x.test_id = t.id and x.student_id = s.id)),
        'attempts', coalesce((
          select jsonb_agg(jsonb_build_object('id', x.id, 'status', x.status, 'score', x.score, 'total', x.total)
            order by x.attempt_no)
          from public.attempts x where x.test_id = t.id and x.student_id = s.id), '[]')
      ) order by t.number)) as ch
    from public.students s
    cross join public.tests t
    join public.chapters c on c.id = t.chapter_id
    left join public.test_access ta on ta.test_id = t.id and ta.section = s.section
    left join public.attempt_grants g on g.test_id = t.id and g.student_id = s.id
    where s.id = p_student and (t.status = 'published'
      or exists (select 1 from public.attempts x where x.test_id = t.id and x.student_id = s.id))
    group by c.id
  ) x;
$$;

-- One attempt with its answers. p_reveal is for the admin. For a student, correct
-- answers are included only after release, and never for an unfinished attempt.
create function public.attempt_result(p_attempt uuid, p_student uuid default null, p_reveal boolean default false)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'status', a.status, 'score', a.score, 'total', a.total, 'attempt_no', a.attempt_no,
    'started_at', a.started_at, 'submitted_at', a.submitted_at,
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
  join public.chapters c on c.id = t.chapter_id
  left join public.test_access ta on ta.test_id = t.id and ta.section = s.section
  cross join lateral (
    select p_reveal or (a.status <> 'in_progress' and coalesce(ta.answers_released, false)) as show) r
  where a.id = p_attempt and (p_student is null or a.student_id = p_student);
$$;

-- ---------------------------------------------------------------- admin

create function public.change_correct_option(p_question uuid, p_option text) returns integer
language plpgsql set search_path = ''
as $$
declare t uuid; n integer;
begin
  update public.questions set correct_option_id = p_option where id = p_question returning test_id into t;
  if t is null then raise exception 'Question not found'; end if;
  perform 1 from public.attempts where test_id = t order by id for update;

  update public.answers an set is_correct = (an.selected_option_id = p_option)
    from public.attempts a
    where an.question_id = p_question and a.id = an.attempt_id and a.status <> 'in_progress';
  update public.attempts a
    set score = (select count(*) from public.answers an where an.attempt_id = a.id and an.is_correct)
    where a.test_id = t and a.status <> 'in_progress';
  get diagnostics n = row_count;
  return n;
end $$;

-- Takes a file already checked by the server. Everything is imported, or nothing.
create function public.import_tests(p_file jsonb) returns integer
language plpgsql set search_path = ''
as $$
declare ch uuid; t jsonb; tid uuid; old public.tests; n integer := 0;
begin
  insert into public.chapters (number, title)
    values ((p_file #>> '{chapter,number}')::integer, p_file #>> '{chapter,title}')
    on conflict (number) do update set title = excluded.title returning id into ch;

  for t in select value from jsonb_array_elements(p_file -> 'tests') loop
    select * into old from public.tests where chapter_id = ch and number = (t ->> 'number')::integer for update;
    if found then
      if old.status = 'published' then
        raise exception 'Test % is already published. Move it back to draft before importing it again.', old.number;
      end if;
      update public.tests set title = t ->> 'title', level = t ->> 'level',
        duration_minutes = (t ->> 'duration_minutes')::integer where id = old.id;
      delete from public.questions where test_id = old.id; -- refused if the test has attempts
      tid := old.id;
    else
      insert into public.tests (chapter_id, number, title, level, duration_minutes)
        values (ch, (t ->> 'number')::integer, t ->> 'title', t ->> 'level', (t ->> 'duration_minutes')::integer)
        returning id into tid;
    end if;
    insert into public.questions
        (test_id, position, type, prompt, code, options, correct_option_id, explanation, source_page)
      select tid, q.position, q.type, q.prompt, q.code, q.options, q.correct_option_id, q.explanation, q.source_page
      from jsonb_to_recordset(t -> 'questions') as q (position integer, type text, prompt text, code text,
        options jsonb, correct_option_id text, explanation text, source_page integer);
    insert into public.test_access (test_id, section)
      select tid, s from unnest(array['A', 'B', 'C']) s on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.grant_attempt(p_student uuid, p_test uuid) returns void
language sql set search_path = ''
as $$
  insert into public.attempt_grants (student_id, test_id, extra_attempts) values (p_student, p_test, 1)
  on conflict (student_id, test_id) do update set extra_attempts = public.attempt_grants.extra_attempts + 1;
$$;

-- Averages use each student's best score per test, as a percentage.
create function public.admin_dashboard(p_section text, p_chapter uuid, p_test uuid) returns jsonb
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
        'remaining_ms', greatest(0, floor(extract(epoch from deadline_at - clock_timestamp()) * 1000))
      ) order by section, roll_no) from att where status = 'in_progress'), '[]'),
    'recent', coalesce((select jsonb_agg(to_jsonb(r) order by r.submitted_at desc) from (
        select id, student_id, name, section, roll_no, chapter_number, title, score, total, status, submitted_at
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

create function public.admin_marks(p_section text, p_chapter uuid) returns jsonb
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
            select a.test_id, jsonb_build_object('best', max(a.score),
              'in_progress', bool_or(a.status = 'in_progress')) v
            from public.attempts a join public.tests t on t.id = a.test_id
            where a.student_id = s.id and t.chapter_id = p_chapter group by a.test_id) x), '{}'))
        order by s.roll_no)
      from public.students s where s.section = p_section and (s.active
        or exists (select 1 from public.attempts a where a.student_id = s.id))), '[]'));
$$;

-- Unanswered counts as wrong.
create function public.admin_analysis(p_test uuid, p_section text) returns jsonb
language sql stable set search_path = ''
as $$
  with fin as (
    select a.id from public.attempts a join public.students s on s.id = a.student_id
    where a.test_id = p_test and a.status <> 'in_progress' and (p_section is null or s.section = p_section)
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
