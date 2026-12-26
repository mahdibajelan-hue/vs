-- Test of usermgmt/016 (everything is rolled back by the last line):
--   psql -v ON_ERROR_STOP=1 -f supabase/usermgmt/tests/016_person_access_page_test.sql   ← must end with «ALL PASSED»
do $$
declare u uuid := gen_random_uuid(); adm uuid := (select id from profiles where is_admin and account_status = 'active' limit 1);
  pg uuid; pr uuid; j jsonb; a jsonb; b jsonb; n0 int; n1 int; oid uuid; t0 timestamptz; ms1 int; ms2 int; ms3 int; m jsonb;
begin
  select program_id into pg from master_projects where program_id is not null and not um_protected_project(id) group by 1 having count(*) > 1 limit 1;
  select id into pr from master_projects where program_id = pg and not um_protected_project(id) order by id limit 1;
  insert into auth.users (id, email, aud, role) values (u, 'page-test-' || u || '@example.invalid', 'authenticated', 'authenticated');
  insert into profiles (id, email, full_name) values (u, 'page-test-' || u || '@example.invalid', 'آزمون صفحه') on conflict (id) do update set full_name = excluded.full_name;
  update profiles set is_admin = false, account_status = 'active' where id = u;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform um_set_position_access(true);
  update um_position_access set level = 'approve' where position_key = 'admin_affairs' and module_key = 'missions';

  -- the preview leaves nothing behind
  select count(*) into n0 from um_audit; a := um_person_access(u);
  t0 := clock_timestamp(); j := um_access_preview(u, jsonb_build_object('kind', 'org', 'position', 'admin_affairs', 'scope', 'program', 'program', pg)); ms1 := extract(epoch from clock_timestamp() - t0) * 1000;
  select count(*) into n1 from um_audit;
  if n0 <> n1 or exists (select 1 from um_org_positions where user_id = u) or um_person_access(u) <> a then raise exception 'FAIL 1: the preview left something'; end if;
  if not exists (select 1 from jsonb_array_elements(j -> 'opens') x where x ->> 'level' = 'approve') or jsonb_array_length(j -> 'closes') <> 0 then raise exception 'FAIL 2: %', j; end if;
  if (j ->> 'projects_after')::int - (j ->> 'projects_before')::int <> (select count(*) from master_projects where program_id = pg) then raise exception 'FAIL 3: projects %', j; end if;

  -- and is exactly what then happens
  oid := um_set_org_position(u, 'admin_affairs', 'program', pg);
  t0 := clock_timestamp(); b := um_person_access(u); ms2 := extract(epoch from clock_timestamp() - t0) * 1000;
  if (select count(*) from jsonb_array_elements(b -> 'modules') x where (x ->> 'open')::boolean) - (select count(*) from jsonb_array_elements(a -> 'modules') x where (x ->> 'open')::boolean) <> jsonb_array_length(j -> 'opens') then raise exception 'FAIL 4: preview and result differ'; end if;
  select x into m from jsonb_array_elements(b -> 'modules') x where x ->> 'key' = 'office';
  if not m -> 'inner' ? 'مسئول دفتر' then raise exception 'FAIL 5: %', m; end if;
  select x into m from jsonb_array_elements(b -> 'modules') x where x ->> 'key' = 'missions';
  if m ->> 'level' <> 'approve' or m ->> 'source' <> 'position' or not m -> 'inner' ? 'امور اداری' then raise exception 'FAIL 6: %', m; end if;

  -- an exception: exact level, who, why; and back
  perform um_set_module_level(u, 'missions', 'entry', 'دلیل آزمون', now() + interval '3 days');
  select x into m from jsonb_array_elements(um_person_access(u) -> 'modules') x where x ->> 'key' = 'missions';
  if m ->> 'level' <> 'entry' or m ->> 'source' <> 'own' or m -> 'hand' ->> 'reason' <> 'دلیل آزمون' or m -> 'hand' ->> 'by' is null then raise exception 'FAIL 7: %', m; end if;
  j := um_access_preview(u, '{"kind":"level","module":"missions","level":"position"}');
  if j -> 'changes' -> 0 ->> 'to' <> 'approve' then raise exception 'FAIL 8: %', j; end if;

  -- back to the position, and the module does not open by itself if the rule is later turned off
  perform um_set_module_level(u, 'reporting', 'view', 'آزمون'); perform um_set_module_level(u, 'reporting', 'position');
  if exists (select 1 from rasta_user_module_access where user_id = u and module_key = 'reporting' and updated_by is not null) or um_module_open_calc(u, 'reporting', false, false) then raise exception 'FAIL 8b: the closure'; end if;

  -- the list of people
  t0 := clock_timestamp();
  if not exists (select 1 from um_people_list() l where l.user_id = u and l.positions -> 0 ->> 'scope' = 'program' and not l.no_position and l.project_count = 0 and l.override_count = 1) then raise exception 'FAIL 9: the list'; end if;
  ms3 := extract(epoch from clock_timestamp() - t0) * 1000;

  -- a position that ended leaves the modules
  perform um_set_org_position(u, 'project_control', 'program', pg);
  if not exists (select 1 from ex_project_roles where user_id = u and source = 'team') then raise exception 'FAIL 10: not set up'; end if;
  update um_org_positions set end_date = current_date - 1 where user_id = u;
  perform um_org_positions_expire();
  if exists (select 1 from ex_project_roles where user_id = u and source = 'team' and active) then raise exception 'FAIL 11: roles are left'; end if;

  -- moving out of a project, and only an admin
  perform um_set_position(u, pr, 'admin_affairs', true);
  j := um_access_preview(u, jsonb_build_object('kind', 'project_remove', 'project', pr));
  if (j ->> 'projects_after')::int <> (j ->> 'projects_before')::int - 1 or jsonb_array_length(j -> 'closes') = 0 then raise exception 'FAIL 12: %', j; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  begin perform um_access_preview(u, '{"kind":"org_remove"}'); raise exception 'FAIL 13'; exception when others then if sqlerrm <> 'admin_only' then raise; end if; end;
  raise exception 'ALL PASSED (rolled back) preview % ms, person % ms, list % ms', ms1, ms2, ms3;
end $$;
