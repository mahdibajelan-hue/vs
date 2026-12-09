-- Removes supabase/missions/004_staged_workflow_daily_logs.sql (run by hand only: ticket requests and nightly logs are
-- deleted). Missions in «ticket_request» go back to «pending_approval»; personal-car legs lose their transport.
-- ms_transition / ms_sign_form / ms_revoke_signatures_on_change return to their 003 versions: re-run
-- supabase/missions/003_form_signatures_corrections.sql after this.
begin;
alter table ms_missions disable trigger trg_ms_guard_mission_update;
update ms_missions set status = 'pending_approval' where status = 'ticket_request';
alter table ms_missions enable trigger trg_ms_guard_mission_update;
alter table ms_missions drop constraint if exists ms_missions_status_check;
alter table ms_missions add constraint ms_missions_status_check check (status in ('draft', 'pending_approval', 'returned', 'rejected', 'ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed', 'cancelled'));
update ms_legs set transport = null where transport = 'personal_car';
alter table ms_legs drop constraint if exists ms_legs_transport_check;
alter table ms_legs add constraint ms_legs_transport_check check (transport in ('air', 'rail', 'bus', 'company_car', 'contractor_car'));
alter table ms_legs drop column if exists deferred;
update ms_allowances set lodging_type = 'guesthouse' where lodging_type in ('company_facility', 'dormitory');
alter table ms_allowances drop constraint if exists ms_allowances_lodging_type_check;
alter table ms_allowances add constraint ms_allowances_lodging_type_check check (lodging_type in ('hotel', 'guesthouse', 'caravan'));
update ms_allowance_rules set rules = jsonb_set(rules, '{dayMode}', '"ceil"') where id = 1;
drop function if exists my_mission_notifications();
drop function if exists ms_request_return(uuid, date, text, text, text);
drop function if exists ms_issue_ticket_request(uuid, text);
drop function if exists ms_send_ticket_request(uuid, text);
drop function if exists ms_sign_form(uuid, text, text, uuid);
alter table ms_form_signatures drop column if exists request_id;
drop table if exists ms_daily_logs, ms_ticket_requests;
drop function if exists ms_daily_logs_touch(), ms_leg_needs_service(text);
commit;
