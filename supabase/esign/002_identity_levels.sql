-- Trust center 002: three levels of identity assurance, the device key (passkey) and their enforcement on signing.
--
--   Level 1 — basic:       an active account and a proven way to reach the person (phone by SMS, or Bale)
--   Level 2 — signing:     level 1 + national id and birth date on file + two-step verification + the signing
--                          commitment accepted (esg_enrollment) + a saved signature sample
--   Level 3 — financial:   level 2 + a device key (fingerprint / Face ID on the person's own phone or computer,
--                          WebAuthn) activated in person + identity checked in person by the administrative affairs of
--                          the project or the executive (valid one year)
--
-- The level is never typed in: esg_level() computes it from these records. The level a person needs comes from his
-- position (um_positions.sign_level: the highest over his project positions), or from an override the admin sets.
-- Signing is enforced from day one: minutes and technical documents need level 2, financial documents level 3, and a
-- financial signature needs the device key as its second step (an SMS or authenticator code is not accepted there).
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/esign_002_rollback.sql

-- ── positions: the level each one needs; three positions of the employer that sign financial documents or verify people
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'um_positions' and column_name = 'sign_level') then
    alter table um_positions add column sign_level int not null default 1 check (sign_level between 1 and 3);
    update um_positions set sign_level = 3 where key in ('executive', 'project_manager', 'senior_supervisor', 'contractor_pm');
    update um_positions set sign_level = 2 where key in ('employer_rep', 'project_control', 'supervision_head', 'site_supervisor', 'contractor_rep');
  end if;
end $$;
insert into um_positions (key, title, side, tier, description, sort, is_system, sign_level) values
  ('contract_affairs', 'مسئول امور پیمان', 'employer', 'senior', 'قراردادها، صورت‌وضعیت‌ها و اسناد پیمان؛ امضای اسناد مالی', 25, true, 3),
  ('finance_officer',  'مسئول امور مالی',  'employer', 'senior', 'پرداخت‌ها و اسناد مالی طرح', 26, true, 3),
  ('admin_affairs',    'امور اداری طرح',   'employer', 'senior', 'امور اداری و پرسنلی؛ تأیید حضوری هویت برای سطح ۳', 27, true, 2)
on conflict (key) do nothing;

-- ── the admin's override of the level a person needs (higher or lower than his position says)
create table if not exists esg_level_override (
  user_id uuid primary key,
  required_level int not null check (required_level between 1 and 3),
  reason text not null,
  set_by uuid, set_at timestamptz not null default now()
);

-- ── identity checked in person (national card against the person), valid one year
create table if not exists esg_id_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  method text not null default 'in_person' check (method in ('in_person', 'kyc_video')),
  document text not null default 'national_card',
  note text,
  verified_by uuid not null,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz, revoked_by uuid, revoke_reason text
);
create index if not exists esg_id_reviews_user on esg_id_reviews (user_id, verified_at desc);

-- ── device keys (WebAuthn): registered by the person, activated in person by the officer; at most two active
create table if not exists esg_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  credential_id text not null unique,
  public_key text not null,
  sign_count bigint not null default 0,
  transports text[] not null default '{}',
  label text not null default '',
  user_agent text,
  status text not null default 'pending' check (status in ('pending', 'active', 'revoked')),
  registered_at timestamptz not null default now(),
  activated_by uuid, activated_at timestamptz,
  last_used_at timestamptz,
  revoked_by uuid, revoked_at timestamptz, revoke_reason text
);
create index if not exists esg_devices_user on esg_devices (user_id, status);

create table if not exists esg_passkey_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null check (kind in ('register', 'sign')),
  challenge text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists esg_passkey_challenges_user on esg_passkey_challenges (user_id, kind, created_at desc);

-- financial authority can be limited to one project (null = every project)
alter table esg_authority add column if not exists project_id uuid;
drop index if exists esg_authority_live;
create unique index if not exists esg_authority_live2 on esg_authority (user_id, doc_class, coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid)) where revoked_at is null;

-- the device key is a second step of its own
alter table sec_verified drop constraint if exists sec_verified_method_check;
alter table sec_verified add constraint sec_verified_method_check check (method in ('totp', 'sms', 'passkey'));

alter table esg_level_override enable row level security;
alter table esg_id_reviews enable row level security;
alter table esg_devices enable row level security;
alter table esg_passkey_challenges enable row level security; -- no policies: only the esign function (service role)
drop policy if exists esg_level_override_read on esg_level_override;
create policy esg_level_override_read on esg_level_override for select to authenticated using (user_id = auth.uid() or is_admin_user());
drop policy if exists esg_id_reviews_read on esg_id_reviews;
create policy esg_id_reviews_read on esg_id_reviews for select to authenticated using (user_id = auth.uid() or is_admin_user());
drop policy if exists esg_devices_read on esg_devices;
create policy esg_devices_read on esg_devices for select to authenticated using (user_id = auth.uid() or is_admin_user());
revoke insert, update, delete, truncate on esg_level_override, esg_id_reviews, esg_devices, esg_passkey_challenges from anon, authenticated;
-- writes only through the functions below (and the esign function for device registration)
do $$
declare t text;
begin
  foreach t in array array['esg_level_override', 'esg_id_reviews'] loop
    execute format('drop trigger if exists trg_%1$s_rpc on %1$s', t);
    execute format('create trigger trg_%1$s_rpc before insert or update or delete on %1$s for each row execute function esg_rpc_only()', t);
  end loop;
end $$;

-- who verifies identity in person: the system admin, the executive, the administrative affairs of a project
create or replace function esg_is_id_officer(p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and (
    coalesce((select is_admin from profiles where id = p_user), false)
    or (p_user = auth.uid() and coalesce(ofc_mn_is_boss(), false))
    or exists (select 1 from master_project_team t where t.user_id = p_user and t.position_key in ('executive', 'admin_affairs')))
$$;
grant execute on function esg_is_id_officer(uuid) to authenticated;

-- the level a person needs: the override, else the highest of his positions (financial authority means 3)
create or replace function esg_required_level(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select required_level from esg_level_override where user_id = p_user),
    greatest(1,
      coalesce((select max(p.sign_level) from master_project_team t join um_positions p on p.key = t.position_key where t.user_id = p_user), 1),
      case when exists (select 1 from esg_authority a where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null) then 3 else 1 end))
$$;
grant execute on function esg_required_level(uuid) to authenticated;

-- every step of every level for one person: what is done, what is missing (the profile page and the admin board)
create or replace function esg_level_detail(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s sec_settings; p profiles; idn sec_identity; e esg_enrollment; r esg_id_reviews;
        linked boolean; contact boolean; ident boolean; totp boolean; otp boolean; two boolean; commit_ok boolean; sample boolean;
        dev_active int; dev_pending int; review boolean; l1 boolean; l2 boolean; l3 boolean; lvl int; req int;
begin
  select * into s from sec_settings where id = 1;
  select * into p from profiles where id = p_user;
  if p.id is null then return null; end if;
  select * into idn from sec_identity where user_id = p_user;
  select * into e from esg_enrollment where user_id = p_user;
  select * into r from esg_id_reviews where user_id = p_user and revoked_at is null order by verified_at desc limit 1;
  linked := to_regclass('public.ms_bale_links') is not null and exists (select 1 from ms_bale_links l where l.user_id = p_user);
  contact := p.phone_verified_at is not null or (p.bale_verified_at is not null and linked);
  ident := sec_national_id_ok(idn.national_id) and idn.birth_date is not null;
  totp := exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified' and f.factor_type = 'totp');
  otp := (s.sms_enabled and coalesce((s.sms_uses ->> 'sign_otp')::boolean, false) and 'sms' = any (s.sign_methods) and p.phone_verified_at is not null);
  two := totp or otp;
  commit_ok := e.user_id is not null and e.status = 'active';
  sample := exists (select 1 from user_signatures u where u.user_id = p_user);
  select count(*) filter (where status = 'active'), count(*) filter (where status = 'pending') into dev_active, dev_pending from esg_devices where user_id = p_user;
  review := r.id is not null and r.expires_at > now();
  l1 := coalesce(p.account_status, 'active') = 'active' and contact;
  l2 := l1 and ident and two and commit_ok and sample;
  l3 := l2 and dev_active > 0 and review;
  lvl := case when l3 then 3 when l2 then 2 when l1 then 1 else 0 end;
  req := esg_required_level(p_user);
  return jsonb_build_object(
    'user_id', p_user, 'name', coalesce(nullif(p.full_name, ''), p.email), 'level', lvl, 'required', req, 'ok', lvl >= req,
    'suspended', coalesce(e.status in ('suspended', 'revoked'), false),
    'steps', jsonb_build_array(
      jsonb_build_object('key', 'contact', 'level', 1, 'done', contact),
      jsonb_build_object('key', 'identity', 'level', 2, 'done', ident),
      jsonb_build_object('key', 'two_step', 'level', 2, 'done', two, 'totp', totp, 'otp', otp),
      jsonb_build_object('key', 'commitment', 'level', 2, 'done', commit_ok),
      jsonb_build_object('key', 'signature', 'level', 2, 'done', sample),
      jsonb_build_object('key', 'device', 'level', 3, 'done', dev_active > 0, 'active', dev_active, 'pending', dev_pending),
      jsonb_build_object('key', 'in_person', 'level', 3, 'done', review, 'at', r.verified_at, 'expires_at', r.expires_at,
                         'by', (select coalesce(nullif(full_name, ''), email) from profiles where id = r.verified_by))),
    'positions', coalesce((select jsonb_agg(distinct jsonb_build_object('title', up.title, 'level', up.sign_level))
                             from master_project_team t join um_positions up on up.key = t.position_key where t.user_id = p_user), '[]'::jsonb),
    'override', (select jsonb_build_object('level', o.required_level, 'reason', o.reason) from esg_level_override o where o.user_id = p_user),
    'financial', coalesce((select jsonb_agg(jsonb_build_object('project', coalesce(mp.official_name, 'همهٔ پروژه‌ها'), 'project_id', a.project_id))
                             from esg_authority a left join master_projects mp on mp.id = a.project_id
                            where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'label', d.label, 'status', d.status, 'registered_at', d.registered_at,
                                                             'activated_at', d.activated_at, 'last_used_at', d.last_used_at) order by d.registered_at desc)
                           from esg_devices d where d.user_id = p_user and d.status <> 'revoked'), '[]'::jsonb));
end $$;
revoke all on function esg_level_detail(uuid) from public, anon, authenticated;

create or replace function esg_level(p_user uuid) returns int language sql stable security definer set search_path = public as $$
  select coalesce((esg_level_detail(p_user) ->> 'level')::int, 0)
$$;
revoke all on function esg_level(uuid) from public, anon, authenticated;

-- mine, with whether I verify others
create or replace function esg_my_level() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return null; end if;
  return esg_level_detail(auth.uid()) || jsonb_build_object('officer', esg_is_id_officer());
end $$;
revoke all on function esg_my_level() from public, anon;
grant execute on function esg_my_level() to authenticated;

-- the board of the admin and the officers: everyone active, level against need
create or replace function esg_level_board() returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not esg_is_id_officer() then raise exception 'فهرست سطح‌ها فقط برای مدیر سامانه، مجری طرح و امور اداری طرح است' using errcode = '42501'; end if;
  return query select esg_level_detail(p.id) || jsonb_build_object('email', p.email, 'position', coalesce(p.position_title, ''))
                 from profiles p where coalesce(p.account_status, 'active') = 'active' order by p.full_name;
end $$;
revoke all on function esg_level_board() from public, anon;
grant execute on function esg_level_board() to authenticated;

-- in person: the officer has seen the national card and the person; this also activates his pending device keys
create or replace function esg_verify_identity(p_user uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare idn sec_identity; n int;
begin
  if not esg_is_id_officer() then raise exception 'تأیید حضوری هویت با امور اداری طرح یا مجری طرح است' using errcode = '42501'; end if;
  if p_user = auth.uid() and not is_admin_user() then raise exception 'هویت خودتان را نمی‌توانید تأیید کنید'; end if;
  select * into idn from sec_identity where user_id = p_user;
  if not (sec_national_id_ok(idn.national_id) and idn.birth_date is not null) then raise exception 'کد ملی و تاریخ تولد این فرد هنوز ثبت نشده است'; end if;
  perform set_config('esg.rpc', 'on', true);
  update esg_id_reviews set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'تمدید' where user_id = p_user and revoked_at is null;
  insert into esg_id_reviews (user_id, note, verified_by, expires_at) values (p_user, nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), now() + interval '1 year');
  perform set_config('esg.rpc', 'off', true);
  -- pending device keys registered in front of the officer become active (at most two active)
  update esg_devices d set status = 'active', activated_by = auth.uid(), activated_at = now()
   where d.user_id = p_user and d.status = 'pending'
     and d.id in (select id from esg_devices where user_id = p_user and status = 'pending' order by registered_at desc
                  limit greatest(0, 2 - (select count(*) from esg_devices where user_id = p_user and status = 'active'))::int);
  get diagnostics n = row_count;
  perform esg_log(null, null, 'identity_verified', jsonb_build_object('user', p_user, 'devices_activated', n));
  return jsonb_build_object('devices_activated', n, 'level', esg_level(p_user));
end $$;
revoke all on function esg_verify_identity(uuid, text) from public, anon;
grant execute on function esg_verify_identity(uuid, text) to authenticated;

-- a device key: its owner or an officer takes it out (lost or replaced phone)
create or replace function esg_revoke_device(p_device uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare d esg_devices;
begin
  select * into d from esg_devices where id = p_device;
  if d.id is null then raise exception 'دستگاه پیدا نشد'; end if;
  if d.user_id <> auth.uid() and not esg_is_id_officer() then raise exception 'این دستگاه متعلق به شما نیست' using errcode = '42501'; end if;
  update esg_devices set status = 'revoked', revoked_at = now(), revoked_by = auth.uid(), revoke_reason = nullif(btrim(coalesce(p_reason, '')), '') where id = d.id and status <> 'revoked';
  perform esg_log(null, null, 'device_revoked', jsonb_build_object('user', d.user_id, 'device', d.id, 'reason', p_reason));
end $$;
revoke all on function esg_revoke_device(uuid, text) from public, anon;
grant execute on function esg_revoke_device(uuid, text) to authenticated;

-- the admin sets (or clears, p_level null) the level a person needs
create or replace function esg_set_required_level(p_user uuid, p_level int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin_user() then raise exception 'فقط مدیر سامانه' using errcode = '42501'; end if;
  perform set_config('esg.rpc', 'on', true);
  if p_level is null then delete from esg_level_override where user_id = p_user;
  else
    if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'دلیل را بنویسید'; end if;
    insert into esg_level_override (user_id, required_level, reason, set_by) values (p_user, p_level, btrim(p_reason), auth.uid())
    on conflict (user_id) do update set required_level = excluded.required_level, reason = excluded.reason, set_by = excluded.set_by, set_at = now();
  end if;
  perform set_config('esg.rpc', 'off', true);
  perform esg_log(null, null, 'level_required_set', jsonb_build_object('user', p_user, 'level', p_level, 'reason', p_reason));
end $$;
revoke all on function esg_set_required_level(uuid, int, text) from public, anon;
grant execute on function esg_set_required_level(uuid, int, text) to authenticated;

-- financial authority for one project (or every project): the admin or the executive grants and takes it back
create or replace function esg_set_financial(p_user uuid, p_project uuid, p_grant boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin_user() or coalesce(ofc_mn_is_boss(), false)) then raise exception 'اعطای اختیار مالی با مدیر سامانه یا مجری طرح است' using errcode = '42501'; end if;
  perform set_config('esg.rpc', 'on', true);
  if p_grant then
    insert into esg_authority (user_id, doc_class, project_id, note, granted_by)
    select p_user, 'financial', p_project, nullif(btrim(coalesce(p_note, '')), ''), auth.uid()
     where not exists (select 1 from esg_authority a where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null and a.project_id is not distinct from p_project);
  else
    update esg_authority set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = nullif(btrim(coalesce(p_note, '')), '')
     where user_id = p_user and doc_class = 'financial' and revoked_at is null and project_id is not distinct from p_project;
  end if;
  perform set_config('esg.rpc', 'off', true);
  perform esg_log(null, null, case when p_grant then 'authority_granted' else 'authority_revoked' end,
                  jsonb_build_object('user', p_user, 'class', 'financial', 'project', p_project));
end $$;
revoke all on function esg_set_financial(uuid, uuid, boolean, text) from public, anon;
grant execute on function esg_set_financial(uuid, uuid, boolean, text) to authenticated;

-- ── enforcement: may this person sign documents of this class now? (null = yes, else the reason)
create or replace function esg_may_sign(p_user uuid, p_class text) returns text
language plpgsql stable security definer set search_path = public as $$
declare e esg_enrollment; need int; lvl int; up jsonb;
begin
  select * into e from esg_enrollment where user_id = p_user;
  if e.status in ('suspended', 'revoked') then return 'امضای الکترونیکی شما ' || case e.status when 'suspended' then 'تعلیق' else 'ابطال' end || ' شده است'; end if;
  need := case when p_class = 'financial' then 3 else 2 end;
  lvl := esg_level(p_user);
  if lvl < need then
    return format('برای امضای این سند احراز هویت سطح %s لازم است و سطح فعلی شما %s است؛ از «حساب من ← احراز هویت من» مراحل باقی‌مانده را کامل کنید',
                  translate(need::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹'), translate(lvl::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹'));
  end if;
  if p_class = 'financial' then
    if not exists (select 1 from esg_authority a where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null) then
      return 'اختیار امضای اسناد مالی به شما داده نشده است';
    end if;
    -- the second step of a financial signature is the device key, nothing else
    if p_user = auth.uid() then
      up := esg_step_up();
      if up is not null and up ->> 'method' <> 'passkey' then return 'passkey_required'; end if;
    end if;
  end if;
  return null;
end $$;
grant execute on function esg_may_sign(uuid, text) to authenticated;

-- ── a financial signature made outside the trust center's documents (the approval of a payment statement): the same
-- rules — level 3, financial authority for this project (or every project) and a fresh device-key check in this session
create or replace function esg_require_financial(p_project uuid) returns void
language plpgsql stable security definer set search_path = public as $$
declare lvl int; up jsonb; e esg_enrollment;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into e from esg_enrollment where user_id = auth.uid();
  if e.status in ('suspended', 'revoked') then raise exception 'امضای الکترونیکی شما تعلیق یا ابطال شده است'; end if;
  lvl := esg_level(auth.uid());
  if lvl < 3 then
    raise exception 'برای امضای اسناد مالی احراز هویت سطح ۳ لازم است و سطح فعلی شما % است؛ از «پروفایل من ← احراز هویت من» مراحل باقی‌مانده را کامل کنید',
      translate(lvl::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹');
  end if;
  if not exists (select 1 from esg_authority a where a.user_id = auth.uid() and a.doc_class = 'financial' and a.revoked_at is null
                   and (a.project_id is null or a.project_id = p_project)) then
    raise exception 'اختیار امضای اسناد مالی این پروژه به شما داده نشده است';
  end if;
  up := esg_step_up();
  if up is null or up ->> 'method' <> 'passkey' then raise exception 'passkey_required'; end if;
end $$;
revoke all on function esg_require_financial(uuid) from public, anon, authenticated;
