-- 016: what the page «سمت و دسترسی» of the person file needs.
--
--  1. um_person_access also says the exact level in each module, who made an exception and why, and the role the person
--     has inside a module besides the level (مسئول دفتر، امور اداری مأموریت‌ها، …).
--  2. um_access_preview: what one change would open and close. It makes the change, asks the same functions the server
--     decides with, and takes the change back, so the preview can never differ from the result.
--  3. um_people_list knows the positions held for a program or the organization, and counts exceptions by module.
--  4. A position whose end date has passed also leaves the modules (its roles there are taken back the next night).
--  5. «برگشت به سمت» also puts the account's automatic closure back while the rule is on (015 did so only with it off).
-- Idempotent.

/** roles kept inside a module, not in the levels of the table */
create or replace function um_inner_roles(p_user uuid, p_module text) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(case p_module
    when 'office' then (select array[case ofc_role_of(p_user) when 'executive' then 'مجری طرح (صاحب دفتر)' when 'manager' then 'مسئول دفتر' when 'admin' then 'مدیر سامانه' end] where ofc_role_of(p_user) is not null)
    when 'missions' then (select array_agg(distinct t order by t) from (
        select case role when 'executive' then 'مجری' when 'admin_affairs' then 'امور اداری' when 'support' then 'پشتیبانی' end as t from ms_roles where user_id = p_user
        union all select 'امور اداری' where um_holds_org_position(p_user, 'admin_affairs')) x where t is not null)
    when 'competency' then (select array['مدیر ماژول'] from comp_module_admins where user_id = p_user)
    when 'supervision' then (select array_agg(distinct coalesce(nullif(role_title, ''), 'نظارت')) from sv_people where user_id = p_user and active)
  end, '{}'::text[])
$$;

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
      (select jsonb_agg(jsonb_build_object('action', q.action, 'effect', o.effect, 'reason', o.note, 'expires_at', o.expires_at, 'at', o.created_at,
        'by', (select coalesce(nullif(full_name, ''), email) from profiles where id = o.created_by)) order by o.created_at desc) from rasta_user_permission_overrides o join rasta_permissions q on q.id = o.permission_id
        where o.user_id = p_user and q.module_key = m.key and (o.expires_at is null or o.expires_at > now())) as own,
      (select array_agg(distinct ro.name) from rasta_user_roles ur join rasta_roles ro on ro.id = ur.role_id join rasta_role_permissions rp on rp.role_id = ur.role_id join rasta_permissions q on q.id = rp.permission_id
        where ur.user_id = p_user and q.module_key = m.key and q.action = 'view' and not (v_rule and exists (select 1 from um_side_roles s where s.role_id = ur.role_id))) as roles,
      (select jsonb_agg(jsonb_build_object('position', p.title, 'place', h.place, 'scope', h.scope, 'level', a.level) order by um_level_rank(a.level) desc)
         from held h join um_positions p on p.key = h.key join um_position_access a on a.position_key = h.key and a.module_key = m.key where a.level <> 'none') as from_positions,
      um_inner_roles(p_user, m.key) as inner_roles
      from rasta_modules m where m.is_active and m.key <> 'admin'
  ), lv as (
    -- the level whose actions are exactly what the person may do here; null = their own mixture
    select mods.*, (select l.level from unnest(array['view','entry','submit','review','approve','manage']) with ordinality l(level, n)
        where (select coalesce(array_agg(q.action order by q.action), '{}') from rasta_permissions q where q.module_key = mods.key and q.action = any (um_level_actions(l.level))) = coalesce(mods.actions, '{}')
        order by l.level = (select a.detail ->> 'level' from um_audit a where a.target_user = p_user and a.action = 'module_level' and a.detail ->> 'module' = mods.key order by a.at desc limit 1) desc nulls last,
          l.level = mods.pos_level desc, l.n limit 1) as level
      from mods
  )
  select jsonb_build_object(
    'rule', v_rule, 'admin', coalesce(v_admin, false),
    'org_positions', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'key', o.position_key, 'title', p.title, 'side', p.side, 'scope', o.scope, 'program_id', o.program_id,
        'place', case when o.scope = 'all' then 'کل سازمان' else pg.name end, 'end', o.end_date,
        'projects', (select count(*) from master_projects mp where o.scope = 'all' or mp.program_id = o.program_id)) order by o.created_at)
      from um_org_positions o join um_positions p on p.key = o.position_key left join programs pg on pg.id = o.program_id where o.user_id = p_user), '[]'::jsonb),
    'modules', (select jsonb_agg(jsonb_build_object('key', key, 'label', label_fa, 'open', open, 'level', case when open then level else 'none' end, 'inner', to_jsonb(inner_roles), 'actions', coalesce(to_jsonb(actions), '[]'::jsonb),
        'position_level', pos_level, 'positions', coalesce(from_positions, '[]'::jsonb), 'hand', hand, 'own', coalesce(own, '[]'::jsonb), 'roles', coalesce(to_jsonb(roles), '[]'::jsonb),
        'source', case when v_admin then 'admin' when hand is not null and not (hand ->> 'has_access')::boolean then 'closed' when hand is not null or own is not null then 'own'
                       when key = 'office' then 'everyone' when v_rule and pos_level <> 'none' then 'position' when roles is not null and open then 'role'
                       when not v_rule and auto_closed then 'start' when not v_rule and open then 'rule_off' else 'none' end) order by open desc, label_fa) from lv)
  ) into r;
  return r;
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
    -- the automatic closure of the account comes back too: the rule ignores it, and if the rule is ever turned off the module stays shut
    if p_module <> 'office' then -- «جلسات من» is open to everyone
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

/**
 * p_change: {kind:'org', position, scope, program, end} · {kind:'org_remove', id} · {kind:'project', project, position} ·
 * {kind:'project_remove', project} · {kind:'level', module, level}
 */
create or replace function um_access_preview(p_user uuid, p_change jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a jsonb; b jsonb; pa int; pb int; k text := p_change ->> 'kind';
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  a := um_person_access(p_user) -> 'modules';
  select count(*) into pa from master_projects m where rasta_direct_project_access(p_user, m.id);
  begin
    if k = 'org' then perform um_set_org_position(p_user, p_change ->> 'position', p_change ->> 'scope', nullif(p_change ->> 'program', '')::uuid, nullif(p_change ->> 'end', '')::date);
    elsif k = 'org_remove' then perform um_remove_org_position((p_change ->> 'id')::uuid);
    elsif k = 'project' then perform um_set_position(p_user, (p_change ->> 'project')::uuid, p_change ->> 'position', true);
    elsif k = 'project_remove' then perform um_remove_position(p_user, (p_change ->> 'project')::uuid);
    elsif k = 'level' then perform um_set_module_level(p_user, p_change ->> 'module', p_change ->> 'level');
    else raise exception 'unknown_change'; end if;
    b := um_person_access(p_user) -> 'modules';
    select count(*) into pb from master_projects m where rasta_direct_project_access(p_user, m.id);
    raise exception 'um_preview_done'; -- takes the change back; the variables stay
  exception when others then if sqlerrm <> 'um_preview_done' then raise; end if;
  end;
  return (select jsonb_build_object('projects_before', pa, 'projects_after', pb,
      'opens', coalesce(jsonb_agg(jsonb_build_object('label', y ->> 'label', 'level', y ->> 'level', 'inner', y -> 'inner') order by y ->> 'label') filter (where not (x ->> 'open')::boolean and (y ->> 'open')::boolean), '[]'::jsonb),
      'closes', coalesce(jsonb_agg(jsonb_build_object('label', y ->> 'label') order by y ->> 'label') filter (where (x ->> 'open')::boolean and not (y ->> 'open')::boolean), '[]'::jsonb),
      'changes', coalesce(jsonb_agg(jsonb_build_object('label', y ->> 'label', 'from', x ->> 'level', 'to', y ->> 'level', 'inner_from', x -> 'inner', 'inner_to', y -> 'inner') order by y ->> 'label')
        filter (where (x ->> 'open')::boolean and (y ->> 'open')::boolean and (x ->> 'level' is distinct from y ->> 'level' or x -> 'inner' is distinct from y -> 'inner')), '[]'::jsonb))
    from jsonb_array_elements(a) x join jsonb_array_elements(b) y on x ->> 'key' = y ->> 'key');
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
    union all -- a position for the organization or a whole program (015); it is not a place in a project
    select o.user_id, null::uuid,
           jsonb_build_object('project', case when o.scope = 'all' then 'کل سازمان' else 'همهٔ ' || pg.name end, 'code', '', 'key', o.position_key, 'title', p.title, 'side', p.side, 'scope', o.scope),
           p.side, o.position_key
      from um_org_positions o join um_positions p on p.key = o.position_key left join programs pg on pg.id = o.program_id
      where o.end_date is null or o.end_date >= current_date
  ), per_user as (
    select pos.uid, count(distinct pos.project_id)::int as n, jsonb_agg(pos.j order by (pos.j ? 'scope') desc, pos.j->>'project') as js,
           array_remove(array_agg(distinct pos.side), null) as sides, bool_and(pos.pkey = 'other') as all_other
      from pos group by pos.uid
  ), ov as (
    -- modules that depart from the position by hand (not single permissions)
    select x.uid, count(distinct x.k)::int as n from (
      select o.user_id as uid, q.module_key as k from rasta_user_permission_overrides o join rasta_permissions q on q.id = o.permission_id where o.expires_at is null or o.expires_at > now()
      union all select a.user_id, a.module_key from rasta_user_module_access a where a.updated_by is not null and (a.expires_at is null or a.expires_at > now())) x group by x.uid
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

/** positions that ended: take their roles inside the modules back */
create or replace function um_org_positions_expire() returns int
language plpgsql security definer set search_path = public as $$
declare o record; pr uuid; n int := 0;
begin
  for o in select * from um_org_positions where end_date < current_date and end_date >= current_date - 7 loop
    n := n + 1;
    for pr in select id from master_projects where o.scope = 'all' or program_id = o.program_id loop perform um_rederive_team_roles(o.user_id, pr); end loop;
  end loop;
  return n;
end $$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'um-org-positions-expire';
    perform cron.schedule('um-org-positions-expire', '40 20 * * *', 'select public.um_org_positions_expire()');
  end if;
end $$;

revoke execute on function um_inner_roles(uuid, text), um_person_access(uuid), um_access_preview(uuid, jsonb), um_org_positions_expire(), um_people_list() from public, anon, authenticated;
grant execute on function um_person_access(uuid), um_access_preview(uuid, jsonb), um_people_list() to authenticated;
