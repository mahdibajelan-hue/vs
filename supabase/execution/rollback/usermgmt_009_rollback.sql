-- Rollback of supabase/usermgmt/009_module_role_guard.sql
-- um_apply_module_role keeps its um.applying flag (harmless without the guard).
do $$
declare t text;
begin
  foreach t in array array['im_project_members', 'rm_project_members', 'la_roles', 'ex_project_roles', 'mtl_project_roles'] loop
    execute format('drop trigger if exists um_module_role_guard on public.%I', t);
  end loop;
end $$;
drop function if exists public.um_module_role_guard();
