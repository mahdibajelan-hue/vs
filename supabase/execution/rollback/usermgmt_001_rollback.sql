-- Rollback of supabase/usermgmt/001..003 (newest first, so nothing still depends on what is dropped).

-- 003: positions write, side access roles (the three «جایگاه …» roles and their grants go with the role rows)
drop function if exists public.um_link_person(text, uuid);
drop function if exists public.um_remove_position(uuid, uuid);
drop function if exists public.um_set_position(uuid, uuid, text, boolean);
drop function if exists public.um_apply_module_role(uuid, uuid, text, text);
drop function if exists public.um_module_projects(uuid, text);
drop function if exists public.um_sync_side_roles(boolean, uuid);
do $$
begin
  if to_regclass('public.um_side_roles') is not null then
    delete from public.rasta_roles r using public.um_side_roles sr where r.id = sr.role_id;
  end if;
end $$;
drop table if exists public.um_side_roles;
alter table if exists public.um_sides drop column if exists modules;

-- 002: read functions
drop function if exists public.um_people_list();
drop function if exists public.um_person_overview(uuid);

-- 001: catalog, sides, origin flags, audit, people view, report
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
