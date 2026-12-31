-- Rollback of supabase/bale/005_greetings_sms.sql. Put back the earlier edge function bale-bot and the page first. The log of what was sent stays.
drop function if exists neda_greet_sms_ready();
update neda_greet_settings set channels = array_remove(channels, 'sms');
alter table neda_occasions drop column if exists by_sms;
alter table neda_greet_settings drop column if exists sms_sender, drop column if exists sms_signature;
