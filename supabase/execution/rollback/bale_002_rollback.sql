-- Rollback of supabase/bale/002_greetings.sql (drops the greetings, their texts and their log)
drop function if exists neda_greet_people_list();
drop table if exists neda_greet_log;
drop table if exists neda_greet_people;
drop table if exists neda_greet_texts;
drop table if exists neda_occasion_dates;
drop table if exists neda_occasions;
drop table if exists neda_greet_settings;
