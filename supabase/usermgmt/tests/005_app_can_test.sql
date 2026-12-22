-- Test of usermgmt/005 (run on a database that has the app's schema; everything is rolled back):
--   psql -v ON_ERROR_STOP=1 -f supabase/usermgmt/tests/005_app_can_test.sql
-- A person with an execution role: sees execution data; an automatic closure does not block him; a closure by the
-- admin does (tables and app_can); opening it again gives it back. Fails with an exception on any mismatch.
begin;
create temp table _t (k text primary key, v text) on commit drop;
grant all on _t to authenticated;
-- the person and the admin
insert into _t select 'user', r.user_id::text from ex_project_roles r join profiles p on p.id = r.user_id
  where r.active and not coalesce(p.is_admin, false) and exists (select 1 from ex_reports x where x.project_id = r.project_id) limit 1;
insert into _t select 'project', r.project_id::text from ex_project_roles r where r.user_id = (select v::uuid from _t where k = 'user') and r.active
  and exists (select 1 from ex_reports x where x.project_id = r.project_id) limit 1;
insert into _t select 'admin', id::text from profiles where is_admin and coalesce(account_status, 'active') = 'active' limit 1;
do $$ begin if (select count(*) from _t) < 3 then raise exception 'test data missing: a non-admin with an execution role on a project with reports, and an admin'; end if; end $$;

-- 1. an automatic closure (no updated_by) does not block
delete from rasta_user_module_access where user_id = (select v::uuid from _t where k = 'user') and module_key = 'execution';
select set_config('request.jwt.claims', '{}', true); -- no one signed in, as the new-account trigger writes it: not stamped
insert into rasta_user_module_access (user_id, module_key, has_access) values ((select v::uuid from _t where k = 'user'), 'execution', false);
select set_config('request.jwt.claims', json_build_object('sub', (select v from _t where k = 'user'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare p uuid := (select v::uuid from _t where k = 'project'); n int;
begin
  if not app_module_open('execution') then raise exception 'FAIL 1: an automatic closure blocked the module'; end if;
  if not app_can('execution', 'view', p) then raise exception 'FAIL 1: app_can view should be true'; end if;
  select count(*) into n from ex_reports where project_id = p;
  if n = 0 then raise exception 'FAIL 1: reports should be visible'; end if;
  insert into _t values ('seen', n::text);
end $$;
reset role;

-- 2. the admin closes it on purpose (stamped by the trigger)
select set_config('request.jwt.claims', json_build_object('sub', (select v from _t where k = 'admin'), 'role', 'authenticated')::text, true);
update rasta_user_module_access set has_access = false where user_id = (select v::uuid from _t where k = 'user') and module_key = 'execution';
do $$ begin
  if (select updated_by from rasta_user_module_access where user_id = (select v::uuid from _t where k = 'user') and module_key = 'execution') is null
  then raise exception 'FAIL 2: the closure was not stamped'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', (select v from _t where k = 'user'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare p uuid := (select v::uuid from _t where k = 'project'); n int;
begin
  if app_module_open('execution') then raise exception 'FAIL 2: module should be closed'; end if;
  if app_can('execution', 'view', p) then raise exception 'FAIL 2: app_can should be false'; end if;
  select count(*) into n from ex_reports where project_id = p;
  if n <> 0 then raise exception 'FAIL 2: % reports still visible', n; end if;
  -- other modules are untouched by this closure
  if not app_module_open('missions') and not exists (select 1 from rasta_user_module_access where user_id = auth.uid() and module_key = 'missions' and updated_by is not null)
  then raise exception 'FAIL 2: another module was affected'; end if;
end $$;
reset role;

-- 3. opened again
select set_config('request.jwt.claims', json_build_object('sub', (select v from _t where k = 'admin'), 'role', 'authenticated')::text, true);
delete from rasta_user_module_access where user_id = (select v::uuid from _t where k = 'user') and module_key = 'execution';
select set_config('request.jwt.claims', json_build_object('sub', (select v from _t where k = 'user'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare p uuid := (select v::uuid from _t where k = 'project'); n int;
begin
  select count(*) into n from ex_reports where project_id = p;
  if n::text <> (select v from _t where k = 'seen') then raise exception 'FAIL 3: % reports after opening, expected %', n, (select v from _t where k = 'seen'); end if;
  if app_can('execution', 'view', null) is null then raise exception 'FAIL 3: app_can returned null'; end if;
end $$;
reset role;
select 'usermgmt/005 tests passed' as result;
rollback;
