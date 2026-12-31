-- Rollback of supabase/bale/006_greet_sms_rescue.sql. Put back the earlier edge functions bale-bot, sms and the pages first.
alter table neda_greet_settings drop column if exists sms_fallback;
alter table sms_log drop column if exists resent_at, drop column if exists line;
