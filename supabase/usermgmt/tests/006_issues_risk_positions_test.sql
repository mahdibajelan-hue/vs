-- Test of usermgmt/006 (run on a database that has the app's schema; everything is rolled back):
--   psql -v ON_ERROR_STOP=1 -f supabase/usermgmt/tests/006_issues_risk_positions_test.sql
-- A person is put in a project team, moved between positions and removed. Their issues and risk roles must follow
-- the position; a role an admin set by hand must survive. Fails with an exception on any mismatch.
begin;
create temp table _t (k text primary key, v text) on commit drop;
grant all on _t to authenticated;
-- a master project with one issues project and one risk project (never the two protected real projects)
insert into _t select 'master', mp.id::text from master_projects mp
  where mp.id::text not like '53ea4e50%' and mp.id::text not like '07b39e09%'
    and exists (select 1 from um_module_projects(mp.id, 'issues')) and exists (select 1 from um_module_projects(mp.id, 'risk'))
  order by mp.created_at limit 1;
insert into _t select 'im', s::text from um_module_projects((select v::uuid from _t where k = 'master'), 'issues') s limit 1;
insert into _t select 'rm', s::text from um_module_projects((select v::uuid from _t where k = 'master'), 'risk') s limit 1;
-- a non-admin who has nothing in that project yet
insert into _t select 'user', p.id::text from profiles p
  where not coalesce(p.is_admin, false) and p.deleted_at is null
    and not exists (select 1 from master_project_team t where t.user_id = p.id and t.project_id = (select v::uuid from _t where k = 'master'))
    and not exists (select 1 from im_project_members m where m.user_id = p.id and m.project_id = (select v::uuid from _t where k = 'im'))
    and not exists (select 1 from rm_project_members m where m.user_id = p.id and m.project_id = (select v::uuid from _t where k = 'rm'))
  order by p.created_at limit 1;
do $$ begin if (select count(*) from _t) < 4 then raise exception 'test data missing: a master project with issues+risk projects and a free non-admin'; end if; end $$;

create or replace function pg_temp.roles() returns text language sql as $$
  select coalesce((select role || '/' || source from im_project_members where project_id = (select v::uuid from _t where k = 'im') and user_id = (select v::uuid from _t where k = 'user')), '-')
    || ' ' || coalesce((select role || '/' || source from rm_project_members where project_id = (select v::uuid from _t where k = 'rm') and user_id = (select v::uuid from _t where k = 'user')), '-');
$$;
create or replace function pg_temp.check(label text, expected text) returns void language plpgsql as $$
begin if pg_temp.roles() <> expected then raise exception 'FAIL %: roles are «%», expected «%»', label, pg_temp.roles(), expected; end if; end $$;

-- 1. joins the team as site supervisor: issues pursuer, no risk row (the template has none)
insert into master_project_team (project_id, user_id, person_name, position_key, position_title, side)
  select (select v::uuid from _t where k = 'master'), (select v::uuid from _t where k = 'user'), 'test', 'site_supervisor', 'ناظر کارگاهی', 'consultant';
select pg_temp.check('1', 'pursuer/team -');

-- 2. becomes project manager: manages both modules
update master_project_team set position_key = 'project_manager' where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user');
select pg_temp.check('2', 'admin/team project_manager/team');
select set_config('request.jwt.claims', json_build_object('sub', (select v from _t where k = 'user'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  if not im_can_manage((select v::uuid from _t where k = 'im')) then raise exception 'FAIL 2: should manage issues'; end if;
  if not rm_can_manage((select v::uuid from _t where k = 'rm')) then raise exception 'FAIL 2: should manage risk'; end if;
  -- app_can takes the master project id
  if not app_can('issues', 'manage', (select v::uuid from _t where k = 'master')) then raise exception 'FAIL 2: app_can issues manage'; end if;
  if not app_can('risk', 'configure', (select v::uuid from _t where k = 'master')) then raise exception 'FAIL 2: app_can risk configure'; end if;
end $$;
reset role;

-- 3. becomes executive: risk 'management' and still allowed to edit risks
update master_project_team set position_key = 'executive' where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user');
select pg_temp.check('3', 'admin/team management/team');
set local role authenticated;
do $$ begin
  if not rm_can_edit((select v::uuid from _t where k = 'rm')) then raise exception 'FAIL 3: management should edit risks'; end if;
  if rm_can_manage((select v::uuid from _t where k = 'rm')) then raise exception 'FAIL 3: management is not a risk manager'; end if;
end $$;
reset role;

-- 4. the effective role follows the position even if the module row is missing (e.g. mapping made later)
delete from im_project_members where project_id = (select v::uuid from _t where k = 'im') and user_id = (select v::uuid from _t where k = 'user');
set local role authenticated;
do $$ begin
  if im_project_role((select v::uuid from _t where k = 'im')) is distinct from 'admin' then
    raise exception 'FAIL 4: position role not used, got %', im_project_role((select v::uuid from _t where k = 'im')); end if;
end $$;
reset role;

-- 5. a role set by hand survives position changes
insert into im_project_members (project_id, user_id, role, source)
  values ((select v::uuid from _t where k = 'im'), (select v::uuid from _t where k = 'user'), 'approver', 'manual');
update master_project_team set position_key = 'site_supervisor' where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user');
select pg_temp.check('5', 'approver/manual -');

-- 6. leaves the team: team rows go, the hand-set role stays
update master_project_team set position_key = 'project_manager' where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user');
select pg_temp.check('6a', 'approver/manual project_manager/team');
delete from master_project_team where project_id = (select v::uuid from _t where k = 'master') and user_id = (select v::uuid from _t where k = 'user');
select pg_temp.check('6b', 'approver/manual -');

select 'usermgmt/006 tests passed' as result;
rollback;
