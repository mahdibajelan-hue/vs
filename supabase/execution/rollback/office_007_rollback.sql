-- Rollback of office/007_session_chair.sql: session requests become meeting requests again; chair and secretary are dropped.
-- Re-run office/001_core.sql's ofc_request_to_meeting, office/003_bot_profile_menu.sql's ofc_bot_new_request and
-- office/006_meeting_invites.sql's ofc_queue_invites afterwards.
update ofc_requests set kind = 'meeting' where kind = 'session';
alter table ofc_requests drop constraint if exists ofc_requests_kind_check;
alter table ofc_requests add constraint ofc_requests_kind_check check (kind in ('meeting', 'call_back', 'message'));
alter table ofc_meetings drop column if exists chair;
alter table ofc_meetings drop column if exists secretary;
