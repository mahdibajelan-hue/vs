-- «مصوبه» and «تعهد» as kinds of their own among the resolutions of the minutes: what the meeting's assistant found keeps its kind when the secretary accepts it.
-- Until now both became «اقدام اجرایی». Nothing already stored changes.
alter table ofc_minutes_resolutions drop constraint if exists ofc_minutes_resolutions_rtype_check;
alter table ofc_minutes_resolutions add constraint ofc_minutes_resolutions_rtype_check
  check (rtype in ('resolution', 'commitment', 'decision', 'agreement', 'executive_action', 'technical_action', 'contractual_action', 'review_request', 'referral', 'issue_fix', 'other'));
