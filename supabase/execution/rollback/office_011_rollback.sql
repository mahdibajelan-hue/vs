-- Rollback of supabase/office/011_invites_cards_chair.sql (then re-run 006 and 009 for the earlier function bodies)
drop trigger if exists ofc_meeting_card_stale on ofc_meetings;
drop function if exists ofc_meeting_card_stale();
drop function if exists ofc_invite_card(uuid, text);
drop function if exists ofc_request_to_meeting(uuid, timestamptz, timestamptz, text, text, text, boolean);
alter table ofc_invites drop column if exists honorific, drop column if exists position, drop column if exists org,
  drop column if exists formal, drop column if exists card_path, drop column if exists card_wait_until;
alter table ofc_meetings drop column if exists chair_id, drop column if exists secretary_id;
