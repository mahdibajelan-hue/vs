-- Audit of Dey 1405 with the Cloudflare security-audit skill: the second step of sign-in, sessions, codes and the minutes' paper.
-- ── 1: a session counts only while it is open, and «required» asks everybody for the second step
create or replace function public.sec_session_ok() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is null or (
    not exists (select 1 from profiles where id = auth.uid() and coalesce(account_status, 'active') <> 'active')
    -- a password reset, or an admin, closes the session: its token is refused from that moment, not when it runs out
    and (coalesce(auth.jwt() ->> 'session_id', '') = '' or exists (select 1 from auth.sessions x where x.id::text = auth.jwt() ->> 'session_id' and x.user_id = auth.uid()))
    and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or coalesce((select login_2fa from sec_settings where id = 1), 'off') = 'off'
      or exists (select 1 from sec_verified v where v.user_id = auth.uid() and v.session_id = auth.jwt() ->> 'session_id' and v.purpose = 'login')
      or ((select login_2fa from sec_settings where id = 1) = 'optional'
          and not exists (select 1 from auth.mfa_factors m where m.user_id = auth.uid() and m.status = 'verified')))) $f$;
-- «/profiles» is no longer let through: the request could name other tables beside it, or change the phone that receives the code
create or replace function public.sec_gate() returns void language plpgsql security definer set search_path to 'public' as $f$
declare p text := coalesce(current_setting('request.path', true), '');
begin
  -- every name here is plain letters: an encoded one is an attempt to get past the comparisons below
  if position('%' in p) > 0 or p = '/rpc/im_log_event' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if auth.uid() is null or p in ('/rpc/sec_my_policy', '/rpc/sec_mark_totp') then return; end if;
  if not sec_session_ok() then raise exception 'second_step_required' using errcode = '42501', hint = 'complete the second step of sign-in'; end if;
end $f$;

-- ── 2: the SMS code goes only to a proven number, and only where the admin allows SMS
create or replace function public.sec_my_policy() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare s sec_settings; p profiles; v_sid text := auth.jwt() ->> 'session_id'; v_aal text := auth.jwt() ->> 'aal'; sms boolean;
begin
  if auth.uid() is null then return null; end if;
  select * into s from sec_settings where id = 1;
  select * into p from profiles where id = auth.uid();
  sms := s.sms_enabled and p.phone_verified_at is not null;
  return jsonb_build_object(
    'login_2fa', s.login_2fa, 'login_methods', s.login_methods, 'sign_2fa', s.sign_2fa, 'sign_methods', s.sign_methods,
    'step_up_minutes', s.step_up_minutes, 'account_status', coalesce(p.account_status, 'active'),
    'sms_login', coalesce(sms and (s.sms_uses ->> 'login_otp')::boolean and 'sms' = any (s.login_methods), false),
    'sms_sign', coalesce(sms and (s.sms_uses ->> 'sign_otp')::boolean and 'sms' = any (s.sign_methods), false),
    'phone_masked', case when length(coalesce(p.phone, '')) >= 7 then left(p.phone, 4) || '***' || right(p.phone, 3) else '' end,
    'aal', coalesce(v_aal, 'aal1'),
    'login_ok', coalesce(v_aal, '') = 'aal2' or exists (select 1 from sec_verified v where v.user_id = auth.uid() and v.session_id = v_sid and v.purpose = 'login'),
    'sign_ok', not s.sign_2fa or exists (select 1 from sec_verified v where v.user_id = auth.uid() and v.session_id = v_sid and v.purpose = 'sign' and v.verified_at > now() - make_interval(mins => s.step_up_minutes)));
end $f$;
create or replace function public.sec_guard_contact() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op = 'UPDATE' and new.phone is distinct from old.phone then new.phone_verified_at := null; end if;
  -- only the server proves a way of reaching someone; a proof may be dropped by anybody who drops the way itself
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.phone_verified_at := null; new.email_verified_at := null; new.bale_verified_at := null;
    else
      if new.phone_verified_at is not null and new.phone_verified_at is distinct from old.phone_verified_at then new.phone_verified_at := old.phone_verified_at; end if;
      if new.email_verified_at is distinct from old.email_verified_at then new.email_verified_at := old.email_verified_at; end if;
      if new.bale_verified_at is not null and new.bale_verified_at is distinct from old.bale_verified_at then new.bale_verified_at := old.bale_verified_at; end if;
    end if;
  end if;
  return new;
end $f$;

-- ── 3: one code at a time, counted and stored under one lock: many requests sent together do not get past the limits
create or replace function public.sec_otp_new(p_user uuid, p_purpose text, p_channel text, p_hash text, p_to text, p_minutes int) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare l timestamptz; h int; m int; fam text[] := case when p_purpose in ('verify', 'reset') then array['verify', 'reset'] else array['login', 'sign'] end;
begin
  perform pg_advisory_xact_lock(hashtextextended('sec_otp:' || p_user::text, 0));
  select max(created_at) filter (where purpose = any (fam)), count(*) filter (where purpose = any (fam) and created_at > now() - interval '1 hour'), count(*) filter (where created_at > now() - interval '30 days')
    into l, h, m from sec_otp where user_id = p_user;
  if l > now() - interval '1 minute' then return jsonb_build_object('error', 'wait', 'retryIn', ceil(60 - extract(epoch from now() - l))::int); end if;
  if h >= 5 or m >= 100 then return jsonb_build_object('error', 'too_many'); end if;
  if p_channel is null then insert into sec_otp (user_id, purpose, code_hash, phone, expires_at) values (p_user, p_purpose, p_hash, p_to, now() + make_interval(mins => p_minutes));
  else insert into sec_otp (user_id, purpose, channel, code_hash, phone, expires_at) values (p_user, p_purpose, p_channel, p_hash, p_to, now() + make_interval(mins => p_minutes)); end if;
  return '{"ok": true}';
end $f$;
/* counts a try under a key; false when the hour is used up */
create or replace function public.sec_hit(p_key text, p_max int) returns boolean language plpgsql security definer set search_path to 'public' as $f$
begin
  perform pg_advisory_xact_lock(hashtextextended('sec_hit:' || p_key, 0));
  delete from sec_hits where at < now() - interval '2 days';
  if (select count(*) from sec_hits where key = p_key and at > now() - interval '1 hour') >= p_max then return false; end if;
  insert into sec_hits (key) values (p_key); return true;
end $f$;
revoke all on function public.sec_otp_new(uuid, text, text, text, text, int), public.sec_hit(text, int) from public, anon, authenticated;
grant execute on function public.sec_otp_new(uuid, text, text, text, text, int), public.sec_hit(text, int) to service_role;

-- ── 4: the check in person remembers which authenticators the person had; one that appears later does not count as checked,
--      also when its set-up was begun before. The phone keys are retired: nothing is activated with the check any more
alter table public.esg_id_reviews add column if not exists factors uuid[];
create or replace function public.esg_verify_identity(p_user uuid, p_note text default null) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare idn sec_identity;
begin
  if not esg_is_id_officer() then raise exception 'تأیید حضوری هویت با امور اداری طرح یا مجری طرح است' using errcode = '42501'; end if;
  if p_user = auth.uid() and not is_admin_user() then raise exception 'هویت خودتان را نمی‌توانید تأیید کنید'; end if;
  select * into idn from sec_identity where user_id = p_user;
  if not (sec_national_id_ok(idn.national_id) and idn.birth_date is not null) then raise exception 'کد ملی و تاریخ تولد این فرد هنوز ثبت نشده است'; end if;
  perform set_config('esg.rpc', 'on', true);
  update esg_id_reviews set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'تمدید' where user_id = p_user and revoked_at is null;
  insert into esg_id_reviews (user_id, note, verified_by, expires_at, factors) values (p_user, nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), now() + interval '1 year',
    coalesce((select array_agg(f.id) from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified'), '{}'));
  perform set_config('esg.rpc', 'off', true);
  perform esg_log(null, null, 'identity_verified', jsonb_build_object('user', p_user, 'devices_activated', 0));
  return jsonb_build_object('devices_activated', 0, 'level', esg_level(p_user));
end $f$;
do $$ declare d text := pg_get_functiondef('public.esg_level_detail(uuid)'::regprocedure); a text := 'changed := r.id is not null and totp and totp_at > r.verified_at;'; begin
  if position('r.factors' in d) = 0 then
    if position(a in d) = 0 then raise exception 'esg_level_detail is not the expected version'; end if;
    execute replace(d, a, 'changed := r.id is not null and totp and (totp_at > r.verified_at or (r.factors is not null and exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = ''verified'' and f.factor_type = ''totp'' and not f.id = any (r.factors))));');
  end if;
end $$;

-- ── 5: the paper of signed minutes comes from the server only. Nobody puts a «final-….pdf» there beforehand, or names one
drop policy if exists office_minutes_write on storage.objects;
create policy office_minutes_write on storage.objects for insert to authenticated with check (bucket_id = 'office-minutes'
  and ((ofc_mn_can_edit(ofc_mn_path_minutes(name)) and split_part(name, '/', 2) !~* '^final-') or (split_part(name, '/', 1) = 'settings' and ofc_mn_is_boss())));
do $$ declare d text := pg_get_functiondef('public.ofc_mn_set_final_pdf(uuid,text)'::regprocedure); a text := 'if cur is not null then return cur; end if;'; begin
  if position('esg_versions' in d) = 0 then
    if position(a in d) = 0 then raise exception 'ofc_mn_set_final_pdf is not the expected version'; end if;
    execute replace(d, a, a || $x$
  if exists (select 1 from esg_documents k join esg_versions v on v.document_id = k.id where k.source_table = 'ofc_minutes' and k.source_id = p_minutes and v.status = 'signed') then
    raise exception 'فایل صورت‌جلسهٔ امضاشده را سامانه می‌سازد';
  end if;$x$);
  end if;
end $$;
notify pgrst, 'reload schema';
