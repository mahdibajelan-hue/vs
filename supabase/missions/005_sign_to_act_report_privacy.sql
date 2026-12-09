-- Missions 005 — every step is taken by signing the paper, and the visit report is private.
--
-- 1. «فرم درخواست مأموریت» (doc 'request'): the applicant signs it to send it, the project executive signs it to
--    approve it. Their two signatures are carried onto the first ticket request form, so Administrative Affairs only
--    add theirs and send it to support.
-- 2. ms_sign_step(mission, step, comment, request): sign and move the workflow in one transaction —
--    submit (applicant) · approve (executive) · send_tickets (Administrative Affairs) · approve_claim (Administrative
--    Affairs). Returning, rejecting and cancelling stay ms_transition actions with a reason.
-- 3. The report and everything gathered for it (interview, conversation, findings, evidence) is visible only to the
--    applicant, the project executive(s) and the system admin — not to Administrative Affairs or support.
-- Idempotent; no begin/commit of its own (run by deploy/server/sql-updates.txt). Rollback: supabase/execution/rollback/missions_005_rollback.sql

alter table ms_form_signatures drop constraint if exists ms_form_signatures_doc_check;
alter table ms_form_signatures add constraint ms_form_signatures_doc_check check (doc in ('request', 'ticket', 'claim'));

-- ── signing a form (now also the request form)
create or replace function ms_sign_form(p_mission uuid, p_doc text, p_slot text, p_request uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare m ms_missions%rowtype; v_img text; v_id uuid; v_ok boolean; v_req ms_ticket_requests%rowtype;
begin
  select * into m from ms_missions where id = p_mission;
  if not found or not ms_can_view(p_mission) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.status in ('cancelled', 'rejected') then raise exception 'not_signable'; end if;
  if p_doc = 'ticket' then
    select * into v_req from ms_ticket_requests where id = p_request and mission_id = p_mission;
    if not found then raise exception 'request_not_found'; end if;
    if v_req.status <> 'awaiting_signatures' then raise exception 'request_already_sent'; end if;
  elsif p_doc = 'request' then
    if p_slot not in ('requester', 'manager') then raise exception 'not_allowed' using errcode = '42501'; end if;
  elsif p_doc <> 'claim' then raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_ok := case p_slot
    when 'requester' then m.requester_id = auth.uid()
    when 'manager' then (m.approver_id = auth.uid() or ms_is_manager()) and (m.requester_id <> auth.uid() or is_admin_user())
    when 'support' then ms_is_support()
    when 'admin_affairs' then ms_is_admin_affairs() and (m.requester_id <> auth.uid() or is_admin_user())
    else false end;
  if not coalesce(v_ok, false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select image into v_img from user_signatures where user_id = auth.uid();
  if v_img is null then raise exception 'signature_required'; end if;
  update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'امضای دوباره'
   where mission_id = p_mission and doc = p_doc and slot = p_slot and revoked_at is null and request_id is not distinct from (case when p_doc = 'ticket' then p_request end);
  insert into ms_form_signatures (mission_id, doc, slot, user_id, name, position, image, request_id)
  values (p_mission, p_doc, p_slot, auth.uid(), coalesce((select full_name from profiles where id = auth.uid()), ''),
          coalesce((select position_title from profiles where id = auth.uid()), ''), v_img, case when p_doc = 'ticket' then p_request end)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function ms_sign_form(uuid, text, text, uuid) from public, anon;
grant execute on function ms_sign_form(uuid, text, text, uuid) to authenticated;

-- ── sign and act
create or replace function ms_sign_step(p_mission uuid, p_step text, p_comment text default '', p_request uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare m ms_missions%rowtype; v_new text; v_req uuid;
begin
  select * into m from ms_missions where id = p_mission;
  if not found then raise exception 'mission_not_found'; end if;

  if p_step = 'submit' then
    if m.status not in ('draft', 'returned') then raise exception 'invalid_transition'; end if;
    perform ms_sign_form(p_mission, 'request', 'requester');
    return ms_transition(p_mission, 'submit_request', coalesce(p_comment, ''));

  elsif p_step = 'approve' then
    if m.status <> 'pending_approval' then raise exception 'invalid_transition'; end if;
    perform ms_sign_form(p_mission, 'request', 'manager');
    v_new := ms_transition(p_mission, 'approve_request', coalesce(p_comment, ''));
    -- the applicant and the executive signed the request: their signatures stand on the first ticket request form
    select id into v_req from ms_ticket_requests where mission_id = p_mission and status = 'awaiting_signatures' order by seq limit 1;
    if v_req is not null then
      update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'از فرم درخواست مأموریت'
       where request_id = v_req and doc = 'ticket' and slot in ('requester', 'manager') and revoked_at is null;
      insert into ms_form_signatures (mission_id, doc, slot, user_id, name, position, image, request_id, signed_at)
      select mission_id, 'ticket', slot, user_id, name, position, image, v_req, signed_at
        from ms_form_signatures where mission_id = p_mission and doc = 'request' and slot in ('requester', 'manager') and revoked_at is null;
    end if;
    return v_new;

  elsif p_step = 'send_tickets' then
    if p_request is null then
      select id into p_request from ms_ticket_requests where mission_id = p_mission and status = 'awaiting_signatures' order by seq limit 1;
    end if;
    perform ms_sign_form(p_mission, 'ticket', 'admin_affairs', p_request);
    return ms_send_ticket_request(p_request, coalesce(p_comment, ''));

  elsif p_step = 'approve_claim' then
    if m.status <> 'ready_for_claim' then raise exception 'invalid_transition'; end if;
    perform ms_sign_form(p_mission, 'claim', 'admin_affairs');
    if exists (select 1 from ms_allowances where mission_id = p_mission and status = 'draft') or not exists (select 1 from ms_allowances where mission_id = p_mission) then
      perform ms_approve_allowances(p_mission);
    end if;
    return ms_transition(p_mission, 'approve_claim', coalesce(p_comment, ''));
  end if;
  raise exception 'invalid_transition';
end $$;
revoke all on function ms_sign_step(uuid, text, text, uuid) from public, anon;
grant execute on function ms_sign_step(uuid, text, text, uuid) to authenticated;

-- ── the visit report is private: the applicant, the project executive(s) and the system admin
create or replace function ms_can_view_report(p_mission_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select ms_can_view(p_mission_id) and exists (
    select 1 from ms_missions m where m.id = p_mission_id and (m.requester_id = auth.uid() or m.approver_id = auth.uid() or ms_is_manager())
  );
$$;
revoke all on function ms_can_view_report(uuid) from public, anon;
grant execute on function ms_can_view_report(uuid) to authenticated;

drop policy if exists ms_reports_select on ms_reports;
create policy ms_reports_select on ms_reports for select to authenticated using (ms_can_view_report(mission_id));
drop policy if exists ms_interviews_select on ms_interviews;
create policy ms_interviews_select on ms_interviews for select to authenticated using (ms_can_view_report(mission_id));
drop policy if exists ms_turns_select on ms_turns;
create policy ms_turns_select on ms_turns for select to authenticated using (ms_can_view_report(mission_id));
drop policy if exists ms_evidence_select on ms_evidence;
create policy ms_evidence_select on ms_evidence for select to authenticated using (ms_can_view_report(mission_id));
drop policy if exists ms_findings_select on ms_findings;
create policy ms_findings_select on ms_findings for select to authenticated
  using (ms_can_view_report(mission_id) and ((not confidential) or (not ms_is_interested(mission_id))));
drop policy if exists ms_daily_logs_sel on ms_daily_logs;
create policy ms_daily_logs_sel on ms_daily_logs for select to authenticated using (ms_can_view_report(mission_id));
