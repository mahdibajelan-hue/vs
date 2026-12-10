-- 026 — changing an issue is for the people who have a part in it; everyone on the project still reads it all.
--
-- Before: any member of the project (since access/004 also everyone in «ساختار و تیم») could change any issue of the
-- project — its title, description, actions, attachments, CAPA — although the app offers those buttons only to the issue's
-- people. Found in the 3-user review of the module (a plain team member renamed an issue they had no part in).
-- After (im_can_write_issue, used by every write policy of the issue's children, and the update policy of im_issues):
--   * the system admin and the managers of the issues project (im_can_manage);
--   * the issue's owner, pursuer, follow-up, approver and the person who registered it, and the extra people of im_issue_people;
--   * the executor / accountable / approver of one of its actions;
--   * members added to the project inside the issues module (im_project_members), as before.
-- Unchanged: every project member reads everything, registers new issues and proposes decisions; the stage, due date and
-- closing keep their own rules (im_transition, extension requests).
-- Idempotent. Rollback: rollback/026_write_by_role.sql

create or replace function im_can_write_issue(p_issue_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from im_issues i
    where i.id = p_issue_id and auth.uid() is not null and (
         is_admin_user()
      or im_can_manage(i.project_id)
      or auth.uid() in (i.owner_id, i.pursuer_id, i.follow_up_id, i.approver_id, i.created_by)
      or exists (select 1 from im_issue_people x where x.issue_id = i.id and x.user_id = auth.uid())
      or exists (select 1 from im_issue_tasks t where t.issue_id = i.id and auth.uid() in (t.executor_id, t.accountable_id, t.approver_id))
      or exists (select 1 from im_project_members m where m.project_id = i.project_id and m.user_id = auth.uid())));
$$;

drop policy if exists im_issues_update_member_or_assignee on im_issues;
create policy im_issues_update_member_or_assignee on im_issues for update to authenticated
  using (im_can_write_issue(id));

-- Registering a new issue failed with «duplicate key … idx_im_issues_code» whenever the counter behind the ISS-xxxxx code
-- was behind codes already used (sample data was loaded with its own codes: the counter stood at 183, the highest code at
-- 217). The counter now starts after the highest code in use.
select setval('im_issue_seq', greatest((select last_value from im_issue_seq),
  coalesce((select max(substring(code from '^ISS-(\d+)$')::bigint) from im_issues where code ~ '^ISS-\d+$'), 0),
  coalesce((select max(seq_no) from im_issues), 0)));
