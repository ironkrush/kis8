-- Who can touch what:
--   anon (the public key)      nothing at all
--   authenticated, not admin   nothing
--   authenticated admin        read only, and never pin_hash
--   service_role (server key)  everything
-- All changes go through Next.js server code, which checks the user first.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated, service_role;

-- Supabase may grant access to new tables by itself, so take it all away first.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
-- PostgreSQL lets everyone run new functions unless this is revoked for all schemas.
alter default privileges revoke execute on functions from public;

grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant execute on functions to service_role;

do $$
declare t text;
begin
  foreach t in array array['admins', 'students', 'chapters', 'tests', 'questions',
                           'test_access', 'attempt_grants', 'attempts', 'answers']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "admins can read" on public.%I for select to authenticated using ((select private.is_admin()))', t);
    if t <> 'students' then
      execute format('grant select on public.%I to authenticated', t);
    end if;
  end loop;
end $$;

grant select (id, name, section, roll_no, failed_count, lock_level, locked_until,
              session_version, active, created_at)
  on public.students to authenticated;

-- Once anyone has attempted a test, its set of questions is fixed.
-- Wording and the correct answer can still be corrected.
create function private.protect_used_questions() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.test_id = old.test_id then
    return new;
  end if;
  if (tg_op <> 'INSERT' and exists (select 1 from public.attempts where test_id = old.test_id))
     or (tg_op <> 'DELETE' and exists (select 1 from public.attempts where test_id = new.test_id))
  then
    raise exception 'This test already has attempts, so questions cannot be added, moved or deleted.'
      using errcode = 'restrict_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function private.protect_used_questions() from public;

create trigger protect_used_questions
  before insert or update of test_id or delete on public.questions
  for each row execute function private.protect_used_questions();

-- The dashboard listens to this table for live updates.
alter publication supabase_realtime add table public.attempts;
