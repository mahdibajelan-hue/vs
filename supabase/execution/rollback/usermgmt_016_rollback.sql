-- rollback of usermgmt/016: the previous um_person_access and um_people_list, without the preview and the nightly step.
-- The page «سمت و دسترسی» of the app needs 016, so roll the app back with it.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule(jobid) from cron.job where jobname = 'um-org-positions-expire'; end if;
end $$;
drop function if exists um_access_preview(uuid, jsonb);
drop function if exists um_org_positions_expire();

create or replace function um_person_access(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb; v_rule boolean := um_position_access_on(); v_admin boolean;
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  select coalesce(is_admin and account_status = 'active', false) into v_admin from profiles where id = p_user;
  with held as (
    select t.position_key as key, coalesce(nullif(mp.short_name, ''), mp.official_name) as place, 'project' as scope
      from master_project_team t left join master_projects mp on mp.id = t.project_id
     where t.user_id = p_user and (t.end_date is null or t.end_date >= current_date) and (t.start_date is null or t.start_date <= current_date)
    union all
    select o.position_key, case when o.scope = 'all' then 'کل سازمان' else pg.name end, o.scope
      from um_org_positions o left join programs pg on pg.id = o.program_id
     where o.user_id = p_user and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date)
  ), mods as (
    select m.key, m.label_fa, um_module_open_for(p_user, m.key) as open, um_position_level(p_user, m.key) as pos_level,
      (select to_jsonb(x) from (select a.has_access, a.reason, a.expires_at, a.updated_at as at, (select coalesce(nullif(full_name, ''), email) from profiles where id = a.updated_by) as by
         from rasta_user_module_access a where a.user_id = p_user and a.module_key = m.key and a.updated_by is not null and (a.expires_at is null or a.expires_at > now())) x) as hand,
      exists (select 1 from rasta_user_module_access a where a.user_id = p_user and a.module_key = m.key and not a.has_access and a.updated_by is null) as auto_closed,
      (select array_agg(q.action order by q.action) from rasta_permissions q where q.module_key = m.key and rasta_has_permission(p_user, m.key, q.action)) as actions,
      (select jsonb_agg(jsonb_build_object('action', q.action, 'effect', o.effect)) from rasta_user_permission_overrides o join rasta_permissions q on q.id = o.permission_id
        where o.user_id = p_user and q.module_key = m.key and (o.expires_at is null or o.expires_at > now())) as own,
      (select array_agg(distinct ro.name) from rasta_user_roles ur join rasta_roles ro on ro.id = ur.role_id join rasta_role_permissions rp on rp.role_id = ur.role_id join rasta_permissions q on q.id = rp.permission_id
        where ur.user_id = p_user and q.module_key = m.key and q.action = 'view' and not (v_rule and exists (select 1 from um_side_roles s where s.role_id = ur.role_id))) as roles,
      (select jsonb_agg(jsonb_build_object('position', p.title, 'place', h.place, 'scope', h.scope, 'level', a.level) order by um_level_rank(a.level) desc)
         from held h join um_positions p on p.key = h.key join um_position_access a on a.position_key = h.key and a.module_key = m.key where a.level <> 'none') as from_positions
      from rasta_modules m where m.is_active and m.key <> 'admin'
  )
  select jsonb_build_object(
    'rule', v_rule, 'admin', coalesce(v_admin, false),
    'org_positions', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'key', o.position_key, 'title', p.title, 'side', p.side, 'scope', o.scope, 'program_id', o.program_id,
        'place', case when o.scope = 'all' then 'کل سازمان' else pg.name end, 'end', o.end_date,
        'projects', (select count(*) from master_projects mp where o.scope = 'all' or mp.program_id = o.program_id)) order by o.created_at)
      from um_org_positions o join um_positions p on p.key = o.position_key left join programs pg on pg.id = o.program_id where o.user_id = p_user), '[]'::jsonb),
    'modules', (select jsonb_agg(jsonb_build_object('key', key, 'label', label_fa, 'open', open, 'actions', coalesce(to_jsonb(actions), '[]'::jsonb),
        'position_level', pos_level, 'positions', coalesce(from_positions, '[]'::jsonb), 'hand', hand, 'own', coalesce(own, '[]'::jsonb), 'roles', coalesce(to_jsonb(roles), '[]'::jsonb),
        'source', case when v_admin then 'admin' when hand is not null and not (hand ->> 'has_access')::boolean then 'closed' when hand is not null or own is not null then 'own'
                       when key = 'office' then 'everyone' when v_rule and pos_level <> 'none' then 'position' when roles is not null and open then 'role'
                       when not v_rule and auto_closed then 'start' when not v_rule and open then 'rule_off' else 'none' end) order by open desc, label_fa) from mods)
  ) into r;
  return r;
end $$;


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

/**
 * p_level: 'position' = nothing of the person's own is left, the positions decide; 'none' = closed for this person;
 * else open at exactly that level (what the level does not hold is refused, whatever the position gives).
 */
create or replace function um_set_module_level(p_user uuid, p_module text, p_level text, p_reason text default '', p_expires timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if p_module = 'admin' or not exists (select 1 from rasta_modules where key = p_module) then raise exception 'unknown_module'; end if;
  if p_level <> 'position' and um_level_rank(p_level) = 0 and p_level <> 'none' then raise exception 'unknown_level'; end if;
  if p_expires is not null and p_expires <= now() then raise exception 'expiry_in_past'; end if;
  delete from rasta_user_permission_overrides o using rasta_permissions p where p.id = o.permission_id and o.user_id = p_user and p.module_key = p_module;
  if p_level = 'position' then
    delete from rasta_user_module_access where user_id = p_user and module_key = p_module;
    if not um_position_access_on() then -- without the rule a missing row means «open»: the account goes back to its closed start
      perform set_config('um.auto', 'on', true);
      insert into rasta_user_module_access (user_id, module_key, has_access) values (p_user, p_module, false);
      perform set_config('um.auto', '', true);
    end if;
  else
    insert into rasta_user_module_access (user_id, module_key, has_access, reason, expires_at) values (p_user, p_module, p_level <> 'none', nullif(trim(p_reason), ''), p_expires)
      on conflict (user_id, module_key) do update set has_access = excluded.has_access, reason = excluded.reason, expires_at = excluded.expires_at, updated_by = auth.uid(), updated_at = now();
    if p_level <> 'none' then
      insert into rasta_user_permission_overrides (user_id, permission_id, effect, note, created_by, expires_at)
        select p_user, p.id, case when p.action = any (um_level_actions(p_level)) then 'allow' else 'deny' end, coalesce(trim(p_reason), ''), auth.uid(), p_expires
          from rasta_permissions p where p.module_key = p_module;
    end if;
  end if;
  insert into um_audit (actor, target_user, action, detail)
    values (auth.uid(), p_user, 'module_level', jsonb_build_object('module', p_module, 'level', p_level, 'reason', p_reason, 'expires_at', p_expires));
end $$;

drop function if exists um_inner_roles(uuid, text);
