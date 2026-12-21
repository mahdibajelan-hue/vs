-- «مرکز اعتبار اسناد و امضای الکترونیکی» — phase 1.
-- Every document that is signed gets a record (esg_documents) with a public verification code, and each version that
-- goes round for signature a frozen copy of its content (esg_versions.content) with its SHA-256. A signature
-- (esg_signatures) is bound to one version and its hash; it needs the signer's explicit consent to that hash, a fresh
-- second step (OTP, checked here on the server, not only in the browser) and the signer's turn and authority.
-- Every act (open, view, consent, sign, reject, lock, supersede, revoke, verify, authority changes) is one row of
-- esg_events, chained by SHA-256 (each row's hash covers the previous one), so a change, a deletion or an insertion in
-- the middle breaks the chain (esg_chain_check). Signatures, versions and events cannot be updated or deleted through the
-- database API by anyone, the system admin included; only the database owner could, and that is what the daily
-- anchors (esg_anchors, sent out of the system) and the server's backups are for.
-- The first user of this: the office's minutes (ofc_minutes) — opened at «ارسال برای رئیس جلسه», the chair signs first,
-- then the participants, locked at «نهایی و ابلاغ». Finalised minutes from before are kept as «legacy» records.
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/esign_001_rollback.sql

-- ── hashing (pgcrypto lives in «extensions» on Supabase, in «public» elsewhere)
create or replace function esg_sha256(p text) returns text language sql immutable
set search_path = public, extensions as $$ select encode(digest(convert_to(coalesce(p, ''), 'UTF8'), 'sha256'), 'hex') $$;

-- the request's context: address, browser, session
create or replace function esg_ctx() returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'ip', left(btrim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for',
                                   nullif(current_setting('request.headers', true), '')::json ->> 'x-real-ip', ''), ',', 1)), 64),
    'ua', left(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', ''), 300),
    'sid', coalesce(auth.jwt() ->> 'session_id', ''))
$$;

-- ── settings
create table if not exists esg_settings (
  id int primary key default 1 check (id = 1),
  -- the electronic signature must be activated by the person (identity + commitment) before they sign
  require_enrollment boolean not null default false,
  -- financial documents: an explicit grant of authority is always needed, and the second step is always asked
  consent_minutes int not null default 30 check (consent_minutes between 1 and 240),
  commitment_text text not null default 'اینجانب تأیید می‌کنم که حساب کاربری، رمز عبور و عوامل احراز هویت دومرحله‌ای خود (Google Authenticator، پیامک، بله) را شخصاً و محرمانه نگه می‌دارم و در اختیار دیگری قرار نمی‌دهم؛ هر تأییدی که با این عوامل در سامانهٔ فرین ثبت شود، اقدام من محسوب می‌شود و در صورت گمان به افشای آن‌ها، بی‌درنگ مدیر سامانه را آگاه می‌کنم.',
  commitment_version int not null default 1,
  seal_public_key text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into esg_settings (id) values (1) on conflict do nothing;

-- ── documents and versions
create table if not exists esg_documents (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  doc_type text not null,
  doc_class text not null default 'managerial' check (doc_class in ('technical', 'financial', 'managerial', 'organizational')),
  source_table text not null,
  source_id uuid not null,
  source_code text,
  title text not null,
  confidential boolean not null default true,
  status text not null default 'signing' check (status in ('signing', 'signed', 'rejected', 'superseded', 'revoked', 'legacy')),
  current_version int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  revoked_at timestamptz, revoked_by uuid, revoke_reason text,
  unique (source_table, source_id)
);
create index if not exists esg_documents_status on esg_documents (status, created_at desc);

create table if not exists esg_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references esg_documents(id),
  version int not null,
  source_version int,
  content jsonb not null,
  content_sha256 text not null,
  pdf_path text,
  pdf_sha256 text,
  pdf_registered_at timestamptz,
  status text not null default 'signing' check (status in ('signing', 'signed', 'rejected', 'superseded', 'revoked', 'legacy')),
  opened_at timestamptz not null default now(),
  opened_by uuid,
  closed_at timestamptz,
  close_note text,
  unique (document_id, version)
);

create table if not exists esg_signers (
  version_id uuid not null references esg_versions(id),
  user_id uuid not null,
  seq int not null default 1,
  role_title text not null default '',
  required boolean not null default true,
  state text not null default 'pending' check (state in ('pending', 'signed', 'rejected', 'skipped')),
  primary key (version_id, user_id)
);

create table if not exists esg_signatures (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references esg_documents(id),
  version_id uuid not null references esg_versions(id),
  user_id uuid not null,
  signer_name text not null default '',
  signer_role text not null default '',
  signer_position text not null default '',
  decision text not null check (decision in ('approve', 'reject')),
  note text,
  content_sha256 text not null,
  consent_at timestamptz,
  auth_method text not null default 'session',
  auth_at timestamptz,
  signed_at timestamptz not null default now(),
  ip text, user_agent text, session_id text,
  legacy boolean not null default false,
  seal text not null
);
create index if not exists esg_signatures_v on esg_signatures (version_id, signed_at);
create index if not exists esg_signatures_u on esg_signatures (user_id, signed_at desc);

-- ── the audit trail, chained
create sequence if not exists esg_events_seq;
create table if not exists esg_events (
  -- numbered inside the chain's lock (esg_events_chain), so the order of the numbers is the order of the chain
  id bigint primary key,
  at timestamptz not null default clock_timestamp(),
  document_id uuid,
  version_id uuid,
  user_id uuid,
  actor_name text,
  actor_role text,
  kind text not null,
  detail jsonb not null default '{}'::jsonb,
  ip text, user_agent text, session_id text,
  prev_hash text not null,
  hash text not null
);
create index if not exists esg_events_doc on esg_events (document_id, id);
create index if not exists esg_events_at on esg_events (at desc);

-- the canonical text an event's hash covers
create or replace function esg_event_text(e esg_events) returns text language sql immutable as $$
  select concat_ws('|', e.prev_hash, e.id::text, to_char(e.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                   coalesce(e.document_id::text, ''), coalesce(e.version_id::text, ''), coalesce(e.user_id::text, ''),
                   e.kind, e.detail::text, coalesce(e.ip, ''), coalesce(e.session_id, ''))
$$;

create or replace function esg_events_chain() returns trigger language plpgsql set search_path = public as $$
begin
  -- one writer at a time, so the chain has no forks
  perform pg_advisory_xact_lock(hashtext('esg_events_chain'));
  new.id := nextval('esg_events_seq');
  select hash into new.prev_hash from esg_events order by id desc limit 1;
  new.prev_hash := coalesce(new.prev_hash, repeat('0', 64));
  new.at := clock_timestamp();
  new.hash := esg_sha256(esg_event_text(new));
  return new;
end $$;
drop trigger if exists trg_esg_events_chain on esg_events;
create trigger trg_esg_events_chain before insert on esg_events for each row execute function esg_events_chain();

-- the daily anchor: the chain's head, to be kept outside the system (sent to the executive, printed, archived)
create table if not exists esg_anchors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  last_event_id bigint not null,
  head_hash text not null,
  events int not null,
  sent_to text
);

-- ── who may sign: activation (identity, commitment) and authority by class
create table if not exists esg_enrollment (
  user_id uuid primary key,
  status text not null default 'active' check (status in ('active', 'suspended', 'revoked')),
  commitment_version int not null,
  committed_at timestamptz not null default now(),
  identity_checked boolean not null default false,
  activated_at timestamptz not null default now(),
  suspended_at timestamptz, revoked_at timestamptz,
  reason text,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists esg_authority (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  doc_class text not null check (doc_class in ('technical', 'financial', 'managerial', 'organizational')),
  note text,
  granted_by uuid, granted_at timestamptz not null default now(),
  revoked_by uuid, revoked_at timestamptz, revoke_reason text
);
create unique index if not exists esg_authority_live on esg_authority (user_id, doc_class) where revoked_at is null;

-- ── nothing is updated or deleted behind the trust center's back
create or replace function esg_block_change() returns trigger language plpgsql as $$
begin
  raise exception 'سوابق مرکز اعتبار اسناد قابل تغییر یا حذف نیست (%)', tg_table_name using errcode = '42501';
end $$;
do $$ declare t text; begin
  foreach t in array array['esg_events', 'esg_signatures', 'esg_anchors'] loop
    execute format('drop trigger if exists trg_%1$s_lock on %1$s', t);
    execute format('create trigger trg_%1$s_lock before update or delete on %1$s for each row execute function esg_block_change()', t);
    execute format('drop trigger if exists trg_%1$s_trunc on %1$s', t);
    execute format('create trigger trg_%1$s_trunc before truncate on %1$s for each statement execute function esg_block_change()', t);
  end loop;
end $$;
-- versions: the content and its hash never change; the PDF's hash is set once; status only through the trust center
create or replace function esg_versions_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' or tg_op = 'TRUNCATE' then raise exception 'نسخه‌های اسناد حذف نمی‌شوند' using errcode = '42501'; end if;
  if new.content is distinct from old.content or new.content_sha256 is distinct from old.content_sha256
     or new.document_id is distinct from old.document_id or new.version is distinct from old.version then
    raise exception 'محتوای نسخهٔ ثبت‌شده و هش آن تغییرناپذیر است' using errcode = '42501';
  end if;
  if old.pdf_sha256 is not null and (new.pdf_sha256 is distinct from old.pdf_sha256 or new.pdf_path is distinct from old.pdf_path) then
    raise exception 'فایل نهایی این نسخه پیش‌تر ثبت شده و تغییر نمی‌کند' using errcode = '42501';
  end if;
  if coalesce(current_setting('esg.rpc', true), '') <> 'on' then raise exception 'وضعیت نسخه فقط از مسیر مرکز اعتبار اسناد تغییر می‌کند' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists trg_esg_versions_guard on esg_versions;
create trigger trg_esg_versions_guard before update or delete on esg_versions for each row execute function esg_versions_guard();
drop trigger if exists trg_esg_versions_trunc on esg_versions;
create trigger trg_esg_versions_trunc before truncate on esg_versions for each statement execute function esg_block_change();
create or replace function esg_rpc_only() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('esg.rpc', true), '') <> 'on' then raise exception 'این داده فقط از مسیر مرکز اعتبار اسناد تغییر می‌کند (%)', tg_table_name using errcode = '42501'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['esg_documents', 'esg_signers', 'esg_enrollment', 'esg_authority'] loop
    execute format('drop trigger if exists trg_%1$s_rpc on %1$s', t);
    execute format('create trigger trg_%1$s_rpc before insert or update or delete on %1$s for each row execute function esg_rpc_only()', t);
  end loop;
end $$;

-- reading: the admin sees all; the rest only through the functions below
alter table esg_settings enable row level security;
alter table esg_documents enable row level security;
alter table esg_versions enable row level security;
alter table esg_signers enable row level security;
alter table esg_signatures enable row level security;
alter table esg_events enable row level security;
alter table esg_anchors enable row level security;
alter table esg_enrollment enable row level security;
alter table esg_authority enable row level security;
do $$ declare t text; begin
  foreach t in array array['esg_settings', 'esg_documents', 'esg_versions', 'esg_signers', 'esg_signatures', 'esg_events', 'esg_anchors', 'esg_enrollment', 'esg_authority'] loop
    execute format('drop policy if exists %1$s_admin_read on %1$s', t);
    execute format('create policy %1$s_admin_read on %1$s for select to authenticated using (is_admin_user())', t);
  end loop;
end $$;
drop policy if exists esg_settings_admin_write on esg_settings;
create policy esg_settings_admin_write on esg_settings for update to authenticated using (is_admin_user()) with check (is_admin_user());
drop policy if exists esg_enrollment_own on esg_enrollment;
create policy esg_enrollment_own on esg_enrollment for select to authenticated using (user_id = auth.uid());
drop policy if exists esg_authority_own on esg_authority;
create policy esg_authority_own on esg_authority for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete, truncate on esg_documents, esg_versions, esg_signers, esg_signatures, esg_events, esg_anchors, esg_enrollment, esg_authority from anon, authenticated;

-- ── helpers
create or replace function esg_log(p_doc uuid, p_version uuid, p_kind text, p_detail jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare c jsonb := esg_ctx(); v_id bigint; v_name text; v_role text;
begin
  select coalesce(nullif(full_name, ''), email), position_title into v_name, v_role from profiles where id = auth.uid();
  insert into esg_events (document_id, version_id, user_id, actor_name, actor_role, kind, detail, ip, user_agent, session_id, prev_hash, hash)
  values (p_doc, p_version, auth.uid(), v_name, v_role, p_kind, coalesce(p_detail, '{}'::jsonb), nullif(c ->> 'ip', ''), nullif(c ->> 'ua', ''), nullif(c ->> 'sid', ''), '', '')
  returning id into v_id;
  return v_id;
end $$;
revoke all on function esg_log(uuid, uuid, text, jsonb) from public, anon, authenticated;

-- a short public code: «FD-» and 10 letters/digits without look-alikes
create or replace function esg_new_code() returns text language plpgsql volatile as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text; i int;
begin
  loop
    s := 'FD-';
    for i in 1..10 loop s := s || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from esg_documents where code = s);
  end loop;
  return s;
end $$;

-- the second step of this session, if fresh: its method and time (null when none)
create or replace function esg_step_up() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s sec_settings; v record;
begin
  select * into s from sec_settings where id = 1;
  select method, verified_at into v from sec_verified
   where user_id = auth.uid() and session_id = auth.jwt() ->> 'session_id' and purpose = 'sign'
     and verified_at > now() - make_interval(mins => coalesce(s.step_up_minutes, 10))
   order by verified_at desc limit 1;
  if v is null then return null; end if;
  return jsonb_build_object('method', v.method, 'at', v.verified_at);
end $$;
revoke all on function esg_step_up() from public, anon;

-- may this person sign documents of this class now? (null = yes, else the reason)
create or replace function esg_may_sign(p_user uuid, p_class text) returns text
language plpgsql stable security definer set search_path = public as $$
declare st esg_settings; e esg_enrollment;
begin
  select * into st from esg_settings where id = 1;
  select * into e from esg_enrollment where user_id = p_user;
  if e.status in ('suspended', 'revoked') then return 'امضای الکترونیکی شما ' || case e.status when 'suspended' then 'تعلیق' else 'ابطال' end || ' شده است'; end if;
  if (st.require_enrollment or p_class = 'financial') and (e is null or e.status <> 'active') then
    return 'امضای الکترونیکی شما هنوز فعال نشده است؛ از «حساب من ← امضای الکترونیکی» آن را فعال کنید';
  end if;
  if p_class = 'financial' and not exists (select 1 from esg_authority a where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null) then
    return 'اختیار امضای اسناد مالی به شما داده نشده است';
  end if;
  return null;
end $$;
grant execute on function esg_may_sign(uuid, text) to authenticated;

-- ── opening a version for signature (called by the modules' own functions; not by the app)
-- p_signers: [{user_id, seq, role_title, required}]
create or replace function esg_open(p_type text, p_class text, p_source_table text, p_source_id uuid, p_source_code text, p_title text,
                                    p_source_version int, p_content jsonb, p_signers jsonb, p_confidential boolean default true) returns uuid
language plpgsql security definer set search_path = public as $$
declare d esg_documents; v_id uuid; n int; s jsonb; old_v esg_versions;
begin
  perform set_config('esg.rpc', 'on', true);
  select * into d from esg_documents where source_table = p_source_table and source_id = p_source_id for update;
  if d.id is null then
    insert into esg_documents (code, doc_type, doc_class, source_table, source_id, source_code, title, confidential, status, current_version, created_by)
    values (esg_new_code(), p_type, p_class, p_source_table, p_source_id, p_source_code, p_title, p_confidential, 'signing', 0, auth.uid())
    returning * into d;
    perform esg_log(d.id, null, 'document_created', jsonb_build_object('code', d.code, 'type', p_type, 'class', p_class, 'source', p_source_code));
  end if;
  -- a version still open is replaced: its signatures no longer count
  for old_v in select * from esg_versions where document_id = d.id and status = 'signing' loop
    update esg_versions set status = 'superseded', closed_at = now(), close_note = 'نسخهٔ تازه برای امضا باز شد' where id = old_v.id;
    update esg_signers set state = 'skipped' where version_id = old_v.id and state = 'pending';
    perform esg_log(d.id, old_v.id, 'version_superseded', jsonb_build_object('version', old_v.version));
  end loop;
  n := d.current_version + 1;
  insert into esg_versions (document_id, version, source_version, content, content_sha256, opened_by)
  values (d.id, n, p_source_version, p_content, esg_sha256(p_content::text), auth.uid()) returning id into v_id;
  for s in select * from jsonb_array_elements(coalesce(p_signers, '[]'::jsonb)) loop
    insert into esg_signers (version_id, user_id, seq, role_title, required)
    values (v_id, (s ->> 'user_id')::uuid, coalesce((s ->> 'seq')::int, 1), coalesce(s ->> 'role_title', ''), coalesce((s ->> 'required')::boolean, true))
    on conflict (version_id, user_id) do nothing;
  end loop;
  update esg_documents set current_version = n, status = 'signing', title = p_title, source_code = p_source_code where id = d.id;
  perform esg_log(d.id, v_id, 'version_opened', jsonb_build_object('version', n, 'source_version', p_source_version,
                  'content_sha256', esg_sha256(p_content::text), 'signers', coalesce(jsonb_array_length(p_signers), 0)));
  perform set_config('esg.rpc', 'off', true);
  return v_id;
end $$;
revoke all on function esg_open(text, text, text, uuid, text, text, int, jsonb, jsonb, boolean) from public, anon, authenticated;

-- ── the signer's explicit consent to this exact version (from the app, right before signing)
create or replace function esg_consent(p_version uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v esg_versions; d esg_documents; sg esg_signers;
begin
  select * into v from esg_versions where id = p_version;
  if v.id is null then raise exception 'نسخهٔ سند پیدا نشد'; end if;
  select * into d from esg_documents where id = v.document_id;
  select * into sg from esg_signers where version_id = v.id and user_id = auth.uid();
  if sg.user_id is null then raise exception 'امضای این سند از شما خواسته نشده است'; end if;
  if v.status <> 'signing' or sg.state <> 'pending' then raise exception 'این نسخه منتظر امضای شما نیست'; end if;
  perform esg_log(d.id, v.id, 'consent', jsonb_build_object('version', v.version, 'content_sha256', v.content_sha256,
                  'text', 'محتوای این نسخه را دیده‌ام و با آگاهی آن را امضا می‌کنم'));
  return jsonb_build_object('code', d.code, 'version', v.version, 'content_sha256', v.content_sha256);
end $$;
grant execute on function esg_consent(uuid) to authenticated;

-- ── a signature (called by the modules' own sign functions, inside their transaction: a refusal here undoes them)
create or replace function esg_attest(p_version uuid, p_decision text, p_note text, p_chair boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare v esg_versions; d esg_documents; sg esg_signers; st esg_settings; up jsonb; why text; c jsonb := esg_ctx();
        p profiles; consent_at timestamptz; sig_id uuid := gen_random_uuid(); seal text; blocked int;
begin
  select * into st from esg_settings where id = 1;
  select * into v from esg_versions where id = p_version for update;
  if v.id is null then raise exception 'نسخهٔ سند پیدا نشد'; end if;
  select * into d from esg_documents where id = v.document_id;
  select * into sg from esg_signers where version_id = v.id and user_id = auth.uid();
  if sg.user_id is null then raise exception 'امضای این سند از شما خواسته نشده است'; end if;
  if v.status <> 'signing' or sg.state <> 'pending' then raise exception 'این نسخه منتظر امضای شما نیست'; end if;
  -- authority and activation
  why := esg_may_sign(auth.uid(), d.doc_class);
  if why is not null then perform esg_log(d.id, v.id, 'sign_refused', jsonb_build_object('reason', why)); raise exception '%', why; end if;
  -- the order of the workflow: everyone required before this person has signed
  select count(*) into blocked from esg_signers x where x.version_id = v.id and x.required and x.seq < sg.seq and x.state <> 'signed';
  if blocked > 0 then raise exception 'نوبت امضای شما هنوز نرسیده است (% امضای پیشین مانده)', blocked; end if;
  -- the second step, checked here (financial documents always ask for it)
  up := esg_step_up();
  if up is null then
    if (select sign_2fa from sec_settings where id = 1) or d.doc_class = 'financial' then raise exception 'step_up_required'; end if;
  end if;
  -- explicit consent to this version (the chair's decision on the review screen is itself that consent)
  select max(e.at) into consent_at from esg_events e
   where e.version_id = v.id and e.user_id = auth.uid() and e.kind = 'consent' and e.at > now() - make_interval(mins => st.consent_minutes);
  if consent_at is null and not p_chair then raise exception 'esg_consent_required'; end if;
  select * into p from profiles where id = auth.uid();
  seal := esg_sha256(concat_ws('|', sig_id::text, v.id::text, v.content_sha256, auth.uid()::text, p_decision,
                               coalesce(up ->> 'method', 'session'), coalesce(c ->> 'sid', '')));
  perform set_config('esg.rpc', 'on', true);
  insert into esg_signatures (id, document_id, version_id, user_id, signer_name, signer_role, signer_position, decision, note, content_sha256,
                              consent_at, auth_method, auth_at, ip, user_agent, session_id, seal)
  values (sig_id, d.id, v.id, auth.uid(), coalesce(nullif(p.full_name, ''), p.email, ''), sg.role_title, coalesce(p.position_title, ''),
          p_decision, nullif(btrim(coalesce(p_note, '')), ''), v.content_sha256, coalesce(consent_at, now()),
          coalesce(up ->> 'method', 'session'), (up ->> 'at')::timestamptz, nullif(c ->> 'ip', ''), nullif(c ->> 'ua', ''), nullif(c ->> 'sid', ''), seal);
  update esg_signers set state = case when p_decision = 'approve' then 'signed' else 'rejected' end where version_id = v.id and user_id = auth.uid();
  perform esg_log(d.id, v.id, case when p_decision = 'approve' then 'signed' else 'rejected' end,
                  jsonb_build_object('signature', sig_id, 'seal', seal, 'content_sha256', v.content_sha256, 'role', sg.role_title,
                                     'auth', coalesce(up ->> 'method', 'session'), 'note', nullif(btrim(coalesce(p_note, '')), '')));
  perform set_config('esg.rpc', 'off', true);
  return sig_id;
end $$;
revoke all on function esg_attest(uuid, text, text, boolean) from public, anon, authenticated;

-- ── closing a version: signed (locked), rejected (sent back), revoked
create or replace function esg_close(p_version uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v esg_versions;
begin
  if p_status not in ('signed', 'rejected', 'revoked') then raise exception 'bad status'; end if;
  select * into v from esg_versions where id = p_version for update;
  if v.id is null or v.status <> 'signing' then return; end if;
  perform set_config('esg.rpc', 'on', true);
  update esg_versions set status = p_status, closed_at = now(), close_note = p_note where id = v.id;
  update esg_signers set state = 'skipped' where version_id = v.id and state = 'pending';
  update esg_documents set status = p_status,
         revoked_at = case when p_status = 'revoked' then now() else revoked_at end,
         revoked_by = case when p_status = 'revoked' then auth.uid() else revoked_by end,
         revoke_reason = case when p_status = 'revoked' then p_note else revoke_reason end
   where id = v.document_id;
  perform esg_log(v.document_id, v.id, case p_status when 'signed' then 'locked' when 'rejected' then 'version_rejected' else 'revoked' end,
                  jsonb_build_object('version', v.version, 'content_sha256', v.content_sha256, 'note', p_note));
  perform set_config('esg.rpc', 'off', true);
end $$;
revoke all on function esg_close(uuid, text, text) from public, anon, authenticated;

-- a signed document revoked (the executive or the system admin), with the reason; nothing is erased
create or replace function esg_revoke(p_document uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare d esg_documents;
begin
  if not (is_admin_user() or coalesce(ofc_mn_is_boss(), false)) then raise exception 'ابطال سند فقط با مجری طرح یا مدیر سامانه است'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'دلیل ابطال را بنویسید'; end if;
  select * into d from esg_documents where id = p_document for update;
  if d.id is null then raise exception 'سند پیدا نشد'; end if;
  if d.status = 'revoked' then return; end if;
  perform set_config('esg.rpc', 'on', true);
  update esg_versions set status = 'revoked', closed_at = coalesce(closed_at, now()), close_note = btrim(p_reason)
   where document_id = d.id and status in ('signing', 'signed', 'legacy');
  update esg_documents set status = 'revoked', revoked_at = now(), revoked_by = auth.uid(), revoke_reason = btrim(p_reason) where id = d.id;
  perform esg_log(d.id, null, 'revoked', jsonb_build_object('reason', btrim(p_reason)));
  perform set_config('esg.rpc', 'off', true);
end $$;
grant execute on function esg_revoke(uuid, text) to authenticated;

-- the final file of a signed version: its path and the SHA-256 the server computed from the stored bytes (once)
create or replace function esg_register_pdf(p_version uuid, p_path text, p_sha256 text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v esg_versions;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'bad hash'; end if;
  select * into v from esg_versions where id = p_version for update;
  if v.id is null or v.pdf_sha256 is not null then return false; end if;
  perform set_config('esg.rpc', 'on', true);
  update esg_versions set pdf_path = p_path, pdf_sha256 = p_sha256, pdf_registered_at = now() where id = v.id;
  perform esg_log(v.document_id, v.id, 'file_registered', jsonb_build_object('path', p_path, 'pdf_sha256', p_sha256));
  perform set_config('esg.rpc', 'off', true);
  return true;
end $$;
revoke all on function esg_register_pdf(uuid, text, text) from public, anon, authenticated;
grant execute on function esg_register_pdf(uuid, text, text) to service_role;

-- ── checks
-- the whole chain (or from an event on): every hash recomputed; the first broken link, if any
create or replace function esg_chain_check(p_from bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e esg_events; prev text := null; n int := 0; first_id bigint;
begin
  if not (is_admin_user() or coalesce(auth.jwt() ->> 'role', '') = 'service_role') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_from > 0 then select hash into prev from esg_events where id < p_from order by id desc limit 1; end if;
  for e in select * from esg_events where id >= p_from order by id loop
    n := n + 1;
    if first_id is null then first_id := e.id; end if;
    if e.prev_hash <> coalesce(prev, case when first_id = e.id and p_from = 0 then repeat('0', 64) else e.prev_hash end) then
      return jsonb_build_object('ok', false, 'broken_at', e.id, 'why', 'link', 'checked', n);
    end if;
    if e.hash <> esg_sha256(esg_event_text(e)) then
      return jsonb_build_object('ok', false, 'broken_at', e.id, 'why', 'content', 'checked', n);
    end if;
    prev := e.hash;
  end loop;
  return jsonb_build_object('ok', true, 'checked', n, 'head', prev);
end $$;
grant execute on function esg_chain_check(bigint) to authenticated, service_role;

-- a version's stored content still matches its hash?
create or replace function esg_version_intact(p_version uuid) returns boolean language sql stable security definer set search_path = public as $$
  select v.content_sha256 = esg_sha256(v.content::text)
     and not exists (select 1 from esg_signatures s where s.version_id = v.id and s.content_sha256 <> v.content_sha256)
    from esg_versions v where v.id = p_version
$$;
revoke all on function esg_version_intact(uuid) from public, anon;
grant execute on function esg_version_intact(uuid) to authenticated;

-- the daily anchor (the server's timer); returns the head to send out
create or replace function esg_anchor(p_sent_to text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e esg_events; n int;
begin
  if not (is_admin_user() or coalesce(auth.jwt() ->> 'role', '') = 'service_role') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into e from esg_events order by id desc limit 1;
  if e.id is null then return null; end if;
  if exists (select 1 from esg_anchors where last_event_id = e.id) then
    return (select jsonb_build_object('at', at, 'last_event_id', last_event_id, 'head', head_hash, 'events', events, 'new', false) from esg_anchors where last_event_id = e.id limit 1);
  end if;
  select count(*) into n from esg_events;
  insert into esg_anchors (last_event_id, head_hash, events, sent_to) values (e.id, e.hash, n, p_sent_to);
  return jsonb_build_object('at', now(), 'last_event_id', e.id, 'head', e.hash, 'events', n, 'new', true);
end $$;
grant execute on function esg_anchor(text) to authenticated, service_role;

-- ── activation by the person: identity on file, a proven way of reaching them, the commitment
create or replace function esg_enroll() returns jsonb
language plpgsql security definer set search_path = public as $$
declare st esg_settings; e esg_enrollment; idok boolean; reach boolean;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  select * into st from esg_settings where id = 1;
  select * into e from esg_enrollment where user_id = auth.uid();
  if e.status in ('suspended', 'revoked') then raise exception 'امضای الکترونیکی شما % شده است؛ با مدیر سامانه تماس بگیرید', case e.status when 'suspended' then 'تعلیق' else 'ابطال' end; end if;
  select exists (select 1 from sec_identity s where s.user_id = auth.uid() and s.national_id is not null and s.birth_date is not null) into idok;
  select (bale_verified_at is not null or phone_verified_at is not null) into reach from profiles where id = auth.uid();
  if not idok then raise exception 'برای فعال‌سازی، کد ملی و تاریخ تولد شما باید در حساب ثبت باشد'; end if;
  if not coalesce(reach, false) then raise exception 'برای فعال‌سازی، دست‌کم یکی از راه‌های ارتباطی (بله یا تلفن همراه) باید تأیید شده باشد'; end if;
  perform set_config('esg.rpc', 'on', true);
  insert into esg_enrollment (user_id, status, commitment_version, committed_at, identity_checked, activated_at, updated_by)
  values (auth.uid(), 'active', st.commitment_version, now(), true, now(), auth.uid())
  on conflict (user_id) do update set status = 'active', commitment_version = st.commitment_version, committed_at = now(), identity_checked = true, updated_by = auth.uid(), updated_at = now();
  perform esg_log(null, null, 'enrolled', jsonb_build_object('user', auth.uid(), 'commitment_version', st.commitment_version, 'commitment_sha256', esg_sha256(st.commitment_text)));
  perform set_config('esg.rpc', 'off', true);
  return jsonb_build_object('status', 'active');
end $$;
grant execute on function esg_enroll() to authenticated;

-- the commitment text, for the activation screen (the settings themselves are the admin's)
create or replace function esg_commitment_text() returns text language sql stable security definer set search_path = public as $$
  select commitment_text from esg_settings where id = 1
$$;
grant execute on function esg_commitment_text() to authenticated;

-- the system admin suspends, revokes or reactivates someone's electronic signature
create or replace function esg_set_enrollment(p_user uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_status not in ('active', 'suspended', 'revoked') then raise exception 'bad status'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'دلیل را بنویسید'; end if;
  if p_user = auth.uid() and p_status = 'active' then raise exception 'فعال‌سازی امضای خود را از «حساب من» انجام دهید'; end if;
  if not exists (select 1 from esg_enrollment where user_id = p_user) then
    if p_status = 'active' then raise exception 'این کاربر هنوز امضای الکترونیکی خود را فعال نکرده است'; end if;
  end if;
  perform set_config('esg.rpc', 'on', true);
  insert into esg_enrollment (user_id, status, commitment_version, updated_by, reason,
                              suspended_at, revoked_at)
  values (p_user, p_status, 0, auth.uid(), btrim(p_reason), case when p_status = 'suspended' then now() end, case when p_status = 'revoked' then now() end)
  on conflict (user_id) do update set status = p_status, reason = btrim(p_reason), updated_by = auth.uid(), updated_at = now(),
    suspended_at = case when p_status = 'suspended' then now() else esg_enrollment.suspended_at end,
    revoked_at = case when p_status = 'revoked' then now() else esg_enrollment.revoked_at end;
  perform esg_log(null, null, 'enrollment_' || p_status, jsonb_build_object('user', p_user, 'reason', btrim(p_reason)));
  perform set_config('esg.rpc', 'off', true);
end $$;
grant execute on function esg_set_enrollment(uuid, text, text) to authenticated;

-- the system admin grants or withdraws the authority to sign one class of documents
create or replace function esg_set_authority(p_user uuid, p_class text, p_grant boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_class not in ('technical', 'financial', 'managerial', 'organizational') then raise exception 'bad class'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'توضیح یا دلیل را بنویسید'; end if;
  perform set_config('esg.rpc', 'on', true);
  if p_grant then
    insert into esg_authority (user_id, doc_class, note, granted_by) values (p_user, p_class, btrim(p_note), auth.uid())
    on conflict do nothing;
  else
    update esg_authority set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = btrim(p_note)
     where user_id = p_user and doc_class = p_class and revoked_at is null;
  end if;
  perform esg_log(null, null, case when p_grant then 'authority_granted' else 'authority_revoked' end,
                  jsonb_build_object('user', p_user, 'class', p_class, 'note', btrim(p_note)));
  perform set_config('esg.rpc', 'off', true);
end $$;
grant execute on function esg_set_authority(uuid, text, boolean, text) to authenticated;

-- ── reading
-- may the caller see this document in full? (the admin, the executive, its signers, and whoever its module lets see it)
create or replace function esg_can_see(p_doc uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare d esg_documents;
begin
  if auth.uid() is null then return false; end if;
  if is_admin_user() or coalesce(ofc_mn_is_boss(), false) then return true; end if;
  select * into d from esg_documents where id = p_doc;
  if d.id is null then return false; end if;
  if exists (select 1 from esg_signers s join esg_versions v on v.id = s.version_id where v.document_id = d.id and s.user_id = auth.uid()) then return true; end if;
  if d.source_table = 'ofc_minutes' then return coalesce(ofc_mn_can_see(d.source_id), false); end if;
  return false;
end $$;
grant execute on function esg_can_see(uuid) to authenticated;

-- the public verification (QR code or code): status, version, hashes, who signed in what role and how; the title and
-- content only to those who may see the document
create or replace function esg_verify(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d esg_documents; v_full boolean; out jsonb;
begin
  select * into d from esg_documents where code = upper(btrim(coalesce(p_code, '')));
  if d.id is null then return jsonb_build_object('found', false); end if;
  v_full := esg_can_see(d.id);
  if auth.uid() is not null then perform esg_log(d.id, null, 'verified', jsonb_build_object('by', 'code')); end if;
  select jsonb_build_object(
    'found', true, 'code', d.code, 'type', d.doc_type, 'class', d.doc_class, 'status', d.status,
    'title', case when v_full or not d.confidential then d.title end,
    'source_code', case when v_full or not d.confidential then d.source_code end,
    'can_see', v_full, 'document_id', case when v_full then d.id end,
    'created_at', d.created_at, 'revoked_at', d.revoked_at, 'revoke_reason', case when v_full then d.revoke_reason end,
    'current_version', d.current_version,
    'versions', (select coalesce(jsonb_agg(jsonb_build_object(
        'version', v.version, 'status', v.status, 'content_sha256', v.content_sha256, 'pdf_sha256', v.pdf_sha256,
        'opened_at', v.opened_at, 'closed_at', v.closed_at, 'intact', esg_version_intact(v.id),
        'signers', (select coalesce(jsonb_agg(jsonb_build_object('seq', s.seq, 'role', s.role_title, 'state', s.state,
                       'name', coalesce(nullif(p.full_name, ''), '—')) order by s.seq, p.full_name), '[]'::jsonb)
                      from esg_signers s left join profiles p on p.id = s.user_id where s.version_id = v.id),
        'signatures', (select coalesce(jsonb_agg(jsonb_build_object('name', g.signer_name, 'role', g.signer_role, 'position', g.signer_position,
                       'decision', g.decision, 'signed_at', g.signed_at, 'auth', g.auth_method, 'legacy', g.legacy,
                       'hash_ok', g.content_sha256 = v.content_sha256, 'seal', g.seal) order by g.signed_at), '[]'::jsonb)
                      from esg_signatures g where g.version_id = v.id)) order by v.version desc), '[]'::jsonb)
        from esg_versions v where v.document_id = d.id),
    'seal_public_key', (select seal_public_key from esg_settings where id = 1)) into out;
  return out;
end $$;
grant execute on function esg_verify(text) to anon, authenticated;

-- is this file (its SHA-256, computed in the viewer's browser) the registered final file, or the content of a version?
create or replace function esg_check_file(p_code text, p_sha256 text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d esg_documents; v esg_versions;
begin
  select * into d from esg_documents where code = upper(btrim(coalesce(p_code, '')));
  if d.id is null then return jsonb_build_object('found', false); end if;
  select * into v from esg_versions where document_id = d.id and (pdf_sha256 = lower(p_sha256) or content_sha256 = lower(p_sha256)) order by version desc limit 1;
  perform esg_log(d.id, v.id, 'file_checked', jsonb_build_object('sha256', lower(p_sha256), 'match', v.id is not null));
  if v.id is null then return jsonb_build_object('found', true, 'match', false); end if;
  return jsonb_build_object('found', true, 'match', true, 'version', v.version, 'status', v.status,
                            'what', case when v.pdf_sha256 = lower(p_sha256) then 'pdf' else 'content' end);
end $$;
grant execute on function esg_check_file(text, text) to anon, authenticated;

-- one document in full (the trust center, the evidence package): versions with content, signers, signatures, events
create or replace function esg_document(p_doc uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d esg_documents;
begin
  if not esg_can_see(p_doc) and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into d from esg_documents where id = p_doc;
  if auth.uid() is not null then perform esg_log(d.id, null, 'viewed', '{}'::jsonb); end if;
  return jsonb_build_object(
    'document', to_jsonb(d),
    'versions', (select coalesce(jsonb_agg(to_jsonb(v) || jsonb_build_object('intact', esg_version_intact(v.id)) order by v.version), '[]'::jsonb) from esg_versions v where v.document_id = d.id),
    'signers', (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('name', p.full_name) order by s.seq), '[]'::jsonb)
                  from esg_signers s join esg_versions v on v.id = s.version_id left join profiles p on p.id = s.user_id where v.document_id = d.id),
    'signatures', (select coalesce(jsonb_agg(to_jsonb(g) order by g.signed_at), '[]'::jsonb) from esg_signatures g where g.document_id = d.id),
    'events', (select coalesce(jsonb_agg(to_jsonb(e) order by e.id), '[]'::jsonb) from esg_events e where e.document_id = d.id));
end $$;
grant execute on function esg_document(uuid) to authenticated, service_role;

-- the trust center's list (admin, executive: all; others: theirs)
create or replace function esg_list(p_status text default null, p_limit int default 300)
returns table (id uuid, code text, doc_type text, doc_class text, title text, source_code text, status text, current_version int,
               created_at timestamptz, signed int, required int, pending_mine boolean, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, d.code, d.doc_type, d.doc_class, d.title, d.source_code, d.status, d.current_version, d.created_at,
         (select count(*)::int from esg_signers s join esg_versions v on v.id = s.version_id where v.document_id = d.id and v.version = d.current_version and s.state = 'signed'),
         (select count(*)::int from esg_signers s join esg_versions v on v.id = s.version_id where v.document_id = d.id and v.version = d.current_version and s.required),
         exists (select 1 from esg_signers s join esg_versions v on v.id = s.version_id where v.document_id = d.id and v.status = 'signing' and s.user_id = auth.uid() and s.state = 'pending'),
         (select max(e.at) from esg_events e where e.document_id = d.id)
    from esg_documents d
   where (p_status is null or d.status = p_status)
     and (is_admin_user() or coalesce(ofc_mn_is_boss(), false)
          or exists (select 1 from esg_signers s join esg_versions v on v.id = s.version_id where v.document_id = d.id and s.user_id = auth.uid())
          or (d.source_table = 'ofc_minutes' and coalesce(ofc_mn_can_see(d.source_id), false)))
   order by coalesce((select max(e.at) from esg_events e where e.document_id = d.id), d.created_at) desc
   limit greatest(1, least(p_limit, 1000))
$$;
grant execute on function esg_list(text, int) to authenticated;

-- the open version of a module's record, for the sign screen (its id, code and hash; whether I am still to sign)
create or replace function esg_open_version_of(p_source_table text, p_source_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('version_id', v.id, 'code', d.code, 'version', v.version, 'content_sha256', v.content_sha256,
           'my_state', (select s.state from esg_signers s where s.version_id = v.id and s.user_id = auth.uid()),
           'my_seq', (select s.seq from esg_signers s where s.version_id = v.id and s.user_id = auth.uid()))
    from esg_documents d join esg_versions v on v.document_id = d.id and v.version = d.current_version
   where d.source_table = p_source_table and d.source_id = p_source_id and v.status = 'signing'
$$;
grant execute on function esg_open_version_of(text, uuid) to authenticated;
create or replace function esg_code_of(p_source_table text, p_source_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select code from esg_documents where source_table = p_source_table and source_id = p_source_id
$$;
grant execute on function esg_code_of(text, uuid) to authenticated;

-- ══ the office's minutes ═════════════════════════════════════════════════════════════════════════════════════════
-- what is signed: the minutes as written (not their workflow state)
create or replace function esg_mn_content(p_minutes uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'type', 'minutes',
    'minutes', jsonb_build_object('id', x.id, 'code', x.code, 'title', x.title, 'mtype', x.mtype, 'held_on', x.held_on, 'starts_at', x.starts_at,
                                  'ends_at', x.ends_at, 'location', x.location, 'mode', x.mode, 'chair_id', x.chair_id, 'chair_name', x.chair_name,
                                  'secretary_id', x.secretary_id, 'secretary_name', x.secretary_name, 'agenda', x.agenda, 'intro', x.intro,
                                  'closing', x.closing, 'scope', x.scope, 'version', x.version),
    'projects', (select coalesce(jsonb_agg(mp.project_id order by mp.project_id), '[]'::jsonb) from ofc_minutes_projects mp where mp.minutes_id = x.id),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', p.name, 'position', p.position, 'org', p.org, 'role', p.role,
                       'attendance', p.attendance, 'absence_reason', p.absence_reason, 'must_sign', p.must_sign) order by p.sort, p.name), '[]'::jsonb)
                 from ofc_minutes_people p where p.minutes_id = x.id),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('title', t.title, 'discussion', t.discussion, 'notes', t.notes, 'project_id', t.project_id) order by t.sort), '[]'::jsonb)
                 from ofc_minutes_topics t where t.minutes_id = x.id),
    'resolutions', (select coalesce(jsonb_agg(jsonb_build_object('seq', r.seq, 'title', r.title, 'body', r.body, 'rtype', r.rtype, 'project_id', r.project_id,
                       'priority', r.priority, 'needs_followup', r.needs_followup, 'owner_id', r.owner_id, 'owner_name', r.owner_name,
                       'collaborators', r.collaborators, 'follow_up_id', r.follow_up_id, 'approver_id', r.approver_id, 'org_unit', r.org_unit,
                       'start_date', r.start_date, 'due_date', r.due_date, 'notes', r.notes) order by r.seq), '[]'::jsonb)
                 from ofc_minutes_resolutions r where r.minutes_id = x.id and r.status <> 'cancelled'))
  from ofc_minutes x where x.id = p_minutes
$$;
revoke all on function esg_mn_content(uuid) from public, anon;

-- the minutes' workflow, mirrored: submit opens a version (the chair first, then the present participants who sign);
-- the chair's and the participants' decisions are signatures; publishing locks it; returning, a new version and
-- cancelling close it
create or replace function esg_mn_on_step() returns trigger language plpgsql security definer set search_path = public as $$
declare m ofc_minutes; ver jsonb; v_id uuid; signers jsonb; d_id uuid;
begin
  select * into m from ofc_minutes where id = new.minutes_id;
  if new.kind = 'submit' then
    select coalesce(jsonb_agg(x), '[]'::jsonb) into signers from (
      select jsonb_build_object('user_id', m.chair_id, 'seq', 1, 'role_title', 'رئیس جلسه', 'required', true) x where m.chair_id is not null
      union all
      select jsonb_build_object('user_id', p.user_id, 'seq', 2,
               'role_title', case p.role when 'secretary' then 'دبیر جلسه' when 'member' then 'عضو' when 'guest' then 'مدعو' else 'ناظر' end,
               'required', true)
        from ofc_minutes_people p
       where p.minutes_id = m.id and p.user_id is not null and p.user_id is distinct from m.chair_id and p.must_sign and p.attendance in ('present', 'online')) s;
    perform esg_open('minutes', 'managerial', 'ofc_minutes', m.id, m.code, m.title, m.version, esg_mn_content(m.id), signers, true);
    return new;
  end if;
  ver := esg_open_version_of('ofc_minutes', m.id);
  v_id := (ver ->> 'version_id')::uuid;
  if new.kind = 'chair' and v_id is not null then
    perform esg_attest(v_id, case when new.result = 'approved' then 'approve' else 'reject' end, new.note, true);
    if new.result <> 'approved' then perform esg_close(v_id, 'rejected', new.note); end if;
  elsif new.kind = 'participant' and v_id is not null then
    perform esg_attest(v_id, case when new.result = 'approved' then 'approve' else 'reject' end, new.note, false);
  elsif new.kind = 'publish' and v_id is not null then
    perform esg_close(v_id, 'signed', m.exception_note);
  elsif new.kind = 'exception' and v_id is not null then
    select id into d_id from esg_documents where source_table = 'ofc_minutes' and source_id = m.id;
    perform esg_log(d_id, v_id, 'exception', jsonb_build_object('note', new.note));
  elsif new.kind = 'amend' then
    -- a change to a resolution after signing: the signed content stays as it was; the change is on the record
    select id into d_id from esg_documents where source_table = 'ofc_minutes' and source_id = m.id;
    if d_id is not null then perform esg_log(d_id, null, 'amended_after_signing', jsonb_build_object('note', new.note, 'resolution', new.ref_id)); end if;
  elsif new.kind = 'cancel' and new.ref_id is null then
    select id into d_id from esg_documents where source_table = 'ofc_minutes' and source_id = m.id;
    if v_id is not null then perform esg_close(v_id, 'revoked', new.note); end if;
  elsif new.kind = 'new_version' then
    select id into d_id from esg_documents where source_table = 'ofc_minutes' and source_id = m.id;
    if d_id is not null then
      perform set_config('esg.rpc', 'on', true);
      update esg_documents set status = 'superseded' where id = d_id and status in ('signed', 'legacy');
      perform set_config('esg.rpc', 'off', true);
      perform esg_log(d_id, null, 'superseded', jsonb_build_object('reason', new.note, 'next_source_version', m.version));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_esg_mn_on_step on ofc_minutes_signs;
create trigger trg_esg_mn_on_step after insert on ofc_minutes_signs for each row execute function esg_mn_on_step();

-- the minutes' final PDF, once stored: registered by the «esign» function (which hashes the stored bytes)
create or replace function esg_mn_version_for_pdf(p_minutes uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select v.id from esg_documents d join esg_versions v on v.document_id = d.id
   where d.source_table = 'ofc_minutes' and d.source_id = p_minutes and v.status in ('signed', 'legacy')
   order by v.version desc limit 1
$$;
revoke all on function esg_mn_version_for_pdf(uuid) from public, anon, authenticated;
grant execute on function esg_mn_version_for_pdf(uuid) to service_role;

-- ── the minutes finalised before the trust center: kept as «legacy» records (their decisions came from the old
-- approvals; no second step was bound to them), with their published version's content and hash
do $$
declare m record; d_id uuid; v_id uuid; snap jsonb; p record; sig uuid;
begin
  perform set_config('esg.rpc', 'on', true);
  for m in select x.* from ofc_minutes x
            where x.status = 'final' and x.deleted_at is null
              and not exists (select 1 from esg_documents d where d.source_table = 'ofc_minutes' and d.source_id = x.id) loop
    snap := coalesce((select snapshot from ofc_minutes_versions where minutes_id = m.id and version = m.version), esg_mn_content(m.id));
    insert into esg_documents (code, doc_type, doc_class, source_table, source_id, source_code, title, confidential, status, current_version, created_by, created_at)
    values (esg_new_code(), 'minutes', 'managerial', 'ofc_minutes', m.id, m.code, m.title, true, 'legacy', 1, m.created_by, coalesce(m.finalized_at, m.created_at))
    returning id into d_id;
    insert into esg_versions (document_id, version, source_version, content, content_sha256, status, opened_at, closed_at, close_note)
    values (d_id, 1, m.version, snap, esg_sha256(snap::text), 'legacy', coalesce(m.finalized_at, m.created_at), m.finalized_at,
            'ثبت‌شده پیش از راه‌اندازی مرکز اعتبار اسناد') returning id into v_id;
    for p in select pp.*, pr.full_name, pr.position_title from ofc_minutes_people pp left join profiles pr on pr.id = pp.user_id
              where pp.minutes_id = m.id and pp.user_id is not null and pp.sign_state in ('approved', 'rejected') loop
      sig := gen_random_uuid();
      insert into esg_signatures (id, document_id, version_id, user_id, signer_name, signer_role, signer_position, decision, note, content_sha256,
                                  consent_at, auth_method, signed_at, legacy, seal)
      values (sig, d_id, v_id, p.user_id, coalesce(p.full_name, p.name), p.role, coalesce(p.position_title, ''), case when p.sign_state = 'approved' then 'approve' else 'reject' end,
              p.sign_note, esg_sha256(snap::text), null, 'legacy', coalesce(p.signed_at, m.finalized_at, now()), true,
              esg_sha256(concat_ws('|', sig::text, v_id::text, esg_sha256(snap::text), p.user_id::text, p.sign_state, 'legacy')));
    end loop;
    perform esg_log(d_id, v_id, 'legacy_imported', jsonb_build_object('minutes', m.code, 'source_version', m.version, 'content_sha256', esg_sha256(snap::text)));
  end loop;
  perform set_config('esg.rpc', 'off', true);
end $$;
