-- Rollback for supabase/missions/022_bale_stage_notices.sql
drop table if exists ms_bale_event_sent;
drop index if exists ms_events_created_idx;
