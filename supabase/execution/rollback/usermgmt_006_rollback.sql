-- Rollback of supabase/usermgmt/006_issues_risk_from_positions.sql
-- Team rows written by the backfill (source = 'team') stay; they are the same rows «تعیین سمت» writes.
drop trigger if exists um_team_role_sync on public.master_project_team;
drop trigger if exists um_mapping_role_sync on public.rasta_project_mappings;
drop trigger if exists um_master_ref_role_sync on public.im_projects;
drop trigger if exists um_master_ref_role_sync on public.rm_projects;
drop function if exists public.um_team_role_sync();
drop function if exists public.um_mapping_role_sync();
drop function if exists public.um_master_ref_role_sync();
drop function if exists public.um_team_roles_for_master(uuid);

create or replace function public.im_project_role(p_project_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role from im_project_members where project_id = p_project_id and user_id = auth.uid() limit 1),
    case when im_central_access(p_project_id, auth.uid()) then 'pursuer' end);
$$;

create or replace function public.rm_project_role(p_project_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select role from rm_project_members where project_id = p_project_id and user_id = auth.uid() limit 1),
                  case when rm_central_access(p_project_id, auth.uid()) then 'team_member' end);
$$;

create or replace function public.rm_can_edit(p_project_id uuid)
returns boolean language sql stable security definer set search_path = public, extensions, pg_catalog as $$
  select rm_project_role(p_project_id) in ('project_manager', 'risk_manager', 'risk_owner', 'team_member');
$$;

drop function if exists public.um_position_role_for_source(text, uuid, uuid);
drop function if exists public.um_rederive_team_roles(uuid, uuid);
