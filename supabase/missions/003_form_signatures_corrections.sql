-- ============================================================================
-- Missions 003 — signatures on the two official forms, and corrections by the system admin / Administrative Affairs
-- ============================================================================
-- 1. ms_form_signatures: a signature on «فرم درخواست تهیهٔ بلیت» (doc 'ticket') or «کلیم مأموریت اداری» (doc 'claim')
--    in one of four boxes. The image is copied from the signer's own sample signature (user_signatures) at signing
--    time, with name, position and time; rows are written only by ms_sign_form. A later change of the travellers,
--    routes or tickets (both forms) or of the allowances (claim form) revokes the signatures: the form is signed again.
-- 2. Administrative Affairs (the system admin already could, as a manager) may correct the travel data of a mission
--    that is not closed: times, transport, vehicle, companions, tickets.
-- 3. ms_transition('step_back'): the system admin / Administrative Affairs move a mission one workflow step back,
--    with a reason; the allowances then need a new approval and the forms new signatures.
-- Rollback: supabase/execution/rollback/missions_003_rollback.sql
-- ============================================================================

create table if not exists ms_form_signatures (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references ms_missions(id) on delete cascade,
  doc text not null check (doc in ('ticket', 'claim')),
  slot text not null check (slot in ('requester', 'manager', 'support', 'admin_affairs')),
  user_id uuid not null references profiles(id),
  name text not null default '',
  position text not null default '',
  image text not null check (image like 'data:image/png;base64,%'),
  signed_at timestamptz not null default now(),
  revoked_at timestamptz, revoked_by uuid, revoke_reason text not null default ''
);
create index if not exists ms_form_signatures_mission on ms_form_signatures(mission_id);
alter table ms_form_signatures enable row level security;
drop policy if exists ms_form_signatures_sel on ms_form_signatures;
create policy ms_form_signatures_sel on ms_form_signatures for select to authenticated using (ms_can_view(mission_id));
grant select on ms_form_signatures to authenticated;

-- who may sign which box: the applicant; the project executive (approver / manager); support; Administrative Affairs
create or replace function ms_sign_form(p_mission uuid, p_doc text, p_slot text)
returns uuid language plpgsql security definer set search_path = public as $$
declare m ms_missions%rowtype; v_img text; v_id uuid; v_ok boolean;
begin
  select * into m from ms_missions where id = p_mission;
  if not found or not ms_can_view(p_mission) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.status in ('cancelled', 'rejected') then raise exception 'not_signable'; end if;
  v_ok := case p_slot
    when 'requester' then m.requester_id = auth.uid()
    when 'manager' then (m.approver_id = auth.uid() or ms_is_manager()) and (m.requester_id <> auth.uid() or is_admin_user())
    when 'support' then ms_is_support()
    when 'admin_affairs' then ms_is_admin_affairs() and (m.requester_id <> auth.uid() or is_admin_user())
    else false end;
  if not coalesce(v_ok, false) or p_doc not in ('ticket', 'claim') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select image into v_img from user_signatures where user_id = auth.uid();
  if v_img is null then raise exception 'signature_required'; end if;
  update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'امضای دوباره'
   where mission_id = p_mission and doc = p_doc and slot = p_slot and revoked_at is null;
  insert into ms_form_signatures (mission_id, doc, slot, user_id, name, position, image)
  values (p_mission, p_doc, p_slot, auth.uid(), coalesce((select full_name from profiles where id = auth.uid()), ''),
          coalesce((select position_title from profiles where id = auth.uid()), ''), v_img)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function ms_sign_form(uuid, text, text) from public, anon;
grant execute on function ms_sign_form(uuid, text, text) to authenticated;

create or replace function ms_unsign_form(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'لغو توسط امضاکننده یا مدیر'
   where id = p_id and revoked_at is null and (user_id = auth.uid() or is_admin_user() or ms_is_admin_affairs());
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
end $$;
revoke all on function ms_unsign_form(uuid) from public, anon;
grant execute on function ms_unsign_form(uuid) to authenticated;

-- a change of the data under a signed form revokes its signatures
create or replace function ms_revoke_signatures_on_change() returns trigger language plpgsql security definer set search_path = public as $$
declare v_mission uuid;
begin
  v_mission := case when tg_op = 'DELETE' then old.mission_id else new.mission_id end;
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'updated_at' - 'updated_by') then return new; end if;
  -- approving the allowances (only the status changes) is what the signatures are for: it does not revoke them
  if tg_table_name = 'ms_allowances' and tg_op = 'UPDATE'
     and (to_jsonb(new) - 'status' - 'approved_by' - 'approved_at' - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'status' - 'approved_by' - 'approved_at' - 'updated_at' - 'updated_by') then
    return new;
  end if;
  update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'تغییر اطلاعات پس از امضا'
   where mission_id = v_mission and revoked_at is null and (tg_table_name <> 'ms_allowances' or doc = 'claim');
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function ms_revoke_signatures_on_change() from public, anon, authenticated;
drop trigger if exists ms_participants_resign on ms_participants;
create trigger ms_participants_resign after insert or update or delete on ms_participants for each row execute function ms_revoke_signatures_on_change();
drop trigger if exists ms_legs_resign on ms_legs;
create trigger ms_legs_resign after insert or update or delete on ms_legs for each row execute function ms_revoke_signatures_on_change();
drop trigger if exists ms_tickets_resign on ms_tickets;
create trigger ms_tickets_resign after insert or update or delete on ms_tickets for each row execute function ms_revoke_signatures_on_change();
drop trigger if exists ms_allowances_resign on ms_allowances;
create trigger ms_allowances_resign after insert or update or delete on ms_allowances for each row execute function ms_revoke_signatures_on_change();

-- corrections: Administrative Affairs edit the travel part of any mission that is not closed
create or replace function ms_can_edit_request(p_mission uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from ms_missions m where m.id = p_mission
    and ((m.requester_id = auth.uid() and m.status in ('draft', 'returned')) or ms_is_manager()
         or (ms_is_admin_affairs() and m.status not in ('claimed', 'cancelled', 'rejected'))));
$$;
drop policy if exists ms_tickets_write on ms_tickets;
create policy ms_tickets_write on ms_tickets for all to authenticated
  using ((ms_is_support() and ms_mission_status(mission_id) in ('ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim'))
         or (is_admin_user() and ms_mission_status(mission_id) not in ('cancelled', 'rejected')))
  with check ((ms_is_support() and ms_mission_status(mission_id) in ('ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim'))
         or (is_admin_user() and ms_mission_status(mission_id) not in ('cancelled', 'rejected')));
drop policy if exists "ms_missions_update" on ms_missions;
create policy "ms_missions_update" on ms_missions for update
  using (requester_id = auth.uid() or ms_is_manager() or ms_is_admin_affairs());

-- edit guard: Administrative Affairs may correct the request fields too (status still changes only through ms_transition)
create or replace function ms_guard_mission_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('ms.transition', true), '') = 'on' then
    new.updated_at := now();
    return new;
  end if;
  if new.status is distinct from old.status
     or new.approved_at is distinct from old.approved_at
     or new.final_approved_at is distinct from old.final_approved_at
     or new.claimed_at is distinct from old.claimed_at
     or new.ticket is distinct from old.ticket
     or new.ticket_issued_at is distinct from old.ticket_issued_at
     or new.ticket_issued_by is distinct from old.ticket_issued_by
     or new.admin_comment is distinct from old.admin_comment
     or new.claim_approved_by is distinct from old.claim_approved_by then
    raise exception 'status_change_via_transition_only';
  end if;
  -- The approver of a request must be someone holding the «مجری طرح» (executive) role.
  if new.approver_id is not null and new.approver_id is distinct from old.approver_id
     and not exists (select 1 from ms_roles where user_id = new.approver_id and role = 'executive') then
    raise exception 'approver_must_be_executive';
  end if;
  if not (ms_is_manager() or ms_is_admin_affairs()) then
    if new.requester_id is distinct from old.requester_id then raise exception 'forbidden'; end if;
    if old.status not in ('draft', 'returned') and (
         new.master_project_id is distinct from old.master_project_id
         or new.start_date is distinct from old.start_date or new.end_date is distinct from old.end_date
         or new.visit_type is distinct from old.visit_type
         or new.needs_ticket is distinct from old.needs_ticket or new.origin_city is distinct from old.origin_city
         or new.destination_city is distinct from old.destination_city
         or new.companions is distinct from old.companions
         or new.ticket_note is distinct from old.ticket_note) then
      raise exception 'request_locked';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- ms_transition: all earlier actions unchanged, plus «step_back»
create or replace function ms_transition(p_mission_id uuid, p_action text, p_comment text default '', p_data jsonb default '{}'::jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  m ms_missions%rowtype;
  v_new text;
  v_is_req boolean;
  v_is_mgr boolean;
  v_is_aa boolean;
  v_is_sup boolean;
  v_interested boolean;
  v_has_legs boolean;
  v_needs boolean;
begin
  select * into m from ms_missions where id = p_mission_id for update;
  if not found then raise exception 'mission_not_found'; end if;
  v_is_req := m.requester_id = auth.uid();
  v_interested := ms_is_interested(p_mission_id);
  v_is_mgr := (ms_is_manager() or m.approver_id = auth.uid()) and not v_interested;
  v_is_aa := ms_is_admin_affairs();
  v_is_sup := ms_is_support();
  if v_interested and not v_is_req then raise exception 'conflict_of_interest'; end if;
  if not (v_is_req or v_is_mgr or v_is_aa or v_is_sup) then raise exception 'forbidden'; end if;
  -- only legs planned through the new form (transport chosen) count; backfilled legacy legs keep the old behaviour
  v_has_legs := exists (select 1 from ms_legs where mission_id = m.id and transport is not null);
  v_needs := case when v_has_legs then exists (select 1 from ms_legs where mission_id = m.id and transport in ('air', 'rail', 'bus')) else m.needs_ticket end;

  if p_action = 'submit_request' and v_is_req and m.status in ('draft', 'returned') then
    if not exists (select 1 from ms_objectives where mission_id = m.id) then raise exception 'objectives_required'; end if;
    if (select count(*) from ms_legs l where l.mission_id = m.id and l.origin <> '' and l.destination <> '' and l.transport is not null
          and l.proposed_date is not null and l.proposed_time is not null) < 2 then raise exception 'legs_incomplete'; end if;
    v_new := 'pending_approval';
  elsif p_action = 'approve_request' and v_is_mgr and m.status = 'pending_approval' then
    if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
    v_new := case when v_needs then 'ticketing' else 'approved' end;
  elsif p_action = 'return_request' and v_is_mgr and m.status = 'pending_approval' then v_new := 'returned';
  elsif p_action = 'reject_request' and v_is_mgr and m.status = 'pending_approval' then v_new := 'rejected';
  elsif p_action = 'issue_ticket' and (v_is_aa or v_is_sup) and m.status = 'ticketing' then
    if v_has_legs and exists (
      select 1 from ms_legs l join ms_participants p on p.mission_id = l.mission_id
       where l.mission_id = m.id and l.transport in ('air', 'rail', 'bus')
         and not exists (select 1 from ms_tickets t where t.leg_id = l.id and t.participant_id = p.id and t.depart_date is not null and t.depart_time is not null)
    ) then raise exception 'tickets_incomplete'; end if;
    v_new := 'approved';
  elsif p_action = 'return_ticket' and (v_is_aa or v_is_sup) and m.status = 'ticketing' then v_new := 'returned';
  elsif p_action = 'start_debrief' and v_is_req and m.status = 'approved' then v_new := 'debrief';
  elsif p_action = 'submit_report' and v_is_req and m.status in ('debrief', 'revision_requested') then
    if not exists (select 1 from ms_reports where mission_id = m.id) then raise exception 'report_required'; end if;
    if not exists (select 1 from user_signatures where user_id = auth.uid()) then raise exception 'signature_required'; end if;
    v_new := 'report_review';
  elsif p_action = 'return_report' and v_is_mgr and m.status = 'report_review' then v_new := 'revision_requested';
  elsif p_action = 'approve_report' and v_is_mgr and m.status = 'report_review' then
    if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
    v_new := 'ready_for_claim';
  elsif p_action = 'approve_claim' and v_is_aa and m.status = 'ready_for_claim' then
    if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
    if v_has_legs and exists (select 1 from ms_participants p where p.mission_id = m.id
         and not exists (select 1 from ms_allowances a where a.participant_id = p.id and a.status = 'approved')) then
      raise exception 'allowances_not_approved';
    end if;
    v_new := 'claimed';
  elsif p_action = 'step_back' and (is_admin_user() or v_is_aa) and m.status in ('pending_approval', 'ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed') then
    -- system admin / Administrative Affairs move the mission one workflow step back to correct it (a reason is required)
    if coalesce(btrim(p_comment), '') = '' then raise exception 'comment_required'; end if;
    v_new := case m.status
      when 'pending_approval' then 'returned'
      when 'ticketing' then 'pending_approval'
      when 'approved' then case when v_needs then 'ticketing' else 'pending_approval' end
      when 'debrief' then 'approved'
      when 'report_review' then 'debrief'
      when 'revision_requested' then 'report_review'
      when 'ready_for_claim' then 'report_review'
      when 'claimed' then 'ready_for_claim'
    end;
  elsif p_action = 'cancel' and (v_is_req or v_is_mgr) and m.status in ('draft', 'pending_approval', 'returned', 'ticketing', 'approved') then v_new := 'cancelled';
  else
    raise exception 'invalid_transition';
  end if;

  perform set_config('ms.transition', 'on', true);
  update ms_missions set
    status = v_new,
    needs_ticket = v_needs,
    manager_comment = case when p_action in ('approve_request', 'return_request', 'reject_request', 'return_report', 'approve_report') then coalesce(p_comment, '') else manager_comment end,
    admin_comment = case when p_action in ('issue_ticket', 'return_ticket', 'approve_claim', 'step_back') then coalesce(p_comment, '') else admin_comment end,
    ticket = case when p_action = 'issue_ticket' and p_data <> '{}'::jsonb then p_data else ticket end,
    ticket_issued_at = case when p_action = 'issue_ticket' then now() else ticket_issued_at end,
    ticket_issued_by = case when p_action = 'issue_ticket' then auth.uid() else ticket_issued_by end,
    submitted_at = case when p_action = 'submit_request' then now() else submitted_at end,
    approved_at = case when p_action = 'approve_request' then now() else approved_at end,
    approver_id = case when p_action = 'approve_request' and approver_id is null then auth.uid() else approver_id end,
    debrief_started_at = case when p_action = 'start_debrief' then now() else debrief_started_at end,
    report_submitted_at = case when p_action = 'submit_report' then now() else report_submitted_at end,
    final_approved_at = case when p_action = 'approve_report' then now() when p_action = 'step_back' and m.status = 'ready_for_claim' then null else final_approved_at end,
    claimed_at = case when p_action = 'approve_claim' then now() when p_action = 'step_back' and m.status = 'claimed' then null else claimed_at end,
    claim_approved_by = case when p_action = 'approve_claim' then auth.uid() else claim_approved_by end
  where id = m.id;

  if p_action = 'submit_report' then
    update ms_reports set status = 'submitted', submitted_at = now(),
           signature = jsonb_build_object(
             'image', (select image from user_signatures where user_id = auth.uid()),
             'name', coalesce((select full_name from profiles where id = auth.uid()), ''),
             'position', m.requester_position,
             'signedAt', now())
     where mission_id = m.id and version = (select max(version) from ms_reports where mission_id = m.id);
  elsif p_action = 'return_report' then
    update ms_reports set status = 'returned'
     where mission_id = m.id and version = (select max(version) from ms_reports where mission_id = m.id);
  elsif p_action = 'approve_report' then
    update ms_reports set status = 'approved'
     where mission_id = m.id and version = (select max(version) from ms_reports where mission_id = m.id);
  elsif p_action = 'step_back' then
    -- the report goes back with the mission; the allowances need a new approval; the signed forms must be signed again
    if v_new = 'debrief' then
      update ms_reports set status = 'returned' where mission_id = m.id and version = (select max(version) from ms_reports where mission_id = m.id);
    elsif v_new = 'report_review' then
      update ms_reports set status = 'submitted' where mission_id = m.id and version = (select max(version) from ms_reports where mission_id = m.id);
    end if;
    if m.status in ('ready_for_claim', 'claimed') then
      update ms_allowances set status = 'draft', approved_by = null, approved_at = null where mission_id = m.id and status = 'approved';
    end if;
    update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'بازگشت به مرحلهٔ قبل: ' || p_comment
     where mission_id = m.id and revoked_at is null;
  end if;

  insert into ms_events (mission_id, actor_id, event, comment, detail)
  values (m.id, auth.uid(), p_action, coalesce(p_comment, ''), jsonb_build_object('from', m.status, 'to', v_new));
  perform set_config('ms.transition', 'off', true);
  return v_new;
end;
$$;
