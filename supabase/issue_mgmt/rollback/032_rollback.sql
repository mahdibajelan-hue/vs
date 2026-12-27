create or replace function im_issue_sequence_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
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
end $f$;
drop trigger if exists trg_01_im_issue_sequence on im_issues;
create trigger trg_01_im_issue_sequence before update of stage on im_issues for each row execute function im_issue_sequence_guard();
