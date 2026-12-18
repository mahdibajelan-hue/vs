-- User management, phase 3: what the «افراد» list and the person file read.
--   um_people_list()          every person (with or without an account) and the to-do flags of each
--   um_person_overview(uuid)  one account: positions per project, module roles (from the team or by hand),
--                             project roles and signing duties
-- Both admin-only, read-only. Idempotent. Rollback: supabase/execution/rollback/usermgmt_001_rollback.sql (002 part).

create or replace function public.um_people_list()
returns table (
  person_key text, user_id uuid, full_name text, email text, phone text, organization text, account_status text,
  has_account boolean, origin text, origin_project text, project_count int, positions jsonb, sides text[],
  no_position boolean, no_phone boolean, override_count int
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin_user() then raise exception 'admin_only'; end if;
  return query
  with pos as (
    select t.user_id as uid, t.project_id,
           jsonb_build_object('project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 'code', coalesce(mp.project_code, mp.project_id_code, ''), 'key', coalesce(t.position_key, 'other'),
             'title', coalesce(p.title, t.position_title, 'سایر'), 'side', coalesce(t.side, p.side)) as j,
           coalesce(t.side, p.side) as side, coalesce(t.position_key, 'other') as pkey
      from master_project_team t
      left join master_projects mp on mp.id = t.project_id
      left join um_positions p on p.key = t.position_key
      where t.user_id is not null
  ), per_user as (
    select pos.uid, count(distinct pos.project_id)::int as n, jsonb_agg(pos.j order by pos.j->>'project') as js,
           array_remove(array_agg(distinct pos.side), null) as sides, bool_and(pos.pkey = 'other') as all_other
      from pos group by pos.uid
  ), ov as (
    select o.user_id as uid, count(*)::int as n from rasta_user_permission_overrides o group by o.user_id
  )
  select 'user:' || p.id::text, p.id, p.full_name, p.email, p.phone, p.organization, p.account_status,
         true, 'user'::text, null::text, coalesce(u.n, 0), coalesce(u.js, '[]'::jsonb), coalesce(u.sides, '{}'::text[]),
         (u.uid is null or u.all_other) and not coalesce(p.is_admin, false),
         coalesce(trim(p.phone), '') = '', coalesce(ov.n, 0)
    from profiles p left join per_user u on u.uid = p.id left join ov on ov.uid = p.id
    where p.deleted_at is null
  union all
  select 'team:' || t.id::text, null::uuid, t.person_name, t.email, t.phone, null::text, null::text,
         false, 'team', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 1,
         jsonb_build_array(jsonb_build_object('project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 'code', coalesce(mp.project_code, mp.project_id_code, ''), 'key', coalesce(t.position_key, 'other'),
           'title', coalesce(ps.title, t.position_title, 'سایر'), 'side', coalesce(t.side, ps.side))),
         array_remove(array[coalesce(t.side, ps.side)], null), coalesce(t.position_key, 'other') = 'other',
         coalesce(trim(t.phone), '') = '', 0
    from master_project_team t left join master_projects mp on mp.id = t.project_id left join um_positions ps on ps.key = t.position_key
    where t.user_id is null and coalesce(trim(t.person_name), '') <> ''
  union all
  select 'sv:' || s.id::text, null::uuid, s.full_name, null::text, s.mobile, null::text, null::text,
         false, 'supervision', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 1,
         jsonb_build_array(jsonb_build_object('project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 'code', coalesce(mp.project_code, mp.project_id_code, ''), 'key', '',
           'title', coalesce(nullif(s.role_title, ''), case s.side when 'employer' then 'کارفرما' else 'نظارت' end),
           'side', case s.side when 'employer' then 'employer' else 'consultant' end)),
         array[case s.side when 'employer' then 'employer' else 'consultant' end], false,
         coalesce(trim(s.mobile), '') = '', 0
    from sv_people s left join master_projects mp on mp.id = s.master_project_id
    where s.user_id is null and s.team_member_id is null and s.active;
end $$;
revoke all on function public.um_people_list() from public, anon;
grant execute on function public.um_people_list() to authenticated;

create or replace function public.um_person_overview(p_user uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_email text;
  r jsonb;
begin
  if not public.is_admin_user() then raise exception 'admin_only'; end if;
  select lower(email) into v_email from profiles where id = p_user;
  with im_master as (
    select ip.id as src, coalesce(m.master_project_id, ip.master_ref_id) as master
      from im_projects ip left join rasta_project_mappings m on m.source_module = 'issues' and m.source_project_id = ip.id and m.status = 'confirmed'
  ), rm_master as (
    select rp.id as src, coalesce(m.master_project_id, rp.master_ref_id) as master
      from rm_projects rp left join rasta_project_mappings m on m.source_module = 'risk' and m.source_project_id = rp.id and m.status = 'confirmed'
  ), mr as (
    select 'issues'::text as module, im.master, x.role, x.source from im_project_members x join im_master im on im.src = x.project_id where x.user_id = p_user
    union all select 'risk', rm.master, x.role, x.source from rm_project_members x join rm_master rm on rm.src = x.project_id where x.user_id = p_user
    union all select 'landacq', x.master_project_id, x.role, x.source from la_roles x where x.user_id = p_user
    union all select 'execution', x.project_id, x.role, x.source from ex_project_roles x where x.user_id = p_user and x.active
    union all select 'materials', x.project_id, x.role, x.source from mtl_project_roles x where x.user_id = p_user and x.active
  )
  select jsonb_build_object(
    'positions', coalesce((select jsonb_agg(jsonb_build_object(
        'project_id', t.project_id, 'project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 'code', coalesce(mp.project_code, mp.project_id_code, ''),
        'key', coalesce(t.position_key, 'other'), 'title', coalesce(p.title, t.position_title, 'سایر'),
        'side', coalesce(t.side, p.side), 'tier', p.tier, 'start', t.start_date, 'end', t.end_date,
        'gives', coalesce((select jsonb_object_agg(pm.module, pm.module_role) from um_position_module_roles pm where pm.position_key = t.position_key), '{}'::jsonb)
      ) order by coalesce(mp.short_name, mp.official_name)) from master_project_team t left join master_projects mp on mp.id = t.project_id left join um_positions p on p.key = t.position_key
      where t.user_id = p_user), '[]'::jsonb),
    'module_roles', coalesce((select jsonb_agg(jsonb_build_object('module', mr.module, 'project_id', mr.master, 'project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 'role', mr.role, 'source', mr.source) order by coalesce(mp.short_name, mp.official_name), mr.module)
      from mr left join master_projects mp on mp.id = mr.master), '[]'::jsonb),
    'project_roles', coalesce((select jsonb_agg(jsonb_build_object('project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 'name', pr.name))
      from rasta_project_role_assignments a join rasta_project_roles pr on pr.id = a.project_role_id left join master_projects mp on mp.id = a.project_id
      where a.user_id = p_user), '[]'::jsonb),
    'signing', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('kind', 'pssr', 'project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 'label', coalesce(s.role_label, '')) as x
          from pssr_signers s left join master_projects mp on mp.id = s.master_project_id
          where v_email is not null and lower(trim(s.signer_email)) = v_email
        union all
        select jsonb_build_object('kind', 'supervision', 'project', coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, ''), 'پروژهٔ بی‌نام'), 'label', coalesce(nullif(s.role_title, ''), 'نظارت') || case when s.is_head then ' (سرپرست)' else '' end)
          from sv_people s left join master_projects mp on mp.id = s.master_project_id
          where s.user_id = p_user and s.active
      ) q), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.um_person_overview(uuid) from public, anon;
grant execute on function public.um_person_overview(uuid) to authenticated;
