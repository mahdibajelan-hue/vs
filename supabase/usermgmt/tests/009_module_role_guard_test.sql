-- Test of usermgmt/009 (everything is rolled back):
--   psql -v ON_ERROR_STOP=1 -f supabase/usermgmt/tests/009_module_role_guard_test.sql
-- A role that came from a position cannot be deleted on a module page; changing it there makes it a hand-given role;
-- the position sync itself still adds and removes such rows.
begin;
create temp table _g (k text, v text) on commit drop;
insert into _g select 'p', project_id::text from rm_project_members where source = 'team' and role = 'team_member' limit 1;
insert into _g select 'u', user_id::text from rm_project_members where source = 'team' and role = 'team_member' and project_id = (select v::uuid from _g where k = 'p') limit 1;
insert into _g select 'p2', project_id::text from ex_project_roles where source = 'team' limit 1;
insert into _g select 'u2', user_id::text from ex_project_roles where source = 'team' and project_id = (select v::uuid from _g where k = 'p2') limit 1;
do $$ begin if (select count(*) from _g) < 4 then raise exception 'test data missing: team rows in risk and execution'; end if; end $$;
select set_config('request.jwt.claims', json_build_object('sub', (select id from profiles where is_admin limit 1), 'role', 'authenticated')::text, true);
do $$
declare ok boolean := false; s text;
begin
  begin
    delete from rm_project_members where project_id = (select v::uuid from _g where k = 'p') and user_id = (select v::uuid from _g where k = 'u');
  exception when others then ok := sqlerrm = 'team_role_from_position'; end;
  if not ok then raise exception 'FAIL 1: deleting a team row by hand was not refused'; end if;
  update rm_project_members set role = 'risk_owner' where project_id = (select v::uuid from _g where k = 'p') and user_id = (select v::uuid from _g where k = 'u');
  select source into s from rm_project_members where project_id = (select v::uuid from _g where k = 'p') and user_id = (select v::uuid from _g where k = 'u');
  if s <> 'manual' then raise exception 'FAIL 2: a hand-changed role should be manual, is %', s; end if;
  update ex_project_roles set active = false where project_id = (select v::uuid from _g where k = 'p2') and user_id = (select v::uuid from _g where k = 'u2') and source = 'team';
  if exists (select 1 from ex_project_roles where project_id = (select v::uuid from _g where k = 'p2') and user_id = (select v::uuid from _g where k = 'u2') and not active and source = 'team')
  then raise exception 'FAIL 3: a switched-off team role should be manual'; end if;
  perform um_apply_module_role((select v::uuid from _g where k = 'u2'), (select v::uuid from _g where k = 'p2'), 'materials', null);
end $$;
select 'usermgmt/009 tests passed' as result;
rollback;
