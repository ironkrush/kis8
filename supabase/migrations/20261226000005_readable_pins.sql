-- PINs the teacher can see again. They are encrypted by the server (AES-256-GCM) before they
-- get here, and the key is only in the server's settings, so a copy of the database shows no PINs.
-- Logging in still uses pin_hash.
create table public.student_pins (
  student_id uuid primary key references public.students (id) on delete cascade,
  pin_cipher text not null check (pin_cipher like 'v1.%'),
  updated_at timestamptz not null default now()
);
alter table public.student_pins enable row level security;
create policy "admins can read" on public.student_pins
  for select to authenticated using ((select private.is_admin()));
revoke all on public.student_pins from public, anon, authenticated;
grant all on public.student_pins to service_role;
-- The teacher's browser may hear THAT a PIN changed, never what it is, not even encrypted.
grant select (student_id, updated_at) on public.student_pins to authenticated;
alter publication supabase_realtime add table public.student_pins;

-- p_rows: [{"id", "section", "roll_no", "name", "pin_hash", "pin_cipher"}]. All students are added, or none.
create function public.add_students(p_rows jsonb) returns integer
language plpgsql set search_path = ''
as $$
declare n integer;
begin
  insert into public.students (id, section, roll_no, name, pin_hash)
    select r.id, r.section, r.roll_no, r.name, r.pin_hash
    from jsonb_to_recordset(p_rows) as r (id uuid, section text, roll_no integer, name text, pin_hash text);
  get diagnostics n = row_count;
  insert into public.student_pins (student_id, pin_cipher)
    select r.id, r.pin_cipher from jsonb_to_recordset(p_rows) as r (id uuid, pin_cipher text);
  return n;
end $$;

-- p_rows: [{"id", "pin_hash", "pin_cipher"}]. The hash and the readable copy change together.
-- Also ends the students' sessions and unlocks them.
create or replace function public.set_pins(p_rows jsonb) returns integer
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
  -- Without a readable copy, remove the old one so a PIN that no longer works is never shown.
  delete from public.student_pins p
    using jsonb_to_recordset(p_rows) as r (id uuid, pin_cipher text)
    where p.student_id = r.id and r.pin_cipher is null;
  insert into public.student_pins (student_id, pin_cipher)
    select r.id, r.pin_cipher
    from jsonb_to_recordset(p_rows) as r (id uuid, pin_cipher text)
    join public.students s on s.id = r.id
    where r.pin_cipher is not null
    on conflict (student_id) do update set pin_cipher = excluded.pin_cipher, updated_at = clock_timestamp();
  return n;
end $$;
