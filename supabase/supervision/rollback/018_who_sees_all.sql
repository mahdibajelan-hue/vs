-- Undo of supervision 018: the rule of 014 again; the admin's choices (sv_access) are dropped with their table.
drop function if exists sv_access_list(uuid), sv_access_set(uuid, uuid, text, boolean);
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
drop table if exists sv_access;
notify pgrst, 'reload schema';
