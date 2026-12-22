-- User management phase 2 (rest): execution, materials and land acquisition roles also come from the team position.
--
--   0. The two protected real projects (IGAT-9 53ea4e50…, Ahvaz 07b39e09…) are left out of every automatic backfill.
--      The issues/risk backfill of 006 did write team rows there: those rows are removed again, except rows that an
--      admin wrote on purpose with «تعیین سمت» (they have a 'position_set' entry in um_audit).
--   1. um_rederive_team_roles now covers issues, risk, landacq, execution and materials; the triggers of 006 call it,
--      so any change to the team updates all five. Rows with source = 'manual' are never touched.
--   2. Supervision already follows the team (sv_team_sync on master_project_team, since supervision 0xx): nothing to do.
--   3. mtl_can_configure is global (not per project): only a 'manager' role an admin gave by hand grants it, never one
--      that came from a position, so a project manager does not get to change the material settings of every project.
--   4. One-off backfill of the three modules for every linked team row outside the protected projects.
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/usermgmt_007_rollback.sql

-- 0. protected projects ----------------------------------------------------------------------------------------------
create or replace function public.um_protected_project(p_project uuid)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_project::text like '53ea4e50%' or p_project::text like '07b39e09%', false);
$$;
revoke all on function public.um_protected_project(uuid) from public, anon;
grant execute on function public.um_protected_project(uuid) to authenticated;

do $$
declare mp uuid;
begin
  for mp in select id from public.master_projects where public.um_protected_project(id) loop
    delete from public.im_project_members x
     where x.source = 'team' and x.project_id in (select public.um_module_projects(mp, 'issues'))
       and not exists (select 1 from public.um_audit a where a.action = 'position_set' and a.project_id = mp and a.target_user = x.user_id);
    delete from public.rm_project_members x
     where x.source = 'team' and x.project_id in (select public.um_module_projects(mp, 'risk'))
       and not exists (select 1 from public.um_audit a where a.action = 'position_set' and a.project_id = mp and a.target_user = x.user_id);
  end loop;
end $$;

-- 1. all five modules ------------------------------------------------------------------------------------------------
create or replace function public.um_rederive_team_roles(p_user uuid, p_project uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_pos text; m text;
begin
  if p_user is null or p_project is null then return; end if;
  select position_key into v_pos from master_project_team
   where project_id = p_project and user_id = p_user order by created_at limit 1;
  foreach m in array array['issues', 'risk', 'landacq', 'execution', 'materials'] loop
    perform public.um_apply_module_role(p_user, p_project, m,
      (select module_role from um_position_module_roles where position_key = v_pos and module = m));
  end loop;
end $$;
revoke all on function public.um_rederive_team_roles(uuid, uuid) from public, anon, authenticated;

-- 3. global material settings: hand-given managers only --------------------------------------------------------------
create or replace function public.mtl_can_configure()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (is_admin_user() or rasta_has_permission(auth.uid(), 'material', 'configure')
    or exists (select 1 from mtl_project_roles where user_id = auth.uid() and role = 'manager' and active and source is distinct from 'team'));
$$;

-- 4. backfill (protected projects excluded) --------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select distinct user_id, project_id from public.master_project_team
            where user_id is not null and not public.um_protected_project(project_id) loop
    perform public.um_rederive_team_roles(r.user_id, r.project_id);
  end loop;
end $$;
