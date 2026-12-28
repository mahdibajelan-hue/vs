-- 022: in risk, as in issues, the level «approve» (and «review») also registers: the consultant and the senior supervisor report risks too.
-- Changes nothing while the switch of risk is off.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/022_risk_approve_enters.sql
create or replace function rm_can_edit(p_project_id uuid) returns boolean language sql stable security definer set search_path to 'public', 'extensions', 'pg_catalog' as
  $f$ select case when um_rule_on('risk') then rm_may(p_project_id, 'e') or rm_may(p_project_id, 'a') else coalesce(rm_project_role(p_project_id) in ('project_manager', 'risk_manager', 'risk_owner', 'team_member', 'management'), false) end $f$;
create or replace function rm_my_levels() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('rule', um_rule_on('risk'), 'projects', case when um_rule_on('risk') then coalesce((select jsonb_object_agg(p.id, jsonb_build_object('e', rm_can_edit(p.id), 'a', rm_may(p.id, 'a'), 'g', rm_may(p.id, 'g'))) from rm_projects p where rm_may(p.id, 'v')), '{}') else '{}' end) $f$;
create or replace function um_level_letters(p_module text, p_level text) returns text language sql immutable set search_path to 'public' as $f$
  select case when p_module = 'issues' then case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'vewa' when 'manage' then 'vewag' else '' end
    when p_module in ('execution', 'scheduling', 'basicdesign') then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'vr' when 'approve' then 'vra' when 'manage' then 'verag' else '' end
    when p_module = 'engineering' then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'vr' when 'approve' then 'vr' when 'manage' then 'verg' else '' end
    else case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'vea' when 'manage' then 'veag' else '' end end $f$;
notify pgrst, 'reload schema';
