-- access 003 — the piping-progress module's label is «Farin Piping» (Latin, as the old name was); replaces the Persian
-- label set by 002. Only the shown label changes; the key 'pipepulse' stays. Rollback: rollback/003_farin_piping_label.sql
update rasta_modules set label_fa = 'Farin Piping' where key = 'pipepulse' and label_fa is distinct from 'Farin Piping';
