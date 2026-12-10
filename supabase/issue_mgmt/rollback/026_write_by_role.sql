-- Rollback of issue_mgmt/026: every project member may change any issue of the project again.
create or replace function im_can_write_issue(p_issue_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from im_issues i
    where i.id = p_issue_id
      and (im_is_project_member(i.project_id) or is_admin_user()
           or i.pursuer_id = auth.uid() or i.approver_id = auth.uid() or i.owner_id = auth.uid() or i.follow_up_id = auth.uid()));
$$;
drop policy if exists im_issues_update_member_or_assignee on im_issues;
create policy im_issues_update_member_or_assignee on im_issues for update
  using (im_is_project_member(project_id) or pursuer_id = (select auth.uid()) or approver_id = (select auth.uid()) or is_admin_user());
