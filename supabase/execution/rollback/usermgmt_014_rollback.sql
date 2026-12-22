-- rollback of supabase/usermgmt/014_position_access.sql: the access rules go back to 013 (positions give nothing
-- outside the five role modules), the table, switch and new expert positions are removed (only if nobody holds one).
create or replace function public.rasta_my_accessible_modules()
returns table(module_key text) language sql stable security definer set search_path to 'public' as $function$
  select m.key
  from rasta_modules m
  where m.is_active
    and coalesce((select account_status = 'active' from profiles where id = auth.uid()), true)
    and (
      is_admin_user()
      or not exists (
        select 1 from rasta_user_module_access a
        where a.user_id = auth.uid() and a.module_key = m.key and a.has_access = false
          and (a.expires_at is null or a.expires_at > now())
      )
    );
$function$;
create or replace function public.app_module_open(p_module text)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select auth.uid() is null or is_admin_user() or not exists (
    select 1 from rasta_user_module_access a
     where a.user_id = auth.uid() and a.module_key = p_module and a.has_access = false and a.updated_by is not null
       and (a.expires_at is null or a.expires_at > now()))
$function$;
create or replace function public.rasta_has_permission(p_user_id uuid, p_module_key text, p_action text)
returns boolean language sql stable security definer set search_path to 'public' as $function$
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
    )
  end;
$function$;
create or replace function public.chg_can_write_project(target_project_id uuid)
returns boolean language sql stable security definer set search_path to 'public', 'extensions', 'pg_catalog' as $function$
  select
    is_admin_user()
    or exists (
      select 1
      from rasta_project_role_assignments a
      join rasta_project_roles r on r.id = a.project_role_id
      where a.project_id = target_project_id
        and a.user_id = auth.uid()
        and r.name in (
          'پیمانکار', 'مدیر مهندسی', 'مدیر برنامه‌ریزی و کنترل پروژه',
          'مدیر امور پیمان', 'مدیر پروژه', 'عضو کمیته کنترل تغییرات', 'مجری'
        )
    );
$function$;
drop function if exists um_set_position_access(boolean);
drop function if exists um_position_access_impact();
drop function if exists um_module_open_for(uuid, text, boolean);
drop function if exists um_position_level(uuid, text);
drop function if exists um_position_access_on();
drop function if exists um_level_actions(text);
drop function if exists um_level_rank(text);
drop table if exists um_position_access;
drop function if exists um_position_access_audit();
delete from um_config where key = 'position_access';
delete from um_positions p where p.key in ('planning_expert','contract_expert','finance_expert','admin_expert','procurement_expert')
  and not exists (select 1 from master_project_team t where t.position_key = p.key);
