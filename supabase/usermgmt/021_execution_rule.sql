-- 021: execution, scheduling, detail engineering and basic design follow the table of positions (018) — one switch for the four, because they
-- share one set of roles. Off until the admin, having seen the list, turns it on.
-- Here «review» stays apart from «approve»: the consultant reviews a daily report, the employer approves the baseline. Letters of a level:
--   v see · e enter and send · r review, return, reopen, measure, assess a delay · f the final approval · g manage · (a = r, as the first two modules read it)
-- In the design modules the side of the project decides which review it is: the consultant decides on a detail document, the employer gives an
-- opinion on it; the operator's «entry» is his remarks, never the documents themselves.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/021_execution_rule.sql

create or replace function um_rule_on(p_module text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select um_position_access_on() and coalesce((select (value ->> case when p_module in ('scheduling', 'engineering', 'basicdesign') then 'execution' else p_module end)::boolean from um_config where key = 'module_rules'), false) $f$;
create or replace function um_rule_modules() returns text[] language sql immutable set search_path to 'public' as $f$ select array['risk', 'issues', 'execution', 'scheduling', 'engineering', 'basicdesign'] $f$;
create or replace function um_set_module_rule(p_module text, p_on boolean) returns void language plpgsql security definer set search_path to 'public' as $f$
declare k text := case when p_module in ('scheduling', 'engineering', 'basicdesign') then 'execution' else p_module end;
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if not p_module = any (um_rule_modules()) then raise exception 'unknown_module'; end if;
  if p_on and not um_position_access_on() then raise exception 'position_rule_off'; end if;
  insert into um_config (key, value, updated_at, updated_by) values ('module_rules', jsonb_build_object(k, p_on), now(), auth.uid())
    on conflict (key) do update set value = um_config.value || excluded.value, updated_at = now(), updated_by = auth.uid();
  insert into um_audit (actor, target_user, action, detail) values (auth.uid(), null, 'module_rule', jsonb_build_object('module', k, 'on', p_on));
end $f$;

-- the levels as they stand in the table (seven); the letters say what each opens
create or replace function um_hand_level(p_user uuid, p_module text) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when exists (select 1 from rasta_user_permission_overrides o join rasta_permissions q on q.id = o.permission_id where o.user_id = p_user and q.module_key = p_module and (o.expires_at is null or o.expires_at > now()))
      or exists (select 1 from rasta_user_roles ur join rasta_role_permissions rp on rp.role_id = ur.role_id join rasta_permissions q on q.id = rp.permission_id where ur.user_id = p_user and q.module_key = p_module and not exists (select 1 from um_side_roles s where s.role_id = ur.role_id))
    then (select l.level from unnest(array['manage', 'approve', 'review', 'submit', 'entry', 'view']) with ordinality l(level, n)
      where (select bool_and(rasta_has_permission(p_user, p_module, q.action)) from rasta_permissions q where q.module_key = p_module and q.action = any (um_level_actions(l.level))) order by l.n limit 1) end $f$;
create or replace function um_levels(p_user uuid, p_module text) returns table (project_id uuid, level text) language plpgsql stable security definer set search_path to 'public' as $f$
declare h text;
begin
  if not um_module_open_for(p_user, p_module) then return; end if;
  h := um_hand_level(p_user, p_module);
  if h is not null then return query select m.id, h from master_projects m where rasta_direct_project_access(p_user, m.id); return; end if;
  return query
    select distinct x.pid, a.level from (
      select t.position_key k, t.project_id pid from master_project_team t where t.user_id = p_user and (t.end_date is null or t.end_date >= current_date) and (t.start_date is null or t.start_date <= current_date)
      union all select o.position_key, m.id from um_org_positions o join master_projects m on o.scope = 'all' or m.program_id = o.program_id where o.user_id = p_user and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date)) x
    join um_position_access a on a.position_key = x.k and a.module_key = p_module where a.level <> 'none';
end $f$;
create or replace function um_level_flags(p_level text) returns text language sql immutable set search_path to 'public' as
  $f$ select case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'var' when 'approve' then 'varf' when 'manage' then 'veagrf' else '' end $f$;

/* the projects a module is open in for the signed-in person: asked once per query by the policies below */
create or replace function um_open_projects(p_modules text[]) returns setof uuid language sql stable security definer set search_path to 'public' as
  $f$ select m.id from master_projects m where exists (select 1 from unnest(p_modules) k where um_may(m.id, k, 'v')) $f$;
/* does he stand on the employer's side in this project? */
create or replace function um_employer_side(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from master_project_team t join um_positions q on q.key = t.position_key where t.project_id = p_project and t.user_id = auth.uid() and q.side = 'employer')
    or exists (select 1 from um_org_positions o join um_positions q on q.key = o.position_key join master_projects m on m.id = p_project where o.user_id = auth.uid() and q.side = 'employer' and (o.scope = 'all' or o.program_id = m.program_id) and (o.end_date is null or o.end_date >= current_date)) $f$;

------------------------------------------------------------------------------------------------ the questions the four modules ask
create or replace function ex_allows(p_project uuid, p_action text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and (is_admin_user() or case when um_rule_on('execution') then
      case when p_action in ('record', 'submit', 'edit_activities', 'edit_baseline', 'notice') then um_may(p_project, 'execution', 'e')
        when p_action in ('review', 'reopen', 'measure', 'assess_delay') then um_may(p_project, 'execution', 'r')
        when p_action in ('manage_gaps', 'raise') then um_may(p_project, 'execution', 'e') or um_may(p_project, 'execution', 'r')
        when p_action in ('approve_activity', 'approve_baseline') then um_may(p_project, 'execution', 'f')
        else um_may(p_project, 'execution', 'g') end
    else exists (select 1 from ex_project_roles r where r.project_id = p_project and r.user_id = auth.uid() and r.active
        and (r.role = 'manager' or exists (select 1 from jsonb_array_elements_text(coalesce((select values_json -> 'rolePerms' -> r.role from ex_settings where project_id = p_project), ex_default_perms() -> r.role, '[]'::jsonb)) a(x) where a.x in ('*', p_action)))) end) $f$;
create or replace function ex_can_configure(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and (is_admin_user() or case when um_rule_on('execution') then um_may(p_project, 'execution', 'g')
    else rasta_has_permission(auth.uid(), 'execution', 'configure') or exists (select 1 from ex_project_roles where project_id = p_project and user_id = auth.uid() and role = 'manager' and active) end) $f$;
/* whose turn it is in a paper's flow: the role still says it, but only for somebody the table lets work here */
create or replace function ex_has_role(p_project uuid, p_roles text[]) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and (is_admin_user() or case when um_rule_on('execution') then
      um_may(p_project, 'execution', 'g') or (exists (select 1 from ex_project_roles r where r.project_id = p_project and r.user_id = auth.uid() and r.active and r.role = any (p_roles))
        and exists (select 1 from unnest(array['execution', 'engineering', 'basicdesign']) m where um_may(p_project, m, 'e') or um_may(p_project, m, 'r')))
    else exists (select 1 from ex_project_roles r where r.project_id = p_project and r.user_id = auth.uid() and r.active and (r.role = 'manager' or r.role = any (p_roles))) end) $f$;
create or replace function ex_can_view(p_project uuid) returns boolean language plpgsql stable security definer set search_path to 'public' as $f$
declare k text := 'exv.v' || replace(coalesce(p_project::text, 'x'), '-', '') || replace(coalesce(auth.uid()::text, 'x'), '-', ''); v text; r boolean; u boolean := um_rule_on('execution');
begin
  if u then k := k || 'u'; end if;
  v := current_setting(k, true);
  if v <> '' then return v = 't'; end if;
  if u then
    r := auth.uid() is not null and (is_admin_user() or comp_is_module_admin()
      or exists (select 1 from unnest(array['execution', 'scheduling', 'weldqc', 'stationpiping', 'testing', 'material', 'statements', 'engineering', 'basicdesign', 'executive', 'reporting']) m where um_may(p_project, m, 'v')));
  else
    r := auth.uid() is not null and (
         is_admin_user() or comp_is_module_admin()
      or exists (select 1 from ex_project_roles x where x.project_id = p_project and x.user_id = auth.uid() and x.active)
      or exists (select 1 from mtl_project_roles x where x.project_id = p_project and x.user_id = auth.uid() and x.active)
      or (rasta_user_can_access_master_project(p_project)
          and my_module_any(array['execution', 'scheduling', 'weldqc', 'stationpiping', 'testing', 'material',
                                  'statements', 'engineering', 'basicdesign', 'executive', 'reporting'])));
  end if;
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $f$;

create or replace function sch_can_edit(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('scheduling') then um_may(p_project, 'scheduling', 'e') else ex_allows(p_project, 'edit_baseline') or ex_can_configure(p_project) end $f$;
create or replace function sch_can_review(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('scheduling') then um_may(p_project, 'scheduling', 'r') else ex_allows(p_project, 'review') or ex_can_configure(p_project) end $f$;
create or replace function sch_can_approve(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('scheduling') then um_may(p_project, 'scheduling', 'f') else ex_allows(p_project, 'approve_baseline') or ex_can_configure(p_project) end $f$;

create or replace function ex_bd_can_write(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(case when um_rule_on('basicdesign') then um_may(p, 'basicdesign', 'g') or (um_may(p, 'basicdesign', 'e') and not ex_bd_is_operator(p))
    else ex_can_configure(p) or ex_has_role(p, array['designer']) end, false) $f$;
create or replace function ex_bd_can_approve(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(case when um_rule_on('basicdesign') then um_may(p, 'basicdesign', 'f')
    else ex_can_configure(p) or ex_has_role(p, array['employer', 'approver'])
      or exists (select 1 from master_project_team t where t.project_id = p and t.user_id = auth.uid() and t.position_key = 'engineering_head') end, false) $f$;
create or replace function ex_bd_can_waive(p uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select coalesce(case when um_rule_on('basicdesign') then um_may(p, 'basicdesign', 'g') else ex_can_configure(p) or ex_has_role(p, array['approver']) end, false) $f$;

create or replace function ex_dd_can_write(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(case when um_rule_on('engineering') then um_may(p, 'engineering', 'g') or (um_may(p, 'engineering', 'e') and not ex_dd_is_operator(p))
    else ex_can_configure(p) or ex_has_role(p, array['contractor']) end, false) $f$;
/* where the consultant's own chief is named in the project, the last word on a document stays his */
create or replace function ex_dd_can_approve(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(case when um_rule_on('engineering') then um_may(p, 'engineering', 'g') or (um_may(p, 'engineering', 'r') and not um_employer_side(p)
      and (exists (select 1 from master_project_team t where t.project_id = p and t.user_id = auth.uid() and t.position_key in ('consultant_pm', 'senior_supervisor'))
        or not exists (select 1 from master_project_team t where t.project_id = p and t.user_id is not null and t.position_key in ('consultant_pm', 'senior_supervisor'))))
    else ex_can_configure(p) or exists (select 1 from master_project_team t where t.project_id = p and t.user_id = auth.uid() and t.position_key in ('consultant_pm', 'senior_supervisor') and ex_has_role(p, array['consultant', 'supervision']))
      or (ex_has_role(p, array['consultant', 'supervision']) and not exists (select 1 from master_project_team t where t.project_id = p and t.user_id is not null and t.position_key in ('consultant_pm', 'senior_supervisor'))) end, false) $f$;
create or replace function ex_dd_may_opine(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(case when um_rule_on('engineering') then um_may(p, 'engineering', 'g') or (um_may(p, 'engineering', 'r') and um_employer_side(p))
    else ex_can_configure(p) or ex_has_role(p, array['employer', 'approver']) or exists (select 1 from master_project_team t where t.project_id = p and t.user_id = auth.uid() and t.position_key = 'engineering_head') end, false) $f$;
/* the list of detail documents and the work packages: kept by whoever may enter in detail engineering */
create or replace function ex_eng_may_edit(p uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select coalesce(case when um_rule_on('engineering') then ex_dd_can_write(p) else ex_allows(p, 'edit_activities') or ex_can_configure(p) end, false) $f$;
create or replace function ex_eng_may_review(p uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select coalesce(case when um_rule_on('engineering') then ex_dd_can_approve(p) else ex_has_role(p, array['supervision', 'consultant']) or ex_can_configure(p) end, false) $f$;
create or replace function ex_pkg_can(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$ select ex_eng_may_edit(p) $f$;

do $d$ declare n text; d text; o text; begin
  foreach n in array array['ex_doc_submit', 'ex_doc_transition', 'ex_doc_undo', 'ex_doc_review'] loop
    d := pg_get_functiondef((select oid from pg_proc where pronamespace = 'public'::regnamespace and proname = n)); o := d;
    d := regexp_replace(d, 'ex_allows\(d\.project_id, ''edit_activities''\)\s+or\s+ex_can_configure\(d\.project_id\)', 'ex_eng_may_edit(d.project_id)', 'g');
    d := regexp_replace(d, 'ex_has_role\(d\.project_id, array\[''supervision'',\s*''consultant''\]\)\s+or\s+ex_can_configure\(d\.project_id\)', 'ex_eng_may_review(d.project_id)', 'g');
    if d <> o then execute d; elsif position('ex_eng_may_' in d) = 0 then raise exception '% is not the one expected', n; end if;
  end loop;
end $d$;

do $p$ declare t record; begin
  alter policy merged_insert on ex_eng_docs with check (case when stream = 'basic' then ex_bd_can_write(project_id) else ex_eng_may_edit(project_id) end);
  alter policy merged_update on ex_eng_docs using (case when stream = 'basic' then ex_bd_can_write(project_id) else ex_eng_may_edit(project_id) end) with check (case when stream = 'basic' then ex_bd_can_write(project_id) else ex_eng_may_edit(project_id) end);
  alter policy merged_delete on ex_eng_docs using (case when stream = 'basic' then ex_bd_can_write(project_id) else ex_eng_may_edit(project_id) end);
  -- a module open in one project does not show another project's rows. While the switch is off the first half answers «yes» once per query.
  for t in select p.tablename, (select array_agg(distinct x[1]) from regexp_matches(p.qual, 'app_module_open\(''(\w+)''', 'g') x) mods from pg_policies p join pg_attribute a on a.attrelid = to_regclass(format('public.%I', p.tablename)) and a.attname = 'project_id' and not a.attisdropped
      where p.schemaname = 'public' and p.policyname = 'app_module_gate' and p.tablename ~ '^(ex|sch)_' loop
    if 'basicdesign' = any (t.mods) and 'execution' = any (t.mods) then t.mods := array['execution', 'engineering', 'basicdesign']; end if;
    if t.mods <@ array['execution', 'scheduling', 'engineering', 'basicdesign'] then
      -- the plan and the quality pages stand on the execution register too
      if t.mods = array['execution'] then t.mods := array['execution', 'scheduling', 'weldqc', 'stationpiping', 'testing', 'material', 'statements', 'engineering', 'basicdesign', 'executive', 'reporting']; end if;
      if t.tablename = 'ex_project_roles' then continue; end if;
      execute format(case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = t.tablename and policyname = 'um_project_gate') then 'alter policy um_project_gate on %I' else 'create policy um_project_gate on %I as restrictive for select to authenticated' end || ' using ((select not um_rule_on(''execution'') or is_admin_user() or comp_is_module_admin()) or project_id is null or project_id in (select um_open_projects(%L::text[])))', t.tablename, t.mods);
    end if;
  end loop;
end $p$;

------------------------------------------------------------------------------------------------ the page: what is true now, and the list
create or replace function um_letters(p text) returns text language sql immutable set search_path to 'public' as
  $f$ select coalesce(string_agg(l, '' order by n), '') from unnest(array['v', 'e', 'w', 'r', 'a', 'g']) with ordinality x(l, n) where position(l in coalesce(p, '')) > 0 $f$;
create or replace function um_level_letters(p_module text, p_level text) returns text language sql immutable set search_path to 'public' as $f$
  select case when p_module = 'issues' then case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'vewa' when 'manage' then 'vewag' else '' end
    when p_module in ('execution', 'scheduling') then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'vr' when 'approve' then 'vra' when 'manage' then 'verag' else '' end
    when p_module = 'engineering' then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'vr' when 'approve' then 'vr' when 'manage' then 'verg' else '' end
    when p_module = 'basicdesign' then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'vr' when 'approve' then 'vra' when 'manage' then 'verag' else '' end
    else case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'va' when 'manage' then 'veag' else '' end end $f$;
/* what the signed-in person can do now in one project of the four, by their own functions */
create or replace function ex_now(p_module text, p uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when not (ex_can_view(p) and (not um_rule_on('execution') or um_may(p, p_module, 'v'))) then '' else concat('v', case p_module
    when 'execution' then concat(case when ex_allows(p, 'record') then 'e' end, case when ex_allows(p, 'review') then 'r' end, case when ex_allows(p, 'approve_baseline') then 'a' end, case when ex_can_configure(p) then 'g' end)
    when 'scheduling' then concat(case when sch_can_edit(p) then 'e' end, case when sch_can_review(p) then 'r' end, case when sch_can_approve(p) then 'a' end, case when case when um_rule_on('scheduling') then um_may(p, 'scheduling', 'g') else ex_can_configure(p) end then 'g' end)
    when 'engineering' then concat(case when ex_dd_can_write(p) or ex_eng_may_edit(p) or ex_dd_is_operator(p) then 'e' end,
      case when ex_dd_can_approve(p) or ex_dd_may_opine(p) or (um_rule_on('engineering') and um_may(p, 'engineering', 'r')) then 'r' end, case when case when um_rule_on('engineering') then um_may(p, 'engineering', 'g') else ex_can_configure(p) end then 'g' end)
    when 'basicdesign' then concat(case when ex_bd_can_write(p) or ex_bd_is_operator(p) then 'e' end, case when ex_bd_can_approve(p) or (um_rule_on('basicdesign') and um_may(p, 'basicdesign', 'r')) or exists (select 1 from ex_bd_signers(p) s where s.user_id = auth.uid() and s.seq > 1) then 'r' end,
      case when ex_bd_can_approve(p) then 'a' end, case when case when um_rule_on('basicdesign') then um_may(p, 'basicdesign', 'g') else ex_can_configure(p) end then 'g' end) end) end $f$;
create or replace function um_now_letters(p_module text, p_source uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when p_module = 'risk' then case when rm_sees(p_source) then concat('v', case when rm_can_edit(p_source) then 'e' end, case when rm_can_approve(p_source) then 'a' end, case when rm_can_manage(p_source) then 'g' end) else '' end
    when p_module = 'issues' then case when im_sees(p_source) then concat('v', case when im_can_enter(p_source) then 'e' end, case when im_can_edit_all(p_source) then 'w' end, case when im_can_approve(p_source) then 'a' end, case when im_can_manage(p_source) then 'g' end) else '' end
    else ex_now(p_module, p_source) end $f$;
/* the module's own projects that belong to a project of the platform */
create or replace function um_source_projects(p_project uuid, p_module text) returns setof uuid language sql stable security definer set search_path to 'public' as
  $f$ select s from um_module_projects(p_project, p_module) s where p_module in ('risk', 'issues') union all select p_project where p_module not in ('risk', 'issues') $f$;

do $d$ declare d text; o text; begin
  d := pg_get_functiondef('um_module_rule_impact(text)'::regprocedure); o := d;
  d := replace(d, 'um_module_projects(mp.id, p_module)', 'um_source_projects(mp.id, p_module)');
  d := replace(d, 'um_module_projects(l.project_id, p_module)', 'um_source_projects(l.project_id, p_module)');
  if position('um_source_projects' in d) = 0 then raise exception 'um_module_rule_impact is not the one expected'; end if;
  if d <> o then execute d; end if;
  d := pg_get_functiondef('um_truth_rows(uuid)'::regprocedure); o := d;
  if position('ex_now' in d) = 0 then
    d := regexp_replace(d, '\(''execution'', p\.id,[^\n]*\n\s*\(''scheduling'', p\.id,[^\n]*\n', E'\n');
    d := regexp_replace(d, '\(''engineering'', p\.id,[^\n]*\n\s*\(''basicdesign'', p\.id,[^\n]*\n', E'\n');
    d := replace(d, E'    union all\n    select ''issues'', p.id', E'    union all\n    select y.m, p.id, position(''v'' in y.l) > 0, position(''e'' in y.l) > 0, y.l ~ ''[ra]'', position(''g'' in y.l) > 0, false\n      from p cross join lateral (select k.m, ex_now(k.m, p.id) l from (values (''execution''), (''scheduling''), (''engineering''), (''basicdesign'')) k(m) offset 0) y\n    union all\n    select ''issues'', p.id');
    if position('ex_now' in d) = 0 or d ~ '\(''(execution|scheduling|engineering|basicdesign)'', p\.id' then raise exception 'um_truth_rows is not the one expected'; end if;
    execute d;
  end if;
end $d$;

create or replace function ex_my_levels() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('rule', um_rule_on('execution'), 'projects', case when um_rule_on('execution') then coalesce((select jsonb_object_agg(m.id, jsonb_build_object('x', concat('v', case when um_may(m.id, 'execution', 'e') then 'e' end, case when um_may(m.id, 'execution', 'r') then 'r' end,
      case when um_may(m.id, 'execution', 'f') then 'f' end, case when um_may(m.id, 'execution', 'g') then 'g' end), 'd', case when ex_eng_may_edit(m.id) then 'e' else '' end)) from master_projects m where um_may(m.id, 'execution', 'v') or um_may(m.id, 'engineering', 'v')), '{}') else '{}' end) $f$;

revoke all on function um_open_projects(text[]), um_employer_side(uuid), ex_eng_may_edit(uuid), ex_eng_may_review(uuid), ex_now(text, uuid), um_source_projects(uuid, text), ex_my_levels(), um_hand_level(uuid, text), um_levels(uuid, text), um_level_flags(text), um_level_letters(text, text), um_now_letters(text, uuid), um_letters(text) from public, anon, authenticated;
grant execute on function um_open_projects(text[]), um_employer_side(uuid), ex_eng_may_edit(uuid), ex_eng_may_review(uuid), ex_my_levels() to authenticated;
notify pgrst, 'reload schema';
