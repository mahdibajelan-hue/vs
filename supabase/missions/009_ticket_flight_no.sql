-- missions 009 — a flight number apart from the ticket number (the travel card shows both, one under the other).
-- Rollback: supabase/execution/rollback/missions_009_rollback.sql
alter table ms_tickets add column if not exists flight_no text not null default '';
