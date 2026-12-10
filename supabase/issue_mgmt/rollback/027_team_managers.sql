-- Rollback of issue_mgmt/027: only im_project_members «admin» manage the issues project again.
create or replace function im_can_manage(p_project_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select im_project_role(p_project_id) = 'admin';
$$;
drop function if exists im_my_managed(uuid[]);
drop function if exists im_team_manager(uuid, uuid);
