-- 004 — everyone who can open a project reads the same project data.
--
-- Before: being in a project (an access scope, a project role, or a place in «ساختار و تیم») opened most modules, but
-- three groups of data were read only by people listed in each module's own member table:
--   * execution, scheduling, weld QC and station piping (ex_*, sch_*, wq_*, cs_*) — only people with a row in
--     ex_project_roles / mtl_project_roles;
--   * risks (rm_*) and issues (im_*) — only members of the risk / issue project, or people with an access scope.
-- So two people on the same project saw different dashboards, a different progress curve and a different health score
-- (the health center scored the missing data as «not recorded»).
-- After: reading follows project membership (rasta_user_can_access_master_project), and for execution data also the
-- modules the person may open (closing every execution-related module still hides it). Writing is unchanged: recording,
-- reviewing and approving still need a role in the module (ex_allows, mtl_allows, rm_can_edit…).
-- Idempotent. Rollback: rollback/004_same_project_data_for_all.sql

-- membership given directly on the master project (no mapped legacy projects: those functions call back into the
-- risk / issue membership checks, which would loop)
create or replace function public.rasta_direct_project_access(p_user uuid, p_master uuid)
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select p_user is not null and (
       rasta_project_scope_ok(p_user, p_master)
    or exists (select 1 from rasta_project_role_assignments a where a.project_id = p_master and a.user_id = p_user)
    or exists (select 1 from master_project_team t where t.project_id = p_master and t.user_id = p_user));
$f$;
revoke all on function public.rasta_direct_project_access(uuid, uuid) from public, anon;
grant execute on function public.rasta_direct_project_access(uuid, uuid) to authenticated;

-- a risk / issue / Farin Piping project mapped to a master project is readable by that project's members
create or replace function public.rasta_scope_ok_for_source(p_source_module text, p_source_project_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (
    select 1 from rasta_project_mappings m
    where m.source_module = p_source_module and m.source_project_id = p_source_project_id and m.status = 'confirmed'
      and rasta_direct_project_access(auth.uid(), m.master_project_id));
$f$;

create or replace function public.rm_central_access(p_project uuid, p_user uuid)
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (
    select 1 from rasta_project_mappings m
    where m.source_module = 'risk' and m.source_project_id = p_project and m.status = 'confirmed'
      and rasta_direct_project_access(p_user, m.master_project_id));
$f$;

create or replace function public.im_central_access(p_project uuid, p_user uuid)
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (
    select 1 from rasta_project_mappings m
    where m.source_module = 'issues' and m.source_project_id = p_project and m.status = 'confirmed'
      and rasta_direct_project_access(p_user, m.master_project_id));
$f$;

-- execution data: a module role as before, or a member of the project who may open an execution-related module
-- (the health center, the executive dashboard and reports summarise this data, so they count too)
create or replace function public.ex_can_view(p_project uuid)
returns boolean language plpgsql stable security definer set search_path to 'public' as $f$
-- RLS calls this once per row; the answer is the same for the whole request, so it is kept for the transaction
declare k text := 'exv.v' || replace(coalesce(p_project::text, 'x'), '-', '') || replace(coalesce(auth.uid()::text, 'x'), '-', '');
        v text := current_setting(k, true); r boolean;
begin
  if v <> '' then return v = 't'; end if;
  r := auth.uid() is not null and (
       is_admin_user() or comp_is_module_admin()
    or exists (select 1 from ex_project_roles x where x.project_id = p_project and x.user_id = auth.uid() and x.active)
    or exists (select 1 from mtl_project_roles x where x.project_id = p_project and x.user_id = auth.uid() and x.active)
    or (rasta_user_can_access_master_project(p_project)
        and my_module_any(array['execution', 'scheduling', 'weldqc', 'stationpiping', 'testing', 'material',
                                'statements', 'engineering', 'executive', 'reporting'])));
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $f$;
revoke all on function public.ex_can_view(uuid) from public, anon;
grant execute on function public.ex_can_view(uuid) to authenticated;
