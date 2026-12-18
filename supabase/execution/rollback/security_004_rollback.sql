-- rollback of supabase/security/004_two_step_and_sms.sql (the TOTP factors people enrolled stay in auth.mfa_factors)
drop function if exists sms_month_usage();
drop function if exists sec_require_step_up();
drop function if exists sec_mark_totp(text);
drop function if exists sec_my_policy();
drop table if exists sms_log;
drop table if exists sec_verified;
drop table if exists sec_otp;
drop table if exists sec_settings;
-- and of supabase/security/005_sms_meeting_notices.sql
drop function if exists ofc_sms_queue();
drop table if exists sms_outbox;

-- 006
alter table if exists public.sms_log drop column if exists provider_ref, drop column if exists via, drop column if exists delivery, drop column if exists delivery_checked_at;
alter table if exists public.sec_settings drop column if exists sms_templates;
