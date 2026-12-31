-- Back to the kinds before office/022. Only rows of the two new kinds change: they become «اقدام اجرایی», as they were kept before.
-- Signed minutes: check first that none carries them (select count(*) … join ofc_minutes m … where m.status = 'final'), the app of that version cannot name them.
update ofc_minutes_resolutions set rtype = 'executive_action' where rtype in ('resolution', 'commitment');
alter table ofc_minutes_resolutions drop constraint if exists ofc_minutes_resolutions_rtype_check;
alter table ofc_minutes_resolutions add constraint ofc_minutes_resolutions_rtype_check
  check (rtype in ('decision', 'agreement', 'executive_action', 'technical_action', 'contractual_action', 'review_request', 'referral', 'issue_fix', 'other'));
