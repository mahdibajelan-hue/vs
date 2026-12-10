-- rollback missions 011 — back to the round of 010 (Administrative Affairs fill in the claim first):
-- re-run supabase/missions/010_claim_personal_flow.sql after this file (it restores ms_sign_step, the trigger and the
-- kartabl lines); this file restores the write policy of the claim items and moves open claims back to «calc».
begin;
drop policy if exists ms_allowances_write on ms_allowances;
create policy ms_allowances_write on ms_allowances for all to authenticated
  using (ms_is_admin_affairs() or (status = 'draft' and (ms_is_manager() or exists (select 1 from ms_missions m where m.id = ms_allowances.mission_id and m.approver_id = auth.uid()))))
  with check (ms_is_admin_affairs() or (status = 'draft' and (ms_is_manager() or exists (select 1 from ms_missions m where m.id = ms_allowances.mission_id and m.approver_id = auth.uid()))));
select set_config('ms.transition', 'on', true);
update ms_missions set claim_stage = 'calc' where status = 'ready_for_claim' and claim_stage = 'requester';
select set_config('ms.transition', '', true);
commit;
