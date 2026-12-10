-- access 002 — the system is called «فرین» (PipePulse was its old name): the piping-progress module's label in the
-- module list and the access matrix is «فرین پایپینگ». Only the shown label changes; the key 'pipepulse' stays.
-- Rollback: supabase/access/rollback/002_farin_module_label.sql
update rasta_modules set label_fa = 'فرین پایپینگ' where key = 'pipepulse' and label_fa is distinct from 'فرین پایپینگ';
