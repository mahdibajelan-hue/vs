-- Rollback of issue_mgmt/028: stale alerts to owner and follow-up (approver on escalation) and e-mail on every rule again.
-- (the e-mail rows closed as skipped stay closed: they were never going to be sent)
update im_notif_rules set recipients = '{follow_up,owner}', escalate_to = '{approver}' where key = 'stale';
update im_notif_rules set channels = channels || '{email}'::text[] where not ('email' = any (channels)) and key <> 'stale';
