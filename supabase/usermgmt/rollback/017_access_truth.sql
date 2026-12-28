-- Undo of usermgmt 017: the reading functions, the nightly comparison and its results. Nobody's access depends on them.
drop function if exists um_access_truth_many(uuid[]);
do $c$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule(jobid) from cron.job where jobname = 'um-access-probe'; end if; end $c$;
drop function if exists um_access_probe(int), um_access_truth(uuid), um_truth_rows(uuid), um_real_level(boolean, boolean, boolean, boolean, boolean), um_plain_level(text);
drop table if exists um_access_checks, um_access_runs;
notify pgrst, 'reload schema';
