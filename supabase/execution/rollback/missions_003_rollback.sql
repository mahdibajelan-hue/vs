-- Removes supabase/missions/003_form_signatures_corrections.sql (run by hand only: form signatures are deleted).
-- ms_transition, ms_guard_mission_update, ms_can_edit_request and the ticket / mission-update policies return to
-- their 002 / schema.sql versions: re-run supabase/missions/002_travel_allowances.sql (idempotent) after this, then
-- the «section 67» block of supabase/schema.sql for ms_guard_mission_update.
begin;
drop trigger if exists ms_participants_resign on ms_participants;
drop trigger if exists ms_legs_resign on ms_legs;
drop trigger if exists ms_tickets_resign on ms_tickets;
drop trigger if exists ms_allowances_resign on ms_allowances;
drop function if exists ms_revoke_signatures_on_change();
drop function if exists ms_sign_form(uuid, text, text);
drop function if exists ms_unsign_form(uuid);
drop table if exists ms_form_signatures;
drop policy if exists "ms_missions_update" on ms_missions;
create policy "ms_missions_update" on ms_missions for update using (requester_id = auth.uid() or ms_is_manager());
commit;
