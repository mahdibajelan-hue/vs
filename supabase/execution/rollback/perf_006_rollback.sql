-- Rollback of supabase/perf/006_bell_inbox_one_call.sql (the app falls back to separate calls by itself).
drop function if exists my_notifications_all();
drop function if exists inbox_my_all();
