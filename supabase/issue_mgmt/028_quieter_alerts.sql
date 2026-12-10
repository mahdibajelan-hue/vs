-- 028 — fewer, better-aimed alerts (3-user review of the module).
--   * «مسئلهٔ بی‌حرکت» (stale) made 615 of the 1,212 in-app alerts and went to the owner and the follow-up, with the
--     approver on escalation; the person who has to move the issue — the pursuer — now gets it, alone. The owner and the
--     follow-up still see stale issues in «برج کنترل → پیگیری و کنترل».
--   * E-mail was a default channel of every rule although no e-mail gateway is set up: 597 alerts waited in the queue
--     for ever. E-mail is taken off the rules (an admin adds it back per rule in «اعلان و تشدید» once a gateway is
--     configured) and the waiting e-mail rows are closed as «skipped — no gateway», so the delivery report stays true.
-- Idempotent. Rollback: rollback/028_quieter_alerts.sql

update im_notif_rules set recipients = '{pursuer}', escalate_to = '{}'
where key = 'stale' and (recipients <> '{pursuer}' or escalate_to <> '{}');

update im_notif_rules set channels = array_remove(channels, 'email') where 'email' = any (channels);

update im_notif_outbox set status = 'skipped', last_error = 'provider_not_configured:email'
where channel = 'email' and status = 'queued';
