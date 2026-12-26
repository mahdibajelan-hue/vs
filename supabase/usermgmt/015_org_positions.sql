-- 015: one answer to «who may open what», and positions held for a whole program or the organization.
--
--  1. The position table has the last word. With the rule on (014), the general role of a side («جایگاه کارفرما/مشاور/
--     پیمانکار») no longer opens a module or allows an action the table does not give. Nothing is deleted: with the rule
--     off those roles count as before.
--  2. um_org_positions: a position for the organization or one program, without being in a project's team. It gives the
--     levels of the table, the program's projects (present and future) and the roles of the position inside the modules.
--     An organizational «امور اداری طرح» is also Administrative Affairs in missions and the office's manager.
--  3. An action allowed by hand opens its module (before, it was stored and the module stayed shut).
--  4. um_person_access: what the person really opens and why, from the same functions the server decides with.
--  5. um_set_module_level: «as the position says» / open at one level / closed, so that an exception can be taken back.
-- Idempotent.

create table if not exists um_org_positions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profiles(id) on delete cascade,
  position_key text not null references um_positions(key) on update cascade,
  scope        text not null check (scope in ('all', 'program')),
  program_id   uuid references programs(id) on delete cascade,
  start_date   date,
  end_date     date,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  check ((scope = 'program') = (program_id is not null))
);
create unique index if not exists um_org_positions_one on um_org_positions (user_id, scope, coalesce(program_id, '00000000-0000-0000-0000-000000000000'::uuid));
alter table um_org_positions enable row level security;
drop policy if exists um_org_positions_read on um_org_positions;
create policy um_org_positions_read on um_org_positions for select to authenticated using (user_id = (select auth.uid()) or (select is_admin_user()));
revoke all on um_org_positions from anon, authenticated;
grant select on um_org_positions to authenticated; -- written only through um_set_org_position / um_remove_org_position

-- ---------------------------------------------------------------- what a person holds today
create or replace function um_org_covers(p_user uuid, p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from um_org_positions o where o.user_id = p_user
    and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date)
    and (o.scope = 'all' or exists (select 1 from master_projects m where m.id = p_project and m.program_id = o.program_id)))
$$;
create or replace function um_holds_org_position(p_user uuid, p_position text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from um_org_positions o where o.user_id = p_user and o.position_key = p_position
    and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date))
$$;

create or replace function public.um_position_level(p_user uuid, p_module text) returns text
language sql stable security definer set search_path to 'public' as $function$
  select coalesce((
    select a.level from (
        select t.position_key from master_project_team t
         where t.user_id = p_user and (t.end_date is null or t.end_date >= current_date) and (t.start_date is null or t.start_date <= current_date)
        union all
        select o.position_key from um_org_positions o
         where o.user_id = p_user and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date)) h
      join um_position_access a on a.position_key = h.position_key and a.module_key = p_module
     order by um_level_rank(a.level) desc limit 1), 'none')
$function$;

-- ---------------------------------------------------------------- the two decisions
create or replace function public.rasta_has_permission(p_user_id uuid, p_module_key text, p_action text) returns boolean
language sql stable security definer set search_path to 'public' as $function$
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
        and (not um_position_access_on() or not exists (select 1 from um_side_roles s where s.role_id = ur.role_id))
    ) or (
      p_module_key <> 'admin' and um_position_access_on()
      and p_action = any (um_level_actions(um_position_level(p_user_id, p_module_key)))
    )
  end;
$function$;

/** the decision itself; `p_rule` = the position rule, so the preview («who gains, who loses») asks the same function */
create or replace function um_module_open_calc(p_user uuid, p_module text, p_manual_only boolean, p_rule boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin and account_status = 'active' from profiles where id = p_user), false)
    or (
      not exists (
        select 1 from rasta_user_module_access a
         where a.user_id = p_user and a.module_key = p_module and a.has_access = false
           and (not (p_manual_only or p_rule) or a.updated_by is not null)
           and (a.expires_at is null or a.expires_at > now()))
      and not exists (
        select 1 from rasta_user_permission_overrides o join rasta_permissions p on p.id = o.permission_id
         where o.user_id = p_user and p.module_key = p_module and p.action = 'view' and o.effect = 'deny'
           and (o.expires_at is null or o.expires_at > now()))
      and (
        not p_rule
        or p_module = 'office'
        or (p_module <> 'admin' and um_position_level(p_user, p_module) <> 'none')
        or exists (select 1 from rasta_user_module_access a
                    where a.user_id = p_user and a.module_key = p_module and a.has_access and a.updated_by is not null
                      and (a.expires_at is null or a.expires_at > now()))
        or (p_module <> 'admin' and exists (
             select 1 from rasta_user_permission_overrides o join rasta_permissions p on p.id = o.permission_id
              where o.user_id = p_user and p.module_key = p_module and p.action = 'view' and o.effect = 'allow'
                and (o.expires_at is null or o.expires_at > now())))
        or exists (select 1 from rasta_user_roles ur join rasta_role_permissions rp on rp.role_id = ur.role_id
                     join rasta_permissions p on p.id = rp.permission_id
                    where ur.user_id = p_user and p.module_key = p_module and p.action = 'view'
                      and not exists (select 1 from um_side_roles s where s.role_id = ur.role_id))
      )
    )
$$;
create or replace function public.um_module_open_for(p_user uuid, p_module text, p_manual_only boolean default false) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select um_module_open_calc(p_user, p_module, p_manual_only, um_position_access_on())
$function$;

create or replace function public.um_position_access_impact()
returns table(user_id uuid, full_name text, positions text[], gains text[], losses text[])
language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  return query
  with cells as (
    select p.id, coalesce(nullif(p.full_name, ''), p.email) nm, m.label_fa,
      um_module_open_calc(p.id, m.key, false, false) as open_before, um_module_open_calc(p.id, m.key, false, true) as open_after
      from profiles p cross join rasta_modules m
     where coalesce(p.account_status, 'active') = 'active' and not coalesce(p.is_admin, false) and m.is_active and m.key not in ('admin', 'office')
  )
  select c.id, c.nm,
    coalesce((select array_agg(distinct p.title) from (
        select t.position_key k from master_project_team t where t.user_id = c.id and (t.end_date is null or t.end_date >= current_date)
        union all select o.position_key from um_org_positions o where o.user_id = c.id and (o.end_date is null or o.end_date >= current_date)) h
      join um_positions p on p.key = h.k), '{}'),
    coalesce(array_agg(c.label_fa order by c.label_fa) filter (where c.open_after and not c.open_before), '{}'),
    coalesce(array_agg(c.label_fa order by c.label_fa) filter (where c.open_before and not c.open_after), '{}')
  from cells c group by c.id, c.nm order by c.nm;
end $function$;

-- ---------------------------------------------------------------- the program's projects
create or replace function public.rasta_direct_project_access(p_user uuid, p_master uuid) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select p_user is not null and (
       rasta_project_scope_ok(p_user, p_master)
    or um_org_covers(p_user, p_master)
    or exists (select 1 from rasta_project_role_assignments a where a.project_id = p_master and a.user_id = p_user)
    or exists (select 1 from master_project_team t where t.project_id = p_master and t.user_id = p_user));
$function$;
create or replace function public.rasta_user_can_access_master_project(p_master_project_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select is_admin_user()
    or rasta_project_scope_ok(auth.uid(), p_master_project_id)
    or um_org_covers(auth.uid(), p_master_project_id)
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

/** the roles inside the modules: from the place in the project's team, else from an organizational position covering the project */
create or replace function public.um_rederive_team_roles(p_user uuid, p_project uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare v_pos text; m text;
begin
  if p_user is null or p_project is null then return; end if;
  select position_key into v_pos from master_project_team
   where project_id = p_project and user_id = p_user order by created_at limit 1;
  if not found then
    select o.position_key into v_pos from um_org_positions o join master_projects mp on mp.id = p_project
     where o.user_id = p_user and (o.scope = 'all' or o.program_id = mp.program_id)
       and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date)
     order by (o.scope = 'program') desc limit 1;
  end if;
  foreach m in array array['issues', 'risk', 'landacq', 'execution', 'materials'] loop
    perform public.um_apply_module_role(p_user, p_project, m,
      (select module_role from um_position_module_roles where position_key = v_pos and module = m));
  end loop;
end $function$;

/** a project that joins (or leaves) a program: the program's people get (or lose) their roles in it */
create or replace function um_org_project_sync() returns trigger language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if tg_op = 'UPDATE' and new.program_id is not distinct from old.program_id then return new; end if;
  for u in select distinct o.user_id from um_org_positions o
            where o.scope = 'all' or o.program_id = new.program_id or (tg_op = 'UPDATE' and o.program_id = old.program_id) loop
    perform um_rederive_team_roles(u, new.id);
  end loop;
  return new;
end $$;
drop trigger if exists um_org_project_sync on master_projects;
create trigger um_org_project_sync after insert or update of program_id on master_projects for each row execute function um_org_project_sync();

create or replace function um_set_org_position(p_user uuid, p_position text, p_scope text, p_program uuid default null, p_end date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_old text; v_id uuid; pr uuid;
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if not exists (select 1 from um_positions where key = p_position and active) then raise exception 'unknown_position'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'unknown_user'; end if;
  if p_scope not in ('all', 'program') or (p_scope = 'program') <> (p_program is not null) then raise exception 'bad_scope'; end if;
  if p_end is not null and p_end < current_date then raise exception 'expiry_in_past'; end if;
  select id, position_key into v_id, v_old from um_org_positions where user_id = p_user and scope = p_scope and program_id is not distinct from p_program;
  if v_id is null then
    insert into um_org_positions (user_id, position_key, scope, program_id, end_date, created_by) values (p_user, p_position, p_scope, p_program, p_end, auth.uid()) returning id into v_id;
  else
    update um_org_positions set position_key = p_position, end_date = p_end where id = v_id;
  end if;
  for pr in select id from master_projects where p_scope = 'all' or program_id = p_program loop perform um_rederive_team_roles(p_user, pr); end loop;
  insert into um_audit (actor, target_user, action, detail)
    values (auth.uid(), p_user, 'org_position_set', jsonb_build_object('from', v_old, 'to', p_position, 'scope', p_scope, 'program', p_program, 'end', p_end));
  return v_id;
end $$;
create or replace function um_remove_org_position(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o um_org_positions; pr uuid;
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  delete from um_org_positions where id = p_id returning * into o;
  if o.id is null then raise exception 'not_found'; end if;
  for pr in select id from master_projects where o.scope = 'all' or program_id = o.program_id loop perform um_rederive_team_roles(o.user_id, pr); end loop;
  insert into um_audit (actor, target_user, action, detail)
    values (auth.uid(), o.user_id, 'org_position_removed', jsonb_build_object('from', o.position_key, 'scope', o.scope, 'program', o.program_id));
end $$;

-- ---------------------------------------------------------------- the position inside missions, the office and identity
create or replace function public.ms_is_admin_affairs() returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from ms_roles where user_id = auth.uid() and role = 'admin_affairs') or um_holds_org_position(auth.uid(), 'admin_affairs');
$function$;
create or replace function public.ms_is_support() returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from ms_roles where user_id = auth.uid() and role in ('support', 'admin_affairs')) or um_holds_org_position(auth.uid(), 'admin_affairs');
$function$;
create or replace function public.ofc_role_of(p_user uuid) returns text
language sql stable security definer set search_path to 'public' as $function$
  select case
    when p_user is null then null
    when s.executive_id = p_user then 'executive'
    when p_user = any (s.manager_ids) then 'manager'
    when exists (select 1 from profiles p where p.id = p_user and p.is_admin and p.account_status = 'active') then 'admin'
    when um_holds_org_position(p_user, 'admin_affairs') then 'manager'
    else null end
  from ofc_settings s where s.id = 1
$function$;
create or replace function public.esg_is_id_officer(p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select p_user is not null and (
    coalesce((select is_admin from profiles where id = p_user), false)
    or (p_user = auth.uid() and coalesce(ofc_mn_is_boss(), false))
    or um_holds_org_position(p_user, 'executive') or um_holds_org_position(p_user, 'admin_affairs')
    or exists (select 1 from master_project_team t where t.user_id = p_user and t.position_key in ('executive', 'admin_affairs')))
$function$;
create or replace function public.esg_required_level(p_user uuid) returns integer
language sql stable security definer set search_path to 'public' as $function$
  select coalesce(
    (select required_level from esg_level_override where user_id = p_user),
    greatest(1,
      coalesce((select max(p.sign_level) from (select position_key from master_project_team where user_id = p_user
                  union all select position_key from um_org_positions where user_id = p_user) h join um_positions p on p.key = h.position_key), 1),
      case when exists (select 1 from esg_authority a where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null) then 3 else 1 end))
$function$;

-- ---------------------------------------------------------------- one level for one module, or back to the position
create or replace function public.rasta_module_access_stamp() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  -- 'um.auto': the automatic closure of a new account, put back by um_set_module_level; it is not a closure made by hand
  if coalesce(current_setting('um.auto', true), '') = 'on' then new.updated_by := null; new.updated_at := now(); return new; end if;
  if pg_trigger_depth() > 1 or auth.uid() is null then return new; end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $function$;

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

-- ---------------------------------------------------------------- what they open, and why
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

revoke execute on function um_org_covers(uuid, uuid), um_holds_org_position(uuid, text), um_module_open_calc(uuid, text, boolean, boolean), um_org_project_sync(),
  um_set_org_position(uuid, text, text, uuid, date), um_remove_org_position(uuid), um_set_module_level(uuid, text, text, text, timestamptz), um_person_access(uuid) from public, anon, authenticated;
grant execute on function um_set_org_position(uuid, text, text, uuid, date), um_remove_org_position(uuid), um_set_module_level(uuid, text, text, text, timestamptz), um_person_access(uuid) to authenticated;
