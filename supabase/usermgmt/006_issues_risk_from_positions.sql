-- User management phase 2 (issues + risk): module roles come from the person's position in the project team.
--
-- Before: a team member without a row in im_project_members / rm_project_members got a fixed fallback role
-- ('pursuer' in issues, 'team_member' in risk) whatever their position; rows matching the position were written only
-- when an admin used «تعیین سمت» (um_set_position). Edits to the team made anywhere else left the module roles stale.
--
-- After:
--   1. um_rederive_team_roles(user, project) recomputes the issues and risk roles from the person's team position
--      (um_position_module_roles). Rows with source = 'manual' are never touched; 'team' rows follow the position.
--   2. Triggers keep it current: any insert/update/delete on master_project_team, a confirmed project mapping, or a
--      master_ref_id link on im_projects / rm_projects re-derives the roles of the people involved.
--   3. im_project_role / rm_project_role fall back to the position role before the old generic fallback, so the
--      effective role is right even before a row exists.
--   4. rm_can_edit also accepts 'management' (the executive's risk role), so nobody loses edit rights they had through
--      the old 'team_member' fallback.
--   5. One-off backfill for every linked team row.
-- Idempotent; no begin/commit (the server applies it as is). Rollback: supabase/execution/rollback/usermgmt_006_rollback.sql

-- 1. derive -------------------------------------------------------------------------------------------------------
create or replace function public.um_rederive_team_roles(p_user uuid, p_project uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_pos text; m text;
begin
  if p_user is null or p_project is null then return; end if;
  select position_key into v_pos from master_project_team
   where project_id = p_project and user_id = p_user order by created_at limit 1;
  foreach m in array array['issues', 'risk'] loop
    perform public.um_apply_module_role(p_user, p_project, m,
      (select module_role from um_position_module_roles where position_key = v_pos and module = m));
  end loop;
end $$;
revoke all on function public.um_rederive_team_roles(uuid, uuid) from public, anon, authenticated;

-- position role for a module project (issues/risk source project id), through any linked master project
create or replace function public.um_position_role_for_source(p_module text, p_source uuid, p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select r.module_role
    from master_project_team t
    join um_position_module_roles r on r.position_key = t.position_key and r.module = p_module
   where t.user_id = p_user and p_user is not null
     and t.project_id in (
       select m.master_project_id from rasta_project_mappings m
        where m.source_module = p_module and m.source_project_id = p_source and m.status = 'confirmed'
       union select ip.master_ref_id from im_projects ip where p_module = 'issues' and ip.id = p_source and ip.master_ref_id is not null
       union select rp.master_ref_id from rm_projects rp where p_module = 'risk' and rp.id = p_source and rp.master_ref_id is not null)
   order by t.created_at
   limit 1;
$$;
revoke all on function public.um_position_role_for_source(text, uuid, uuid) from public, anon;
grant execute on function public.um_position_role_for_source(text, uuid, uuid) to authenticated;

-- 2. triggers -----------------------------------------------------------------------------------------------------
create or replace function public.um_team_role_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.um_rederive_team_roles(old.user_id, old.project_id);
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if (old.user_id, old.project_id, old.position_key) is not distinct from (new.user_id, new.project_id, new.position_key) then
      return new;
    end if;
    if (old.user_id, old.project_id) is distinct from (new.user_id, new.project_id) then
      perform public.um_rederive_team_roles(old.user_id, old.project_id);
    end if;
  end if;
  perform public.um_rederive_team_roles(new.user_id, new.project_id);
  return new;
end $$;
revoke all on function public.um_team_role_sync() from public, anon, authenticated;

drop trigger if exists um_team_role_sync on public.master_project_team;
create trigger um_team_role_sync after insert or update of user_id, project_id, position_key or delete
  on public.master_project_team for each row execute function public.um_team_role_sync();

-- a module project linked to a master project later: everyone in that team gets their role there
create or replace function public.um_team_roles_for_master(p_master uuid)
returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if p_master is null then return; end if;
  for u in select distinct user_id from master_project_team where project_id = p_master and user_id is not null loop
    perform public.um_rederive_team_roles(u, p_master);
  end loop;
end $$;
revoke all on function public.um_team_roles_for_master(uuid) from public, anon, authenticated;

create or replace function public.um_mapping_role_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source_module in ('issues', 'risk') and new.status = 'confirmed'
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.master_project_id is distinct from new.master_project_id) then
    perform public.um_team_roles_for_master(new.master_project_id);
  end if;
  return new;
end $$;
revoke all on function public.um_mapping_role_sync() from public, anon, authenticated;

drop trigger if exists um_mapping_role_sync on public.rasta_project_mappings;
create trigger um_mapping_role_sync after insert or update of status, master_project_id
  on public.rasta_project_mappings for each row execute function public.um_mapping_role_sync();

create or replace function public.um_master_ref_role_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.master_ref_id is not null and (tg_op = 'INSERT' or old.master_ref_id is distinct from new.master_ref_id) then
    perform public.um_team_roles_for_master(new.master_ref_id);
  end if;
  return new;
end $$;
revoke all on function public.um_master_ref_role_sync() from public, anon, authenticated;

drop trigger if exists um_master_ref_role_sync on public.im_projects;
create trigger um_master_ref_role_sync after insert or update of master_ref_id
  on public.im_projects for each row execute function public.um_master_ref_role_sync();
drop trigger if exists um_master_ref_role_sync on public.rm_projects;
create trigger um_master_ref_role_sync after insert or update of master_ref_id
  on public.rm_projects for each row execute function public.um_master_ref_role_sync();

-- 3. effective role: member row, else position role, else the old generic fallback --------------------------------
create or replace function public.im_project_role(p_project_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role from im_project_members where project_id = p_project_id and user_id = auth.uid() limit 1),
    public.um_position_role_for_source('issues', p_project_id, auth.uid()),
    case when im_central_access(p_project_id, auth.uid()) then 'pursuer' end);
$$;

create or replace function public.rm_project_role(p_project_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role from rm_project_members where project_id = p_project_id and user_id = auth.uid() limit 1),
    public.um_position_role_for_source('risk', p_project_id, auth.uid()),
    case when rm_central_access(p_project_id, auth.uid()) then 'team_member' end);
$$;

-- 4. the executive's risk role ('management') keeps the edit right the old fallback gave -------------------------
create or replace function public.rm_can_edit(p_project_id uuid)
returns boolean language sql stable security definer set search_path = public, extensions, pg_catalog as $$
  select coalesce(rm_project_role(p_project_id) in ('project_manager', 'risk_manager', 'risk_owner', 'team_member', 'management'), false);
$$;

-- 5. backfill -----------------------------------------------------------------------------------------------------
do $$
declare r record;
begin
  -- the two protected real projects (IGAT-9, Ahvaz) are never backfilled
  for r in select distinct user_id, project_id from public.master_project_team
            where user_id is not null and project_id::text not like '53ea4e50%' and project_id::text not like '07b39e09%' loop
    perform public.um_rederive_team_roles(r.user_id, r.project_id);
  end loop;
end $$;
