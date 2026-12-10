-- rollback 014 — reading goes back to «anyone who can open the project»; writing to the 011 rule
begin;
create or replace function sv_can_read(p_project uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare k text := 'svc.r' || replace(p_project::text, '-', '') || replace(coalesce(auth.uid()::text, 'x'), '-', ''); v text := current_setting(k, true); r boolean;
begin
  if v <> '' then return v = 't'; end if;
  r := auth.uid() is not null and rasta_user_can_access_master_project(p_project);
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $$;
create or replace function sv_can_write(p_project uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare k text := 'svc.w' || replace(p_project::text, '-', '') || replace(coalesce(auth.uid()::text, 'x'), '-', ''); v text := current_setting(k, true); r boolean;
begin
  if v <> '' then return v = 't'; end if;
  r := auth.uid() is not null and (is_admin_user() or (rasta_user_can_access_master_project(p_project)
    and (rasta_has_permission(auth.uid(), 'supervision', 'edit') or rasta_has_permission(auth.uid(), 'supervision', 'create'))));
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $$;
drop function if exists sv_my_access(uuid);
drop function if exists sv_can_manage(uuid);
commit;
