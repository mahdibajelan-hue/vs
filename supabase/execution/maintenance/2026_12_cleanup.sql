-- Clean-up before the fresh install on the Arvan server (run once on the cloud database; not part of sql-updates.txt).
--
-- 1. One-off backup / staging copies and empty tables nothing uses are moved out of «public» into «zz_archive».
--    migrate-data.sh copies only «public», so they are not taken to the server; they stay restorable here
--    (rollback/2026_12_cleanup_rollback.sql moves them back).
-- 2. The change history of the demo projects (ex_audit, ex_register_history) is removed - about 75 MB.
--    The real projects (IGAT-9 53ea4e50…, Ahvaz 07b39e09…) and rows without a project are not touched.
--    Report versions (ex_report_versions) are kept: the version list of each report is read from them.
begin;

create schema if not exists zz_archive;
revoke all on schema zz_archive from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'comp_mcq_questions_backup_20261014', 'comp_mcq_questions_backup_20261015',
    'sg_bak_1408_criteria', 'sg_bak_1408_decisions', 'sg_bak_1408_deps', 'sg_bak_1408_durations', 'sg_bak_1408_history',
    'sg_bak_1408_objectives', 'sg_bak_1408_outputs', 'sg_bak_1408_phases', 'sg_bak_1408_project_items',
    'sg_bak_1408_project_phases', 'sg_bak_1408_schedule',
    'tmp_doc_map', 'demo_seed_staging',
    'chg_documents', 'chg_stage_reviews', 'im_task_updates', 'tm_cases', 'tm_case_updates', 'tm_project_issues']
  loop
    if to_regclass('public.' || quote_ident(t)) is not null then
      execute format('alter table public.%I set schema zz_archive', t);
    end if;
  end loop;
end $$;

-- demo projects: DEMO-42, its twin 5aa1afc2 and the Hamedan sample
delete from public.ex_audit where project_id in
  ('6b25ebd9-e2f7-4385-90e7-c954a0880232', '5aa1afc2-c569-4546-a07f-2ca4160c2e63', '5a0538d4-3e6a-5367-81fa-5158578db748');
delete from public.ex_register_history where project_id in
  ('6b25ebd9-e2f7-4385-90e7-c954a0880232', '5aa1afc2-c569-4546-a07f-2ca4160c2e63', '5a0538d4-3e6a-5367-81fa-5158578db748');

commit;
