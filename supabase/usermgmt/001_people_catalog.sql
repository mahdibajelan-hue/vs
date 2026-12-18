-- User management, phase 2: one catalog of project positions and sides, the position → module-role map, an
-- origin flag on the module role tables, an audit trail, a unified people view and a consistency report.
-- Nothing is moved or deleted here; the module role tables keep working exactly as before.
-- Idempotent. Rollback: supabase/execution/rollback/usermgmt_001_rollback.sql

-- ---------------------------------------------------------------- sides (جایگاه)
create table if not exists public.um_sides (
  key text primary key check (key in ('contractor', 'consultant', 'employer')),
  title text not null,
  duty text not null,
  -- the permission actions this side normally performs (the default for its people's module rights)
  actions text[] not null,
  sort int not null default 0
);
insert into public.um_sides (key, title, duty, actions, sort) values
  ('contractor', 'پیمانکار', 'ورود اطلاعات و ثبت اسناد', array['view', 'create', 'edit', 'submit', 'export'], 1),
  ('consultant', 'مشاور', 'بررسی و صحه‌گذاری مقادیر و موضوعات', array['view', 'review', 'reject', 'export'], 2),
  ('employer', 'کارفرما', 'تصویب؛ برخی افراد مدیر سامانه‌اند', array['view', 'approve', 'reject', 'export'], 3)
on conflict (key) do update set title = excluded.title, duty = excluded.duty, actions = excluded.actions, sort = excluded.sort;

-- ---------------------------------------------------------------- positions (سمت در پروژه)
create table if not exists public.um_positions (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  title text not null,
  side text references public.um_sides (key),
  -- site: usually one position for the person; senior: may hold different positions on different projects
  tier text check (tier in ('site', 'senior')),
  description text not null default '',
  sort int not null default 100,
  is_system boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.um_positions (key, title, side, tier, description, sort, is_system) values
  ('executive',          'مجری طرح',                 'employer',   'senior', 'تصویب نهایی؛ مدیر ارشد طرح', 10, true),
  ('project_manager',    'مدیر پروژه',               'employer',   'senior', 'مدیریت پروژه از سوی کارفرما', 20, true),
  ('employer_rep',       'نمایندهٔ کارفرما',          'employer',   'site',   'تأیید و تصویب در محل', 30, true),
  ('project_control',    'مدیر کنترل پروژه',         'employer',   'senior', 'برنامه‌ریزی، گزارش و کنترل', 40, true),
  ('senior_supervisor',  'نظارت عالیه',              'consultant', 'senior', 'بررسی و صحه‌گذاری؛ ممکن است در چند پروژه سمت‌های متفاوت داشته باشد', 50, true),
  ('supervision_head',   'رئیس نظارت کارگاهی',       'consultant', 'site',   'سرپرست ناظران کارگاه', 60, true),
  ('site_supervisor',    'ناظر کارگاهی',             'consultant', 'site',   'بازرسی و صحه‌گذاری در کارگاه', 70, true),
  ('contractor_pm',      'مدیر پروژهٔ پیمانکار',      'contractor', 'senior', 'مسئول ورود اطلاعات و اسناد پیمانکار', 80, true),
  ('contractor_rep',     'نمایندهٔ پیمانکار',         'contractor', 'site',   'ورود اطلاعات و ثبت گزارش‌ها', 90, true),
  ('other',              'سایر',                     null,         null,     'سمتی که هنوز تعیین نشده', 999, true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- position → module role (پیش‌فرض، قابل ویرایش)
create table if not exists public.um_position_module_roles (
  position_key text not null references public.um_positions (key) on delete cascade,
  module text not null check (module in ('issues', 'risk', 'landacq', 'execution', 'materials')),
  module_role text not null,
  primary key (position_key, module)
);
insert into public.um_position_module_roles (position_key, module, module_role) values
  ('executive', 'issues', 'admin'), ('executive', 'risk', 'management'), ('executive', 'landacq', 'executive'), ('executive', 'execution', 'approver'),
  ('project_manager', 'issues', 'admin'), ('project_manager', 'risk', 'project_manager'), ('project_manager', 'landacq', 'project_manager'), ('project_manager', 'execution', 'manager'), ('project_manager', 'materials', 'manager'),
  ('employer_rep', 'issues', 'approver'), ('employer_rep', 'risk', 'team_member'), ('employer_rep', 'execution', 'employer'), ('employer_rep', 'materials', 'employer'),
  ('project_control', 'issues', 'pursuer'), ('project_control', 'risk', 'team_member'), ('project_control', 'execution', 'planner'), ('project_control', 'materials', 'controller'),
  ('senior_supervisor', 'issues', 'approver'), ('senior_supervisor', 'risk', 'risk_owner'), ('senior_supervisor', 'landacq', 'consultant'), ('senior_supervisor', 'execution', 'supervision'), ('senior_supervisor', 'materials', 'consultant'),
  ('supervision_head', 'issues', 'pursuer'), ('supervision_head', 'risk', 'risk_owner'), ('supervision_head', 'landacq', 'consultant'), ('supervision_head', 'execution', 'supervision'), ('supervision_head', 'materials', 'inspector'),
  ('site_supervisor', 'issues', 'pursuer'), ('site_supervisor', 'execution', 'supervision'), ('site_supervisor', 'materials', 'inspector'),
  ('contractor_pm', 'issues', 'pursuer'), ('contractor_pm', 'risk', 'team_member'), ('contractor_pm', 'landacq', 'contractor'), ('contractor_pm', 'execution', 'contractor'), ('contractor_pm', 'materials', 'contractor'),
  ('contractor_rep', 'issues', 'pursuer'), ('contractor_rep', 'landacq', 'contractor'), ('contractor_rep', 'execution', 'contractor'), ('contractor_rep', 'materials', 'contractor')
on conflict (position_key, module) do nothing;
-- «سایر» gives no module role: the person's position must be set first
delete from public.um_position_module_roles where position_key = 'other';

-- ---------------------------------------------------------------- team rows carry their side (a person may hold
-- positions on several projects; on one project, one position — reported, not yet enforced)
alter table public.master_project_team add column if not exists side text references public.um_sides (key);
update public.master_project_team t set side = p.side
  from public.um_positions p where t.side is null and p.key = t.position_key and p.side is not null;

-- ---------------------------------------------------------------- origin of each module role: from the team or by hand
do $$
declare t text;
begin
  foreach t in array array['im_project_members', 'rm_project_members', 'la_roles', 'ex_project_roles', 'mtl_project_roles'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I add column if not exists source text not null default ''manual''', t);
      if not exists (select 1 from pg_constraint where conname = t || '_source_chk') then
        execute format('alter table public.%I add constraint %I check (source in (''team'', ''manual''))', t, t || '_source_chk');
      end if;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- audit trail of role and access changes
create table if not exists public.um_audit (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor uuid references auth.users (id) on delete set null,
  target_user uuid references auth.users (id) on delete set null,
  target_person text,
  project_id uuid,
  action text not null,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists um_audit_target_idx on public.um_audit (target_user, at desc);

-- ---------------------------------------------------------------- RLS: catalogs readable by everyone signed in,
-- edited by admins; the audit trail is for admins only
alter table public.um_sides enable row level security;
alter table public.um_positions enable row level security;
alter table public.um_position_module_roles enable row level security;
alter table public.um_audit enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'um_sides' and policyname = 'um_sides_read') then
    create policy um_sides_read on public.um_sides for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'um_positions' and policyname = 'um_positions_read') then
    create policy um_positions_read on public.um_positions for select to authenticated using (true);
    create policy um_positions_admin on public.um_positions for all to authenticated using (public.is_admin_user()) with check (public.is_admin_user());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'um_position_module_roles' and policyname = 'um_pmr_read') then
    create policy um_pmr_read on public.um_position_module_roles for select to authenticated using (true);
    create policy um_pmr_admin on public.um_position_module_roles for all to authenticated using (public.is_admin_user()) with check (public.is_admin_user());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'um_audit' and policyname = 'um_audit_admin_read') then
    create policy um_audit_admin_read on public.um_audit for select to authenticated using (public.is_admin_user());
  end if;
end $$;

-- ---------------------------------------------------------------- one list of people: accounts, and people without
-- an account (project team rows and supervision staff) who will get one later
create or replace view public.um_people with (security_invoker = true) as
  select 'user:' || p.id::text as person_key, p.id as user_id, p.full_name, p.email, p.phone, null::text as national_id,
         p.organization, p.account_status, true as has_account
    from public.profiles p where p.deleted_at is null
  union all
  select 'team:' || t.id::text, null, t.person_name, t.email, t.phone, t.national_id, null, null, false
    from public.master_project_team t where t.user_id is null and coalesce(trim(t.person_name), '') <> ''
  union all
  select 'sv:' || s.id::text, null, s.full_name, null, s.mobile, s.national_id, null, null, false
    from public.sv_people s where s.user_id is null and s.team_member_id is null;

-- ---------------------------------------------------------------- consistency report (admins): what the move to a
-- single source would have to settle, before anything is moved
create or replace function public.um_consistency_report()
returns table (kind text, severity text, title text, user_id uuid, project_id uuid, detail text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin_user() then raise exception 'admin_only'; end if;
  return query
  with im_master as (
    select ip.id as src, coalesce(m.master_project_id, ip.master_ref_id) as master
      from im_projects ip left join rasta_project_mappings m on m.source_module = 'issues' and m.source_project_id = ip.id and m.status = 'confirmed'
  ), rm_master as (
    select rp.id as src, coalesce(m.master_project_id, rp.master_ref_id) as master
      from rm_projects rp left join rasta_project_mappings m on m.source_module = 'risk' and m.source_project_id = rp.id and m.status = 'confirmed'
  ), module_roles as (
    select 'issues'::text as module, im.master, x.user_id, x.role from im_project_members x join im_master im on im.src = x.project_id
    union all select 'risk', rm.master, x.user_id, x.role from rm_project_members x join rm_master rm on rm.src = x.project_id
    union all select 'landacq', x.master_project_id, x.user_id, x.role from la_roles x
    union all select 'execution', x.project_id, x.user_id, x.role from ex_project_roles x where x.active
    union all select 'materials', x.project_id, x.user_id, x.role from mtl_project_roles x where x.active
  ), team as (
    select t.project_id, t.user_id, t.position_key from master_project_team t where t.user_id is not null
  )
  -- 1. a team position that is not in the catalog
  select 'unknown_position'::text, 'warn'::text, 'سمت ناشناخته در تیم پروژه'::text, t.user_id, t.project_id, coalesce(t.position_key, '(خالی)')
    from master_project_team t where t.position_key is null or not exists (select 1 from um_positions p where p.key = t.position_key)
  union all
  -- 2. the same account twice on one project
  select 'duplicate_position', 'warn', 'یک فرد با بیش از یک سمت در یک پروژه', t.user_id, t.project_id, string_agg(coalesce(t.position_key, '?'), '، ')
    from team t group by t.user_id, t.project_id having count(*) > 1
  union all
  -- 3. a module role with no team position on that project
  select 'role_without_position', 'info', 'نقش ماژول بدون سمت در تیم پروژه', r.user_id, r.master, r.module || ': ' || r.role
    from module_roles r where r.master is not null and not exists (select 1 from team t where t.user_id = r.user_id and t.project_id = r.master)
  union all
  -- 4. a module role different from what the person's position gives
  select 'role_differs', 'info', 'نقش ماژول با سمت تیم نمی‌خواند', r.user_id, r.master, r.module || ': ' || r.role || ' ← سمت می‌دهد ' || pm.module_role
    from module_roles r join team t on t.user_id = r.user_id and t.project_id = r.master
    join um_position_module_roles pm on pm.position_key = t.position_key and pm.module = r.module
    where pm.module_role <> r.role
  union all
  -- 5. a project-role assignment with no team position
  select 'project_role_without_position', 'info', 'نقش پروژه‌ای بدون سمت در تیم', a.user_id, a.project_id, pr.name
    from rasta_project_role_assignments a join rasta_project_roles pr on pr.id = a.project_role_id
    where not exists (select 1 from team t where t.user_id = a.user_id and t.project_id = a.project_id)
  union all
  -- 6. supervision staff with no account and no team row (will be people without an account)
  select 'person_without_account', 'info', 'فرد بدون حساب کاربری', null::uuid, s.master_project_id, s.full_name
    from sv_people s where s.user_id is null and s.active
  union all
  -- 7. PSSR signers named by an email that is no account
  select 'signer_email_unknown', 'warn', 'امضاکنندهٔ PSSR با ایمیلی که حساب ندارد', null::uuid, s.master_project_id, coalesce(s.person_label, '') || ' <' || s.signer_email || '>'
    from pssr_signers s where coalesce(trim(s.signer_email), '') <> '' and not exists (select 1 from profiles p where lower(p.email) = lower(trim(s.signer_email)))
  union all
  -- 7b. PSSR signers named only by a label (no email, so no account to sign with)
  select 'signer_no_account', 'warn', 'امضاکنندهٔ PSSR بدون ایمیل و حساب', null::uuid, s.master_project_id, coalesce(s.person_label, s.role_label, '')
    from pssr_signers s where coalesce(trim(s.signer_email), '') = ''
  union all
  -- 8b. position not set yet, but module roles are held
  select 'unset_position_with_roles', 'warn', 'سمت تعیین نشده ولی نقش ماژول دارد', r.user_id, r.master, r.module || ': ' || r.role
    from module_roles r join team t on t.user_id = r.user_id and t.project_id = r.master where coalesce(t.position_key, 'other') = 'other'
  union all
  -- 8. team rows on an account with no side
  select 'no_side', 'info', 'سمت بدون جایگاه (پیمانکار/مشاور/کارفرما)', t.user_id, t.project_id, coalesce(t.position_key, '')
    from master_project_team t where t.user_id is not null and t.side is null
  union all
  -- 9. the legacy members table
  select 'legacy_rows', 'info', 'ردیف در جدول قدیمی project_members', x.user_id, x.project_id, x.role from project_members x;
end $$;
revoke all on function public.um_consistency_report() from public, anon;
grant execute on function public.um_consistency_report() to authenticated;
