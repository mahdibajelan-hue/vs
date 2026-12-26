-- rollback of supabase/usermgmt/015_org_positions.sql: the functions as they were after 014, then the new objects.
-- The organizational positions recorded so far are lost with the table: note them first (select * from um_org_positions).
CREATE OR REPLACE FUNCTION public.rasta_direct_project_access(p_user uuid, p_master uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p_user is not null and (
       rasta_project_scope_ok(p_user, p_master)
    or exists (select 1 from rasta_project_role_assignments a where a.project_id = p_master and a.user_id = p_user)
    or exists (select 1 from master_project_team t where t.project_id = p_master and t.user_id = p_user));
$function$;

CREATE OR REPLACE FUNCTION public.rasta_has_permission(p_user_id uuid, p_module_key text, p_action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when exists (
      select 1 from rasta_user_permission_overrides o join rasta_permissions p on p.id = o.permission_id
      where o.user_id = p_user_id and p.module_key = p_module_key and p.action = p_action and o.effect = 'deny'
        and (o.expires_at is null or o.expires_at > now())
    ) then false
    when exists (
      select 1 from rasta_user_permission_overrides o join rasta_permissions p on p.id = o.permission_id
      where o.user_id = p_user_id and p.module_key = p_module_key and p.action = p_action and o.effect = 'allow'
        and (o.expires_at is null or o.expires_at > now())
    ) then true
    else exists (
      select 1
      from rasta_user_roles ur
      join rasta_role_permissions rp on rp.role_id = ur.role_id
      join rasta_permissions p on p.id = rp.permission_id
      where ur.user_id = p_user_id and p.module_key = p_module_key and p.action = p_action
    ) or (
      p_module_key <> 'admin' and um_position_access_on()
      and p_action = any (um_level_actions(um_position_level(p_user_id, p_module_key)))
    )
  end;
$function$;

CREATE OR REPLACE FUNCTION public.rasta_module_access_stamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if pg_trigger_depth() > 1 or auth.uid() is null then return new; end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.rasta_user_can_access_master_project(p_master_project_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select is_admin_user()
    or rasta_project_scope_ok(auth.uid(), p_master_project_id)
    or exists (select 1 from rasta_project_role_assignments a where a.project_id = p_master_project_id and a.user_id = auth.uid())
    or exists (select 1 from master_project_team t where t.project_id = p_master_project_id and t.user_id = auth.uid())
    or exists (
      select 1 from rasta_project_mappings m
      where m.master_project_id = p_master_project_id and m.status = 'confirmed'
        and ((m.source_module = 'risk' and rm_is_project_member(m.source_project_id))
          or (m.source_module = 'issues' and im_is_project_member(m.source_project_id))
          or (m.source_module = 'pipepulse' and is_project_member(m.source_project_id)))
    );
$function$;

CREATE OR REPLACE FUNCTION public.um_module_open_for(p_user uuid, p_module text, p_manual_only boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select is_admin and account_status = 'active' from profiles where id = p_user), false)
    or (
      not exists (
        select 1 from rasta_user_module_access a
         where a.user_id = p_user and a.module_key = p_module and a.has_access = false
           and (not (p_manual_only or um_position_access_on()) or a.updated_by is not null)
           and (a.expires_at is null or a.expires_at > now()))
      and (
        not um_position_access_on()
        or p_module = 'office'
        or (p_module <> 'admin' and um_position_level(p_user, p_module) <> 'none')
        or exists (select 1 from rasta_user_module_access a
                    where a.user_id = p_user and a.module_key = p_module and a.has_access and a.updated_by is not null
                      and (a.expires_at is null or a.expires_at > now()))
        or exists (select 1 from rasta_user_roles ur join rasta_role_permissions rp on rp.role_id = ur.role_id
                     join rasta_permissions p on p.id = rp.permission_id
                    where ur.user_id = p_user and p.module_key = p_module and p.action = 'view')
      )
    )
$function$;

CREATE OR REPLACE FUNCTION public.um_position_access_impact()
 RETURNS TABLE(user_id uuid, full_name text, positions text[], gains text[], losses text[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  return query
  with people as (
    select p.id, coalesce(nullif(p.full_name, ''), p.email) nm from profiles p
     where coalesce(p.account_status, 'active') = 'active' and not coalesce(p.is_admin, false)
  ), mods as (select key, label_fa from rasta_modules where is_active and key not in ('admin', 'office')),
  cells as (
    select pe.id, pe.nm, m.key, m.label_fa,
      not exists (select 1 from rasta_user_module_access a where a.user_id = pe.id and a.module_key = m.key and not a.has_access
                    and (a.expires_at is null or a.expires_at > now())) as open_before,
      (not exists (select 1 from rasta_user_module_access a where a.user_id = pe.id and a.module_key = m.key and not a.has_access
                    and a.updated_by is not null and (a.expires_at is null or a.expires_at > now()))
        and (um_position_level(pe.id, m.key) <> 'none'
          or exists (select 1 from rasta_user_module_access a where a.user_id = pe.id and a.module_key = m.key and a.has_access and a.updated_by is not null
                       and (a.expires_at is null or a.expires_at > now()))
          or exists (select 1 from rasta_user_roles ur join rasta_role_permissions rp on rp.role_id = ur.role_id
                       join rasta_permissions pp on pp.id = rp.permission_id
                      where ur.user_id = pe.id and pp.module_key = m.key and pp.action = 'view'))) as open_after
      from people pe cross join mods m
  )
  select c.id, c.nm,
    coalesce((select array_agg(distinct p.title) from master_project_team t join um_positions p on p.key = t.position_key
               where t.user_id = c.id and (t.end_date is null or t.end_date >= current_date)), '{}'),
    coalesce(array_agg(c.label_fa order by c.label_fa) filter (where c.open_after and not c.open_before), '{}'),
    coalesce(array_agg(c.label_fa order by c.label_fa) filter (where c.open_before and not c.open_after), '{}')
  from cells c group by c.id, c.nm order by c.nm;
end $function$;

CREATE OR REPLACE FUNCTION public.um_position_level(p_user uuid, p_module text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select a.level from master_project_team t
      join um_positions p on p.key = t.position_key
      join um_position_access a on a.position_key = t.position_key and a.module_key = p_module
     where t.user_id = p_user and (t.end_date is null or t.end_date >= current_date) and (t.start_date is null or t.start_date <= current_date)
     order by um_level_rank(a.level) desc limit 1), 'none')
$function$;

CREATE OR REPLACE FUNCTION public.um_rederive_team_roles(p_user uuid, p_project uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pos text; m text;
begin
  if p_user is null or p_project is null then return; end if;
  select position_key into v_pos from master_project_team
   where project_id = p_project and user_id = p_user order by created_at limit 1;
  foreach m in array array['issues', 'risk', 'landacq', 'execution', 'materials'] loop
    perform public.um_apply_module_role(p_user, p_project, m,
      (select module_role from um_position_module_roles where position_key = v_pos and module = m));
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.ms_is_admin_affairs()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from ms_roles where user_id = auth.uid() and role = 'admin_affairs');
$function$;

CREATE OR REPLACE FUNCTION public.ms_is_support()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from ms_roles where user_id = auth.uid() and role in ('support', 'admin_affairs'));
$function$;

CREATE OR REPLACE FUNCTION public.ofc_role_of(p_user uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p_user is null then null
    when s.executive_id = p_user then 'executive'
    when p_user = any (s.manager_ids) then 'manager'
    when exists (select 1 from profiles p where p.id = p_user and p.is_admin and p.account_status = 'active') then 'admin'
    else null end
  from ofc_settings s where s.id = 1
$function$;

CREATE OR REPLACE FUNCTION public.esg_required_level(p_user uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(
    (select required_level from esg_level_override where user_id = p_user),
    greatest(1,
      coalesce((select max(p.sign_level) from master_project_team t join um_positions p on p.key = t.position_key where t.user_id = p_user), 1),
      case when exists (select 1 from esg_authority a where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null) then 3 else 1 end))
$function$;

CREATE OR REPLACE FUNCTION public.esg_is_id_officer(p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p_user is not null and (
    coalesce((select is_admin from profiles where id = p_user), false)
    or (p_user = auth.uid() and coalesce(ofc_mn_is_boss(), false))
    or exists (select 1 from master_project_team t where t.user_id = p_user and t.position_key in ('executive', 'admin_affairs')))
$function$;

drop trigger if exists um_org_project_sync on master_projects;
drop function if exists um_org_project_sync(), um_set_org_position(uuid, text, text, uuid, date), um_remove_org_position(uuid), um_set_module_level(uuid, text, text, text, timestamptz),
  um_person_access(uuid), um_module_open_calc(uuid, text, boolean, boolean), um_org_covers(uuid, uuid), um_holds_org_position(uuid, text);
drop table if exists um_org_positions;
