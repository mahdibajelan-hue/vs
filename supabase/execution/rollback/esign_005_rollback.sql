-- Rollback of esign/005: the new checks stop; what was sealed stays readable (esg_seals, esg_light and the bucket are kept).
drop trigger if exists trg_esg_pst on pst_statements;
drop trigger if exists trg_esg_chg on chg_change_requests;
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule(jobid) from cron.job where jobname = 'esg-daily-anchor'; end if; end $$;
drop function if exists esg_verify(text, text);
-- then run again: esign/001 (esg_verify, esg_check_file, esg_new_code), 002, execution/080, office/017; the sign functions keep
-- their call of sec_require_step_up, which does nothing unless «second step before signing» is set.
