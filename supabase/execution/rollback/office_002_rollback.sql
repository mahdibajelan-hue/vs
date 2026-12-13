-- Rollback of supabase/office/002_bot_gcal.sql (by hand only). Removes the Bale bot and Google Calendar parts; the
-- meetings keep their google_event_id columns (from 001). Puts back the 001 versions of ofc_role, the rules and the bell.
drop trigger if exists ofc_meetings_settle on ofc_meetings;
drop trigger if exists ofc_requests_outbox on ofc_requests;
drop trigger if exists ofc_meetings_outbox on ofc_meetings;
drop function if exists ofc_meeting_settles_request(), ofc_request_outbox(), ofc_meeting_outbox(), ofc_bale_new_code(), ofc_bale_status(), ofc_bale_unlink(),
  ofc_bot_act(bigint, text, uuid), ofc_bot_new_request(bigint, text, text, text, text, text, text, text), ofc_google_status(),
  ofc_gcal_mark(uuid, text, text, text), ofc_gcal_apply(jsonb), ofc_gcal_apply_x(jsonb), ofc_gcal_reset();
drop table if exists ofc_bale_links, ofc_bale_codes, ofc_bale_chats, ofc_bale_sent, ofc_outbox, ofc_kv, ofc_google, ofc_oauth_states;
-- then run the ofc_role(), ofc_stamp(), ofc_meetings_rules() and my_office_notifications() definitions of supabase/office/001_core.sql again,
-- and afterwards: drop function if exists ofc_notifications_for(uuid), ofc_is_system(), ofc_role_of(uuid);
