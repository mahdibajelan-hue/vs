-- Issues: the root-cause analysis can be saved, and an issue moves through its stages in order.
--
-- 1. im_rca had no unique key on issue_id, so the app's «save» (an upsert on issue_id) always failed with
--    «there is no unique or exclusion constraint matching the ON CONFLICT specification». One analysis per issue:
--    duplicates (if any) keep the latest row, then a unique index.
-- 2. Shortcuts that skipped stages are removed from the standard workflow (registered → in_progress, validated →
--    action_plan / in_progress, analysis → in_progress, reopened → in_progress), so the path is
--    registered → validated → analysis → action_plan → in_progress → resolution_review → (effectiveness_check) → closed.
-- 3. Each step needs its work done: an action plan needs a root cause, work starts only with at least one action.
-- Idempotent; no begin/commit (run by deploy/server/apply-sql-updates).

delete from im_rca r
 using im_rca n
 where r.issue_id = n.issue_id
   and (r.updated_at, r.id) < (n.updated_at, n.id);

create unique index if not exists im_rca_issue_uq on im_rca (issue_id);

delete from im_workflow_transitions
 where workflow_key = 'standard'
   and (from_stage, to_stage) in (('registered', 'in_progress'), ('validated', 'action_plan'), ('validated', 'in_progress'),
                                  ('analysis', 'in_progress'), ('reopened', 'in_progress'));

-- the work each step needs (after im_issue_guard has checked the transition and the role)
create or replace function im_issue_sequence_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rc text; v_n int;
begin
  if new.stage is not distinct from old.stage then return new; end if;
  if new.stage = 'action_plan' and old.stage in ('analysis', 'reopened') then
    select coalesce(nullif(trim(r.root_cause), ''), '') into v_rc from im_rca r where r.issue_id = new.id;
    if coalesce(nullif(trim(new.root_cause_summary), ''), v_rc, '') = '' then raise exception 'root_cause_required'; end if;
  end if;
  if new.stage = 'in_progress' and old.stage = 'action_plan' then
    select count(*) into v_n from im_issue_tasks t where t.issue_id = new.id and t.status <> 'cancelled';
    if v_n = 0 then raise exception 'action_required'; end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_01_im_issue_sequence on im_issues;
create trigger trg_01_im_issue_sequence before update of stage on im_issues
  for each row execute function im_issue_sequence_guard();
