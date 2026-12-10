-- Missions 010 — how «کلیم هزینه‌های مأموریت اداری» is settled.
--
-- 1. Intra-city transfer has two rates per city (تنظیمات): `transfer` home ↔ airport / station / terminal, and
--    `transfer_site` airport / station / terminal ↔ the mission's workplace. Existing rows start with the same value.
-- 2. The claim goes round before Administrative Affairs sign it (ms_missions.claim_stage, only while ready_for_claim):
--      calc            Administrative Affairs enter the personally paid items and send it      → requester
--      requester       the applicant (who signed the request form) signs it, or returns it     → manager
--      manager         the project executive signs it, or returns it                           → admin_affairs
--      admin_affairs   Administrative Affairs enter it in the HR system and sign it            → claimed
--    Fellow travellers do not sign. A return sends it back to «calc» with the signatures withdrawn.
-- 3. Only travellers with an account (company staff) are paid a claim: people entered by hand are left out of the
--    allowance checks.
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/missions_010_rollback.sql

-- ── 1. two transfer rates per city
do $$
begin
  if not exists (select 1 from information_schema.columns where table_name = 'ms_city_rates' and column_name = 'transfer_site') then
    alter table ms_city_rates add column transfer_site numeric(14) not null default 0 check (transfer_site >= 0);
    update ms_city_rates set transfer_site = transfer;
  end if;
end $$;

-- ── 2. the claim's round
alter table ms_missions add column if not exists claim_stage text;
alter table ms_missions drop constraint if exists ms_missions_claim_stage_check;
alter table ms_missions add constraint ms_missions_claim_stage_check check (claim_stage is null or claim_stage in ('calc', 'requester', 'manager', 'admin_affairs'));
select set_config('ms.transition', 'on', true);
update ms_missions set claim_stage = 'calc' where status = 'ready_for_claim' and claim_stage is null;
select set_config('ms.transition', '', true);

-- entering ready_for_claim starts the round («calc»; coming back from «claimed» it waits for Administrative Affairs again);
-- leaving it ends the round
create or replace function ms_claim_stage_follow() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'ready_for_claim' then
      new.claim_stage := case when old.status = 'claimed' then 'admin_affairs' else 'calc' end;
    else
      new.claim_stage := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ms_claim_stage_follow on ms_missions;
create trigger ms_claim_stage_follow before update of status on ms_missions for each row execute function ms_claim_stage_follow();

-- ── 3. «final» now holds the items the traveller paid personally (entered by Administrative Affairs): it may be fewer than
--       the calculated ones without a written reason (the company paid the rest)
alter table ms_allowances drop constraint if exists ms_allowances_check;

-- only travellers with an account are paid a claim
create or replace function ms_approve_allowances(p_mission uuid)
returns int language plpgsql security definer set search_path = public as $$
declare m ms_missions%rowtype; n int;
begin
  if not ms_is_admin_affairs() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into m from ms_missions where id = p_mission;
  if not found then raise exception 'mission_not_found'; end if;
  if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
  if exists (select 1 from ms_participants p where p.mission_id = p_mission and p.user_id is not null
               and not exists (select 1 from ms_allowances a where a.participant_id = p.id)) then
    raise exception 'allowances_incomplete';
  end if;
  update ms_allowances set status = 'approved', approved_by = auth.uid(), approved_at = now() where mission_id = p_mission and status = 'draft';
  get diagnostics n = row_count;
  insert into ms_events (mission_id, actor_id, event, comment, detail) values (p_mission, auth.uid(), 'approve_allowances', '', jsonb_build_object('rows', n));
  return n;
end $$;
revoke all on function ms_approve_allowances(uuid) from public, anon;
grant execute on function ms_approve_allowances(uuid) to authenticated;

do $$
declare d text;
begin
  select pg_get_functiondef('ms_transition(uuid,text,text,jsonb)'::regprocedure) into d;
  if position('from ms_participants p where p.mission_id = m.id and p.user_id is not null' in d) = 0 then
    execute replace(d, 'from ms_participants p where p.mission_id = m.id', 'from ms_participants p where p.mission_id = m.id and p.user_id is not null');
  end if;
end $$;

-- claim_stage, like the status, changes only through the workflow functions
do $$
declare d text;
begin
  select pg_get_functiondef('ms_guard_mission_update()'::regprocedure) into d;
  if position('claim_stage' in d) = 0 then
    execute replace(d, 'or new.claim_approved_by is distinct from old.claim_approved_by then', 'or new.claim_approved_by is distinct from old.claim_approved_by
     or new.claim_stage is distinct from old.claim_stage then');
  end if;
end $$;

-- moves the claim to its next stage (through the guard, as the workflow does)
create or replace function ms_set_claim_stage(p_mission uuid, p_stage text, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('ms.transition', 'on', true);
  update ms_missions set claim_stage = p_stage, admin_comment = coalesce(p_comment, admin_comment) where id = p_mission;
  perform set_config('ms.transition', '', true);
end $$;
revoke all on function ms_set_claim_stage(uuid, text, text) from public, anon, authenticated;

-- ── sign and act: the claim's round added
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

  -- Administrative Affairs have entered the personal items: the claim goes to the applicant
  elsif p_step = 'claim_submit' then
    if m.status <> 'ready_for_claim' or coalesce(m.claim_stage, 'calc') <> 'calc' then raise exception 'invalid_transition'; end if;
    if not ms_is_admin_affairs() then raise exception 'not_allowed' using errcode = '42501'; end if;
    if exists (select 1 from ms_participants p where p.mission_id = p_mission and p.user_id is not null
                 and not exists (select 1 from ms_allowances a where a.participant_id = p.id)) then
      raise exception 'allowances_incomplete';
    end if;
    update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'ارسال دوبارهٔ کلیم'
     where mission_id = p_mission and doc = 'claim' and revoked_at is null;
    perform ms_set_claim_stage(p_mission, 'requester');
    insert into ms_events (mission_id, actor_id, event, comment, detail) values (p_mission, auth.uid(), 'claim_submit', coalesce(p_comment, ''), '{}'::jsonb);
    return 'ready_for_claim';

  elsif p_step = 'claim_requester' then
    if m.status <> 'ready_for_claim' or m.claim_stage <> 'requester' then raise exception 'invalid_transition'; end if;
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

  -- the applicant or the executive sends the claim back to Administrative Affairs (a reason is required)
  elsif p_step = 'claim_return' then
    if m.status <> 'ready_for_claim' or m.claim_stage not in ('requester', 'manager', 'admin_affairs') then raise exception 'invalid_transition'; end if;
    if coalesce(btrim(p_comment), '') = '' then raise exception 'comment_required'; end if;
    if not ((m.claim_stage = 'requester' and m.requester_id = auth.uid())
         or (m.claim_stage = 'manager' and (m.approver_id = auth.uid() or ms_is_manager()))
         or (m.claim_stage = 'admin_affairs' and ms_is_admin_affairs())) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    update ms_form_signatures set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'برگشت کلیم'
     where mission_id = p_mission and doc = 'claim' and revoked_at is null;
    update ms_allowances set status = 'draft', approved_by = null, approved_at = null where mission_id = p_mission and status = 'approved';
    perform ms_set_claim_stage(p_mission, 'calc', btrim(p_comment));
    insert into ms_events (mission_id, actor_id, event, comment, detail) values (p_mission, auth.uid(), 'claim_return', btrim(p_comment), jsonb_build_object('from', m.claim_stage));
    return 'ready_for_claim';

  -- entered in the HR system: Administrative Affairs sign last and the claim is settled
  elsif p_step = 'approve_claim' then
    if m.status <> 'ready_for_claim' then raise exception 'invalid_transition'; end if;
    if coalesce(m.claim_stage, 'calc') <> 'admin_affairs' then raise exception 'claim_not_confirmed'; end if;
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

-- ── the kartabl: whose turn the claim is
create or replace function my_mission_notifications()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare
  v jsonb := '[]'::jsonb; r record;
  me uuid := auth.uid();
  is_mgr boolean := ms_is_manager(); is_aa boolean := ms_is_admin_affairs(); is_sup boolean := ms_is_support();
  now_ir timestamp := now() at time zone 'Asia/Tehran';
  add_item text;
begin
  if me is null then return v; end if;
  for r in
    select m.id, m.code, m.status, m.updated_at, m.requester_id, m.approver_id, m.start_date, m.end_date, m.claim_stage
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
      when r.requester_id = me and r.status = 'ready_for_claim' and r.claim_stage = 'requester' then 'کلیم هزینه‌های مأموریت اداری منتظر بررسی و تأیید شما'
      when r.requester_id <> me and (r.approver_id = me or is_mgr) and r.status = 'ready_for_claim' and r.claim_stage = 'manager' then 'کلیم هزینه‌های مأموریت اداری منتظر تأیید شما (مجری طرح)'
      when is_aa and r.status = 'ready_for_claim' and coalesce(r.claim_stage, 'calc') = 'calc' then 'کلیم هزینه‌های مأموریت اداری: ثبت اقلام شخصی و ارسال برای تأیید متقاضی'
      when is_aa and r.status = 'ready_for_claim' and r.claim_stage = 'admin_affairs' then 'کلیم هزینه‌های مأموریت اداری تأیید شد؛ ثبت در سامانهٔ جامع نیروی انسانی و امضای امور اداری'
      else null end;
    if add_item is not null then
      v := v || jsonb_build_object('id', 'ms-' || r.id || '-' || coalesce(r.claim_stage, r.status), 'source', 'missions', 'module', 'missions', 'severity', 'action', 'title', r.code, 'body', add_item, 'recordId', r.id, 'at', r.updated_at);
    end if;
    if r.requester_id = me and r.status in ('approved', 'debrief') and now_ir::date between r.start_date and r.end_date + 1
       and now_ir::time >= time '20:00'
       and not exists (select 1 from ms_daily_logs d where d.mission_id = r.id and d.day = now_ir::date) then
      v := v || jsonb_build_object('id', 'msd-' || r.id || '-' || now_ir::date, 'source', 'missions', 'module', 'missions', 'severity', 'action', 'title', r.code,
        'body', 'گزارش امروز مأموریت را ثبت کنید (چند دقیقه، با صدا یا نوشتن)', 'recordId', r.id, 'at', now());
    end if;
  end loop;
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
end $function$;
