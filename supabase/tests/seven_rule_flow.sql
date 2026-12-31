-- The rule of the table for the seven modules (usermgmt/025) on an EMPTY local database: small stand-ins, the real 025 twice, every level against every row. Never on the real database.
--   createdb seven && psql -d seven -v ON_ERROR_STOP=1 -f supabase/tests/seven_rule_flow.sql
\set QUIET on
set client_min_messages = warning;
create schema auth; do $$ begin create role anon; exception when duplicate_object then null; end $$; do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
create table t_lv (uid uuid, project uuid, module text, level text); create table master_projects (id uuid primary key);
create table la_roles (master_project_id uuid, user_id uuid, role text);
create function is_admin_user() returns boolean language sql stable security definer as $$ select current_setting('t.admin', true) = '1' $$;
create function um_by_table(m text) returns boolean language sql stable security definer as $$ select current_setting('t.rule', true) = '1' and not is_admin_user() $$;
create function um_levels(u uuid, m text) returns table (project_id uuid, level text) language sql stable security definer as $$ select project, level from t_lv where uid = u and module in (m, '*') $$;
create function um_may(p uuid, m text, w text) returns boolean language sql stable security definer as $$ select exists (select 1 from um_levels(auth.uid(), m) l where l.project_id = p and position(w in case l.level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'var' when 'approve' then 'varf' when 'manage' then 'veagrf' else '' end) > 0) $$;
create function um_open_projects(ms text[]) returns setof uuid language sql stable security definer as $$ select id from master_projects m where exists (select 1 from unnest(ms) k where um_may(m.id, k, 'v')) $$;
create function um_letters(p text) returns text language sql immutable as $$ select coalesce(string_agg(l, '' order by n), '') from unnest(array['v','e','w','r','a','g']) with ordinality x(l, n) where position(l in coalesce(p, '')) > 0 $$;
create function um_plain_level(p text) returns text language sql immutable as $$ select case p when 'submit' then 'entry' when 'review' then 'approve' else p end $$;
create function rasta_user_can_access_master_project(p uuid) returns boolean language sql stable security definer as $$ select is_admin_user() or exists (select 1 from t_lv where uid = auth.uid() and project = p) $$;
create function my_projects() returns setof uuid language sql stable security definer as $$ select id from master_projects where rasta_user_can_access_master_project(id) $$;
create function my_module_any(k text[]) returns boolean language sql stable as $$ select true $$; create function rasta_has_permission(u uuid, m text, a text) returns boolean language sql stable as $$ select false $$;
create function sh_can_access(p uuid) returns boolean language sql stable security definer as $$ select rasta_user_can_access_master_project(p) $$;
create function ht_may_write(p_project uuid) returns boolean language sql stable security definer as $$ select p_project in (select my_projects()) $$;
create function la_my_role(p_master_project_id uuid) returns text language sql stable security definer as $$ select role from la_roles where master_project_id = p_master_project_id and user_id = auth.uid() $$;
create function la_can_view(p_master_project_id uuid) returns boolean language sql stable security definer as $$ select rasta_user_can_access_master_project(p_master_project_id) $$;
create function la_can_edit(p_master_project_id uuid) returns boolean language sql stable security definer as $$ select la_can_view(p_master_project_id) and coalesce(la_my_role(p_master_project_id), '') in ('executive', 'contractor') $$;
create function la_can_manage_payments(p_master_project_id uuid) returns boolean language sql stable security definer as $$ select la_can_view(p_master_project_id) and coalesce(la_my_role(p_master_project_id), '') in ('executive', 'project_manager') $$;
create function la_can_delete(p_master_project_id uuid) returns boolean language sql stable security definer as $$ select la_can_view(p_master_project_id) and coalesce(la_my_role(p_master_project_id), '') = 'executive' $$;
-- the later parts of the page are not the matter here
create function um_three_now(text, uuid) returns text language sql stable as $$ select '' $$; create function ex_now(text, uuid) returns text language sql stable as $$ select '' $$; create function rm_sees(uuid) returns boolean language sql stable as $$ select false $$;
create function rm_can_edit(uuid) returns boolean language sql as $$ select false $$; create function rm_can_approve(uuid) returns boolean language sql as $$ select false $$; create function rm_can_manage(uuid) returns boolean language sql as $$ select false $$;
create function im_sees(uuid) returns boolean language sql as $$ select false $$; create function im_can_enter(uuid) returns boolean language sql as $$ select false $$; create function im_can_edit_all(uuid) returns boolean language sql as $$ select false $$; create function im_can_approve(uuid) returns boolean language sql as $$ select false $$; create function im_can_manage(uuid) returns boolean language sql as $$ select false $$;
create function um_truth_rows(p_user uuid) returns table (module text, project_id uuid, v boolean, e boolean, a boolean, g boolean, own boolean) language plpgsql stable as $f$
begin
  return query with p as (select id from master_projects), r as (
    select x.* from p cross join lateral (values
      ('landacq', p.id, true, true, true, true, false),
      ('stagegate', p.id, true, true, true, true, false),
      ('pipelinedigitaltwin', p.id, true, true, false, false, false)
    ) x(module, project_id, v, e, a, g, own)
    union all
    select 'issues', p.id, true, true, true, true, false from p)
  select r.module, r.project_id, r.v, r.e, r.a, r.g, r.own from r where r.v;
end $f$;
-- rows: two projects in each table
create table ht_sections (id int, master_project_id uuid); create table ct_records (id int, master_project_id uuid); create table sp_items (id int, master_project_id uuid); create table sh_concerns (id int, master_project_id uuid);
create table pdt_assets (id int, master_project_id uuid); create table pdt_asset_events (id int, asset_id int); create table pssr_systems (id uuid, master_project_id uuid); create table pssr_punches (id int, system_id uuid, status text default 'closed'); create table pssr_gasin_permits (id int, system_id uuid); create table pssr_gasin_logs (id int, permit_id int); create table pssr_template_items (id int);
create table sg_projects (name text, master_project_id uuid, is_guide boolean default false); create table sg_client_reports (id int, project_name text); create table sg_lifecycle_schedule_baselines (id int, project_name text); create table sg_lifecycle_schedule_baseline_items (id int, baseline_id int); create table sg_lifecycle_phases (id int);
create function pssr_may(p_system uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from pssr_systems where id = p_system and master_project_id in (select my_projects())) $$;
create function ht_stage_set(p_kind text, p_id int, p_stage text, p_failed boolean) returns void language plpgsql security definer as $$ declare pid uuid; begin select master_project_id into pid from ht_sections where id = p_id; if not ht_may_write(pid) then raise exception 'not_allowed'; end if; perform set_config('ht.rpc', '1', true); end $$;
create function sh_concern_raise(p int) returns void language plpgsql security definer as $$ declare c sh_concerns; begin select * into c from sh_concerns where id = p; if not found or not sh_can_access(c.master_project_id) then raise exception 'concern_not_found'; end if; end $$;
create function u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
insert into master_projects values (u(1)), (u(2)); do $$ declare t text; begin
  foreach t in array array['ht_sections', 'ct_records', 'sp_items', 'sh_concerns', 'pdt_assets'] loop execute format('insert into %I values (1, u(1)), (2, u(2))', t); end loop;
  insert into pdt_asset_events values (1, 1), (2, 2); insert into pssr_systems values (u(11), u(1)), (u(12), u(2)); insert into pssr_punches values (1, u(11)), (2, u(12)); insert into pssr_gasin_permits values (1, u(11)), (2, u(12)); insert into pssr_gasin_logs values (1, 1), (2, 2); insert into pssr_template_items values (1);
  insert into sg_projects values ('A', u(1), false), ('B', u(2), false), ('G', null, true); insert into sg_client_reports values (1, 'A'), (2, 'B'), (3, 'G'); insert into sg_lifecycle_schedule_baselines values (1, 'A'), (2, 'B'); insert into sg_lifecycle_schedule_baseline_items values (1, 1), (2, 2); insert into sg_lifecycle_phases values (1);
  for t in select tablename from pg_tables where schemaname = 'public' and tablename ~ '^(ht|ct|sp|sh|pdt|pssr|sg)_' loop execute format('alter table %I enable row level security', t); execute format('create policy p on %I for all to authenticated using (true) with check (true)', t); execute format('grant all on %I to authenticated', t); end loop; end $$;
\ir ../usermgmt/025_seven_modules_rule.sql
\ir ../usermgmt/025_seven_modules_rule.sql
-- each level in project 1 only: rows seen, rows an update reaches, and an insert into each project
create function cell(t text, ins1 text, ins2 text) returns text language plpgsql as $$ declare s int; w int; a text := 'n'; b text := 'n'; begin
  execute format('select count(*) from %I', t) into s; execute format('update %I set %s', t, case t when 'sg_projects' then 'name = name' else 'id = id' end); get diagnostics w = row_count;
  begin execute format('insert into %I values (%s)', t, ins1); a := 'y'; raise exception 'undo'; exception when raise_exception then null; when insufficient_privilege then a := 'n'; end;
  begin execute format('insert into %I values (%s)', t, ins2); b := 'y'; raise exception 'undo'; exception when raise_exception then null; when insufficient_privilege then b := 'n'; end;
  return s || '/' || w || '/' || a || b; end $$; grant execute on function cell(text, text, text), u(int) to authenticated;
do $$ declare l text; r record; got text; want text; bad text := ''; n int := 0; begin
  insert into t_lv values (u(50), u(1), '*', 'view'), (u(50), u(2), '*', 'none'); perform set_config('t.uid', u(50)::text, false);
  foreach l in array array['off', 'admin', 'none', 'view', 'entry', 'review', 'approve', 'manage'] loop
    perform set_config('t.rule', case l when 'off' then '' else '1' end, false), set_config('t.admin', case l when 'admin' then '1' else '' end, false);
    update t_lv set level = case when l in ('off', 'admin') then 'none' else l end where project = u(1);
    for r in select * from (values ('ht_sections', '9, u(1)', '9, u(2)', 2, 0), ('ct_records', '9, u(1)', '9, u(2)', 2, 0), ('sp_items', '9, u(1)', '9, u(2)', 2, 0), ('sh_concerns', '9, u(1)', '9, u(2)', 2, 0), ('pdt_assets', '9, u(1)', '9, u(2)', 2, 0), ('pdt_asset_events', '9, 1', '9, 2', 2, 0),
        ('pssr_systems', 'u(19), u(1)', 'u(19), u(2)', 2, 0), ('pssr_punches', '9, u(11)', '9, u(12)', 2, 0), ('pssr_gasin_logs', '9, 1', '9, 2', 2, 0), ('sg_projects', '''N'', u(1)', '''N'', u(2)', 3, 1), ('sg_client_reports', '9, ''A''', '9, ''B''', 3, 1), ('sg_lifecycle_schedule_baseline_items', '9, 1', '9, 2', 2, 0)) x(t, i1, i2, all_, guide) loop
      set local role authenticated; got := cell(r.t, r.i1, r.i2); reset role; n := n + 1;
      want := case when l in ('off', 'admin') then r.all_ || '/' || r.all_ || '/yy' when l = 'none' then r.guide || '/0/nn' when l = 'view' then (1 + r.guide) || '/0/nn' else (1 + r.guide) || '/' || case when r.t = 'sg_client_reports' then 2 else 1 end || '/yn' end;
      if got <> want then bad := bad || format('%s %s got %s want %s; ', l, r.t, got, want); end if;
    end loop;
    if l not in ('off', 'admin') then
      foreach got in array array['landacq', 'stagegate', 'stakeholders', 'pipelinedigitaltwin', 'pssr', 'testing', 'stationpiping'] loop n := n + 1;
        if um_letters(um_seven_now(got, u(1))) <> um_letters(um_level_letters(got, l)) or um_seven_now(got, u(2)) <> '' then bad := bad || format('%s letters %s: %s / %s; ', got, l, um_seven_now(got, u(1)), um_level_letters(got, l)); end if; end loop;
      -- acceptance, verification, turning a concern into an issue
      begin perform ht_stage_set('section', 1, 'accepted', false); got := 'y'; exception when others then got := 'n'; end; begin perform ht_stage_set('pack', 1, 'accepted', false); got := got || 'y'; exception when others then got := got || 'n'; end;
      begin update pssr_punches set status = 'verified' where id = 1; got := got || 'y'; exception when others then got := got || 'n'; end; update pssr_punches set status = 'closed'; begin perform sh_concern_raise(1); got := got || 'y'; exception when others then got := got || 'n'; end;
      want := case l when 'none' then 'nnnn' when 'view' then 'nnnn' when 'entry' then 'nnny' when 'review' then 'ynyy' else 'yyyy' end; if got <> want then bad := bad || format('%s acts got %s want %s; ', l, got, want); end if;
      -- land: the inner role counts only with the level of its work
      insert into la_roles values (u(1), u(50), 'contractor'); got := coalesce(la_my_role(u(1)), '-'); update la_roles set role = 'consultant'; got := got || ',' || coalesce(la_my_role(u(1)), '-'); update la_roles set role = 'project_manager'; got := got || ',' || coalesce(la_my_role(u(1)), '-'); delete from la_roles; got := got || ',' || coalesce(la_my_role(u(1)), '-');
      want := case l when 'entry' then 'contractor,-,-,-' when 'review' then '-,consultant,-,-' when 'approve' then '-,consultant,project_manager,-' when 'manage' then 'contractor,consultant,project_manager,executive' else '-,-,-,-' end; if got <> want then bad := bad || format('%s land got %s want %s; ', l, got, want); end if;
    end if;
  end loop;
  if (select count(*) from um_truth_rows(u(50))) = 0 then bad := bad || 'truth; '; end if;
  if bad <> '' then raise exception '%', bad; end if; raise warning 'seven modules by the table: ok (% cells)', n;
end $$;
