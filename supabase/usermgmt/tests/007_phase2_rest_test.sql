-- Test of usermgmt/007 (everything is rolled back):
--   psql -v ON_ERROR_STOP=1 -f supabase/usermgmt/tests/007_phase2_rest_test.sql
-- Execution, materials and land acquisition roles follow the team position; a hand-given role survives; a
-- project manager from the team configures execution for the project but not the global material settings.
begin;
create temp table _t (k text primary key, v text) on commit drop;
grant all on _t to authenticated;
insert into _t select 'master', mp.id::text from master_projects mp where not um_protected_project(mp.id) order by mp.created_at limit 1;
insert into _t select 'user', p.id::text from profiles p
  where not coalesce(p.is_admin, false) and p.deleted_at is null
    and not exists (select 1 from master_project_team t where t.user_id = p.id)
    and not exists (select 1 from ex_project_roles x where x.user_id = p.id)
    and not exists (select 1 from mtl_project_roles x where x.user_id = p.id)
    and not exists (select 1 from la_roles x where x.user_id = p.id)
    and not rasta_has_permission(p.id, 'material', 'configure')
  order by p.created_at limit 1;
do $$ begin if (select count(*) from _t) < 2 then raise exception 'test data missing: a project and a non-admin with no roles'; end if; end $$;

create or replace function pg_temp.roles() returns text language sql as $$
  select coalesce((select string_agg(role || '/' || source, ',' order by role) from ex_project_roles where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user')), '-')
    || ' ' || coalesce((select string_agg(role || '/' || source, ',' order by role) from mtl_project_roles where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user')), '-')
    || ' ' || coalesce((select role || '/' || source from la_roles where master_project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user')), '-');
$$;
create or replace function pg_temp.check(label text, expected text) returns void language plpgsql as $$
begin if pg_temp.roles() <> expected then raise exception 'FAIL %: roles are «%», expected «%»', label, pg_temp.roles(), expected; end if; end $$;

-- 1. project manager
insert into master_project_team (project_id, user_id, person_name, position_key, position_title, side)
  values ((select v::uuid from _t where k = 'master'), (select v::uuid from _t where k = 'user'), 'test', 'project_manager', 'مدیر پروژه', 'employer');
select pg_temp.check('1', 'manager/team manager/team project_manager/team');
select set_config('request.jwt.claims', json_build_object('sub', (select v from _t where k = 'user'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  if not ex_can_configure((select v::uuid from _t where k = 'master')) then raise exception 'FAIL 1: should configure execution'; end if;
  if not app_can('execution', 'edit', (select v::uuid from _t where k = 'master')) then raise exception 'FAIL 1: app_can execution'; end if;
  if mtl_can_configure() then raise exception 'FAIL 1: a team manager must not configure global material settings'; end if;
  if not la_can_manage_payments((select v::uuid from _t where k = 'master')) then raise exception 'FAIL 1: landacq payments'; end if;
end $$;
reset role;

-- 2. site supervisor
update master_project_team set position_key = 'site_supervisor' where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user');
select pg_temp.check('2', 'supervision/team inspector/team -');

-- 3. a hand-given land role survives
insert into la_roles (master_project_id, user_id, role, source) values ((select v::uuid from _t where k = 'master'), (select v::uuid from _t where k = 'user'), 'employer_legal', 'manual');
update master_project_team set position_key = 'executive' where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user');
select pg_temp.check('3', 'approver/team - employer_legal/manual');

-- 4. leaves the team
delete from master_project_team where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user');
select pg_temp.check('4', '- - employer_legal/manual');

select 'usermgmt/007 tests passed' as result;
rollback;
