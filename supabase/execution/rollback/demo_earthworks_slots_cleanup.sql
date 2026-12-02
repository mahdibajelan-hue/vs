-- rollback of seed/demo_earthworks_slots.sql (only slots no signature uses yet)
delete from ex_sign_slots s where s.form_key in ('route', 'trench')
  and (s.project_id = '6b25ebd9-e2f7-4385-90e7-c954a0880232' or s.project_id::text like '5aa1afc2%')
  and not exists (select 1 from ex_report_signatures g join ex_reports r on r.id = g.report_id where r.project_id = s.project_id and r.form_key = s.form_key and g.slot_key = s.slot_key);
