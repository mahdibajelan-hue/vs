-- Account verification and password recovery.
--   sec_identity  national id and birth date, in their own table: profiles is readable by every signed-in user, this
--              only by the person himself and the system admin
--   profiles   + when each way of reaching the person was proven by a one-time code:
--              phone_verified_at (SMS), email_verified_at (email), bale_verified_at (Bale, the linked chat of the bot)
--   sec_otp    one-time codes also for 'verify' (proving a phone, email or Bale) and 'reset' (forgotten password),
--              with the channel and where it went; only the «account» function (service role) writes it
--   sec_hits   requests to the recovery endpoints by address, to slow down guessing
--   sec_settings  which channels send codes (bale, email; SMS is the panel's «account_otp» use) and what a person must
--              have before entering (national id and birth date; at least one proven way of reaching him)
-- A verified-at is set only by the server (no signed-in user, admins included, can set it); changing the phone or the
-- Bale link drops its proof. Idempotent; no begin/commit. Rollback: supabase/execution/rollback/security_007_rollback.sql

alter table profiles add column if not exists phone_verified_at timestamptz;
alter table profiles add column if not exists email_verified_at timestamptz;
alter table profiles add column if not exists bale_verified_at timestamptz;

-- the Iranian national id: ten digits, the last one a checksum
create or replace function sec_national_id_ok(p text) returns boolean language plpgsql immutable as $f$
declare s int := 0; c int; i int;
begin
  if p is null or p !~ '^[0-9]{10}$' or p ~ '^(\d)\1{9}$' then return false; end if;
  for i in 1..9 loop s := s + substr(p, i, 1)::int * (11 - i); end loop;
  c := s % 11;
  return substr(p, 10, 1)::int = case when c < 2 then c else 11 - c end;
end $f$;

create table if not exists sec_identity (
  user_id uuid primary key references profiles(id) on delete cascade,
  national_id text,
  birth_date date,
  updated_at timestamptz not null default now()
);
create unique index if not exists sec_identity_national_id_uq on sec_identity (national_id) where national_id is not null;
alter table sec_identity enable row level security;
drop policy if exists sec_identity_sel on sec_identity;
create policy sec_identity_sel on sec_identity for select to authenticated using (user_id = auth.uid() or is_admin_user());
drop policy if exists sec_identity_ins on sec_identity;
create policy sec_identity_ins on sec_identity for insert to authenticated with check (user_id = auth.uid() or is_admin_user());
drop policy if exists sec_identity_upd on sec_identity;
create policy sec_identity_upd on sec_identity for update to authenticated using (user_id = auth.uid() or is_admin_user()) with check (user_id = auth.uid() or is_admin_user());

create or replace function sec_identity_check() returns trigger language plpgsql set search_path = public as $f$
begin
  new.national_id := nullif(translate(btrim(coalesce(new.national_id, '')), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '');
  if new.national_id is not null and not sec_national_id_ok(new.national_id) then raise exception 'کد ملی درست نیست'; end if;
  if new.birth_date is not null and (new.birth_date > current_date - interval '15 years' or new.birth_date < date '1920-01-01') then
    raise exception 'تاریخ تولد درست نیست';
  end if;
  new.updated_at := now();
  return new;
end $f$;
drop trigger if exists trg_sec_identity_check on sec_identity;
create trigger trg_sec_identity_check before insert or update on sec_identity for each row execute function sec_identity_check();

create or replace function sec_guard_contact() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if tg_op = 'UPDATE' and new.phone is distinct from old.phone then new.phone_verified_at := null; end if;
  -- only the server proves a way of reaching someone (the «account» function runs without a signed-in user)
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.phone_verified_at := null; new.email_verified_at := null; new.bale_verified_at := null;
    else
      if new.phone_verified_at is not null and new.phone_verified_at is distinct from old.phone_verified_at then new.phone_verified_at := old.phone_verified_at; end if;
      if new.email_verified_at is distinct from old.email_verified_at then new.email_verified_at := old.email_verified_at; end if;
      if new.bale_verified_at is distinct from old.bale_verified_at then new.bale_verified_at := old.bale_verified_at; end if;
    end if;
  end if;
  return new;
end $f$;
drop trigger if exists trg_sec_guard_contact on profiles;
create trigger trg_sec_guard_contact before insert or update on profiles for each row execute function sec_guard_contact();

-- a new or changed Bale link has not been proven yet
create or replace function sec_bale_link_changed() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if tg_op = 'DELETE' then update profiles set bale_verified_at = null where id = old.user_id; return old; end if;
  if tg_op = 'INSERT' or new.chat_id is distinct from old.chat_id then update profiles set bale_verified_at = null where id = new.user_id; end if;
  return new;
end $f$;
do $$ begin
  if to_regclass('public.ms_bale_links') is not null then
    drop trigger if exists trg_sec_bale_link on ms_bale_links;
    create trigger trg_sec_bale_link after insert or update or delete on ms_bale_links for each row execute function sec_bale_link_changed();
  end if;
end $$;

-- codes for proving a contact and for a forgotten password
alter table sec_otp drop constraint if exists sec_otp_purpose_check;
alter table sec_otp add constraint sec_otp_purpose_check check (purpose in ('login', 'sign', 'verify', 'reset'));
alter table sec_otp add column if not exists channel text not null default 'sms';
alter table sec_otp drop constraint if exists sec_otp_channel_check;
alter table sec_otp add constraint sec_otp_channel_check check (channel in ('sms', 'bale', 'email'));
alter table sec_otp alter column phone drop not null;

create table if not exists sec_hits (
  id bigint generated always as identity primary key,
  key text not null,
  at timestamptz not null default now()
);
create index if not exists sec_hits_key_at on sec_hits (key, at desc);
alter table sec_hits enable row level security; -- no policies: the «account» function only

alter table sec_settings add column if not exists otp_bale boolean not null default true;
alter table sec_settings add column if not exists otp_email boolean not null default false;
alter table sec_settings add column if not exists require_identity boolean not null default true;
alter table sec_settings add column if not exists require_contact boolean not null default true;
update sec_settings set sms_uses = sms_uses || '{"account_otp": false}'::jsonb where id = 1 and not (sms_uses ? 'account_otp');

-- the signed-in person's own account state: what is filled, what is proven, and whether he may enter
create or replace function sec_my_account() returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare s sec_settings; p profiles; idn sec_identity; linked boolean; bale boolean; sms boolean; email boolean; ident_ok boolean; contact_ok boolean;
begin
  if auth.uid() is null then return null; end if;
  select * into s from sec_settings where id = 1;
  select * into p from profiles where id = auth.uid();
  select * into idn from sec_identity where user_id = auth.uid();
  linked := to_regclass('public.ms_bale_links') is not null and exists (select 1 from ms_bale_links l where l.user_id = auth.uid());
  bale := s.otp_bale; email := s.otp_email;
  sms := s.sms_enabled and coalesce((s.sms_uses ->> 'account_otp')::boolean, false);
  ident_ok := not s.require_identity or (sec_national_id_ok(idn.national_id) and idn.birth_date is not null);
  -- at least one proven way to reach him among the channels that are on (none on: nothing to ask)
  contact_ok := not s.require_contact or not (bale or sms or email)
    or (bale and p.bale_verified_at is not null and linked) or (sms and p.phone_verified_at is not null) or (email and p.email_verified_at is not null);
  return jsonb_build_object(
    'national_id', idn.national_id, 'birth_date', idn.birth_date, 'phone', coalesce(p.phone, ''), 'email', p.email,
    'phone_verified', p.phone_verified_at is not null, 'email_verified', p.email_verified_at is not null,
    'bale_linked', linked, 'bale_verified', p.bale_verified_at is not null and linked,
    'channels', jsonb_build_object('bale', bale, 'sms', sms, 'email', email),
    'require_identity', s.require_identity, 'require_contact', s.require_contact,
    'identity_ok', ident_ok, 'contact_ok', contact_ok,
    'complete', coalesce(p.profile_completed, false) and ident_ok and contact_ok);
end $f$;
revoke execute on function sec_my_account() from public, anon;
grant execute on function sec_my_account() to authenticated;

-- the forgotten-password page (before signing in): which ways of receiving a code are on (no secrets)
create or replace function sec_reset_channels() returns jsonb
language sql stable security definer set search_path = public as $f$
  select jsonb_build_object('bale', s.otp_bale, 'sms', s.sms_enabled and coalesce((s.sms_uses ->> 'account_otp')::boolean, false), 'email', s.otp_email)
    from sec_settings s where s.id = 1
$f$;
grant execute on function sec_reset_channels() to anon, authenticated;
