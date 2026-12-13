-- Rollback of supabase/office/001_core.sql (by hand only; deletes all office data).
-- Restores my_notifications_all() without the office source.
create or replace function my_notifications_all()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v jsonb := '{}'::jsonb; f text; r jsonb;
begin
  foreach f in array array['my_notifications', 'my_finance_notifications', 'my_land_notifications', 'cm_my_notifications', 'my_material_notifications',
                           'my_engineering_notifications', 'my_execution_notifications', 'my_supervision_notifications', 'my_mission_notifications'] loop
    begin
      execute format('select %I()', f) into r;
      v := v || jsonb_build_object(f, coalesce(r, '[]'::jsonb));
    exception when others then
      v := v || jsonb_build_object(f, null, f || '__error', sqlerrm);
    end;
  end loop;
  return v;
end $$;
drop policy if exists office_files_read on storage.objects;
drop policy if exists office_files_write on storage.objects;
drop function if exists my_office_notifications(), ofc_people(), ofc_housekeep(), ofc_decide_change(uuid, boolean, text),
  ofc_propose_change(uuid, text, timestamptz, timestamptz, text), ofc_request_to_meeting(uuid, timestamptz, timestamptz, text, text, text),
  ofc_missions(date, date), ofc_busy(timestamptz, timestamptz);
drop table if exists ofc_log, ofc_items cascade;
alter table if exists ofc_requests drop constraint if exists ofc_requests_meeting_fk;
drop table if exists ofc_meetings, ofc_requests, ofc_settings cascade;
drop function if exists ofc_stamp(), ofc_meetings_rules(), ofc_items_rules(), ofc_requests_rules(), ofc_log_change(), ofc_settings_rules(), ofc_settings_log(), ofc_role();
drop sequence if exists ofc_request_seq, ofc_meeting_seq, ofc_item_seq;
delete from rasta_permissions where module_key = 'office';
delete from rasta_modules where key = 'office';
