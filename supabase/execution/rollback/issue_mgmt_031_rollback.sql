-- rollback of supabase/issue_mgmt/031_rca_unique_and_sequence.sql
drop trigger if exists trg_01_im_issue_sequence on im_issues;
drop function if exists im_issue_sequence_guard();
insert into im_workflow_transitions (workflow_key, from_stage, to_stage, requires_reason, allowed_roles) values
  ('standard', 'registered', 'in_progress', false, '{admin,owner,pursuer,follow_up}'),
  ('standard', 'validated', 'action_plan', false, '{admin,owner,follow_up,pursuer}'),
  ('standard', 'validated', 'in_progress', false, '{admin,owner,pursuer,follow_up}'),
  ('standard', 'analysis', 'in_progress', false, '{admin,owner,follow_up,pursuer}'),
  ('standard', 'reopened', 'in_progress', false, '{admin,owner,pursuer,follow_up}')
on conflict do nothing;
drop index if exists im_rca_issue_uq;
