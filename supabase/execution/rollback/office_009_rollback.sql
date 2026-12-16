-- Rollback of supabase/office/009_office_directive.sql
do $d$ begin
  if exists (select 1 from pg_proc where proname = 'ofc_office_bell_core' and pronamespace = 'public'::regnamespace) then
    execute $q$create or replace function ofc_office_bell_core() returns jsonb language sql stable security definer set search_path = public as $f$ select ofc_notifications_for(auth.uid()) $f$$q$;
  else
    execute $q$create or replace function my_office_notifications() returns jsonb language sql stable security definer set search_path = public as $f$ select ofc_notifications_for(auth.uid()) $f$$q$;
  end if;
end $d$;
drop function if exists ofc_queue_brief();
drop function if exists ofc_directive_items(uuid);
drop function if exists ofc_projects();
-- ofc_request_to_meeting: re-run supabase/office/007_session_chair.sql to restore the earlier body
alter table ofc_meetings drop column if exists priority_class, drop column if exists organizer, drop column if exists attendance_need,
  drop column if exists project_id, drop column if exists committee_id, drop column if exists brief_needed, drop column if exists brief_received;
alter table ofc_requests drop column if exists requester_type, drop column if exists topic_kind, drop column if exists project_id,
  drop column if exists urgent_reasons, drop column if exists checklist, drop column if exists brief_received;
drop table if exists ofc_committees;
drop sequence if exists ofc_committee_seq;
alter table ofc_settings drop column if exists day_blocks, drop column if exists review_projects, drop column if exists review_per_month,
  drop column if exists brief_hours, drop column if exists bale_brief;
