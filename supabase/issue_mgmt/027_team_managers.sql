-- 027 — the project manager and the project executive (مجری طرح) of «ساختار و تیم» manage the project in the issues
-- module too, as they already do in supervision: delete issues, publish lessons, see the alert delivery report, change
-- the module's settings for that project. Until now only people added by hand to im_project_members as «admin» could.
-- im_my_managed(ids) tells the app which of the listed projects the signed-in person manages (for its buttons).
-- Idempotent. Rollback: rollback/027_team_managers.sql

create or replace function im_team_manager(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (
    select 1 from master_project_team t
    where t.user_id = p_user and t.position_key in ('project_manager', 'executive')
      and t.project_id in (
        select m.master_project_id from rasta_project_mappings m where m.source_module = 'issues' and m.source_project_id = p_project and m.status = 'confirmed'
        union select ip.master_ref_id from im_projects ip where ip.id = p_project and ip.master_ref_id is not null));
$$;
revoke all on function im_team_manager(uuid, uuid) from public, anon;
grant execute on function im_team_manager(uuid, uuid) to authenticated;

create or replace function im_can_manage(p_project_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(im_project_role(p_project_id) = 'admin', false) or im_team_manager(p_project_id, auth.uid());
$$;

create or replace function im_my_managed(p_projects uuid[]) returns setof uuid
language sql stable security definer set search_path = public as $$
  select x from unnest(coalesce(p_projects, '{}')) x where is_admin_user() or im_can_manage(x);
$$;
revoke all on function im_my_managed(uuid[]) from public, anon;
grant execute on function im_my_managed(uuid[]) to authenticated;
