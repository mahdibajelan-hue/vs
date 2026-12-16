-- Rollback of supabase/missions/020_claim_without_report.sql
drop trigger if exists ms_report_waive_back on ms_missions;
drop function if exists ms_report_waive_back();
drop function if exists ms_waive_report(uuid, text);
alter table ms_missions drop column if exists report_waived_at, drop column if exists report_waived_by,
  drop column if exists report_waived_reason, drop column if exists report_waived_from;
