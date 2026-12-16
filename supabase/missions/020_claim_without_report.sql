-- Missions 020 — the claim without the mission report.
-- With the project executive's or Administrative Affairs' approval, a mission whose trip has ended goes straight to
-- «کلیم هزینه‌های مأموریت اداری» without the report: the costs are calculated and settled through the usual claim round
-- (calc → requester → manager → admin_affairs → claimed). The approval, its reason and who gave it are kept on the
-- mission and in its history; a step back from the claim returns the mission to where it was.
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/missions_020_rollback.sql

alter table ms_missions add column if not exists report_waived_at timestamptz;
alter table ms_missions add column if not exists report_waived_by uuid references profiles(id) on delete set null;
alter table ms_missions add column if not exists report_waived_reason text;
alter table ms_missions add column if not exists report_waived_from text;

create or replace function ms_waive_report(p_mission uuid, p_reason text) returns text
language plpgsql security definer set search_path = public as $$
declare m ms_missions%rowtype; v_mgr boolean; v_aa boolean;
begin
  select * into m from ms_missions where id = p_mission for update;
  if not found then raise exception 'mission_not_found'; end if;
  v_mgr := (ms_is_manager() or m.approver_id = auth.uid()) and not ms_is_interested(p_mission);
  v_aa := ms_is_admin_affairs();
  if not (v_mgr or v_aa or is_admin_user()) then raise exception 'forbidden'; end if;
  if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
  if m.status not in ('approved', 'debrief', 'revision_requested', 'report_review') then raise exception 'invalid_transition'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'waive_reason_required'; end if;
  if m.end_date > (now() at time zone 'Asia/Tehran')::date then raise exception 'trip_not_finished'; end if;
  -- the return must be settled first (the claim counts the tickets of both ways)
  if exists (select 1 from ms_legs where mission_id = m.id and direction = 'back' and deferred)
     or exists (select 1 from ms_ticket_requests where mission_id = m.id and status in ('awaiting_signatures', 'sent')) then
    raise exception 'return_pending';
  end if;
  perform set_config('ms.transition', 'on', true);
  update ms_missions set status = 'ready_for_claim', report_waived_at = now(), report_waived_by = auth.uid(),
         report_waived_reason = btrim(p_reason), report_waived_from = m.status,
         admin_comment = case when v_aa then btrim(p_reason) else admin_comment end,
         manager_comment = case when v_mgr and not v_aa then btrim(p_reason) else manager_comment end
   where id = m.id;
  insert into ms_events (mission_id, actor_id, event, comment, detail)
  values (m.id, auth.uid(), 'waive_report', btrim(p_reason), jsonb_build_object('from', m.status, 'to', 'ready_for_claim'));
  perform set_config('ms.transition', 'off', true);
  return 'ready_for_claim';
end $$;
revoke execute on function ms_waive_report(uuid, text) from public, anon;
grant execute on function ms_waive_report(uuid, text) to authenticated;

-- a step back from the claim of a mission without a report returns it to where the report was waived
create or replace function ms_report_waive_back() returns trigger language plpgsql as $$
begin
  if old.report_waived_at is not null and old.status = 'ready_for_claim' and new.status = 'report_review' then
    new.status := coalesce(old.report_waived_from, 'debrief');
    if new.status = 'report_review' and not exists (select 1 from ms_reports where mission_id = new.id) then new.status := 'debrief'; end if;
    new.report_waived_at := null; new.report_waived_by := null; new.report_waived_reason := null; new.report_waived_from := null;
  end if;
  return new;
end $$;
drop trigger if exists ms_report_waive_back on ms_missions;
create trigger ms_report_waive_back before update of status on ms_missions for each row execute function ms_report_waive_back();
