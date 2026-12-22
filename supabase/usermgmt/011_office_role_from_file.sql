-- User management: the person's office role is set from the person file (no longer only in the office settings).
--   um_set_office_role(user, role)  admin only; role: 'executive' (the one office owner, replaces the previous one),
--   'manager' (added to the office managers) or null (removed from both). Written to um_audit.
-- Unit heads keep using ofc_unit_set / ofc_unit_remove, which already allow the admin.
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/usermgmt_011_rollback.sql

create or replace function public.um_set_office_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare v_old text := public.ofc_role_of(p_user);
begin
  if not public.is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if p_role is not null and p_role not in ('executive', 'manager') then raise exception 'unknown_role'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'unknown_user'; end if;
  insert into ofc_settings (id) values (1) on conflict (id) do nothing;
  update ofc_settings set
    manager_ids = array_remove(coalesce(manager_ids, '{}'), p_user)
                  || case when p_role = 'manager' then array[p_user] else '{}'::uuid[] end,
    executive_id = case when p_role = 'executive' then p_user when executive_id = p_user then null else executive_id end
  where id = 1;
  insert into um_audit (actor, target_user, action, detail)
    values (auth.uid(), p_user, 'office_role_set', jsonb_build_object('from', v_old, 'to', p_role));
end $$;
revoke all on function public.um_set_office_role(uuid, text) from public, anon;
grant execute on function public.um_set_office_role(uuid, text) to authenticated;
