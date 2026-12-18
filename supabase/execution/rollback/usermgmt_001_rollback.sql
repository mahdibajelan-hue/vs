-- Rollback of supabase/usermgmt/001_people_catalog.sql
drop function if exists public.um_consistency_report();
drop view if exists public.um_people;
drop table if exists public.um_audit;
do $$
declare t text;
begin
  foreach t in array array['im_project_members', 'rm_project_members', 'la_roles', 'ex_project_roles', 'mtl_project_roles'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I drop constraint if exists %I', t, t || '_source_chk');
      execute format('alter table public.%I drop column if exists source', t);
    end if;
  end loop;
end $$;
alter table if exists public.master_project_team drop column if exists side;
drop table if exists public.um_position_module_roles;
drop table if exists public.um_positions;
drop table if exists public.um_sides;

-- 002
drop function if exists public.um_people_list();
drop function if exists public.um_person_overview(uuid);
