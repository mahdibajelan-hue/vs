-- 023: statements, change management and material control can follow the table of positions (018), each by a switch of its own. Off until the
-- admin, having seen the list, turns it on; while a switch is off its module asks exactly the questions it asked before.
-- Letters of a level (021): v see · e enter and send · r review · f the final approval · g manage.
--   statements  e writes, sends, voids · r sends one back with a reason · f approves (with the financial signature) and sets the contracts up
--   change      e and r register and send · r on the employer's side, f and g evaluate and run it · a step of the route is decided by the holder of
--               its role, who has that role from his position now; g may stand in for a role nobody holds
--   material    e lists, orders, stores · r reviews, inspects, settles differences · f the last word on stages, changes, baselines · g everything.
--               In the papers with sides (counts, dossier of goods, ITP) the inner role still says whose side he is on, the table whether he may act
-- The old question of each function is kept beside it under the name …_own. An administrator is asked the old way: he never signs for a side.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/023_money_goods_change_rule.sql (turning the switches off is enough)

do $d$ declare s text; f regprocedure; n text; d text; begin
  foreach s in array array['pst_can_view(uuid)', 'pst_can_write(uuid)', 'pst_can_approve(uuid)', 'chg_can_write_project(uuid)', 'cm_roles_in(uuid)', 'cm_has_role(uuid,text[])', 'cm_can_view(uuid)', 'cm_can_submit(uuid)',
      'cm_can_evaluate(uuid)', 'cm_can_manage_rules()', 'mtl_allows(uuid,text)', 'mtl_is_member(uuid)', 'mtl_can_configure()', 'mtl_has_role(uuid,text[])', 'mtl_side(uuid,text)', 'mtl_dossier_sees(uuid)', 'mtl_template_editor()', 'mtl_tpi_can(uuid)'] loop
    f := to_regprocedure('public.' || s); n := split_part(s, '(', 1);
    -- a database without the later files of material has no such function, and needs none
    if f is null then if s ~ '^mtl_(has_role|side|dossier_sees|template_editor|tpi_can)' then continue; end if; raise exception '% is missing', s; end if;
    if to_regprocedure('public.' || replace(s, '(', '_own(')) is not null then continue; end if;
    d := regexp_replace(pg_get_functiondef(f), '\m' || n || '\(', n || '_own(', 'g');
    if s in ('cm_has_role(uuid,text[])', 'cm_can_view(uuid)') then d := replace(d, 'cm_roles_in(', 'cm_roles_in_own('); end if;
    if s in ('cm_can_submit(uuid)', 'cm_can_evaluate(uuid)') then d := replace(d, 'cm_has_role(', 'cm_has_role_own('); end if;
    execute d; execute format('revoke all on function %s from public, anon, authenticated', replace(s, '(', '_own('));
  end loop;
end $d$;

create or replace function um_rule_modules() returns text[] language sql immutable set search_path to 'public' as $f$ select array['risk', 'issues', 'execution', 'scheduling', 'engineering', 'basicdesign', 'statements', 'change', 'material'] $f$;
/* the table is the one that answers for him in this module */
create or replace function um_by_table(p_module text) returns boolean language sql stable security definer set search_path to 'public' as $f$ select um_rule_on(p_module) and not is_admin_user() $f$;

------------------------------------------------------------------------------------------------ statements
create or replace function pst_can_view(p uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('statements') then um_may(p, 'statements', 'v') else pst_can_view_own(p) end $f$;
create or replace function pst_can_write(p uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('statements') then um_may(p, 'statements', 'e') else pst_can_write_own(p) end $f$;
create or replace function pst_can_approve(p uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('statements') then um_may(p, 'statements', 'f') else pst_can_approve_own(p) end $f$;
/* sends a statement back for correction; the approval itself is not his */
create or replace function pst_can_return(p uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('statements') then um_may(p, 'statements', 'r') else pst_can_approve_own(p) end $f$;
do $d$ declare d text; begin
  d := pg_get_functiondef('pst_set_status(uuid,text,text)'::regprocedure);
  if position('pst_can_return' in d) = 0 then
    d := regexp_replace(d, '(p_status = ''rejected'' and s\.status = ''submitted'' then\s+if not (?:coalesce\()?)pst_can_approve\(', '\1pst_can_return(');
    if position('pst_can_return' in d) = 0 then raise exception 'pst_set_status is not the one expected'; end if;
    execute d;
  end if;
end $d$;
/* what the page offers the signed-in person in this project */
create or replace function pst_my(p uuid) returns text language sql stable security definer set search_path to 'public' as
  $f$ select case when coalesce(pst_can_view(p), false) then concat('v', case when pst_can_write(p) then 'e' end, case when pst_can_return(p) then 'r' end, case when pst_can_approve(p) then 'a' end) else '' end $f$;

------------------------------------------------------------------------------------------------ change management
/* the names the routes use, from the positions a person holds in the project (and the ones given by name, as before) */
create or replace function cm_roles_in(p_project uuid) returns text[] language sql stable security definer set search_path to 'public' as $f$
  select case when um_by_table('change') then case when um_may(p_project, 'change', 'v') then (select coalesce(array_agg(distinct x), '{}') from (
      select unnest(cm_roles_in_own(p_project)) x
      union all select m.r from (select t.position_key k from master_project_team t where t.project_id = p_project and t.user_id = auth.uid() and (t.end_date is null or t.end_date >= current_date) and (t.start_date is null or t.start_date <= current_date)
          union select o.position_key from um_org_positions o join master_projects q on q.id = p_project where o.user_id = auth.uid() and (o.scope = 'all' or o.program_id = q.program_id) and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date)) h
        join (values ('contractor_pm', 'پیمانکار'), ('contractor_rep', 'پیمانکار'), ('consultant_pm', 'مشاور'), ('senior_supervisor', 'مشاور'), ('supervision_head', 'مشاور'), ('executive', 'مجری'), ('project_manager', 'مدیر پروژه'),
          ('project_control', 'مدیر کنترل پروژه'), ('project_control', 'مدیر برنامه‌ریزی و کنترل پروژه'), ('contract_affairs', 'مدیر امور پیمان'), ('engineering_head', 'مدیر مهندسی')) m(k, r) on m.k = h.k) z) else '{}'::text[] end
    else cm_roles_in_own(p_project) end $f$;
/* may he decide in one of these roles? */
create or replace function cm_has_role(p_project uuid, p_names text[]) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select case when um_by_table('change') then um_may(p_project, 'change', 'g') or (um_may(p_project, 'change', 'r') and cm_roles_in(p_project) && p_names) else cm_has_role_own(p_project, p_names) end $f$;
create or replace function cm_can_view(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('change') then um_may(p_project, 'change', 'v') else cm_can_view_own(p_project) end $f$;
create or replace function cm_can_submit(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('change') then um_may(p_project, 'change', 'e') or um_may(p_project, 'change', 'r') else cm_can_submit_own(p_project) end $f$;
create or replace function chg_can_write_project(target_project_id uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('change') then cm_can_submit(target_project_id) else chg_can_write_project_own(target_project_id) end $f$;
/* evaluates and runs a change: the consultant reviews from his own step of the route, not from here */
create or replace function cm_can_evaluate(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select case when um_by_table('change') then um_may(p_project, 'change', 'g') or um_may(p_project, 'change', 'f') or (um_may(p_project, 'change', 'r') and um_employer_side(p_project)) else cm_can_evaluate_own(p_project) end $f$;
/* the rules of the routes are one set for all projects */
create or replace function cm_can_manage_rules() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select case when um_by_table('change') then app_module_open('change') and (cm_can_manage_rules_own() or exists (select 1 from um_levels(auth.uid(), 'change') l where l.level = 'manage')) else cm_can_manage_rules_own() end $f$;
do $d$ declare d text; begin
  -- whoever carries a change out goes on seeing it
  alter policy chg_change_requests_select_authenticated on chg_change_requests using (cm_can_view(master_project_id) or (implementation_owner_id = (select auth.uid()) and (select um_rule_on('change'))));
  d := pg_get_functiondef('cm_my_notifications()'::regprocedure);
  if position('cm_has_role' in d) = 0 then
    d := regexp_replace(d, 's\.role_name = any \(cm_roles_in\(c\.master_project_id\)\)', 'cm_has_role(c.master_project_id, array[s.role_name])');
    if position('cm_has_role' in d) = 0 then raise exception 'cm_my_notifications is not the one expected'; end if;
    execute d;
  end if;
end $d$;
create or replace function cm_my_levels() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('rule', um_by_table('change'), 'rules', cm_can_manage_rules(), 'projects', case when um_by_table('change') then coalesce((select jsonb_object_agg(m.id, jsonb_build_object('roles', to_jsonb(cm_roles_in(m.id)), 'e', cm_can_submit(m.id),
    'v', cm_can_evaluate(m.id), 'r', um_may(m.id, 'change', 'r'), 'g', um_may(m.id, 'change', 'g'))) from master_projects m where um_may(m.id, 'change', 'v')), '{}') else '{}' end) $f$;

------------------------------------------------------------------------------------------------ material control
create or replace function mtl_allows(p_project uuid, p_action text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select case when um_by_table('material') then case
      when p_action = 'view' then um_may(p_project, 'material', 'v')
      when p_action in ('edit_items', 'edit_packages', 'submit_stage', 'post_txn', 'sync') then um_may(p_project, 'material', 'e')
      when p_action in ('review_stage', 'decide_discrepancy', 'review_change', 'approve_txn', 'inspect') then um_may(p_project, 'material', 'r')
      when p_action = 'raise' then um_may(p_project, 'material', 'e') or um_may(p_project, 'material', 'r')
      when p_action in ('approve_stage', 'approve_change', 'approve_baseline') then um_may(p_project, 'material', 'f')
      else um_may(p_project, 'material', 'g') end
    else mtl_allows_own(p_project, p_action) end $f$;
create or replace function mtl_is_member(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('material') then um_may(p_project, 'material', 'v') else mtl_is_member_own(p_project) end $f$;
/* asks the store for goods: whoever only looks does not */
create or replace function mtl_can_ask(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('material') then um_may(p_project, 'material', 'e') or um_may(p_project, 'material', 'r') else mtl_is_member_own(p_project) end $f$;
create or replace function mtl_can_configure() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select case when um_by_table('material') then app_module_open('material') and exists (select 1 from um_levels(auth.uid(), 'material') l where l.level = 'manage') else mtl_can_configure_own() end $f$;
/* the inner roles a person may act in now: the one he holds, if the table gives him the work of that role */
create or replace function mtl_roles_now(p_project uuid) returns text[] language sql stable security definer set search_path to 'public' as $f$
  select coalesce(array_agg(distinct r.role), '{}') from mtl_project_roles r where r.project_id = p_project and r.user_id = auth.uid() and r.active and (not um_by_table('material') or
    um_may(p_project, 'material', case when r.role in ('contractor', 'controller', 'storekeeper') then 'e' when r.role in ('consultant', 'inspector') then 'r' else 'f' end)) $f$;
do $d$ declare d text; begin
  if to_regprocedure('mtl_has_role_own(uuid,text[])') is not null then execute $q$create or replace function mtl_has_role(p_project uuid, p_roles text[]) returns boolean language sql stable security definer set search_path to 'public' as
    $f$ select case when um_by_table('material') then mtl_roles_now(p_project) && p_roles or ('manager' = any (p_roles) and um_may(p_project, 'material', 'g')) else mtl_has_role_own(p_project, p_roles) end $f$ $q$; end if;
  if to_regprocedure('mtl_side_own(uuid,text)') is not null then execute $q$create or replace function mtl_side(p_project uuid, p_side text) returns boolean language sql stable security definer set search_path to 'public' as
    $f$ select case when um_by_table('material') then (p_side in ('employer', 'manager') and um_may(p_project, 'material', 'g')) or mtl_side_own(p_project, p_side) and case p_side when 'contractor' then um_may(p_project, 'material', 'e') when 'consultant' then um_may(p_project, 'material', 'r')
      when 'maker' then um_may(p_project, 'material', 'e') or um_may(p_project, 'material', 'r') else um_may(p_project, 'material', 'f') end else mtl_side_own(p_project, p_side) end $f$ $q$; end if;
  if to_regprocedure('mtl_dossier_sees_own(uuid)') is not null then execute $q$create or replace function mtl_dossier_sees(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
    $f$ select mtl_dossier_sees_own(p_project) and (not um_by_table('material') or um_may(p_project, 'material', 'v') or mtl_inspector_of(p_project) is not null) $f$ $q$; end if;
  if to_regprocedure('mtl_template_editor_own()') is not null then execute $q$create or replace function mtl_template_editor() returns boolean language sql stable security definer set search_path to 'public' as
    $f$ select mtl_template_editor_own() and (not um_by_table('material') or exists (select 1 from um_levels(auth.uid(), 'material') l where l.level not in ('none', 'view'))) $f$ $q$; end if;
  if to_regprocedure('mtl_tpi_can_own(uuid)') is not null then execute $q$create or replace function mtl_tpi_can(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
    $f$ select case when um_by_table('material') then um_may(p_project, 'material', 'g') or mtl_side(p_project, 'manager') else mtl_tpi_can_own(p_project) end $f$ $q$; end if;
  -- the voucher is asked for by those who work in the store's papers
  for d in select pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'mtl_req_create' and p.prosrc ~ 'mtl_is_member\(' loop execute replace(d, 'mtl_is_member(', 'mtl_can_ask('); end loop;
  if not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'mtl_req_create' and prosrc ~ 'mtl_can_ask') then raise exception 'mtl_req_create is not the one expected'; end if;
end $d$;
/* the list of goods of one project is not shown to somebody who has the module in another. The statements read it too. While the switch is off: «yes», once per query */
do $p$ declare t record; begin
  for t in select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'master_project_id' and not a.attisdropped where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity and c.relname ~ '^mtl_' loop
    execute format(case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = t.relname and policyname = 'um_project_gate') then 'alter policy um_project_gate on %I' else 'create policy um_project_gate on %I as restrictive for select to authenticated' end
      || ' using ((select not um_by_table(''material'')) or master_project_id is null or master_project_id in (select um_open_projects(array[''material'', ''statements''])))', t.relname);
  end loop;
end $p$;
create or replace function mtl_my_levels() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('rule', um_by_table('material'), 'projects', case when um_by_table('material') then coalesce((select jsonb_object_agg(m.id, jsonb_build_object('l', concat('v', case when um_may(m.id, 'material', 'e') then 'e' end, case when um_may(m.id, 'material', 'r') then 'r' end,
    case when um_may(m.id, 'material', 'f') then 'f' end, case when um_may(m.id, 'material', 'g') then 'g' end), 'roles', to_jsonb(mtl_roles_now(m.id)))) from master_projects m where um_may(m.id, 'material', 'v')), '{}') else '{}' end) $f$;

------------------------------------------------------------------------------------------------ the page: what is true now, and the list
create or replace function um_level_letters(p_module text, p_level text) returns text language sql immutable set search_path to 'public' as $f$
  select case when p_module = 'issues' then case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'vewa' when 'manage' then 'vewag' else '' end
    when p_module in ('execution', 'scheduling', 'basicdesign', 'statements', 'material') then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'vr' when 'approve' then 'vra' when 'manage' then 'verag' else '' end
    when p_module = 'change' then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'ver' when 'approve' then 'vera' when 'manage' then 'verag' else '' end
    when p_module = 'engineering' then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'vr' when 'approve' then 'vr' when 'manage' then 'verg' else '' end
    else case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'vea' when 'manage' then 'veag' else '' end end $f$;
/* what the signed-in person can do now in one project of the three, by their own functions */
create or replace function um_three_now(p_module text, p uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case p_module
    when 'statements' then case when pst_can_view(p) then concat('v', case when pst_can_write(p) then 'e' end, case when pst_can_return(p) then 'r' end, case when pst_can_approve(p) then 'a' end,
      case when case when um_by_table('statements') then um_may(p, 'statements', 'g') else fin_can_configure() end then 'g' end) else '' end
    when 'change' then case when cm_can_view(p) then concat('v', case when cm_can_submit(p) then 'e' end, case when case when um_by_table('change') then um_may(p, 'change', 'r') else cm_can_evaluate(p) end then 'r' end,
      case when case when um_by_table('change') then um_may(p, 'change', 'f') else cm_roles_in(p) && (select array_agg(distinct s.role_name) from cm_route_steps s) end then 'a' end, case when cm_can_manage_rules() then 'g' end) else '' end
    when 'material' then case when case when um_by_table('material') then um_may(p, 'material', 'v') else rasta_user_can_access_master_project(p) or mtl_is_member(p) end then concat('v', case when mtl_allows(p, 'edit_items') or mtl_allows(p, 'post_txn') then 'e' end,
      case when mtl_allows(p, 'review_stage') or mtl_allows(p, 'approve_txn') then 'r' end, case when mtl_allows(p, 'approve_stage') then 'a' end, case when case when um_by_table('material') then um_may(p, 'material', 'g') else mtl_allows(p, '*') end then 'g' end) else '' end end $f$;
create or replace function um_now_letters(p_module text, p_source uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when p_module = 'risk' then case when rm_sees(p_source) then concat('v', case when rm_can_edit(p_source) then 'e' end, case when rm_can_approve(p_source) then 'a' end, case when rm_can_manage(p_source) then 'g' end) else '' end
    when p_module = 'issues' then case when im_sees(p_source) then concat('v', case when im_can_enter(p_source) then 'e' end, case when im_can_edit_all(p_source) then 'w' end, case when im_can_approve(p_source) then 'a' end, case when im_can_manage(p_source) then 'g' end) else '' end
    when p_module in ('statements', 'change', 'material') then um_three_now(p_module, p_source)
    else ex_now(p_module, p_source) end $f$;
create or replace function um_named_in(p_user uuid, p_module text, p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select case p_module when 'risk' then exists (select 1 from rm_risks k where k.project_id in (select um_module_projects(p_project, 'risk')) and p_user in (k.owner_id, k.response_owner_id))
    when 'issues' then exists (select 1 from im_issues k where k.project_id in (select um_module_projects(p_project, 'issues')) and p_user in (k.owner_id, k.pursuer_id, k.follow_up_id, k.approver_id, k.created_by))
    when 'change' then exists (select 1 from chg_change_requests k where k.master_project_id = p_project and k.implementation_owner_id = p_user) else false end $f$;
do $d$ declare d text; begin
  d := pg_get_functiondef('um_truth_rows(uuid)'::regprocedure);
  if position('um_three_now' in d) = 0 then
    d := regexp_replace(d, '\(''(material|statements|change)'', p\.id,[^\n]*\n', E'\n', 'g');
    d := replace(d, E'    union all\n    select ''issues'', p.id', E'    union all\n    select y.m, p.id, position(''v'' in y.l) > 0, position(''e'' in y.l) > 0, y.l ~ ''[ra]'', position(''g'' in y.l) > 0, false\n      from p cross join lateral (select k.m, um_three_now(k.m, p.id) l from (values (''material''), (''statements''), (''change'')) k(m) offset 0) y\n    union all\n    select ''issues'', p.id');
    if position('um_three_now' in d) = 0 or d ~ '\(''(material|statements|change)'', p\.id' then raise exception 'um_truth_rows is not the one expected'; end if;
    execute d;
  end if;
end $d$;

revoke all on function um_by_table(text), pst_can_return(uuid), pst_my(uuid), cm_my_levels(), mtl_can_ask(uuid), mtl_roles_now(uuid), mtl_my_levels(), um_three_now(text, uuid), um_now_letters(text, uuid), um_level_letters(text, text) from public, anon, authenticated;
grant execute on function um_by_table(text), pst_can_return(uuid), pst_my(uuid), cm_my_levels(), mtl_can_ask(uuid), mtl_my_levels() to authenticated;
notify pgrst, 'reload schema';
