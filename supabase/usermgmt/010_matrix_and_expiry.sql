-- User management: a smaller permission matrix, and exceptions with a reason and an expiry date.
--
-- 1. rasta_permission_usage()  which of the 282 module × action cells any check really reads. A cell is "in use" when
--    its action is 'view' (every module is opened through rasta_my_accessible_modules / my_module_any, which read the
--    view right of each module) or when a database function or RLS policy calls rasta_has_permission with that module
--    and action literally. Computed from the live database each time, so it stays right as the code changes. The person
--    file shows only cells in use; the rest are listed apart as «بی‌اثر» (no effect anywhere).
-- 2. Exceptions: per-person overrides (allow/deny) and deliberate module closures get `reason` and `expires_at`.
--    An expired exception stops applying everywhere (rasta_has_permission, app_module_open,
--    rasta_my_accessible_modules) without anyone having to remember to remove it.
--    um_set_exception(kind, user, key, expires_at, reason) sets them (admin only, written to um_audit).
-- 3. um_person_trust returns reason and expiry with each exception.
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/usermgmt_010_rollback.sql

-- 1 ---------------------------------------------------------------------------------------------------------------
create or replace function public.rasta_permission_usage()
returns table(permission_id uuid, module_key text, action text, used boolean, used_in text[])
language sql stable security definer set search_path = public as $$
  with lit as (
    select m[1] as module_key, m[2] as action, p.proname::text as src
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
      lateral regexp_matches(p.prosrc, 'rasta_has_permission\([^,]+,\s*''([a-z_]+)''\s*,\s*''([a-z_]+)''', 'g') m
     where n.nspname = 'public'
    union all
    select m[1], m[2], 'policy ' || pol.tablename || '.' || pol.policyname
      from pg_policies pol,
      lateral regexp_matches(coalesce(pol.qual, '') || ' ' || coalesce(pol.with_check, ''), 'rasta_has_permission\([^,]+,\s*''([a-z_]+)''(?:::text)?\s*,\s*''([a-z_]+)''', 'g') m
     where pol.schemaname = 'public'
  )
  select p.id, p.module_key, p.action,
         p.action = 'view' or exists (select 1 from lit where lit.module_key = p.module_key and lit.action = p.action),
         coalesce(array(select distinct lit.src from lit where lit.module_key = p.module_key and lit.action = p.action order by 1), '{}')
           || case when p.action = 'view' then array['باز شدن ماژول'] else '{}'::text[] end
    from rasta_permissions p;
$$;
revoke all on function public.rasta_permission_usage() from public, anon;
grant execute on function public.rasta_permission_usage() to authenticated;

-- 2 ---------------------------------------------------------------------------------------------------------------
alter table public.rasta_user_permission_overrides add column if not exists expires_at timestamptz;
alter table public.rasta_user_module_access add column if not exists expires_at timestamptz;
alter table public.rasta_user_module_access add column if not exists reason text;

create or replace function public.rasta_has_permission(p_user_id uuid, p_module_key text, p_action text)
returns boolean language sql stable security definer set search_path = public as $$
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
$$;

create or replace function public.app_module_open(p_module text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is null or is_admin_user() or not exists (
    select 1 from rasta_user_module_access a
     where a.user_id = auth.uid() and a.module_key = p_module and a.has_access = false and a.updated_by is not null
       and (a.expires_at is null or a.expires_at > now()))
$$;

create or replace function public.rasta_my_accessible_modules()
returns table(module_key text) language sql stable security definer set search_path = public as $$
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
$$;

-- kind 'override': key = permission id (text); kind 'closure': key = module key
create or replace function public.um_set_exception(p_kind text, p_user uuid, p_key text, p_expires_at timestamptz, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'expiry_in_past'; end if;
  if p_kind = 'override' then
    update rasta_user_permission_overrides set expires_at = p_expires_at, note = coalesce(nullif(trim(p_reason), ''), note)
     where user_id = p_user and permission_id = p_key::uuid;
  elsif p_kind = 'closure' then
    update rasta_user_module_access set expires_at = p_expires_at, reason = coalesce(nullif(trim(p_reason), ''), reason)
     where user_id = p_user and module_key = p_key and not has_access;
  else raise exception 'unknown_kind';
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_found'; end if;
  insert into um_audit (actor, target_user, action, detail)
    values (auth.uid(), p_user, 'exception_set', jsonb_build_object('kind', p_kind, 'key', p_key, 'expires_at', p_expires_at, 'reason', p_reason));
end $$;
revoke all on function public.um_set_exception(text, uuid, text, timestamptz, text) from public, anon;
grant execute on function public.um_set_exception(text, uuid, text, timestamptz, text) to authenticated;

-- 3 ---------------------------------------------------------------------------------------------------------------
create or replace function public.um_person_trust(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  select jsonb_build_object(
    'office', jsonb_build_object(
      'role', public.ofc_role_of(p_user),
      'units', coalesce((select jsonb_agg(u.unit order by u.unit) from ofc_units u where u.user_id = p_user), '[]'::jsonb)),
    'signing', jsonb_build_object(
      'enrollment', (select e.status from esg_enrollment e where e.user_id = p_user),
      'authorities', coalesce((select jsonb_agg(jsonb_build_object(
          'doc_class', a.doc_class, 'note', coalesce(a.note, ''), 'granted_at', a.granted_at,
          'project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), '')) order by a.granted_at)
        from esg_authority a left join master_projects mp on mp.id = a.project_id
        where a.user_id = p_user and a.revoked_at is null), '[]'::jsonb)),
    'identity', public.esg_level_detail(p_user),
    'exceptions', jsonb_build_object(
      'overrides', coalesce((select jsonb_agg(jsonb_build_object(
          'permission_id', o.permission_id, 'module', p.module_key, 'action', p.action, 'effect', o.effect, 'note', coalesce(o.note, ''),
          'at', o.created_at, 'expires_at', o.expires_at, 'expired', o.expires_at is not null and o.expires_at <= now(),
          'used', coalesce((select u.used from public.rasta_permission_usage() u where u.permission_id = o.permission_id), false),
          'by', (select coalesce(nullif(full_name, ''), email) from profiles where id = o.created_by)) order by p.module_key, p.action)
        from rasta_user_permission_overrides o join rasta_permissions p on p.id = o.permission_id
        where o.user_id = p_user), '[]'::jsonb),
      'closed_modules', coalesce((select jsonb_agg(jsonb_build_object(
          'module', m.module_key, 'at', m.updated_at, 'reason', coalesce(m.reason, ''),
          'expires_at', m.expires_at, 'expired', m.expires_at is not null and m.expires_at <= now(),
          'by', (select coalesce(nullif(full_name, ''), email) from profiles where id = m.updated_by)) order by m.module_key)
        from rasta_user_module_access m
        where m.user_id = p_user and not m.has_access and m.updated_by is not null), '[]'::jsonb),
      'level_override', (select l.required_level from esg_level_override l where l.user_id = p_user))
  ) into r;
  return r;
end $$;
