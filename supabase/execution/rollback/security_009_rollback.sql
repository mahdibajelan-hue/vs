-- Rollback of supabase/security/009_identity_unified.sql (the filled-in identities stay; only the sync and the checks go)
drop trigger if exists trg_sec_identity_to_hr on sec_identity;
drop trigger if exists trg_sec_hr_to_identity on user_hr_info;
drop function if exists sec_identity_to_hr();
drop function if exists sec_hr_to_identity();
drop function if exists sec_identity_matches(uuid, text, date);
create or replace function sec_reset_channels() returns jsonb
language sql stable security definer set search_path = public as $f$
  select jsonb_build_object('bale', s.otp_bale, 'sms', s.sms_enabled and coalesce((s.sms_uses ->> 'account_otp')::boolean, false), 'email', s.otp_email)
    from sec_settings s where s.id = 1
$f$;
alter table sec_settings drop column if exists reset_identity;
