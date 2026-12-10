-- Rollback of access/004: execution data back to module roles only; risks / issues back to scope or project role.
create or replace function public.ex_can_view(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select is_admin_user() or comp_is_module_admin()
    or exists (select 1 from ex_project_roles r where r.project_id = p_project and r.user_id = auth.uid() and r.active)
    or exists (select 1 from mtl_project_roles r where r.project_id = p_project and r.user_id = auth.uid() and r.active)
$f$;
-- (a plpgsql → sql change needs the old body only; create or replace keeps the grants)

create or replace function public.rasta_scope_ok_for_source(p_source_module text, p_source_project_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from rasta_project_mappings m where m.source_module = p_source_module and m.source_project_id = p_source_project_id
    and m.status = 'confirmed' and rasta_project_scope_ok(auth.uid(), m.master_project_id));
$f$;
create or replace function public.rm_central_access(p_project uuid, p_user uuid)
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from rasta_project_mappings m where m.source_module = 'risk' and m.source_project_id = p_project and m.status = 'confirmed'
    and (rasta_project_scope_ok(p_user, m.master_project_id) or exists (select 1 from rasta_project_role_assignments a where a.project_id = m.master_project_id and a.user_id = p_user)));
$f$;
create or replace function public.im_central_access(p_project uuid, p_user uuid)
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from rasta_project_mappings m where m.source_module = 'issues' and m.source_project_id = p_project and m.status = 'confirmed'
    and (rasta_project_scope_ok(p_user, m.master_project_id) or exists (select 1 from rasta_project_role_assignments a where a.project_id = m.master_project_id and a.user_id = p_user)));
$f$;
drop function if exists public.rasta_direct_project_access(uuid, uuid);
