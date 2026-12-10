-- rollback access 003
begin;
update rasta_modules set label_fa = 'فرین پایپینگ' where key = 'pipepulse';
commit;
