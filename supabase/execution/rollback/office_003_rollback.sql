-- Rollback of supabase/office/003_bot_profile_menu.sql (by hand only). The profile column stays (harmless);
-- put back the 8-argument ofc_bot_new_request and the ofc_request_outbox() of 002_bot_gcal.sql afterwards.
drop function if exists ofc_bot_cancel_request(bigint, text);
drop function if exists ofc_bot_new_request(bigint, text, text, text, text, text, text, text, text);
