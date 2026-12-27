-- The teacher logs in with the 6-digit code of an authenticator app.

create table public.teacher_app (
  user_id uuid primary key references public.admins (user_id) on delete cascade,
  secret_cipher text not null check (secret_cipher like 'v1.%'), -- sealed: only the server can open it
  last_step bigint not null default 0,                           -- a code works once
  added_at timestamptz not null default now()
);

-- Wrong codes. A computer that has logged in before has its own row; all others share the row 'new'.
-- So nobody can lock the teacher out of their own computer by typing wrong codes somewhere else.
create table public.teacher_tries (
  device text primary key check (length(device) <= 60),
  wrong integer not null default 0,
  level integer not null default 0,
  locked_until timestamptz,
  tried_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['teacher_app', 'teacher_tries'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Counts the try BEFORE the code is compared, so tries sent in parallel share the same 5.
-- Returns 0, or the seconds to wait: 15 minutes, then 30, 60, 120, 240.
create function public.teacher_try(p_device text) returns integer
language plpgsql set search_path = ''
as $$
declare r public.teacher_tries;
begin
  insert into public.teacher_tries (device) values (p_device) on conflict do nothing;
  select * into r from public.teacher_tries where device = p_device for update;
  if r.locked_until > clock_timestamp() then
    return ceil(extract(epoch from r.locked_until - clock_timestamp()))::integer;
  end if;
  r.wrong := case when r.wrong >= 5 then 1 else r.wrong + 1 end;
  r.locked_until := null;
  if r.wrong = 5 then
    r.locked_until := clock_timestamp() + make_interval(mins => 15 * (2 ^ least(r.level, 4))::integer);
    r.level := r.level + 1;
  end if;
  update public.teacher_tries
    set wrong = r.wrong, level = r.level, locked_until = r.locked_until, tried_at = clock_timestamp()
    where device = p_device;
  return 0;
end $$;
