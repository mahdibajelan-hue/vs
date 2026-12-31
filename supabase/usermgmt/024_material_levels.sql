-- 024: two levels of the table of positions in material control, as the administrator decided on 2026-12-31, before its switch (023) is turned on:
--   project manager  approve → manage   he goes on entering and running the goods of his project
--   site supervisor  view → review      he goes on inspecting what arrives
-- A level the administrator has meanwhile set as high or higher is left alone.
-- What is shared by all projects (groups, units, patterns, stages, settings) was never the project manager's by his position alone, and does not become so.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/024_material_levels.sql
with was as (select position_key, level from um_position_access where module_key = 'material' and (position_key = 'project_manager' and level <> 'manage' or position_key = 'site_supervisor' and level in ('none', 'view'))),
  put as (update um_position_access a set level = case a.position_key when 'project_manager' then 'manage' else 'review' end, updated_at = now() from was where a.module_key = 'material' and a.position_key = was.position_key returning a.position_key, a.level)
insert into um_audit (actor, target_user, action, detail) select null, null, 'position_level', jsonb_build_object('position', put.position_key, 'module', 'material', 'from', was.level, 'to', put.level, 'by', 'usermgmt/024') from put join was using (position_key);

/* is «project manager» of a project all that gives him the management of material? */
create or replace function mtl_only_pm() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select not is_admin_user() and um_hand_level(auth.uid(), 'material') is null
    and not exists (select 1 from mtl_project_roles r where r.user_id = auth.uid() and r.role = 'manager' and r.active and r.source is distinct from 'team')
    and not exists (select 1 from um_position_access a where a.module_key = 'material' and a.level = 'manage' and a.position_key <> 'project_manager' and (
      exists (select 1 from master_project_team t where t.user_id = auth.uid() and t.position_key = a.position_key and (t.end_date is null or t.end_date >= current_date) and (t.start_date is null or t.start_date <= current_date))
      or exists (select 1 from um_org_positions o where o.user_id = auth.uid() and o.position_key = a.position_key and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date)))) $f$;
create or replace function mtl_can_configure() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select case when um_by_table('material') then app_module_open('material') and exists (select 1 from um_levels(auth.uid(), 'material') l where l.level = 'manage') else mtl_can_configure_own() end and not mtl_only_pm() $f$;
revoke all on function mtl_only_pm() from public, anon, authenticated;
notify pgrst, 'reload schema';
