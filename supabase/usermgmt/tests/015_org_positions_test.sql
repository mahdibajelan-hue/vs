-- Test of usermgmt/015 (everything is rolled back):
--   psql -v ON_ERROR_STOP=1 -f supabase/usermgmt/tests/015_org_positions_test.sql
begin;
do $$
declare u uuid := gen_random_uuid(); adm uuid := (select id from profiles where is_admin and account_status = 'active' limit 1);
  pg uuid; pr uuid; pr2 uuid; outside uuid; oid uuid; j jsonb; n int; me text := json_build_object('sub', u, 'role', 'authenticated')::text; boss text := json_build_object('sub', adm, 'role', 'authenticated')::text;
begin
  select program_id into pg from master_projects where program_id is not null and not um_protected_project(id) group by 1 having count(*) > 1 limit 1;
  select id into pr from master_projects where program_id = pg and not um_protected_project(id) order by id limit 1;
  insert into auth.users (id, email, aud, role) values (u, 'org-test-' || u || '@example.invalid', 'authenticated', 'authenticated');
  insert into profiles (id, email, full_name) values (u, 'org-test-' || u || '@example.invalid', 'آزمون سمت طرح') on conflict (id) do update set full_name = excluded.full_name;
  update profiles set is_admin = false, account_status = 'active' where id = u;
  perform set_config('request.jwt.claims', boss, true);
  perform um_set_position_access(true);
  update um_position_access set level = 'approve' where position_key = 'admin_affairs' and module_key in ('missions', 'supervision');
  update um_position_access set level = 'none' where position_key = 'admin_affairs' and module_key in ('execution', 'landacq', 'material', 'risk');

  -- the side's general role opens nothing the table does not give, and allows nothing
  perform um_set_position(u, pr, 'admin_affairs', true);
  if not exists (select 1 from rasta_user_roles ur join um_side_roles s using (role_id) where ur.user_id = u) then raise exception 'FAIL 1: the case is not set up'; end if;
  if um_module_open_for(u, 'landacq') or um_module_open_for(u, 'execution') or rasta_has_permission(u, 'landacq', 'approve') then raise exception 'FAIL 2: the side role still leaks'; end if;
  perform set_config('request.jwt.claims', me, true);
  if la_can_manage_payments(pr) then raise exception 'FAIL 3: payments'; end if;
  if ofc_role() is not null or ms_is_admin_affairs() then raise exception 'FAIL 4: a place in one project is not the organizational position'; end if;
  perform set_config('request.jwt.claims', boss, true);
  perform um_remove_position(u, pr);

  -- an action allowed by hand opens its module
  if um_module_open_for(u, 'missions') then raise exception 'FAIL 5: nothing should be open'; end if;
  perform um_set_module_level(u, 'missions', 'view', 'آزمون', now() + interval '3 days');
  if not um_module_open_for(u, 'missions') or rasta_has_permission(u, 'missions', 'approve') then raise exception 'FAIL 6: open at view only'; end if;

  -- the program's position: no place in any project
  oid := um_set_org_position(u, 'admin_affairs', 'program', pg, null);
  if rasta_has_permission(u, 'missions', 'approve') then raise exception 'FAIL 7: the hand-set level limits the position'; end if;
  perform um_set_module_level(u, 'missions', 'position');
  if exists (select 1 from rasta_user_permission_overrides where user_id = u) then raise exception 'FAIL 8: an exception is left'; end if;
  if not rasta_has_permission(u, 'missions', 'approve') then raise exception 'FAIL 9: back to the position'; end if;
  perform um_set_module_level(u, 'reporting', 'none', 'آزمون');
  if um_module_open_for(u, 'reporting') then raise exception 'FAIL 10: closed by hand'; end if;

  -- the page says what the server does
  j := um_person_access(u);
  if (select count(*) from jsonb_array_elements(j -> 'modules') m where (m ->> 'open')::boolean <> um_module_open_for(u, m ->> 'key')) > 0 then raise exception 'FAIL 11: the page and the server differ'; end if;
  if (select m ->> 'source' from jsonb_array_elements(j -> 'modules') m where m ->> 'key' = 'missions') <> 'position' or (select m ->> 'source' from jsonb_array_elements(j -> 'modules') m where m ->> 'key' = 'reporting') <> 'closed' then raise exception 'FAIL 12: the reasons'; end if;

  perform set_config('request.jwt.claims', me, true);
  if not ms_is_admin_affairs() or not ms_is_manager() or ofc_role() is distinct from 'manager' or not esg_is_id_officer(u) then raise exception 'FAIL 13: the roles inside missions, office, identity'; end if;
  if (select count(*) from my_projects()) <> (select count(*) from master_projects where program_id = pg) then raise exception 'FAIL 14: exactly the program''s projects'; end if;
  if not sv_can_manage((select id from master_projects where program_id = pg and id <> pr order by id desc limit 1)) then raise exception 'FAIL 15: attendance of the program''s projects'; end if;
  if la_can_manage_payments((select id from master_projects where program_id = pg and id <> pr order by id desc limit 1)) then raise exception 'FAIL 16: payments'; end if;
  begin perform um_set_org_position(u, 'executive', 'all'); raise exception 'FAIL 17: not an admin';
  exception when others then if sqlerrm <> 'admin_only' then raise; end if; end;

  -- a position with roles inside the modules reaches the program's projects, and leaves them with it
  perform set_config('request.jwt.claims', boss, true);
  perform um_set_org_position(u, 'project_control', 'program', pg);
  select count(*) into n from ex_project_roles where user_id = u and source = 'team';
  if n <> (select count(*) from master_projects where program_id = pg) then raise exception 'FAIL 18: % roles in execution', n; end if;
  perform um_remove_org_position(oid);
  if exists (select 1 from ex_project_roles where user_id = u) or um_module_open_for(u, 'missions') then raise exception 'FAIL 19: something is left after the position'; end if;
  perform set_config('request.jwt.claims', me, true);
  if ofc_role() is not null or exists (select 1 from my_projects()) then raise exception 'FAIL 20: office or projects are left'; end if;

  -- without the rule: «as the position says» is the closed start of the account, not a closure made by hand
  perform set_config('request.jwt.claims', boss, true);
  perform um_set_position_access(false);
  perform um_set_module_level(u, 'missions', 'position');
  if um_module_open_for(u, 'missions') or exists (select 1 from rasta_user_module_access where user_id = u and module_key = 'missions' and updated_by is not null) then raise exception 'FAIL 21: back to the start'; end if;
end $$;
rollback;
