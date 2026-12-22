-- Test of usermgmt/014 (everything is rolled back):
--   psql -v ON_ERROR_STOP=1 -f supabase/usermgmt/tests/014_position_access_test.sql
-- With the rule off nothing changes (a new account starts with every module closed automatically); with it on a site supervisor gets what the table gives (review in weld QC, not
-- the finance module), a level change in the table applies at once, a closure still wins, a hand-opened module
-- opens, the office stays open, «admin» never opens through a position; the impact list answers the admin only.
begin;
do $$
declare u uuid := gen_random_uuid(); pr uuid; adm uuid := (select id from profiles where is_admin and account_status = 'active' limit 1);
begin
  select id into pr from master_projects where not um_protected_project(id) limit 1;
  insert into auth.users (id, email, aud, role) values (u, 'pa-test-' || u || '@example.invalid', 'authenticated', 'authenticated');
  insert into profiles (id, email, full_name) values (u, 'pa-test-' || u || '@example.invalid', 'آزمون سمت') on conflict (id) do update set full_name = excluded.full_name;
  update profiles set is_admin = false, account_status = 'active' where id = u;
  insert into master_project_team (project_id, user_id, person_name, position_key, position_title, sort) values (pr, u, 'آزمون سمت', 'site_supervisor', 'ناظر کارگاهی', 999);

  -- off: as before
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform um_set_position_access(false);
  if um_module_open_for(u, 'weldqc') then raise exception 'FAIL 1: with the rule off a new account stays closed as before'; end if;
  if rasta_has_permission(u, 'weldqc', 'review') then raise exception 'FAIL 1b: no action from a position while the rule is off'; end if;

  -- on
  perform um_set_position_access(true);
  if um_position_level(u, 'weldqc') <> 'review' then raise exception 'FAIL 2: level %', um_position_level(u, 'weldqc'); end if;
  if not um_module_open_for(u, 'weldqc') then raise exception 'FAIL 3: weld QC should open (the automatic closure no longer counts)'; end if;
  if um_module_open_for(u, 'finance') then raise exception 'FAIL 4: finance should stay closed'; end if;
  if not rasta_has_permission(u, 'weldqc', 'review') or rasta_has_permission(u, 'weldqc', 'approve') then raise exception 'FAIL 5: review yes, approve no'; end if;
  if not um_module_open_for(u, 'office') or um_module_open_for(u, 'admin') then raise exception 'FAIL 6: office open, admin closed'; end if;

  -- the table changes, the person follows
  update um_position_access set level = 'view' where position_key = 'site_supervisor' and module_key = 'finance';
  if not um_module_open_for(u, 'finance') or rasta_has_permission(u, 'finance', 'edit') then raise exception 'FAIL 7: finance view only'; end if;

  -- exceptions win
  insert into rasta_user_module_access (user_id, module_key, has_access, updated_by) values (u, 'weldqc', false, adm)
    on conflict (user_id, module_key) do update set has_access = false, updated_by = adm, expires_at = null;
  if um_module_open_for(u, 'weldqc') then raise exception 'FAIL 8: a closure must win'; end if;
  insert into rasta_user_module_access (user_id, module_key, has_access, updated_by) values (u, 'executive', true, adm)
    on conflict (user_id, module_key) do update set has_access = true, updated_by = adm, expires_at = null;
  if not um_module_open_for(u, 'executive') then raise exception 'FAIL 9: a hand-opened module must open'; end if;

  -- a position that ended gives nothing
  update master_project_team set end_date = current_date - 1 where user_id = u;
  if um_position_level(u, 'pssr') <> 'none' then raise exception 'FAIL 10: an ended position still gives'; end if;

  -- the impact list and the switch are the admin's
  if not exists (select 1 from um_position_access_impact() where user_id = u) then raise exception 'FAIL 11: impact list misses the person'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  begin perform um_set_position_access(false); raise exception 'FAIL 12: not an admin';
  exception when others then if sqlerrm <> 'admin_only' then raise; end if; end;
end $$;
select 'usermgmt/014 tests passed' as result;
rollback;
