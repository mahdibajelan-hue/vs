-- Rollback of issue_mgmt/030: no manual reminders (the ones already sent stay in the outbox as evidence).
drop function if exists im_remind(uuid, text);
update im_notif_rules set is_active = false where key = 'manual_reminder';
