-- 014 — a supervisor sees only their own attendance.
--
-- Until now every account that could open the project could read the whole module: everyone's attendance, timesheets,
-- facilities, the monthly report and its signatures. Reading (sv_can_read, used by every read policy) is now kept for
-- those who run the project's supervision (sv_can_manage):
--   * the system admin;
--   * the project's head of supervision (sv_people.is_head, from «ساختار و تیم»);
--   * the project's manager or executive in «ساختار و تیم»;
--   * anyone holding «approve» or «configure» of the module (e.g. the employer's project manager who signs the month);
--   * anyone else holding a supervision permission (view, edit, create, submit, review, export) who is NOT one of the
--     project's own supervisors — a supervisor's account is never made a manager by a permission given by mistake.
-- A supervisor linked to their account keeps «ورود و خروج من» (their own check-in, month, meals and phone): those go
-- through sv_my_links / sv_my_month / sv_punch / sv_my_menu / sv_rate_meal, which check the link, not this rule.
-- Writing (sv_can_write) additionally requires being a manager. Idempotent. Rollback: rollback/014_member_privacy.sql

create or replace function sv_can_manage(p_project uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); k text := 'svc.m' || replace(p_project::text, '-', '') || replace(coalesce(auth.uid()::text, 'x'), '-', ''); v text := current_setting(k, true); r boolean;
begin
  if v <> '' then return v = 't'; end if;
  r := me is not null and (is_admin_user() or (rasta_user_can_access_master_project(p_project) and (
         exists (select 1 from sv_people where master_project_id = p_project and user_id = me and is_head and active)
      or exists (select 1 from master_project_team where project_id = p_project and user_id = me and position_key in ('project_manager', 'executive', 'supervision_head'))
      or rasta_has_permission(me, 'supervision', 'approve')
      or rasta_has_permission(me, 'supervision', 'configure')
      or (not exists (select 1 from sv_people where master_project_id = p_project and user_id = me and active)
          and (rasta_has_permission(me, 'supervision', 'view') or rasta_has_permission(me, 'supervision', 'edit')
               or rasta_has_permission(me, 'supervision', 'create') or rasta_has_permission(me, 'supervision', 'submit')
               or rasta_has_permission(me, 'supervision', 'review') or rasta_has_permission(me, 'supervision', 'export'))))));
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $$;
revoke all on function sv_can_manage(uuid) from public, anon;
grant execute on function sv_can_manage(uuid) to authenticated;

create or replace function sv_can_read(p_project uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
-- RLS calls this once per row; the answer is the same for the whole request, so it is kept for the transaction
declare k text := 'svc.r' || replace(p_project::text, '-', '') || replace(coalesce(auth.uid()::text, 'x'), '-', ''); v text := current_setting(k, true); r boolean;
begin
  if v <> '' then return v = 't'; end if;
  r := sv_can_manage(p_project);
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $$;

create or replace function sv_can_write(p_project uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare k text := 'svc.w' || replace(p_project::text, '-', '') || replace(coalesce(auth.uid()::text, 'x'), '-', ''); v text := current_setting(k, true); r boolean;
begin
  if v <> '' then return v = 't'; end if;
  r := auth.uid() is not null and (is_admin_user() or (sv_can_manage(p_project)
    and (rasta_has_permission(auth.uid(), 'supervision', 'edit') or rasta_has_permission(auth.uid(), 'supervision', 'create'))));
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $$;

-- what the app shows: the whole module (manage) or only «ورود و خروج من»
create or replace function sv_my_access(p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('manage', sv_can_manage(p_project), 'write', sv_can_write(p_project), 'head', sv_is_head(p_project));
$$;
revoke all on function sv_my_access(uuid) from public, anon;
grant execute on function sv_my_access(uuid) to authenticated;
