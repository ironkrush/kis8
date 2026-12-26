-- KIS8 tables. Access rules are in the next migration.

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  section text not null check (section in ('A', 'B', 'C')),
  roll_no integer not null check (roll_no between 1 and 999),
  pin_hash text not null check (pin_hash like '$2%'), -- bcrypt only, never a plain PIN
  failed_count integer not null default 0 check (failed_count >= 0),
  lock_level integer not null default 0 check (lock_level >= 0),
  locked_until timestamptz,
  session_version integer not null default 1,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (section, roll_no)
);

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  number integer not null unique check (number between 1 and 99),
  title text not null check (length(trim(title)) > 0)
);

create table public.tests (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete restrict,
  number integer not null check (number between 1 and 10),
  title text not null check (length(trim(title)) > 0),
  level text not null check (level in ('easy', 'medium', 'hard', 'mixed')),
  duration_minutes integer not null default 15 check (duration_minutes between 1 and 60),
  status text not null default 'draft' check (status in ('draft', 'published')),
  unique (chapter_id, number)
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests (id) on delete cascade,
  position integer not null check (position >= 1),
  type text not null
    check (type in ('mcq', 'true_false', 'assertion_reason', 'fill_choice', 'code_output')),
  prompt text not null check (length(trim(prompt)) > 0),
  code text,
  options jsonb not null, -- [{"id": "a", "text": "..."}]
  correct_option_id text not null,
  explanation text not null default '',
  source_page integer check (source_page > 0),
  unique (test_id, position),
  constraint options_count check (
    case when jsonb_typeof(options) = 'array'
      then jsonb_array_length(options) = case when type = 'true_false' then 2 else 4 end
      else false
    end
  ),
  constraint correct_option_exists check (
    options @> jsonb_build_array(jsonb_build_object('id', correct_option_id))
  )
);

create table public.test_access (
  test_id uuid not null references public.tests (id) on delete cascade,
  section text not null check (section in ('A', 'B', 'C')),
  is_open boolean not null default false,
  answers_released boolean not null default false,
  attempts_allowed integer not null default 1 check (attempts_allowed between 1 and 20),
  primary key (test_id, section)
);

create table public.attempt_grants (
  student_id uuid not null references public.students (id) on delete cascade,
  test_id uuid not null references public.tests (id) on delete cascade,
  extra_attempts integer not null default 0 check (extra_attempts between 0 and 20),
  primary key (student_id, test_id)
);

-- Marks are permanent: students and tests with attempts cannot be deleted.
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete restrict,
  test_id uuid not null references public.tests (id) on delete restrict,
  attempt_no integer not null check (attempt_no >= 1),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'submitted', 'auto_submitted')),
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  submitted_at timestamptz,
  score integer,
  total integer,
  question_order jsonb not null, -- ["question id", ...]
  option_order jsonb not null,   -- {"question id": ["option id", ...]}
  unique (student_id, test_id, attempt_no),
  check (deadline_at > started_at),
  check (score between 0 and total),
  constraint finished_has_result check (
    status = 'in_progress'
    or (submitted_at is not null and score is not null and total is not null)
  )
);

create unique index one_attempt_in_progress
  on public.attempts (student_id) where status = 'in_progress';
create index attempts_test on public.attempts (test_id);
create index attempts_open_deadline
  on public.attempts (deadline_at) where status = 'in_progress';

create table public.answers (
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete restrict,
  selected_option_id text not null,
  is_correct boolean, -- stays empty until the attempt is graded
  updated_at timestamptz not null default now(),
  primary key (attempt_id, question_id)
);
create index answers_question on public.answers (question_id);
