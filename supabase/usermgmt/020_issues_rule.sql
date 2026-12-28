-- 020: the second module that can follow the table of positions (018): issues and actions. Off until the admin, having seen the list, turns it on.
-- With the switch on, in each project: view = sees · entry = registers issues and works on those in his own name · approve = also edits other
-- people's issues and gives the approver's decision (never on an issue he is himself to carry out) · manage = everything.
-- Whoever is named on an issue sees it and works on it, as before. im_is_project_member keeps its old meaning: other modules lean on it.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/020_issues_rule.sql

create or replace function im_may(p_project uuid, p_what text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from (select ip.master_ref_id m from im_projects ip where ip.id = p_project and ip.master_ref_id is not null
    union select x.master_project_id from rasta_project_mappings x where x.source_module = 'issues' and x.source_project_id = p_project and x.status = 'confirmed') y where um_may(y.m, 'issues', p_what)) $f$;
create or replace function im_sees(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('issues') then im_may(p_project, 'v') else im_is_project_member(p_project) or rasta_scope_ok_for_source('issues', p_project) end $f$;
/* registers an issue or a decision */
create or replace function im_can_enter(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('issues') then im_may(p_project, 'e') or im_may(p_project, 'a') else im_is_project_member(p_project) end $f$;
/* changes an issue that is not in his own name */
create or replace function im_can_edit_all(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('issues') then im_may(p_project, 'a') else im_can_manage(p_project) or exists (select 1 from im_project_members m where m.project_id = p_project and m.user_id = auth.uid()) end $f$;
/* decides in the approver's place; before the rule only the one named on the issue and the manager could */
create or replace function im_can_approve(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('issues') then im_may(p_project, 'a') else im_can_manage(p_project) end $f$;
create or replace function im_can_manage(p_project_id uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_rule_on('issues') then im_may(p_project_id, 'g') else coalesce(im_project_role(p_project_id) = 'admin', false) or im_team_manager(p_project_id, auth.uid()) end $f$;

create or replace function im_can_see_issue(p_issue_id uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from im_issues i where i.id = p_issue_id and (is_admin_user() or auth.uid() in (i.pursuer_id, i.approver_id, i.owner_id, i.follow_up_id)
    or (um_rule_on('issues') and i.created_by = auth.uid()) or im_sees(i.project_id))) $f$;
create or replace function im_can_see_decision(p_project uuid, p_issue uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select is_admin_user() or case when um_rule_on('issues') then im_may(p_project, 'v') else im_is_project_member(p_project) end or (p_issue is not null and im_can_see_issue(p_issue)) $f$;
create or replace function im_can_write_issue(p_issue_id uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from im_issues i where i.id = p_issue_id and auth.uid() is not null and (is_admin_user() or im_can_manage(i.project_id)
    or auth.uid() in (i.owner_id, i.pursuer_id, i.follow_up_id, i.approver_id, i.created_by)
    or exists (select 1 from im_issue_people x where x.issue_id = i.id and x.user_id = auth.uid())
    or exists (select 1 from im_issue_tasks t where t.issue_id = i.id and auth.uid() in (t.executor_id, t.accountable_id, t.approver_id))
    or im_can_edit_all(i.project_id))) $f$;
create or replace function im_actor_roles(p_issue im_issues) returns text[] language sql stable security definer set search_path to 'public' as $f$
  select array_remove(array[
    case when is_admin_user() or im_can_manage(p_issue.project_id) then 'admin' end,
    case when p_issue.owner_id = auth.uid() then 'owner' end,
    case when p_issue.pursuer_id = auth.uid() then 'pursuer' end,
    case when p_issue.approver_id = auth.uid() or (um_rule_on('issues') and p_issue.pursuer_id is distinct from auth.uid() and im_can_approve(p_issue.project_id)) then 'approver' end,
    case when p_issue.follow_up_id = auth.uid() then 'follow_up' end,
    case when case when um_rule_on('issues') then im_may(p_issue.project_id, 'v') else im_is_project_member(p_issue.project_id) end then 'member' end], null) $f$;

do $p$ declare named text := '(um_rule_on(''issues'') and (select auth.uid()) in (owner_id, pursuer_id, follow_up_id, approver_id, created_by))'; begin
  execute 'alter policy im_issues_select_member on im_issues using (im_sees(project_id) or is_admin_user() or ' || named || ')';
  alter policy im_issues_insert_member on im_issues with check (im_can_enter(project_id) or is_admin_user());
  -- a person named on an issue also has to see the name of its project
  alter policy im_projects_select_member on im_projects using (im_sees(id) or is_admin_user() or (um_rule_on('issues') and exists (select 1 from im_issues i where i.project_id = im_projects.id and (select auth.uid()) in (i.owner_id, i.pursuer_id, i.follow_up_id, i.approver_id, i.created_by))));
  alter policy im_members_select_member on im_project_members using (is_admin_user() or case when um_rule_on('issues') then im_may(project_id, 'v') else im_is_project_member(project_id) end);
  alter policy merged_insert on im_decisions with check (im_can_enter(project_id) or is_admin_user());
  alter policy merged_update on im_decisions using (im_can_enter(project_id) or is_admin_user()) with check (im_can_enter(project_id) or is_admin_user());
  alter policy merged_delete on im_decisions using (im_can_enter(project_id) or is_admin_user());
  alter policy merged_select on im_decisions using (is_admin_user() or im_can_see_decision(project_id, issue_id));
  alter policy merged_insert on im_decision_options with check (exists (select 1 from im_decisions d where d.id = im_decision_options.decision_id and (im_can_enter(d.project_id) or is_admin_user()) and d.status in ('draft', 'pending')));
  alter policy merged_update on im_decision_options using (exists (select 1 from im_decisions d where d.id = im_decision_options.decision_id and (im_can_enter(d.project_id) or is_admin_user()) and d.status in ('draft', 'pending')))
    with check (exists (select 1 from im_decisions d where d.id = im_decision_options.decision_id and (im_can_enter(d.project_id) or is_admin_user()) and d.status in ('draft', 'pending')));
  alter policy merged_delete on im_decision_options using (exists (select 1 from im_decisions d where d.id = im_decision_options.decision_id and (im_can_enter(d.project_id) or is_admin_user()) and d.status in ('draft', 'pending')));
  alter policy merged_select on im_decision_options using (exists (select 1 from im_decisions d where d.id = im_decision_options.decision_id and im_can_see_decision(d.project_id, d.issue_id)));
  alter policy im_lessons_insert on im_lessons with check (created_by = (select auth.uid()) and status = 'draft' and (project_id is null or im_can_enter(project_id) or is_admin_user()));
end $p$;

/* the functions that had the old question written inside */
do $d$ declare d text; begin
  d := pg_get_functiondef('enforce_issue_approval_transition()'::regprocedure);
  if position('im_can_approve' in d) = 0 then
    d := regexp_replace(d, 'or im_can_manage\(new\.project_id\)', 'or im_can_manage(new.project_id) or im_can_approve(new.project_id)');
    if position('im_can_approve' in d) = 0 then raise exception 'enforce_issue_approval_transition is not the one expected'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('im_people(uuid)'::regprocedure);
  if position('im_sees' in d) = 0 then
    d := replace(d, 'not (im_is_project_member(p_project) or is_admin_user())', 'not (case when um_rule_on(''issues'') then im_sees(p_project) else im_is_project_member(p_project) end or is_admin_user())');
    if position('im_sees' in d) = 0 then raise exception 'im_people is not the one expected'; end if;
    execute d;
  end if;
  d := pg_get_functiondef((select oid from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_can'));
  if position('im_sees' in d) = 0 then
    d := replace(d, 'when ''view'' then im_is_project_member(s)', 'when ''view'' then case when um_rule_on(''issues'') then im_sees(s) else im_is_project_member(s) end');
    if position('im_sees' in d) = 0 then raise exception 'app_can is not the one expected'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('um_truth_rows(uuid)'::regprocedure);
  if position('im_sees' in d) = 0 then
    d := replace(d, $a$bool_or(im_is_project_member(s.s) or rasta_scope_ok_for_source('issues', s.s)), bool_or(im_is_project_member(s.s)), bool_or(im_project_role(s.s) in ('admin', 'approver'))$a$, 'bool_or(im_sees(s.s)), bool_or(im_can_enter(s.s)), bool_or(im_can_approve(s.s))');
    if position('im_sees' in d) = 0 then raise exception 'um_truth_rows is not the one expected'; end if;
    execute d;
  end if;
end $d$;

/* what the signed-in person may do in each issues project */
create or replace function im_my_levels() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('rule', um_rule_on('issues'), 'projects', case when um_rule_on('issues') then coalesce((select jsonb_object_agg(p.id, jsonb_build_object('e', im_can_enter(p.id), 'a', im_can_approve(p.id), 'g', im_can_manage(p.id))) from im_projects p where im_may(p.id, 'v')), '{}') else '{}' end) $f$;

------------------------------------------------------------------------------------------------ the list of who gains and who loses, for more than one module
create or replace function um_rule_modules() returns text[] language sql immutable set search_path to 'public' as $f$ select array['risk', 'issues'] $f$;
/* what a level means in a module, as letters: v see · e enter · w edit other people's · a approve · g manage */
create or replace function um_level_letters(p_module text, p_level text) returns text language sql immutable set search_path to 'public' as $f$
  select case p_module when 'issues' then case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'vewa' when 'manage' then 'vewag' else '' end
    else case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'va' when 'manage' then 'veag' else '' end end $f$;
/* what the signed-in person can do now in one project of the module, by its own functions */
create or replace function um_now_letters(p_module text, p_source uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case p_module
    when 'risk' then case when rm_sees(p_source) then concat('v', case when rm_can_edit(p_source) then 'e' end, case when rm_can_approve(p_source) then 'a' end, case when rm_can_manage(p_source) then 'g' end) else '' end
    when 'issues' then case when im_sees(p_source) then concat('v', case when im_can_enter(p_source) then 'e' end, case when im_can_edit_all(p_source) then 'w' end, case when im_can_approve(p_source) then 'a' end, case when im_can_manage(p_source) then 'g' end) else '' end
    else '' end $f$;
create or replace function um_named_in(p_user uuid, p_module text, p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select case p_module
    when 'risk' then exists (select 1 from rm_risks k where k.project_id in (select um_module_projects(p_project, 'risk')) and p_user in (k.owner_id, k.response_owner_id))
    when 'issues' then exists (select 1 from im_issues k where k.project_id in (select um_module_projects(p_project, 'issues')) and p_user in (k.owner_id, k.pursuer_id, k.follow_up_id, k.approver_id, k.created_by))
    else false end $f$;
create or replace function um_letters(p text) returns text language sql immutable set search_path to 'public' as
  $f$ select coalesce(string_agg(l, '' order by n), '') from unnest(array['v', 'e', 'w', 'a', 'g']) with ordinality x(l, n) where position(l in coalesce(p, '')) > 0 $f$;

create or replace function um_module_rule_impact(p_module text) returns jsonb language plpgsql volatile security definer set search_path to 'public' as $f$
declare u record; r jsonb := '[]'; one jsonb; c1 text := current_setting('request.jwt.claims', true); c2 text := current_setting('request.jwt.claim.sub', true); n int := 0;
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if not p_module = any (um_rule_modules()) then raise exception 'unknown_module'; end if;
  if um_rule_on(p_module) then return jsonb_build_object('on', true, 'base', true, 'people', '[]'::jsonb, 'compared', 0); end if;
  -- with the rule of positions off the levels mean nothing yet, and the list would mislead
  if not um_position_access_on() then return jsonb_build_object('on', false, 'base', false, 'people', '[]'::jsonb, 'compared', 0); end if;
  for u in select p.id, coalesce(nullif(p.full_name, ''), p.email) name from profiles p where not coalesce(p.is_admin, false) and coalesce(p.account_status, 'active') = 'active' order by 2 loop
    perform set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u.id::text, true);
    n := n + 1;
    with gate as materialized (select app_module_open(p_module) o),
    was as materialized (select mp.id pid, um_letters(string_agg(um_now_letters(p_module, s.s), '')) b from master_projects mp cross join lateral um_module_projects(mp.id, p_module) s(s) where (select o from gate) group by 1),
    now_ as materialized (select l.project_id pid, um_letters(string_agg(um_level_letters(p_module, l.level), '')) f from um_levels(u.id, p_module) l where exists (select 1 from um_module_projects(l.project_id, p_module)) group by 1),
    x as (select coalesce(w.pid, k.pid) pid, coalesce(w.b, '') b, coalesce(k.f, '') f from was w full join now_ k on k.pid = w.pid)
    select jsonb_agg(jsonb_build_object('project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), mp.project_code), 'before', x.b, 'after', x.f,
        'positions', (select coalesce(jsonb_agg(distinct q.title), '[]') from master_project_team t join um_positions q on q.key = t.position_key where t.project_id = x.pid and t.user_id = u.id),
        'closed', not um_module_open_for(u.id, p_module), 'named', um_named_in(u.id, p_module, x.pid)) order by mp.official_name)
      into one from x join master_projects mp on mp.id = x.pid where x.b <> x.f;
    if one is not null then r := r || jsonb_build_object('id', u.id, 'name', u.name, 'items', one); end if;
  end loop;
  perform set_config('request.jwt.claims', coalesce(c1, ''), true); perform set_config('request.jwt.claim.sub', coalesce(c2, ''), true);
  return jsonb_build_object('on', false, 'base', true, 'people', r, 'compared', n);
end $f$;

revoke all on function im_may(uuid, text), im_sees(uuid), im_can_enter(uuid), im_can_edit_all(uuid), im_can_approve(uuid), im_my_levels(), um_level_letters(text, text), um_now_letters(text, uuid), um_named_in(uuid, text, uuid), um_letters(text) from public, anon, authenticated;
grant execute on function im_may(uuid, text), im_sees(uuid), im_can_enter(uuid), im_can_edit_all(uuid), im_can_approve(uuid), im_my_levels() to authenticated;
notify pgrst, 'reload schema';
