-- Removes the route planner of supabase/routeplanner/001_routeplanner.sql (run by hand only: its rows are deleted).
-- PostGIS itself is left installed (other modules may use it later); drop it separately if wanted:
--   drop extension postgis;
begin;
drop policy if exists rpl_files_obj_read on storage.objects;
drop policy if exists rpl_files_obj_write on storage.objects;
delete from storage.objects where bucket_id = 'rpl-files';
delete from storage.buckets where id = 'rpl-files';
drop table if exists rpl_profiles, rpl_route_versions, rpl_constraints, rpl_routes, rpl_files, rpl_projects;
drop function if exists rpl_fill_geom(), rpl_touch(), rpl_can(uuid, text), rpl_access(uuid, text), rpl_path_project(text);
delete from rasta_role_permissions where permission_id in (select id from rasta_permissions where module_key = 'routeplanner');
delete from rasta_roles where name in ('کارشناس مسیریابی خط لوله', 'مدیر مسیریابی خط لوله');
delete from rasta_permissions where module_key = 'routeplanner';
delete from rasta_modules where key = 'routeplanner';
commit;
