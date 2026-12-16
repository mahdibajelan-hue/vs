-- Rollback of supabase/office/010_minutes_signatures.sql
drop function if exists ofc_mn_signatures(uuid);
drop index if exists ofc_minutes_office_meeting_uq;
