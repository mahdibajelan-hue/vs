-- Rollback for supabase/office/013_bale_log.sql
drop table if exists bale_log;
drop function if exists bale_log_fill();
