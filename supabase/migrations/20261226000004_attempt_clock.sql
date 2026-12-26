create function public.attempt_clock(p_student uuid, p_attempt uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('status', status,
    'remaining_ms', greatest(0, floor(extract(epoch from deadline_at - clock_timestamp()) * 1000)))
  from public.attempts where id = p_attempt and student_id = p_student;
$$;
