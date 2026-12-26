-- The order of the questions for one roll number.
-- Every test and section has its own mixed list. Each roll number starts further along that
-- list and goes round it, so in a test of 15 questions, no two students of a section whose
-- rolls are less than 15 apart have the same question under the same number.
-- The step is about a quarter of the test, so that a neighbour's screen shows a question
-- that is several places away, and not the next one.
-- A second attempt keeps the order, so the promise also holds when somebody tries again.
create function public.question_order(p_test uuid, p_section text, p_roll integer) returns jsonb
language sql stable set search_path = ''
as $$
  with list as (
    select id, count(*) over ()::integer as n,
      (row_number() over (order by md5(p_test::text || p_section || id::text), id) - 1)::integer as k
    from public.questions where test_id = p_test
  ), step as (
    select n, min(s) as size from (select distinct n from list) x,
      generate_series(ceil(n / 4.0)::integer, n) s where gcd(s, n) = 1 group by n
  )
  select jsonb_agg(id order by (((k - p_roll * size) % list.n) + list.n) % list.n)
  from list join step on step.n = list.n;
$$;

create or replace function public.start_attempt(p_student uuid, p_test uuid) returns jsonb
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
    public.question_order(p_test, s.section, s.roll_no),
    jsonb_object_agg(q.id, (
      select jsonb_agg(o.value ->> 'id' order by
        case when q.type in ('true_false', 'assertion_reason') then o.ordinality::float8 else random() end)
      from jsonb_array_elements(q.options) with ordinality o))
    from public.questions q where q.test_id = p_test
    returning id into new_id;
  return jsonb_build_object('attempt_id', new_id, 'other_test', false);
end $$;

-- One attempt with its answers. A student sees the correct answers as soon as their own
-- attempt is finished, and never before. p_reveal is for the admin.
create or replace function public.attempt_result(p_attempt uuid, p_student uuid default null, p_reveal boolean default false)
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
  join public.tests t on t.id = a.test_id
  join public.chapters c on c.id = t.chapter_id
  cross join lateral (
    select p_reveal or a.status <> 'in_progress' as show) r
  where a.id = p_attempt and (p_student is null or a.student_id = p_student);
$$;

comment on column public.test_access.answers_released is 'Not used since answers are shown right after submitting.';
