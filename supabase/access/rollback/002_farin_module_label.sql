-- rollback access 002
begin;
update rasta_modules set label_fa = 'PipePulse' where key = 'pipepulse';
commit;
