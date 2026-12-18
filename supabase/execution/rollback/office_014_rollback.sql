-- Rollback for supabase/office/014_meeting_change_staff.sql
drop trigger if exists ofc_meetings_staff_outbox on ofc_meetings;
drop function if exists ofc_meeting_staff_outbox();
