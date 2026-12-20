-- Rollback for supabase/security/007_account_verification.sql (the people's national ids and birth dates are lost)
drop function if exists sec_my_account();
drop function if exists sec_reset_channels();
alter table sec_settings drop column if exists otp_bale, drop column if exists otp_email, drop column if exists require_identity, drop column if exists require_contact;
drop table if exists sec_hits;
delete from sec_otp where purpose in ('verify', 'reset');
alter table sec_otp drop constraint if exists sec_otp_channel_check;
alter table sec_otp drop column if exists channel;
alter table sec_otp drop constraint if exists sec_otp_purpose_check;
alter table sec_otp add constraint sec_otp_purpose_check check (purpose in ('login', 'sign'));
do $$ begin if to_regclass('public.ms_bale_links') is not null then drop trigger if exists trg_sec_bale_link on ms_bale_links; end if; end $$;
drop function if exists sec_bale_link_changed();
drop trigger if exists trg_sec_guard_contact on profiles;
drop function if exists sec_guard_contact();
drop function if exists sec_national_id_ok(text);
drop table if exists sec_identity;
drop function if exists sec_identity_check();
alter table profiles drop column if exists phone_verified_at,
  drop column if exists email_verified_at, drop column if exists bale_verified_at;
