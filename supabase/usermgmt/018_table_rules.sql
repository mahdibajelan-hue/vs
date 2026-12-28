-- 018: one rule for the modules: the level in the table of positions decides, project by project. Module by module, and only after the admin has
-- seen who gains and who loses (um_module_rule_impact) and has turned it on (um_set_module_rule). Until then every module works as before.
--   um_levels(user, module)       the levels a person holds per project: from his positions, or from a level set by hand
--   um_may(project, module, what) for the policies: v see · e enter · a approve · g manage (which includes the rest)
-- First module: risk. A person named on a risk (owner, response owner) goes on working on that risk; the inner role still names who gets the
-- escalated decisions and the notices, but opens nothing by itself.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/018_table_rules.sql (turning the switch off is enough to go back)

create or replace function um_rule_on(p_module text) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select um_position_access_on() and coalesce((select (value ->> p_module)::boolean from um_config where key = 'module_rules'), false) $f$;

/* the level set by hand for one person (or given by a role of the system); null = none, his positions decide */
create or replace function um_hand_level(p_user uuid, p_module text) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when exists (select 1 from rasta_user_permission_overrides o join rasta_permissions q on q.id = o.permission_id where o.user_id = p_user and q.module_key = p_module and (o.expires_at is null or o.expires_at > now()))
      or exists (select 1 from rasta_user_roles ur join rasta_role_permissions rp on rp.role_id = ur.role_id join rasta_permissions q on q.id = rp.permission_id where ur.user_id = p_user and q.module_key = p_module and not exists (select 1 from um_side_roles s where s.role_id = ur.role_id))
    then (select um_plain_level(l.level) from unnest(array['manage', 'approve', 'review', 'submit', 'entry', 'view']) with ordinality l(level, n)
      where (select bool_and(rasta_has_permission(p_user, p_module, q.action)) from rasta_permissions q where q.module_key = p_module and q.action = any (um_level_actions(l.level))) order by l.n limit 1) end $f$;

create or replace function um_levels(p_user uuid, p_module text) returns table (project_id uuid, level text) language plpgsql stable security definer set search_path to 'public' as $f$
declare h text;
begin
  if not um_module_open_for(p_user, p_module) then return; end if;
  h := um_hand_level(p_user, p_module);
  if h is not null then return query select m.id, h from master_projects m where rasta_direct_project_access(p_user, m.id); return; end if;
  return query
    select distinct x.pid, um_plain_level(a.level) from (
      select t.position_key k, t.project_id pid from master_project_team t where t.user_id = p_user and (t.end_date is null or t.end_date >= current_date) and (t.start_date is null or t.start_date <= current_date)
      union all select o.position_key, m.id from um_org_positions o join master_projects m on o.scope = 'all' or m.program_id = o.program_id where o.user_id = p_user and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date)) x
    join um_position_access a on a.position_key = x.k and a.module_key = p_module where a.level <> 'none';
end $f$;

create or replace function um_level_flags(p_level text) returns text language sql immutable set search_path to 'public' as
  $f$ select case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'va' when 'manage' then 'veag' else '' end $f$;

/* asked once per person and module in a transaction: a policy calls um_may for every row */
create or replace function um_may(p_project uuid, p_module text, p_what text) returns boolean language plpgsql stable security definer set search_path to 'public' as $f$
declare me uuid := auth.uid(); k text; v text;
begin
  if me is null then return false; end if;
  k := 'umlv.' || p_module || '_' || replace(me::text, '-', '');
  v := current_setting(k, true);
  if coalesce(v, '') = '' then
    if is_admin_user() then v := 'all'; else select coalesce(jsonb_object_agg(x.project_id, x.f), '{}')::text into v from (select l.project_id, string_agg(um_level_flags(l.level), '') f from um_levels(me, p_module) l group by 1) x; end if;
    perform set_config(k, v, true);
  end if;
  return v = 'all' or coalesce(position(p_what in (v::jsonb ->> p_project::text)) > 0, false);
end $f$;

------------------------------------------------------------------------------------------------ risk
create or replace function rm_may(p_project uuid, p_what text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from (select rp.master_ref_id m from rm_projects rp where rp.id = p_project and rp.master_ref_id is not null
    union select x.master_project_id from rasta_project_mappings x where x.source_module = 'risk' and x.source_project_id = p_project and x.status = 'confirmed') y where um_may(y.m, 'risk', p_what)) $f$;

create or replace function rm_sees(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('risk') then rm_may(p_project, 'v') else rm_is_project_member(p_project) or rasta_scope_ok_for_source('risk', p_project) end $f$;
create or replace function rm_can_view(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select is_admin_user() or case when um_rule_on('risk') then rm_may(p_project, 'v') else rm_is_project_member(p_project) or rasta_scope_ok_for_source('risk', p_project) or rm_central_access(p_project, auth.uid()) end $f$;
create or replace function rm_can_edit(p_project_id uuid) returns boolean language sql stable security definer set search_path to 'public', 'extensions', 'pg_catalog' as
  $f$ select case when um_rule_on('risk') then rm_may(p_project_id, 'e') else coalesce(rm_project_role(p_project_id) in ('project_manager', 'risk_manager', 'risk_owner', 'team_member', 'management'), false) end $f$;
create or replace function rm_can_approve(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('risk') then rm_may(p_project, 'a') else coalesce(rm_project_role(p_project) in ('project_manager', 'risk_manager', 'management'), false) end $f$;
create or replace function rm_can_manage(p_project_id uuid) returns boolean language sql stable security definer set search_path to 'public', 'extensions', 'pg_catalog' as
  $f$ select case when um_rule_on('risk') then rm_may(p_project_id, 'g') else coalesce(rm_project_role(p_project_id) in ('project_manager', 'risk_manager'), false) end $f$;
/* the list of members and the project itself were the project manager's */
create or replace function rm_can_staff(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('risk') then rm_may(p_project, 'g') else coalesce(rm_project_role(p_project) = 'project_manager', false) end $f$;
create or replace function rm_is_any_manager() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select is_admin_user() or case when um_rule_on('risk') then exists (select 1 from um_levels(auth.uid(), 'risk') l where l.level = 'manage')
    else exists (select 1 from rm_project_members where user_id = auth.uid() and role in ('project_manager', 'risk_manager')) end $f$;

-- the policies that spelled the old rule out now ask rm_sees / rm_can_staff
do $p$ begin
  alter policy rm_risks_select_member on rm_risks using (rm_sees(project_id) or is_admin_user());
  alter policy rm_projects_select_member on rm_projects using (rm_sees(id) or is_admin_user());
  alter policy rm_projects_delete_manager on rm_projects using (rm_can_staff(id) or is_admin_user());
  alter policy rm_assessments_select_member on rm_risk_assessments using (exists (select 1 from rm_risks r where r.id = rm_risk_assessments.risk_id and (rm_sees(r.project_id) or is_admin_user())));
  alter policy rm_history_select_member on rm_risk_history using (exists (select 1 from rm_risks r where r.id = rm_risk_history.risk_id and (rm_sees(r.project_id) or is_admin_user())));
  alter policy merged_select on rm_risk_actions using (exists (select 1 from rm_risks r where r.id = rm_risk_actions.risk_id and (rm_can_edit(r.project_id) or r.owner_id = (select auth.uid()) or is_admin_user() or rm_sees(r.project_id))));
  alter policy rm_members_select_member on rm_project_members using (is_admin_user() or case when um_rule_on('risk') then rm_may(project_id, 'v') else rm_is_project_member(project_id) end);
  alter policy rm_members_delete_manager on rm_project_members using (rm_can_staff(project_id) or is_admin_user());
  alter policy rm_members_insert_manager_or_admin on rm_project_members with check (is_admin_user() or rm_can_staff(project_id));
  alter policy rm_members_update_manager on rm_project_members using (rm_can_staff(project_id) or is_admin_user());
end $p$;

/* two functions had the roles written inside: the decision on accepting a risk, and the desk that shows it as pending */
do $d$ declare d text; begin
  d := pg_get_functiondef('rm_decide_acceptance(uuid, boolean, text)'::regprocedure);
  if position('um_rule_on' in d) = 0 then
    d := replace(d, $a$is_admin_user() or v_role = 'management';$a$, $b$is_admin_user() or (coalesce(v_role = 'management', false) and (not um_rule_on('risk') or rm_can_approve(r.project_id)));$b$);
    d := replace(d, $a$is_admin_user() or r.approver_id = auth.uid() or v_role = 'project_manager';$a$, $b$is_admin_user() or r.approver_id = auth.uid() or case when um_rule_on('risk') then rm_can_approve(r.project_id) else coalesce(v_role = 'project_manager', false) end;$b$);
    if (length(d) - length(replace(d, 'um_rule_on', ''))) / length('um_rule_on') <> 2 then raise exception 'rm_decide_acceptance is not the one expected'; end if;
    execute d;
  end if;
  d := pg_get_functiondef((select oid from pg_proc where pronamespace = 'public'::regnamespace and proname = 'inbox_my_items_base'));
  if position('um_rule_on(''risk'')' in d) = 0 then
    d := replace(d, $a$rm_project_role(r.project_id) in ('project_manager', 'management'))$a$, $b$case when um_rule_on('risk') then rm_can_approve(r.project_id) else rm_project_role(r.project_id) in ('project_manager', 'management') end)$b$);
    if position('um_rule_on(''risk'')' in d) = 0 then raise exception 'inbox_my_items_base is not the one expected'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('um_truth_rows(uuid)'::regprocedure);
  if position('rm_sees' in d) = 0 then
    d := replace(d, $a$bool_or(rm_is_project_member(s.s) or rasta_scope_ok_for_source('risk', s.s))$a$, 'bool_or(rm_sees(s.s))');
    d := replace(d, $a$bool_or(rm_project_role(s.s) in ('project_manager', 'risk_manager', 'management'))$a$, 'bool_or(rm_can_approve(s.s))');
    if position('rm_sees' in d) = 0 or position('rm_can_approve' in d) = 0 then raise exception 'um_truth_rows is not the one expected'; end if;
    execute d;
  end if;
end $d$;

/* what the signed-in person may do in each risk project: the page hides what the server would refuse */
create or replace function rm_my_levels() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('rule', um_rule_on('risk'), 'projects', case when um_rule_on('risk') then coalesce((select jsonb_object_agg(p.id, jsonb_build_object('e', rm_may(p.id, 'e'), 'a', rm_may(p.id, 'a'), 'g', rm_may(p.id, 'g'))) from rm_projects p where rm_may(p.id, 'v')), '{}') else '{}' end) $f$;

------------------------------------------------------------------------------------------------ the switch and its list
create or replace function um_rule_modules() returns text[] language sql immutable set search_path to 'public' as $f$ select array['risk'] $f$;

/* who gains and who loses, person by person and project by project, if the module starts to follow the table. It reads only. */
create or replace function um_module_rule_impact(p_module text) returns jsonb language plpgsql volatile security definer set search_path to 'public' as $f$
declare u record; r jsonb := '[]'; one jsonb; c1 text := current_setting('request.jwt.claims', true); c2 text := current_setting('request.jwt.claim.sub', true); n int := 0;
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if not p_module = any (um_rule_modules()) then raise exception 'unknown_module'; end if;
  if um_rule_on(p_module) then return jsonb_build_object('on', true, 'people', '[]'::jsonb, 'compared', 0); end if;
  -- with the rule of positions off the levels mean nothing yet, and the list would mislead
  if not um_position_access_on() then return jsonb_build_object('on', false, 'base', false, 'people', '[]'::jsonb, 'compared', 0); end if;
  for u in select p.id, coalesce(nullif(p.full_name, ''), p.email) name from profiles p where not coalesce(p.is_admin, false) and coalesce(p.account_status, 'active') = 'active' order by 2 loop
    perform set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u.id::text, true);
    n := n + 1;
    with gate as materialized (select app_module_open('risk') o),
    was as materialized (select mp.id pid, bool_or(rm_sees(s.s)) v, bool_or(rm_can_edit(s.s)) e, bool_or(rm_can_approve(s.s)) a, bool_or(rm_can_manage(s.s)) g from master_projects mp cross join lateral um_module_projects(mp.id, 'risk') s(s) where (select o from gate) group by 1),
    now_ as materialized (select l.project_id pid, string_agg(um_level_flags(l.level), '') f from um_levels(u.id, 'risk') l where exists (select 1 from um_module_projects(l.project_id, 'risk')) group by 1),
    x as (select coalesce(w.pid, k.pid) pid, case when w.v then 'v' || case when w.e or w.g then 'e' else '' end || case when w.a or w.g then 'a' else '' end || case when w.g then 'g' else '' end else '' end b,
        concat(case when k.f like '%v%' then 'v' end, case when k.f like '%e%' then 'e' end, case when k.f like '%a%' then 'a' end, case when k.f like '%g%' then 'g' end) f from was w full join now_ k on k.pid = w.pid)
    select jsonb_agg(jsonb_build_object('project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), mp.project_code), 'before', x.b, 'after', x.f,
        'positions', (select coalesce(jsonb_agg(distinct q.title), '[]') from master_project_team t join um_positions q on q.key = t.position_key where t.project_id = x.pid and t.user_id = u.id),
        'named', exists (select 1 from rm_risks k where k.project_id in (select um_module_projects(x.pid, 'risk')) and u.id in (k.owner_id, k.response_owner_id))) order by mp.official_name)
      into one from x join master_projects mp on mp.id = x.pid where x.b <> x.f;
    if one is not null then r := r || jsonb_build_object('id', u.id, 'name', u.name, 'items', one); end if;
  end loop;
  perform set_config('request.jwt.claims', coalesce(c1, ''), true); perform set_config('request.jwt.claim.sub', coalesce(c2, ''), true);
  return jsonb_build_object('on', false, 'base', um_position_access_on(), 'people', r, 'compared', n);
end $f$;

create or replace function um_set_module_rule(p_module text, p_on boolean) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if not p_module = any (um_rule_modules()) then raise exception 'unknown_module'; end if;
  if p_on and not um_position_access_on() then raise exception 'position_rule_off'; end if;
  insert into um_config (key, value, updated_at, updated_by) values ('module_rules', jsonb_build_object(p_module, p_on), now(), auth.uid())
    on conflict (key) do update set value = um_config.value || excluded.value, updated_at = now(), updated_by = auth.uid();
  insert into um_audit (actor, target_user, action, detail) values (auth.uid(), null, 'module_rule', jsonb_build_object('module', p_module, 'on', p_on));
end $f$;

revoke all on function um_rule_on(text), um_hand_level(uuid, text), um_levels(uuid, text), um_level_flags(text), um_may(uuid, text, text), rm_may(uuid, text), rm_sees(uuid), rm_can_approve(uuid), rm_can_staff(uuid), rm_my_levels(),
  um_rule_modules(), um_module_rule_impact(text), um_set_module_rule(text, boolean) from public, anon, authenticated;
grant execute on function um_rule_on(text), um_may(uuid, text, text), rm_may(uuid, text), rm_sees(uuid), rm_can_approve(uuid), rm_can_staff(uuid), rm_my_levels(), um_rule_modules(), um_module_rule_impact(text), um_set_module_rule(text, boolean) to authenticated;
notify pgrst, 'reload schema';
