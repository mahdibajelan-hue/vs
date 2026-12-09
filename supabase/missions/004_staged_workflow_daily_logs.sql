-- ============================================================================
-- Missions 004 — the request in time order
-- ============================================================================
--   applicant submits → project executive approves → Administrative Affairs prepares the ticket request form, which the
--   applicant, the project executive and Administrative Affairs must all sign, and sends it to support → support books
--   the tickets / car and records them → the applicant is notified → nightly reports during the trip → debrief report →
--   executive approves the report → claim (کلیم مأموریت اداری) computed and approved by Administrative Affairs.
--
-- * new mission status «ticket_request» (Administrative Affairs prepares and sends the ticket request)
-- * ms_ticket_requests: one row per ticket request form. The first is made when the request is approved; when the
--   return was left open (one-way ticket, «deferred» back leg) the applicant later asks for the return on the same
--   mission (ms_request_return): a second request with its own signatures. There is still one claim per mission.
-- * ticket-form signatures belong to a request (ms_form_signatures.request_id); all three are needed to send it
-- * transport «personal_car» (no ticket, no support step)
-- * allowance days = calendar days from the first to the last day of the mission (rules: dayMode 'calendar')
-- * lodging types: hotel (personal), company facility, dormitory, caravan, guesthouse
-- * ms_daily_logs: the applicant's nightly report of each day of the trip
-- * my_mission_notifications(): the mission items of the kartabl, by role and stage (incl. the 20:00 nightly reminder)
-- Rollback: supabase/execution/rollback/missions_004_rollback.sql
-- ============================================================================

alter table ms_missions drop constraint if exists ms_missions_status_check;
alter table ms_missions add constraint ms_missions_status_check check (status in ('draft', 'pending_approval', 'returned', 'rejected', 'ticket_request', 'ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed', 'cancelled'));

alter table ms_legs drop constraint if exists ms_legs_transport_check;
alter table ms_legs add constraint ms_legs_transport_check check (transport in ('air', 'rail', 'bus', 'company_car', 'contractor_car', 'personal_car'));
-- the return is left open: its date is an estimate and its ticket is asked for later (ms_request_return)
alter table ms_legs add column if not exists deferred boolean not null default false;

alter table ms_allowances drop constraint if exists ms_allowances_lodging_type_check;
update ms_allowances set lodging_type = 'hotel' where lodging_type not in ('hotel', 'company_facility', 'dormitory', 'caravan', 'guesthouse');
alter table ms_allowances add constraint ms_allowances_lodging_type_check check (lodging_type in ('hotel', 'company_facility', 'dormitory', 'caravan', 'guesthouse'));

-- days by calendar days (the first and last day count), as the company rules say
update ms_allowance_rules set rules = jsonb_set(rules, '{dayMode}', '"calendar"') where id = 1;

create table if not exists ms_ticket_requests (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references ms_missions(id) on delete cascade,
  seq int not null check (seq > 0),
  directions text[] not null check (directions <@ array['out', 'back']::text[] and cardinality(directions) > 0),
  status text not null default 'awaiting_signatures' check (status in ('awaiting_signatures', 'sent', 'issued', 'cancelled')),
  note text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  sent_by uuid, sent_at timestamptz, issued_by uuid, issued_at timestamptz, issue_note text not null default '',
  unique (mission_id, seq)
);
alter table ms_ticket_requests enable row level security;
drop policy if exists ms_ticket_requests_sel on ms_ticket_requests;
create policy ms_ticket_requests_sel on ms_ticket_requests for select to authenticated using (ms_can_view(mission_id));
grant select on ms_ticket_requests to authenticated;

alter table ms_form_signatures add column if not exists request_id uuid references ms_ticket_requests(id) on delete cascade;

create table if not exists ms_daily_logs (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references ms_missions(id) on delete cascade,
  day date not null,
  done text not null default '', meetings text not null default '', issues text not null default '',
  decisions text not null default '', tomorrow text not null default '',
  voice boolean not null default false,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (mission_id, day)
);
alter table ms_daily_logs enable row level security;
drop policy if exists ms_daily_logs_sel on ms_daily_logs;
create policy ms_daily_logs_sel on ms_daily_logs for select to authenticated using (ms_can_view(mission_id));
drop policy if exists ms_daily_logs_write on ms_daily_logs;
create policy ms_daily_logs_write on ms_daily_logs for all to authenticated
  using (exists (select 1 from ms_missions m where m.id = mission_id and m.requester_id = auth.uid() and m.status in ('approved', 'debrief', 'revision_requested')))
  with check (exists (select 1 from ms_missions m where m.id = mission_id and m.requester_id = auth.uid() and m.status in ('approved', 'debrief', 'revision_requested')));
grant select, insert, update, delete on ms_daily_logs to authenticated;
drop trigger if exists ms_daily_logs_touch on ms_daily_logs;
create or replace function ms_daily_logs_touch() returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
create trigger ms_daily_logs_touch before update on ms_daily_logs for each row execute function ms_daily_logs_touch();

-- legs that need Administrative Affairs and support (a ticket, or a car with a driver); a personal car needs neither
create or replace function ms_leg_needs_service(p_transport text) returns boolean language sql immutable as $$
  select p_transport in ('air', 'rail', 'bus', 'company_car', 'contractor_car')
$$;

-- ── signatures: the ticket form is signed per request; it can only be signed while the request waits for signatures
drop function if exists ms_sign_form(uuid, text, text);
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

-- a change of the travellers or routes revokes the signatures of the ticket requests not yet sent and of the claim;
-- tickets and allowances change the claim only (booking the tickets is what the request asked for)
create or replace function ms_revoke_signatures_on_change() returns trigger language plpgsql security definer set search_path = public as $$
declare v_mission uuid;
begin
  v_mission := case when tg_op = 'DELETE' then old.mission_id else new.mission_id end;
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'updated_at' - 'updated_by') then return new; end if;
  if tg_table_name = 'ms_allowances' and tg_op = 'UPDATE'
     and (to_jsonb(new) - 'status' - 'approved_by' - 'approved_at' - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'status' - 'approved_by' - 'approved_at' - 'updated_at' - 'updated_by') then
    return new;
  end if;
  update ms_form_signatures s set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'تغییر اطلاعات پس از امضا'
   where s.mission_id = v_mission and s.revoked_at is null
     and (s.doc = 'claim'
          or (tg_table_name in ('ms_participants', 'ms_legs') and s.doc = 'ticket'
              and exists (select 1 from ms_ticket_requests r where r.id = s.request_id and r.status = 'awaiting_signatures')));
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- ── Administrative Affairs sends a fully signed request to support
create or replace function ms_send_ticket_request(p_request uuid, p_note text default '')
returns text language plpgsql security definer set search_path = public as $$
declare r ms_ticket_requests%rowtype; m ms_missions%rowtype; v_missing text;
begin
  select * into r from ms_ticket_requests where id = p_request for update;
  if not found then raise exception 'request_not_found'; end if;
  if not ms_is_admin_affairs() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.status <> 'awaiting_signatures' then raise exception 'request_already_sent'; end if;
  select string_agg(x, ',') into v_missing from unnest(array['requester', 'manager', 'admin_affairs']) x
   where not exists (select 1 from ms_form_signatures s where s.request_id = r.id and s.slot = x and s.revoked_at is null);
  if v_missing is not null then raise exception 'signatures_missing:%', v_missing; end if;
  update ms_ticket_requests set status = 'sent', sent_by = auth.uid(), sent_at = now(), note = coalesce(p_note, note) where id = r.id;
  select * into m from ms_missions where id = r.mission_id for update;
  if m.status = 'ticket_request' then
    perform set_config('ms.transition', 'on', true);
    update ms_missions set status = 'ticketing', admin_comment = coalesce(p_note, '') where id = m.id;
    perform set_config('ms.transition', 'off', true);
  end if;
  insert into ms_events (mission_id, actor_id, event, comment, detail)
  values (r.mission_id, auth.uid(), 'send_ticket_request', coalesce(p_note, ''), jsonb_build_object('request', r.id, 'seq', r.seq, 'directions', r.directions, 'from', m.status, 'to', case when m.status = 'ticket_request' then 'ticketing' else m.status end));
  return 'sent';
end $$;
revoke all on function ms_send_ticket_request(uuid, text) from public, anon;
grant execute on function ms_send_ticket_request(uuid, text) to authenticated;

-- ── support records the tickets / car and closes the request; the applicant is notified (kartabl + event)
create or replace function ms_issue_ticket_request(p_request uuid, p_note text default '')
returns text language plpgsql security definer set search_path = public as $$
declare r ms_ticket_requests%rowtype; m ms_missions%rowtype;
begin
  select * into r from ms_ticket_requests where id = p_request for update;
  if not found then raise exception 'request_not_found'; end if;
  if not ms_is_support() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.status <> 'sent' then raise exception 'request_not_sent'; end if;
  if exists (
    select 1 from ms_legs l join ms_participants p on p.mission_id = l.mission_id
     where l.mission_id = r.mission_id and l.direction = any (r.directions) and l.transport in ('air', 'rail', 'bus')
       and not exists (select 1 from ms_tickets t where t.leg_id = l.id and t.participant_id = p.id and t.depart_date is not null and t.depart_time is not null)
  ) then raise exception 'tickets_incomplete'; end if;
  if exists (select 1 from ms_legs l where l.mission_id = r.mission_id and l.direction = any (r.directions) and l.transport in ('company_car', 'contractor_car')
              and coalesce(btrim(l.vehicle ->> 'supplier'), '') = '') then raise exception 'vehicle_incomplete'; end if;
  update ms_ticket_requests set status = 'issued', issued_by = auth.uid(), issued_at = now(), issue_note = coalesce(p_note, '') where id = r.id;
  select * into m from ms_missions where id = r.mission_id for update;
  perform set_config('ms.transition', 'on', true);
  update ms_missions set status = case when status = 'ticketing' then 'approved' else status end,
         ticket_issued_at = now(), ticket_issued_by = auth.uid(), admin_comment = coalesce(p_note, '') where id = m.id;
  perform set_config('ms.transition', 'off', true);
  insert into ms_events (mission_id, actor_id, event, comment, detail)
  values (r.mission_id, auth.uid(), 'issue_ticket', coalesce(p_note, ''), jsonb_build_object('request', r.id, 'seq', r.seq, 'directions', r.directions, 'from', m.status, 'to', case when m.status = 'ticketing' then 'approved' else m.status end));
  return 'issued';
end $$;
revoke all on function ms_issue_ticket_request(uuid, text) from public, anon;
grant execute on function ms_issue_ticket_request(uuid, text) to authenticated;

-- ── the applicant asks for the return that was left open, on the same mission (a second ticket request)
create or replace function ms_request_return(p_mission uuid, p_date date, p_time text, p_transport text, p_note text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare m ms_missions%rowtype; v_id uuid;
begin
  select * into m from ms_missions where id = p_mission for update;
  if not found then raise exception 'mission_not_found'; end if;
  if m.requester_id <> auth.uid() and not (is_admin_user() or ms_is_admin_affairs()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.status not in ('approved', 'debrief', 'revision_requested') then raise exception 'invalid_transition'; end if;
  if not exists (select 1 from ms_legs where mission_id = p_mission and direction = 'back' and deferred) then raise exception 'return_not_deferred'; end if;
  if p_date is null or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or p_transport is null then raise exception 'legs_incomplete'; end if;
  update ms_legs set proposed_date = p_date, proposed_time = p_time, transport = p_transport, deferred = false,
         note = case when coalesce(btrim(p_note), '') = '' then note else p_note end
   where mission_id = p_mission and direction = 'back';
  perform set_config('ms.transition', 'on', true);
  update ms_missions set end_date = greatest(start_date, p_date) where id = p_mission;
  perform set_config('ms.transition', 'off', true);
  if ms_leg_needs_service(p_transport) then
    insert into ms_ticket_requests (mission_id, seq, directions, note)
    values (p_mission, coalesce((select max(seq) from ms_ticket_requests where mission_id = p_mission), 0) + 1, array['back'], coalesce(p_note, ''))
    returning id into v_id;
  end if;
  insert into ms_events (mission_id, actor_id, event, comment, detail)
  values (p_mission, auth.uid(), 'request_return', coalesce(p_note, ''), jsonb_build_object('date', p_date, 'time', p_time, 'transport', p_transport, 'request', v_id));
  return v_id;
end $$;
revoke all on function ms_request_return(uuid, date, text, text, text) from public, anon;
grant execute on function ms_request_return(uuid, date, text, text, text) to authenticated;


-- ms_transition: «ticket_request» after approval, open returns, return_pending before the report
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
  v_has_req boolean;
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
  -- legs needing Administrative Affairs and support: a ticket or a car with a driver (a personal car or a return left open need neither now)
  v_needs := case when v_has_legs then exists (select 1 from ms_legs where mission_id = m.id and ms_leg_needs_service(transport) and not deferred) else m.needs_ticket end;
  v_has_req := exists (select 1 from ms_ticket_requests where mission_id = m.id and status <> 'cancelled');

  if p_action = 'submit_request' and v_is_req and m.status in ('draft', 'returned') then
    if not exists (select 1 from ms_objectives where mission_id = m.id) then raise exception 'objectives_required'; end if;
    -- the outbound leg complete; the return complete too, unless it is left open (its date is then an estimate)
    if not exists (select 1 from ms_legs l where l.mission_id = m.id and l.direction = 'out' and l.origin <> '' and l.destination <> ''
                     and l.transport is not null and l.proposed_date is not null and l.proposed_time is not null)
       or not exists (select 1 from ms_legs l where l.mission_id = m.id and l.direction = 'back' and l.origin <> '' and l.destination <> ''
                     and l.proposed_date is not null and (l.deferred or (l.transport is not null and l.proposed_time is not null))) then
      raise exception 'legs_incomplete';
    end if;
    v_new := 'pending_approval';
  elsif p_action = 'approve_request' and v_is_mgr and m.status = 'pending_approval' then
    if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
    v_new := case when v_needs and v_has_legs then 'ticket_request' when v_needs then 'ticketing' else 'approved' end;
  elsif p_action = 'return_request' and v_is_mgr and m.status = 'pending_approval' then v_new := 'returned';
  elsif p_action = 'reject_request' and v_is_mgr and m.status = 'pending_approval' then v_new := 'rejected';
  elsif p_action = 'issue_ticket' and (v_is_aa or v_is_sup) and m.status = 'ticketing' and not v_has_req then
    if v_has_legs and exists (
      select 1 from ms_legs l join ms_participants p on p.mission_id = l.mission_id
       where l.mission_id = m.id and l.transport in ('air', 'rail', 'bus')
         and not exists (select 1 from ms_tickets t where t.leg_id = l.id and t.participant_id = p.id and t.depart_date is not null and t.depart_time is not null)
    ) then raise exception 'tickets_incomplete'; end if;
    v_new := 'approved';
  elsif p_action = 'return_ticket' and (v_is_aa or v_is_sup) and m.status in ('ticket_request', 'ticketing') then
    if coalesce(btrim(p_comment), '') = '' then raise exception 'comment_required'; end if;
    v_new := 'returned';
  elsif p_action = 'start_debrief' and v_is_req and m.status = 'approved' then v_new := 'debrief';
  elsif p_action = 'submit_report' and v_is_req and m.status in ('debrief', 'revision_requested') then
    if exists (select 1 from ms_legs where mission_id = m.id and direction = 'back' and deferred)
       or exists (select 1 from ms_ticket_requests where mission_id = m.id and status in ('awaiting_signatures', 'sent')) then
      raise exception 'return_pending';
    end if;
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
  elsif p_action = 'step_back' and (is_admin_user() or v_is_aa) and m.status in ('pending_approval', 'ticket_request', 'ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed') then
    -- system admin / Administrative Affairs move the mission one workflow step back to correct it (a reason is required)
    if coalesce(btrim(p_comment), '') = '' then raise exception 'comment_required'; end if;
    v_new := case m.status
      when 'pending_approval' then 'returned'
      when 'ticket_request' then 'pending_approval'
      when 'ticketing' then case when v_has_req then 'ticket_request' else 'pending_approval' end
      when 'approved' then case when v_has_req or v_needs then 'ticketing' else 'pending_approval' end
      when 'debrief' then 'approved'
      when 'report_review' then 'debrief'
      when 'revision_requested' then 'report_review'
      when 'ready_for_claim' then 'report_review'
      when 'claimed' then 'ready_for_claim'
    end;
  elsif p_action = 'cancel' and (v_is_req or v_is_mgr) and m.status in ('draft', 'pending_approval', 'returned', 'ticket_request', 'ticketing', 'approved') then v_new := 'cancelled';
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
  elsif p_action = 'approve_request' and v_new = 'ticket_request' then
    -- the first ticket request: every leg that needs a ticket or a car and is not left open
    insert into ms_ticket_requests (mission_id, seq, directions)
    select m.id, coalesce((select max(seq) from ms_ticket_requests where mission_id = m.id), 0) + 1, array_agg(direction order by direction desc)
      from ms_legs where mission_id = m.id and ms_leg_needs_service(transport) and not deferred
    having count(*) > 0;
  elsif p_action = 'return_ticket' then
    update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'برگشت درخواست: ' || p_comment
     where request_id in (select id from ms_ticket_requests where mission_id = m.id and status in ('awaiting_signatures', 'sent')) and revoked_at is null;
    update ms_ticket_requests set status = 'cancelled' where mission_id = m.id and status in ('awaiting_signatures', 'sent');
  elsif p_action = 'step_back' then
    -- the ticket requests follow the mission back
    if v_new in ('pending_approval', 'returned') then
      update ms_ticket_requests set status = 'cancelled' where mission_id = m.id and status in ('awaiting_signatures', 'sent');
    elsif m.status = 'ticketing' and v_new = 'ticket_request' then
      update ms_ticket_requests set status = 'awaiting_signatures', sent_at = null, sent_by = null where mission_id = m.id and status = 'sent';
    elsif m.status = 'approved' and v_new = 'ticketing' then
      update ms_ticket_requests set status = 'sent', issued_at = null, issued_by = null
       where id = (select id from ms_ticket_requests where mission_id = m.id and status = 'issued' order by seq limit 1);
    end if;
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

-- ── the mission items of the kartabl, by role and stage
create or replace function my_mission_notifications()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v jsonb := '[]'::jsonb; r record;
  me uuid := auth.uid();
  is_mgr boolean := ms_is_manager(); is_aa boolean := ms_is_admin_affairs(); is_sup boolean := ms_is_support();
  now_ir timestamp := now() at time zone 'Asia/Tehran';
  add_item text;
begin
  if me is null then return v; end if;
  for r in
    select m.id, m.code, m.status, m.updated_at, m.requester_id, m.approver_id, m.start_date, m.end_date
      from ms_missions m
     where m.status not in ('draft', 'cancelled', 'rejected', 'claimed')
       and (m.requester_id = me or m.approver_id = me or is_mgr or is_aa or is_sup)
     order by m.updated_at desc limit 200
  loop
    add_item := case
      when r.requester_id = me and r.status = 'returned' then 'مأموریت برگشت خورده؛ اصلاح و ارسال دوباره'
      when r.requester_id <> me and (r.approver_id = me or is_mgr) and r.status = 'pending_approval' then 'درخواست مأموریت منتظر تأیید شماست'
      when r.requester_id <> me and (r.approver_id = me or is_mgr) and r.status = 'report_review' then 'گزارش مأموریت منتظر بررسی شماست'
      when r.requester_id = me and r.status = 'debrief' then 'گزارش بازدید منتظر تکمیل شماست'
      when r.requester_id = me and r.status = 'revision_requested' then 'گزارش مأموریت برای اصلاح برگشت خورده'
      when is_aa and r.status = 'ready_for_claim' then 'کلیم مأموریت اداری منتظر بررسی و تأیید امور اداری'
      else null end;
    if add_item is not null then
      v := v || jsonb_build_object('id', 'ms-' || r.id, 'source', 'missions', 'module', 'missions', 'severity', 'action', 'title', r.code, 'body', add_item, 'recordId', r.id, 'at', r.updated_at);
    end if;
    -- the nightly report: from 20:00 on every day of the trip that has no report yet
    if r.requester_id = me and r.status in ('approved', 'debrief') and now_ir::date between r.start_date and r.end_date + 1
       and now_ir::time >= time '20:00'
       and not exists (select 1 from ms_daily_logs d where d.mission_id = r.id and d.day = now_ir::date) then
      v := v || jsonb_build_object('id', 'msd-' || r.id || '-' || now_ir::date, 'source', 'missions', 'module', 'missions', 'severity', 'action', 'title', r.code,
        'body', 'گزارش امروز مأموریت را ثبت کنید (چند دقیقه، با صدا یا نوشتن)', 'recordId', r.id, 'at', now());
    end if;
  end loop;
  -- ticket requests: signatures, sending to support, booking, and the booked tickets for the applicant
  for r in
    select t.id, t.seq, t.status, t.directions, t.created_at, t.sent_at, t.issued_at, m.id mid, m.code, m.requester_id, m.approver_id
      from ms_ticket_requests t join ms_missions m on m.id = t.mission_id
     where t.status in ('awaiting_signatures', 'sent') or (t.status = 'issued' and t.issued_at > now() - interval '7 days')
     order by t.created_at desc limit 200
  loop
    add_item := null;
    if r.status = 'awaiting_signatures' then
      if r.requester_id = me and not exists (select 1 from ms_form_signatures s where s.request_id = r.id and s.slot = 'requester' and s.revoked_at is null) then
        add_item := 'فرم درخواست تهیهٔ بلیت منتظر امضای شما (متقاضی)';
      elsif r.requester_id <> me and (r.approver_id = me or is_mgr) and not exists (select 1 from ms_form_signatures s where s.request_id = r.id and s.slot = 'manager' and s.revoked_at is null) then
        add_item := 'فرم درخواست تهیهٔ بلیت منتظر امضای شما (مجری طرح)';
      elsif is_aa then
        add_item := 'فرم درخواست تهیهٔ بلیت: امضا و ارسال برای پشتیبانی';
      end if;
    elsif r.status = 'sent' and is_sup then
      add_item := 'درخواست تهیهٔ بلیت / خودرو منتظر اقدام پشتیبانی';
    elsif r.status = 'issued' and r.requester_id = me then
      add_item := case when r.directions = array['back'] then 'بلیت برگشت شما تهیه شد؛ مشخصات را ببینید' else 'بلیت / خودروی مأموریت شما تهیه شد؛ مشخصات را ببینید' end;
    end if;
    if add_item is not null then
      v := v || jsonb_build_object('id', 'mst-' || r.id || '-' || r.status, 'source', 'missions', 'module', 'missions',
        'severity', case when r.status = 'issued' then 'info' else 'action' end, 'title', r.code, 'body', add_item, 'recordId', r.mid,
        'at', coalesce(r.issued_at, r.sent_at, r.created_at));
    end if;
  end loop;
  return v;
end $$;
revoke all on function my_mission_notifications() from public, anon;
grant execute on function my_mission_notifications() to authenticated;
