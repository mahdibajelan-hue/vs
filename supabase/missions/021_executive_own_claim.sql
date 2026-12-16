-- Missions 021 — the project executive settles the claim of his own mission.
-- The executive (ms_is_manager: the missions approve/review permission) may, for a mission of his own:
--   • send it to the claim without the report (ms_waive_report);
--   • sign the claim as the executive (ms_sign_form, doc 'claim', slot 'manager').
-- Administrative Affairs still may not sign or settle their own mission, and they keep the last signature of every
-- claim (entry in the HR system), so the executive's own claim is still checked by someone else.
-- Idempotent; no begin/commit of its own. Rollback: re-run supabase/missions/005_… and 020_… for the earlier bodies.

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
    -- the executive signs the claim of his own mission too (Administrative Affairs still sign it last)
    when 'manager' then (m.approver_id = auth.uid() or ms_is_manager())
                        and (m.requester_id <> auth.uid() or is_admin_user() or (p_doc = 'claim' and ms_is_manager()))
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

create or replace function ms_waive_report(p_mission uuid, p_reason text) returns text
language plpgsql security definer set search_path = public as $$
declare m ms_missions%rowtype; v_exec boolean; v_mgr boolean; v_aa boolean; v_own boolean;
begin
  select * into m from ms_missions where id = p_mission for update;
  if not found then raise exception 'mission_not_found'; end if;
  v_own := m.requester_id = auth.uid();
  v_exec := ms_is_manager();
  -- the executive decides for his own mission too; otherwise the usual conflict-of-interest rule
  v_mgr := v_exec and v_own or ((v_exec or m.approver_id = auth.uid()) and not ms_is_interested(p_mission));
  v_aa := ms_is_admin_affairs() and not v_own;
  if not (v_mgr or v_aa or is_admin_user()) then raise exception 'forbidden'; end if;
  if m.status not in ('approved', 'debrief', 'revision_requested', 'report_review') then raise exception 'invalid_transition'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'waive_reason_required'; end if;
  if m.end_date > (now() at time zone 'Asia/Tehran')::date then raise exception 'trip_not_finished'; end if;
  if exists (select 1 from ms_legs where mission_id = m.id and direction = 'back' and deferred)
     or exists (select 1 from ms_ticket_requests where mission_id = m.id and status in ('awaiting_signatures', 'sent')) then
    raise exception 'return_pending';
  end if;
  perform set_config('ms.transition', 'on', true);
  update ms_missions set status = 'ready_for_claim', report_waived_at = now(), report_waived_by = auth.uid(),
         report_waived_reason = btrim(p_reason), report_waived_from = m.status,
         admin_comment = case when v_aa and not v_mgr then btrim(p_reason) else admin_comment end,
         manager_comment = case when v_mgr then btrim(p_reason) else manager_comment end
   where id = m.id;
  insert into ms_events (mission_id, actor_id, event, comment, detail)
  values (m.id, auth.uid(), 'waive_report', btrim(p_reason), jsonb_build_object('from', m.status, 'to', 'ready_for_claim'));
  perform set_config('ms.transition', 'off', true);
  return 'ready_for_claim';
end $$;
revoke execute on function ms_waive_report(uuid, text) from public, anon;
grant execute on function ms_waive_report(uuid, text) to authenticated;
