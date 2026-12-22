-- 014: «سمت‌ها و دسترسی‌ها» — the position decides the access.
--
-- One table says, for each position (employer, consultant, contractor), the level it has in each module:
--   none · view (مشاهده) · entry (ثبت) · submit (ثبت و ارسال) · review (بررسی) · approve (تأیید) · manage (مدیریت)
-- A person gets the levels of the positions they hold in project teams («ساختار و تیم»). The person's own
-- exceptions (a module opened or closed, an action allowed or denied, with reason and expiry) still win.
--
-- The rule is enforced only after the admin turns it on (um_config 'position_access' → enforce), with the list of
-- who gains and who loses in front of them (um_position_access_impact). Until then nothing changes for anyone.
-- «دفاتر و صورت‌جلسات» stays open to everyone; «مدیریت کاربران» stays for the system admin. With the rule on, the
-- automatic closure of every module for a new account no longer counts: only a closure made by hand does.
-- Idempotent: the defaults are seeded only where no level was set yet (an admin's change is never overwritten).

-- ---------------------------------------------------------------- the employer's experts
insert into um_positions (key, title, side, tier, sort, is_system, active) values
  ('planning_expert',    'کارشناس برنامه‌ریزی و کنترل پروژه', 'employer', 'site', 35, true, true),
  ('contract_expert',    'کارشناس امور پیمان',                'employer', 'site', 45, true, true),
  ('finance_expert',     'کارشناس امور مالی',                 'employer', 'site', 55, true, true),
  ('admin_expert',       'کارشناس امور اداری',                'employer', 'site', 65, true, true),
  ('procurement_expert', 'کارشناس تدارکات کالا',              'employer', 'site', 77, true, true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- the table
create table if not exists um_position_access (
  position_key text not null references um_positions(key) on update cascade on delete cascade,
  module_key   text not null references rasta_modules(key) on update cascade on delete cascade,
  level        text not null check (level in ('none', 'view', 'entry', 'submit', 'review', 'approve', 'manage')),
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  primary key (position_key, module_key)
);
alter table um_position_access enable row level security;
drop policy if exists um_position_access_read on um_position_access;
create policy um_position_access_read on um_position_access for select to authenticated using (true);
drop policy if exists um_position_access_admin on um_position_access;
create policy um_position_access_admin on um_position_access for all to authenticated using (is_admin_user()) with check (is_admin_user());
revoke all on um_position_access from anon;
grant select, insert, update, delete on um_position_access to authenticated;

create table if not exists um_config (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now(), updated_by uuid);
alter table um_config enable row level security;
drop policy if exists um_config_read on um_config;
create policy um_config_read on um_config for select to authenticated using (true);
revoke all on um_config from anon;
grant select on um_config to authenticated;
insert into um_config (key, value) values ('position_access', '{"enforce": false}') on conflict (key) do nothing;

-- ---------------------------------------------------------------- the defaults (the approved table, v2)
do $$
declare
  cols text[] := array['executive','project_manager','project_control','contract_affairs','finance_officer','admin_affairs','procurement_manager','consultant_pm','supervision_head','site_supervisor','contractor_pm','contractor_rep','other'];
  rows text[][] := array[
    -- module            مج    مپ    کپ    پی    ما    اد    تد    مپم   رن    نا    مپپ   سک    سا
    array['engineering',  'M','T','V','-','-','-','V','B','B','B','S','E','-'],
    array['scheduling',   'M','T','M','V','-','-','V','B','B','V','S','E','-'],
    array['change',       'M','T','B','B','V','-','V','B','B','V','S','E','-'],
    array['statements',   'M','T','V','B','B','-','V','B','B','B','S','E','-'],
    array['finance',      'M','T','V','V','M','-','-','-','-','-','-','-','-'],
    array['stakeholders', 'M','M','V','V','-','-','-','V','V','-','V','-','-'],
    array['weldqc',       'M','T','V','-','-','-','-','B','B','B','S','E','-'],
    array['testing',      'M','T','V','-','-','-','-','B','B','B','S','E','-'],
    array['stationpiping','M','T','V','-','-','-','-','B','B','B','S','E','-'],
    array['pipepulse',    'M','T','V','-','-','-','-','B','B','B','S','E','-'],
    array['pssr',         'M','T','V','-','-','-','-','B','B','B','S','E','-'],
    array['pipelinedigitaltwin','M','M','V','-','-','-','-','V','V','V','V','V','-'],
    array['routeplanner', 'M','M','V','-','-','-','-','V','-','-','-','-','-'],
    array['delivery',     'M','M','E','V','-','-','V','V','-','-','-','-','-'],
    array['stagegate',    'M','M','E','V','V','-','-','V','-','-','-','-','-'],
    array['executive',    'M','V','V','-','-','-','-','-','-','-','-','-','-'],
    array['reporting',    'M','M','M','V','V','V','V','V','V','V','V','-','-'],
    array['estimator',    'M','M','E','V','V','-','V','-','-','-','-','-','-'],
    array['missions',     'M','T','E','E','E','T','E','E','E','E','E','E','E'],
    array['supervision',  'M','M','V','-','-','T','-','T','T','E','-','-','-'],
    array['competency',   'V','V','-','-','-','M','-','-','-','-','-','-','-'],
    -- the five modules with their own roles: here only whether (and how far) they open
    array['issues',       'M','M','B','E','E','E','E','T','B','E','E','E','-'],
    array['risk',         'M','M','B','E','V','-','E','B','V','V','E','V','-'],
    array['landacq',      'M','M','V','V','V','-','-','B','V','V','B','E','-'],
    array['execution',    'M','T','B','V','V','-','V','B','B','B','S','E','-'],
    array['material',     'M','T','V','V','V','-','M','B','V','V','S','E','-']
  ];
  lv jsonb := '{"M":"manage","T":"approve","B":"review","S":"submit","E":"entry","V":"view","-":"none"}';
  i int; j int;
begin
  for i in 1 .. array_length(rows, 1) loop
    if not exists (select 1 from rasta_modules where key = rows[i][1]) then continue; end if;
    for j in 1 .. array_length(cols, 1) loop
      insert into um_position_access (position_key, module_key, level)
        select cols[j], rows[i][1], lv ->> rows[i][j + 1]
         where exists (select 1 from um_positions where key = cols[j])
        on conflict do nothing;
    end loop;
  end loop;
  -- an expert works under the head of their unit: they enter and view, they do not review, approve or manage
  insert into um_position_access (position_key, module_key, level)
    select e.expert, a.module_key, case when a.level in ('manage', 'approve', 'review', 'submit') then 'entry' else a.level end
      from (values ('planning_expert', 'project_control'), ('contract_expert', 'contract_affairs'), ('finance_expert', 'finance_officer'),
                   ('admin_expert', 'admin_affairs'), ('procurement_expert', 'procurement_manager')) e(expert, head)
      join um_position_access a on a.position_key = e.head
    on conflict do nothing;
  -- the retired positions keep what their holders need until each one gets their right position
  insert into um_position_access (position_key, module_key, level)
    select r.old, a.module_key, a.level
      from (values ('employer_rep', 'project_manager'), ('senior_supervisor', 'consultant_pm')) r(old, now_)
      join um_position_access a on a.position_key = r.now_
     where exists (select 1 from um_positions where key = r.old)
    on conflict do nothing;
end $$;

-- ---------------------------------------------------------------- the rule
create or replace function um_level_rank(p_level text) returns int language sql immutable as $$
  select coalesce(array_position(array['none','view','entry','submit','review','approve','manage'], p_level), 1) - 1
$$;

/** what each level may do (the actions the modules check) */
create or replace function um_level_actions(p_level text) returns text[] language sql immutable as $$
  select case p_level
    when 'view'    then array['view','export']
    when 'entry'   then array['view','export','create','edit']
    when 'submit'  then array['view','export','create','edit','submit']
    when 'review'  then array['view','export','review','reject','submit']
    when 'approve' then array['view','export','review','approve','reject']
    when 'manage'  then array['view','export','create','edit','submit','review','approve','reject','delete','configure']
    else array[]::text[] end
$$;

create or replace function um_position_access_on() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (value ->> 'enforce')::boolean from um_config where key = 'position_access'), false)
$$;

/** the highest level a person has in a module through the positions they hold now (in any project team) */
create or replace function um_position_level(p_user uuid, p_module text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select a.level from master_project_team t
      join um_positions p on p.key = t.position_key
      join um_position_access a on a.position_key = t.position_key and a.module_key = p_module
     where t.user_id = p_user and (t.end_date is null or t.end_date >= current_date) and (t.start_date is null or t.start_date <= current_date)
     order by um_level_rank(a.level) desc limit 1), 'none')
$$;

/**
 * Whether a module is open to a person. Without the rule: open unless closed for them (as before). With it: the
 * office and the modules their positions give, any module opened for them by hand (an exception), and any module
 * where a role of theirs gives «view»; a module closed for them stays closed.
 */
create or replace function um_module_open_for(p_user uuid, p_module text, p_manual_only boolean default false) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin and account_status = 'active' from profiles where id = p_user), false)
    or (
      not exists (
        select 1 from rasta_user_module_access a
         where a.user_id = p_user and a.module_key = p_module and a.has_access = false
           -- the automatic closure of a new account counts only without the rule: with it, the position decides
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
$$;
revoke execute on function um_module_open_for(uuid, text, boolean) from public, anon;

create or replace function public.rasta_my_accessible_modules()
returns table(module_key text) language sql stable security definer set search_path to 'public' as $function$
  select m.key
  from rasta_modules m
  where m.is_active
    and coalesce((select account_status = 'active' from profiles where id = auth.uid()), true)
    and um_module_open_for(auth.uid(), m.key)
$function$;

create or replace function public.app_module_open(p_module text)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select auth.uid() is null or um_module_open_for(auth.uid(), p_module, true)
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
    ) or (
      -- the position's level (once the rule is on)
      p_module_key <> 'admin' and um_position_access_on()
      and p_action = any (um_level_actions(um_position_level(p_user_id, p_module_key)))
    )
  end;
$function$;

-- the change module: whoever's position enters (or more) in it may write in their own project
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
    )
    or exists (
      select 1 from master_project_team t join um_position_access pa on pa.position_key = t.position_key and pa.module_key = 'change'
       where t.project_id = target_project_id and t.user_id = auth.uid() and um_level_rank(pa.level) >= um_level_rank('entry')
    );
$function$;

-- ---------------------------------------------------------------- for the admin
/** who gains and who loses which modules if the rule is turned on (or what the rule changed, when it is on) */
create or replace function um_position_access_impact()
returns table(user_id uuid, full_name text, positions text[], gains text[], losses text[])
language plpgsql stable security definer set search_path = public as $$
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
end $$;
revoke execute on function um_position_access_impact() from public, anon;
grant execute on function um_position_access_impact() to authenticated;

create or replace function um_set_position_access(p_enforce boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  insert into um_config (key, value, updated_at, updated_by) values ('position_access', jsonb_build_object('enforce', p_enforce), now(), auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  insert into um_audit (actor, target_user, action, detail) values (auth.uid(), null, 'position_access', jsonb_build_object('enforce', p_enforce));
end $$;
revoke execute on function um_set_position_access(boolean) from public, anon;
grant execute on function um_set_position_access(boolean) to authenticated;

-- each change of a level is kept in the audit
create or replace function um_position_access_audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into um_audit (actor, target_user, action, detail)
    values (auth.uid(), null, 'position_level', jsonb_build_object('position', coalesce(new.position_key, old.position_key),
      'module', coalesce(new.module_key, old.module_key), 'from', case when tg_op = 'INSERT' then null else old.level end,
      'to', case when tg_op = 'DELETE' then null else new.level end));
  return coalesce(new, old);
end $$;
drop trigger if exists um_position_access_audit on um_position_access;
create trigger um_position_access_audit after insert or update or delete on um_position_access
  for each row when (auth.uid() is not null) execute function um_position_access_audit();
