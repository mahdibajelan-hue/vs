-- Rollback of supabase/usermgmt/007_phase2_rest.sql
-- Back to issues + risk only. Team rows the backfill wrote stay (the same rows «تعیین سمت» writes); remove them by hand
-- with: delete from la_roles / ex_project_roles / mtl_project_roles where source = 'team'  — only if really wanted.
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

create or replace function public.mtl_can_configure()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (is_admin_user() or rasta_has_permission(auth.uid(), 'material', 'configure') or exists (select 1 from mtl_project_roles where user_id = auth.uid() and role = 'manager' and active));
$$;

drop function if exists public.um_protected_project(uuid);
