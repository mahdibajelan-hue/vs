-- Missions 011 — the applicant fills in the claim first.
--
-- The round of «کلیم هزینه‌های مأموریت اداری» (ms_missions.claim_stage, while ready_for_claim) becomes:
--   requester       the applicant (who signed the request form) enters the items each staff traveller paid personally
--                   and the lodging type, then signs                                                  → manager
--   manager         the project executive signs it, or returns it to the applicant                  → admin_affairs
--   admin_affairs   Administrative Affairs enter it in the HR system and sign it for payment, or return it → claimed
-- A return always goes back to the applicant, with the claim's signatures withdrawn. («calc» is no longer used.)
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/missions_011_rollback.sql

create or replace function ms_claim_stage_follow() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'ready_for_claim' then
      new.claim_stage := case when old.status = 'claimed' then 'admin_affairs' else 'requester' end;
    else
      new.claim_stage := null;
    end if;
  end if;
  return new;
end $$;

select set_config('ms.transition', 'on', true);
update ms_missions set claim_stage = 'requester' where status = 'ready_for_claim' and coalesce(claim_stage, 'calc') = 'calc';
select set_config('ms.transition', '', true);

-- the applicant may write the claim items of their mission while it is their turn
drop policy if exists ms_allowances_write on ms_allowances;
create policy ms_allowances_write on ms_allowances for all to authenticated
  using (ms_is_admin_affairs() or (status = 'draft' and (ms_is_manager()
         or exists (select 1 from ms_missions m where m.id = ms_allowances.mission_id and m.approver_id = auth.uid())
         or exists (select 1 from ms_missions m where m.id = ms_allowances.mission_id and m.requester_id = auth.uid()
                      and m.status = 'ready_for_claim' and m.claim_stage = 'requester'))))
  with check (ms_is_admin_affairs() or (status = 'draft' and (ms_is_manager()
         or exists (select 1 from ms_missions m where m.id = ms_allowances.mission_id and m.approver_id = auth.uid())
         or exists (select 1 from ms_missions m where m.id = ms_allowances.mission_id and m.requester_id = auth.uid()
                      and m.status = 'ready_for_claim' and m.claim_stage = 'requester'))));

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

  -- the applicant has entered the personal items: signing sends the claim to the executive
  elsif p_step = 'claim_requester' then
    if m.status <> 'ready_for_claim' or coalesce(m.claim_stage, 'requester') not in ('requester', 'calc') then raise exception 'invalid_transition'; end if;
    if exists (select 1 from ms_participants p where p.mission_id = p_mission and p.user_id is not null
                 and not exists (select 1 from ms_allowances a where a.participant_id = p.id)) then
      raise exception 'allowances_incomplete';
    end if;
    update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'امضای دوبارهٔ کلیم'
     where mission_id = p_mission and doc = 'claim' and slot <> 'requester' and revoked_at is null;
    perform ms_sign_form(p_mission, 'claim', 'requester');
    perform ms_set_claim_stage(p_mission, 'manager');
    insert into ms_events (mission_id, actor_id, event, comment, detail) values (p_mission, auth.uid(), 'claim_requester', coalesce(p_comment, ''), '{}'::jsonb);
    return 'ready_for_claim';

  elsif p_step = 'claim_manager' then
    if m.status <> 'ready_for_claim' or m.claim_stage <> 'manager' then raise exception 'invalid_transition'; end if;
    perform ms_sign_form(p_mission, 'claim', 'manager');
    perform ms_set_claim_stage(p_mission, 'admin_affairs');
    insert into ms_events (mission_id, actor_id, event, comment, detail) values (p_mission, auth.uid(), 'claim_manager', coalesce(p_comment, ''), '{}'::jsonb);
    return 'ready_for_claim';

  -- the executive or Administrative Affairs send the claim back to the applicant (a reason is required)
  elsif p_step = 'claim_return' then
    if m.status <> 'ready_for_claim' or m.claim_stage not in ('manager', 'admin_affairs') then raise exception 'invalid_transition'; end if;
    if coalesce(btrim(p_comment), '') = '' then raise exception 'comment_required'; end if;
    if not ((m.claim_stage = 'manager' and (m.approver_id = auth.uid() or ms_is_manager()))
         or (m.claim_stage = 'admin_affairs' and ms_is_admin_affairs())) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'برگشت کلیم'
     where mission_id = p_mission and doc = 'claim' and revoked_at is null;
    update ms_allowances set status = 'draft', approved_by = null, approved_at = null where mission_id = p_mission and status = 'approved';
    perform ms_set_claim_stage(p_mission, 'requester', btrim(p_comment));
    insert into ms_events (mission_id, actor_id, event, comment, detail) values (p_mission, auth.uid(), 'claim_return', btrim(p_comment), jsonb_build_object('from', m.claim_stage));
    return 'ready_for_claim';

  -- entered in the HR system: Administrative Affairs sign last and the claim goes for payment
  elsif p_step = 'approve_claim' then
    if m.status <> 'ready_for_claim' then raise exception 'invalid_transition'; end if;
    if coalesce(m.claim_stage, 'requester') <> 'admin_affairs' then raise exception 'claim_not_confirmed'; end if;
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

-- the kartabl: the applicant's line now asks them to fill in the claim; Administrative Affairs see it at the end only
do $$
declare d text;
begin
  select pg_get_functiondef('my_mission_notifications()'::regprocedure) into d;
  if position('اقلام شخصی را ثبت و امضا کنید' in d) = 0 then
    d := replace(d, '''کلیم هزینه‌های مأموریت اداری منتظر بررسی و تأیید شما''', '''کلیم هزینه‌های مأموریت اداری: اقلام شخصی را ثبت و امضا کنید''');
    d := replace(d, 'when r.requester_id = me and r.status = ''ready_for_claim'' and r.claim_stage = ''requester''', 'when r.requester_id = me and r.status = ''ready_for_claim'' and coalesce(r.claim_stage, ''requester'') in (''requester'', ''calc'')');
    d := replace(d, 'when is_aa and r.status = ''ready_for_claim'' and coalesce(r.claim_stage, ''calc'') = ''calc'' then ''کلیم هزینه‌های مأموریت اداری: ثبت اقلام شخصی و ارسال برای تأیید متقاضی''', 'when false then null');
    execute d;
  end if;
end $$;
