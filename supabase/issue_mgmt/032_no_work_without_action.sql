-- 032 — «در حال انجام» needs somebody at work. The guard of 031 looked only at the step action_plan → in_progress and only when
-- `stage` itself was written: an issue sent back («returned») went on without an action, a write of the old `status` column
-- passed it by, and an action without a person or a date was enough. Now every way into in_progress asks for one live action
-- with a responsible person and a due date. Issues already in progress stay as they are.
-- Rollback: rollback/032_rollback.sql
create or replace function im_issue_sequence_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_rc text; v_n int; v_full int;
begin
  if new.stage is not distinct from old.stage then return new; end if;
  if new.stage = 'action_plan' and old.stage in ('analysis', 'reopened') then
    select coalesce(nullif(trim(r.root_cause), ''), '') into v_rc from im_rca r where r.issue_id = new.id;
    if coalesce(nullif(trim(new.root_cause_summary), ''), v_rc, '') = '' then raise exception 'root_cause_required'; end if;
  end if;
  if new.stage = 'in_progress' then
    select count(*), count(*) filter (where t.executor_id is not null and t.due_date is not null) into v_n, v_full from im_issue_tasks t where t.issue_id = new.id and t.status <> 'cancelled';
    if v_n = 0 then raise exception 'action_required'; end if;
    if v_full = 0 then raise exception 'action_person_and_date_required'; end if;
  end if;
  return new;
end $f$;
revoke all on function im_issue_sequence_guard() from public, anon, authenticated;
-- not «of stage»: im_issue_guard sets the stage from a write of the status
drop trigger if exists trg_01_im_issue_sequence on im_issues;
create trigger trg_01_im_issue_sequence before update on im_issues for each row execute function im_issue_sequence_guard();
