-- User management phase 3: what the three-tab person file shows besides positions and module roles.
--   um_person_trust(user)  (admin only) — in one call:
--     office      role in the office module (executive / manager / admin) and the units the person heads
--     signing     active signature authorities (document class, project) and the trust-center enrollment status
--     identity    identity level, required level and the steps (esg_level_detail)
--     exceptions  per-person permission overrides (allow/deny), deliberate module closures, a required-level override
-- Read only. Idempotent; no begin/commit. Rollback: supabase/execution/rollback/usermgmt_008_rollback.sql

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
          'module', p.module_key, 'action', p.action, 'effect', o.effect, 'note', coalesce(o.note, ''), 'at', o.created_at,
          'by', (select coalesce(nullif(full_name, ''), email) from profiles where id = o.created_by)) order by p.module_key, p.action)
        from rasta_user_permission_overrides o join rasta_permissions p on p.id = o.permission_id
        where o.user_id = p_user), '[]'::jsonb),
      'closed_modules', coalesce((select jsonb_agg(jsonb_build_object(
          'module', m.module_key, 'at', m.updated_at,
          'by', (select coalesce(nullif(full_name, ''), email) from profiles where id = m.updated_by)) order by m.module_key)
        from rasta_user_module_access m
        where m.user_id = p_user and not m.has_access and m.updated_by is not null), '[]'::jsonb),
      'level_override', (select l.required_level from esg_level_override l where l.user_id = p_user))
  ) into r;
  return r;
end $$;
revoke all on function public.um_person_trust(uuid) from public, anon;
grant execute on function public.um_person_trust(uuid) to authenticated;
