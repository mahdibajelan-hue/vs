-- Two-step verification (Google Authenticator / SMS one-time code) and an SMS panel for short notices.
--
--   sec_settings   one row the system admin edits: when the second step is asked (login, signing), which methods,
--                  and the SMS panel (provider, sender line, monthly cap, which notices go by SMS). The panel's API key
--                  is never stored here: it is a function secret (SMS_API_KEY, deploy/server/function-secret.sh).
--   sec_otp        one-time SMS codes, kept only as a hash, five minutes, five tries (written by the sms function)
--   sec_verified   which sign-in session passed the second step (login) or when someone last confirmed (sign)
--   sms_log        every SMS sent or refused, with the month's count against the cap
-- Google Authenticator itself is Supabase Auth's TOTP factor (auth.mfa_factors); a session that passed it carries
-- aal2 in its token, read here from auth.jwt().
-- Idempotent; no begin/commit.

create table if not exists sec_settings (
  id int primary key default 1 check (id = 1),
  login_2fa text not null default 'off' check (login_2fa in ('off', 'optional', 'required')),
  login_methods text[] not null default '{totp}',
  sign_2fa boolean not null default false,
  sign_methods text[] not null default '{totp}',
  step_up_minutes int not null default 10 check (step_up_minutes between 1 and 240),
  sms_enabled boolean not null default false,
  sms_provider text not null default 'kavenegar' check (sms_provider in ('kavenegar', 'smsir', 'melipayamak', 'ghasedak')),
  sms_sender text not null default '',
  sms_monthly_cap int not null default 300 check (sms_monthly_cap >= 0),
  sms_uses jsonb not null default '{"login_otp": false, "sign_otp": false, "meeting_confirmed": false, "meeting_reminder": false}',
  sms_reminder_minutes int not null default 120 check (sms_reminder_minutes between 10 and 1440),
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles (id)
);
insert into sec_settings (id) values (1) on conflict do nothing;
alter table sec_settings enable row level security;
drop policy if exists sec_settings_read on sec_settings;
create policy sec_settings_read on sec_settings for select to authenticated using (true);
drop policy if exists sec_settings_admin on sec_settings;
create policy sec_settings_admin on sec_settings for update to authenticated using (is_admin_user()) with check (is_admin_user());

create table if not exists sec_otp (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('login', 'sign')),
  code_hash text not null,
  phone text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists sec_otp_user on sec_otp (user_id, created_at desc);
alter table sec_otp enable row level security; -- no policies: only the sms function (service role) reads or writes it

create table if not exists sec_verified (
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id text not null,
  purpose text not null check (purpose in ('login', 'sign')),
  method text not null check (method in ('totp', 'sms')),
  verified_at timestamptz not null default now(),
  primary key (user_id, session_id, purpose)
);
alter table sec_verified enable row level security;
drop policy if exists sec_verified_own on sec_verified;
create policy sec_verified_own on sec_verified for select to authenticated using (user_id = auth.uid());

create table if not exists sms_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references profiles (id) on delete set null,
  phone text not null,
  kind text not null,
  ref text,
  body text not null,
  provider text not null default '',
  ok boolean not null default false,
  error text
);
create index if not exists sms_log_at on sms_log (at desc);
alter table sms_log enable row level security;
drop policy if exists sms_log_admin on sms_log;
create policy sms_log_admin on sms_log for select to authenticated using (is_admin_user());

-- the signed-in person's policy and state (no secrets): what the app must ask before letting them in or sign
create or replace function sec_my_policy() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s sec_settings; v_phone text; v_sid text := auth.jwt() ->> 'session_id'; v_aal text := auth.jwt() ->> 'aal';
begin
  if auth.uid() is null then return null; end if;
  select * into s from sec_settings where id = 1;
  select coalesce(p.phone, '') into v_phone from profiles p where p.id = auth.uid();
  return jsonb_build_object(
    'login_2fa', s.login_2fa, 'login_methods', s.login_methods, 'sign_2fa', s.sign_2fa, 'sign_methods', s.sign_methods,
    'step_up_minutes', s.step_up_minutes,
    'sms_login', s.sms_enabled and coalesce((s.sms_uses ->> 'login_otp')::boolean, false) and 'sms' = any (s.login_methods),
    'sms_sign', s.sms_enabled and coalesce((s.sms_uses ->> 'sign_otp')::boolean, false) and 'sms' = any (s.sign_methods),
    'phone_masked', case when length(v_phone) >= 7 then left(v_phone, 4) || '***' || right(v_phone, 3) else '' end,
    'aal', coalesce(v_aal, 'aal1'),
    'login_ok', coalesce(v_aal, '') = 'aal2' or exists (select 1 from sec_verified v where v.user_id = auth.uid() and v.session_id = v_sid and v.purpose = 'login'),
    'sign_ok', not s.sign_2fa or exists (select 1 from sec_verified v where v.user_id = auth.uid() and v.session_id = v_sid and v.purpose = 'sign' and v.verified_at > now() - make_interval(mins => s.step_up_minutes))
  );
end $$;
grant execute on function sec_my_policy() to authenticated;

-- after a Google Authenticator check in the app: record it for this session. The token itself proves it — its amr
-- lists a totp sign-in made in the last five minutes — so a call without one records nothing.
create or replace function sec_mark_totp(p_purpose text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_sid text := auth.jwt() ->> 'session_id'; v_ok boolean;
begin
  if auth.uid() is null or p_purpose not in ('login', 'sign') then return false; end if;
  select exists (select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
                  where a ->> 'method' = 'totp' and to_timestamp((a ->> 'timestamp')::bigint) > now() - interval '5 minutes') into v_ok;
  if not v_ok then return false; end if;
  insert into sec_verified (user_id, session_id, purpose, method, verified_at) values (auth.uid(), v_sid, p_purpose, 'totp', now())
    on conflict (user_id, session_id, purpose) do update set verified_at = now(), method = 'totp';
  return true;
end $$;
grant execute on function sec_mark_totp(text) to authenticated;

-- for signing RPCs that want to insist on a fresh second step: raise unless it was passed within the window
create or replace function sec_require_step_up() returns void
language plpgsql stable security definer set search_path = public as $$
declare s sec_settings;
begin
  select * into s from sec_settings where id = 1;
  if not s.sign_2fa then return; end if;
  if not exists (select 1 from sec_verified v where v.user_id = auth.uid() and v.session_id = auth.jwt() ->> 'session_id' and v.purpose = 'sign'
                   and v.verified_at > now() - make_interval(mins => s.step_up_minutes)) then
    raise exception 'step_up_required';
  end if;
end $$;
grant execute on function sec_require_step_up() to authenticated;

-- this month's SMS against the cap (admin)
create or replace function sms_month_usage() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('sent', count(*) filter (where ok), 'failed', count(*) filter (where not ok),
    'cap', (select sms_monthly_cap from sec_settings where id = 1))
  from sms_log where at >= date_trunc('month', now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran' and is_admin_user()
$$;
grant execute on function sms_month_usage() to authenticated;
