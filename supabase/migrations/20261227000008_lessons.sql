-- Interactive lessons for each chapter, and how far each student has got in them.
-- The pages are kept here and not in the code, because the code is public.

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,60}$'),
  title text not null check (length(trim(title)) > 0),
  position integer not null default 1,
  html text not null check (length(html) > 0),
  updated_at timestamptz not null default now()
);
create index lessons_chapter on public.lessons (chapter_id);

-- Every section sees a lesson unless a row here hides it.
create table public.lesson_access (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  section text not null check (section in ('A', 'B', 'C')),
  visible boolean not null,
  primary key (lesson_id, section)
);

create table public.lesson_progress (
  student_id uuid not null references public.students (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  spot text check (length(spot) <= 20),            -- where the student stopped
  label text check (length(label) <= 200),         -- the same place in words
  seen jsonb not null default '[]',                -- every step opened so far
  total integer not null default 0 check (total between 0 and 500),
  state jsonb not null default '{}',               -- the lesson's own notes, such as stars
  started_at timestamptz not null default now(),
  opened_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (student_id, lesson_id)
);
create index lesson_progress_lesson on public.lesson_progress (lesson_id);

do $$
declare t text;
begin
  foreach t in array array['lessons', 'lesson_access', 'lesson_progress'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "admins can read" on public.%I for select to authenticated using ((select private.is_admin()))', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Lessons are shut while the student has a test running, on every device.
create function private.in_test(p_student uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from public.attempts
    where student_id = p_student and status = 'in_progress' and deadline_at > clock_timestamp());
$$;

create function private.can_see_lesson(p_student uuid, p_lesson uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.lessons l
    join public.students s on s.id = p_student and s.active
    left join public.lesson_access a on a.lesson_id = l.id and a.section = s.section
    where l.id = p_lesson and coalesce(a.visible, true));
$$;

create function public.student_lessons(p_student uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'locked', private.in_test(p_student),
    'lessons', coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id, 'title', l.title, 'chapter_number', c.number, 'chapter_title', c.title,
      'seen', coalesce(jsonb_array_length(p.seen), 0), 'total', coalesce(p.total, 0),
      'label', p.label, 'done', p.finished_at is not null, 'opened_at', p.opened_at
    ) order by c.number, l.position, l.title), '[]'))
  from public.lessons l
  join public.chapters c on c.id = l.chapter_id
  left join public.lesson_progress p on p.lesson_id = l.id and p.student_id = p_student
  where private.can_see_lesson(p_student, l.id);
$$;

create function public.open_lesson(p_student uuid, p_lesson uuid) returns jsonb
language plpgsql set search_path = ''
as $$
declare v jsonb;
begin
  if not private.can_see_lesson(p_student, p_lesson) then
    return jsonb_build_object('result', 'not_found');
  end if;
  if private.in_test(p_student) then
    return jsonb_build_object('result', 'locked');
  end if;
  insert into public.lesson_progress (student_id, lesson_id) values (p_student, p_lesson)
    on conflict (student_id, lesson_id) do update set opened_at = now();
  select jsonb_build_object('result', 'ok', 'html', l.html, 'spot', p.spot, 'seen', p.seen, 'state', p.state)
    into v
    from public.lessons l
    join public.lesson_progress p on p.lesson_id = l.id and p.student_id = p_student
    where l.id = p_lesson;
  return v;
end $$;

-- Also answers whether the lesson may stay open. Without p_spot it only checks.
create function public.save_lesson(
  p_student uuid, p_lesson uuid, p_spot text default null, p_label text default null,
  p_seen jsonb default '[]', p_total integer default 0, p_state jsonb default '{}'
) returns text
language plpgsql set search_path = ''
as $$
begin
  if not private.can_see_lesson(p_student, p_lesson) then return 'not_found'; end if;
  if private.in_test(p_student) then return 'locked'; end if;
  if p_spot is null then return 'ok'; end if;
  -- Two devices may be open together, so steps are only ever added.
  update public.lesson_progress p set
    spot = p_spot, label = p_label, state = p_state, opened_at = now(),
    total = p_total,
    seen = m.seen,
    finished_at = coalesce(p.finished_at, case when p_total > 0 and jsonb_array_length(m.seen) >= p_total then now() end)
  from (
    select coalesce(jsonb_agg(distinct x), '[]') as seen
    from public.lesson_progress q, jsonb_array_elements_text(q.seen || p_seen) x
    where q.student_id = p_student and q.lesson_id = p_lesson
  ) m
  where p.student_id = p_student and p.lesson_id = p_lesson;
  if not found then return 'not_open'; end if;
  return 'ok';
end $$;

-- Every lesson with who may see it, and one section's progress in all of them.
create function public.admin_lessons(p_section text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'lessons', coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'title', l.title, 'chapter_number', c.number, 'chapter_title', c.title,
        'visible', (select jsonb_object_agg(s, coalesce(a.visible, true))
          from unnest(array['A', 'B', 'C']) s
          left join public.lesson_access a on a.lesson_id = l.id and a.section = s)
      ) order by c.number, l.position, l.title)
      from public.lessons l join public.chapters c on c.id = l.chapter_id), '[]'),
    'students', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'roll_no', s.roll_no,
        'progress', coalesce((select jsonb_object_agg(p.lesson_id, jsonb_build_object(
            'seen', jsonb_array_length(p.seen), 'total', p.total, 'label', p.label,
            'done', p.finished_at is not null, 'opened_at', p.opened_at))
          from public.lesson_progress p where p.student_id = s.id), '{}')
      ) order by s.roll_no)
      from public.students s where s.active and s.section = p_section), '[]'));
$$;

-- The public functions get their rights from the default rules of the second migration.
revoke all on function private.in_test(uuid), private.can_see_lesson(uuid, uuid) from public;
grant execute on function private.in_test(uuid), private.can_see_lesson(uuid, uuid) to service_role;
