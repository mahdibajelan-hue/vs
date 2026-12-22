-- Rollback of supabase/usermgmt/010_matrix_and_expiry.sql
-- The expires_at / reason columns stay (harmless); the functions go back to ignoring them.
create or replace function public.rasta_has_permission(p_user_id uuid, p_module_key text, p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from rasta_user_permission_overrides o join rasta_permissions p on p.id = o.permission_id
      where o.user_id = p_user_id and p.module_key = p_module_key and p.action = p_action and o.effect = 'deny') then false
    when exists (select 1 from rasta_user_permission_overrides o join rasta_permissions p on p.id = o.permission_id
      where o.user_id = p_user_id and p.module_key = p_module_key and p.action = p_action and o.effect = 'allow') then true
    else exists (select 1 from rasta_user_roles ur join rasta_role_permissions rp on rp.role_id = ur.role_id
      join rasta_permissions p on p.id = rp.permission_id where ur.user_id = p_user_id and p.module_key = p_module_key and p.action = p_action)
  end;
$$;
create or replace function public.app_module_open(p_module text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is null or is_admin_user() or not exists (
    select 1 from rasta_user_module_access a
     where a.user_id = auth.uid() and a.module_key = p_module and a.has_access = false and a.updated_by is not null)
$$;
create or replace function public.rasta_my_accessible_modules()
returns table(module_key text) language sql stable security definer set search_path = public as $$
  select m.key from rasta_modules m
  where m.is_active and coalesce((select account_status = 'active' from profiles where id = auth.uid()), true)
    and (is_admin_user() or not exists (select 1 from rasta_user_module_access a
      where a.user_id = auth.uid() and a.module_key = m.key and a.has_access = false));
$$;
drop function if exists public.um_set_exception(text, uuid, text, timestamptz, text);
drop function if exists public.rasta_permission_usage();
