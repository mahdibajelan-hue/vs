-- Undoes supabase/missions/002_travel_allowances.sql (run by hand only: travellers, trips, tickets, allowances and
-- personnel data are deleted). ms_transition, ms_can_view and the missions select policy go back to schema.sql §61–67:
-- re-run their last definitions from supabase/schema.sql after this file.
begin;
drop policy if exists ms_tickets_obj_read on storage.objects;
drop policy if exists ms_tickets_obj_write on storage.objects;
delete from storage.objects where bucket_id = 'ms-tickets';
delete from storage.buckets where id = 'ms-tickets';
drop trigger if exists trg_ms_missions_log on ms_missions;
drop trigger if exists trg_ms_add_requester on ms_missions;
drop table if exists ms_change_log, ms_allowances, ms_allowance_rules, ms_tickets, ms_legs, ms_participants;
drop function if exists ms_approve_allowances(uuid), ms_participant_identity(uuid), ms_change_log_fn(), ms_touch(),
  ms_add_requester_participant(), ms_participant_clean(), ms_mission_status(uuid), ms_can_edit_request(uuid), ms_path_mission(text), ms_is_support();
delete from ms_roles where role = 'support';
alter table ms_roles drop constraint if exists ms_roles_role_check;
alter table ms_roles add constraint ms_roles_role_check check (role in ('executive', 'admin_affairs', 'employee'));
drop table if exists user_hr_info;
commit;
