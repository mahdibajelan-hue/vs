-- Rollback of office/008_minutes.sql (the minutes and resolutions centre).
-- The actions it created stay in the issues module (their follow-up issues have source 'meeting' and
-- source_ref_type 'ofc_minutes'); only the link back to the minutes goes.
drop trigger if exists trg_ofc_mn_task_sync on im_issue_tasks;
drop function if exists my_office_notifications();
alter function ofc_office_bell_core() rename to my_office_notifications;
grant execute on function my_office_notifications() to authenticated;
drop policy if exists office_minutes_read on storage.objects;
drop policy if exists office_minutes_write on storage.objects;
drop policy if exists ofc_log_minutes_sel on ofc_log;
drop table if exists ofc_minutes_versions, ofc_minutes_signs, ofc_minutes_resolutions, ofc_minutes_topics, ofc_minutes_people, ofc_minutes_projects, ofc_minutes, ofc_mn_counters, ofc_mn_settings cascade;
drop function if exists ofc_mn_bell(), ofc_mn_queue(), ofc_mn_access(), ofc_mn_source_of_task(uuid), ofc_mn_actions(uuid), ofc_mn_project_names(uuid[]), ofc_mn_projects(),
  ofc_mn_directory(), ofc_mn_task_sync(), ofc_mn_copy(uuid, boolean), ofc_mn_remind(uuid), ofc_mn_cancel(uuid, text), ofc_mn_new_version(uuid, text),
  ofc_mn_cancel_resolution(uuid, text), ofc_mn_amend_resolution(uuid, jsonb, text), ofc_mn_publish(uuid, text), ofc_mn_sign(uuid, boolean, text),
  ofc_mn_chair_decide(uuid, boolean, text), ofc_mn_submit(uuid), ofc_mn_problems(uuid), ofc_mn_ensure_task(uuid), ofc_mn_office_project(),
  ofc_mn_bale(uuid, text, text, jsonb), ofc_mn_step(uuid, text, text, text, uuid), ofc_minutes_log_delete(), ofc_minutes_res_rules(), ofc_minutes_child_rules(),
  ofc_minutes_rules(), ofc_mn_rpc(), ofc_mn_next_code(date), ofc_mn_jyear(date), ofc_mn_owner_of(text, uuid), ofc_mn_can_create(), ofc_mn_can_edit(uuid),
  ofc_mn_can_see(uuid), ofc_mn_is_boss(), ofc_mn_is_office(), ofc_mn_path_minutes(text);
