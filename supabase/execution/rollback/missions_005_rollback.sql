-- Rollback of supabase/missions/005_sign_to_act_report_privacy.sql: the report tables readable again by every viewer of
-- the mission, the sign-and-act function removed. (ms_sign_form keeps accepting doc 'request'; harmless.)
drop policy if exists ms_reports_select on ms_reports;
create policy ms_reports_select on ms_reports for select to authenticated using (ms_can_view(mission_id));
drop policy if exists ms_interviews_select on ms_interviews;
create policy ms_interviews_select on ms_interviews for select to authenticated using (ms_can_view(mission_id));
drop policy if exists ms_turns_select on ms_turns;
create policy ms_turns_select on ms_turns for select to authenticated using (ms_can_view(mission_id));
drop policy if exists ms_evidence_select on ms_evidence;
create policy ms_evidence_select on ms_evidence for select to authenticated using (ms_can_view(mission_id));
drop policy if exists ms_findings_select on ms_findings;
create policy ms_findings_select on ms_findings for select to authenticated using (ms_can_view(mission_id) and ((not confidential) or (not ms_is_interested(mission_id))));
drop policy if exists ms_daily_logs_sel on ms_daily_logs;
create policy ms_daily_logs_sel on ms_daily_logs for select to authenticated using (ms_can_view(mission_id));
drop function if exists ms_sign_step(uuid, text, text, uuid);
drop function if exists ms_can_view_report(uuid);
