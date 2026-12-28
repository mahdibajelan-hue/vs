-- Missions 025 — what changes after the tickets are booked, each with its own form, signatures and place on the mission's page:
--   book    a return ticket asked for later (as before)
--   cancel  a booked ticket is given back (the trip is off, the airline cancelled, …); support writes the penalty and the refund
--   change  another time or means for a leg (a cancelled or long delayed flight): the old ticket is given back and a new one booked
--   extend  the mission ends later; with a booked return, its ticket is changed too
-- All of them are rows of ms_ticket_requests and go the way of a ticket form: applicant → project executive → Administrative Affairs → support.
-- An extension that needs no ticket is complete with the executive's signature. The tickets given back stay, with their money, in the request (detail.tickets).
-- They are also told to the executive by name in the kartabl; until now a return request changed nothing that the lists show.
-- «later» in detail marks a return ticket asked for after the trip was approved (the main form has no such mark).
-- Idempotent; no begin/commit. Undo: supabase/missions/rollback/025_trip_changes.sql
alter table ms_ticket_requests add column if not exists kind text not null default 'book', add column if not exists detail jsonb not null default '{}'::jsonb,
  add column if not exists closed_by uuid, add column if not exists closed_at timestamptz, add column if not exists close_note text;
do $$ begin alter table ms_ticket_requests add constraint ms_ticket_requests_kind_check check (kind in ('book', 'cancel', 'change', 'extend')); exception when duplicate_object then null; end $$;

update ms_ticket_requests t set detail = t.detail || '{"later": true}'::jsonb
 where t.kind = 'book' and not t.detail ? 'later' and exists (select 1 from ms_events e where e.mission_id = t.mission_id and e.event = 'request_return' and e.detail ->> 'request' = t.id::text);

/* the booked tickets of some legs, as they stand */
create or replace function ms_ticket_copy(p_mission uuid, p_directions text[]) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'participant', p.id, 'name', case when p.user_id is null then p.full_name else coalesce((select f.full_name from profiles f where f.id = p.user_id), p.full_name) end,
    'direction', l.direction, 'carrier', t.carrier, 'ticket_no', t.ticket_no, 'flight_no', t.flight_no, 'date', t.depart_date, 'time', t.depart_time, 'price', t.price, 'file', t.file_path) order by l.direction desc, p.sort), '[]'::jsonb)
  from ms_tickets t join ms_legs l on l.id = t.leg_id join ms_participants p on p.id = t.participant_id where t.mission_id = p_mission and l.direction = any (p_directions) $f$;
revoke all on function ms_ticket_copy(uuid, text[]) from public, anon, authenticated;

create or replace function ms_request_change(p_mission uuid, p_kind text, p_directions text[], p_reason text, p_note text, p_new jsonb default '{}'::jsonb, p_end date default null)
returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare m ms_missions; v_id uuid; d text; n jsonb; v_dirs text[]; v_back ms_legs; v_ticket boolean; v_new jsonb := '{}'::jsonb; v_old jsonb;
begin
  select * into m from ms_missions where id = p_mission for update;
  if not found then raise exception 'mission_not_found'; end if;
  if m.requester_id is distinct from auth.uid() and not (is_admin_user() or ms_is_admin_affairs()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.status not in ('approved', 'debrief', 'revision_requested') then raise exception 'invalid_transition'; end if;
  if p_kind not in ('cancel', 'change', 'extend') or p_reason not in ('airline', 'delay', 'mission_off', 'work', 'personal', 'other') then raise exception 'invalid_transition'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'change_note_required'; end if;
  select array_agg(distinct x) into v_dirs from unnest(case when p_kind = 'extend' then array['back'] else p_directions end) x where x in ('out', 'back');
  if v_dirs is null then raise exception 'legs_incomplete'; end if;
  if exists (select 1 from ms_ticket_requests r where r.mission_id = p_mission and r.status in ('awaiting_signatures', 'sent') and (r.directions && v_dirs or r.kind = 'extend')) then raise exception 'request_open'; end if;
  select * into v_back from ms_legs where mission_id = p_mission and direction = 'back';
  v_ticket := true;
  if p_kind = 'extend' then
    if p_end is null or p_end <= m.end_date then raise exception 'extend_end'; end if;
    -- an open return, or one's own car, has nothing to change at support
    v_ticket := v_back.id is not null and not v_back.deferred and ms_leg_needs_service(v_back.transport);
  end if;
  if p_kind = 'cancel' and not exists (select 1 from ms_tickets t join ms_legs l on l.id = t.leg_id where t.mission_id = p_mission and l.direction = any (v_dirs)) then raise exception 'no_ticket_to_cancel'; end if;
  if p_kind = 'change' or (p_kind = 'extend' and v_ticket) then
    foreach d in array v_dirs loop
      n := p_new -> d;
      if n is null or coalesce(n ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(n ->> 'time', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(n ->> 'transport', '') not in ('air', 'rail', 'bus', 'company_car', 'contractor_car', 'personal_car') then raise exception 'legs_incomplete'; end if;
      if not exists (select 1 from ms_legs where mission_id = p_mission and direction = d and not deferred) then raise exception 'legs_incomplete'; end if;
      v_new := v_new || jsonb_build_object(d, jsonb_build_object('date', n ->> 'date', 'time', n ->> 'time', 'transport', n ->> 'transport'));
    end loop;
  end if;
  select jsonb_object_agg(direction, jsonb_build_object('date', proposed_date, 'time', proposed_time, 'transport', transport)) into v_old from ms_legs where mission_id = p_mission and direction = any (v_dirs);
  insert into ms_ticket_requests (mission_id, seq, directions, note, kind, detail)
  values (p_mission, coalesce((select max(seq) from ms_ticket_requests where mission_id = p_mission), 0) + 1, v_dirs, btrim(p_note), p_kind,
    jsonb_build_object('reason', p_reason, 'service', v_ticket, 'old', v_old, 'new', v_new, 'old_end', m.end_date, 'new_end', p_end, 'tickets', ms_ticket_copy(p_mission, v_dirs)))
  returning id into v_id;
  insert into ms_events (mission_id, actor_id, event, comment, detail) values (p_mission, auth.uid(), 'request_' || p_kind, btrim(p_note), jsonb_build_object('request', v_id, 'reason', p_reason, 'end', p_end));
  -- the applicant's own request is his signature on it
  if m.requester_id = auth.uid() then perform ms_sign_form(p_mission, 'ticket', 'requester', v_id); end if;
  return v_id;
end $f$;

/* the executive's signature of a later form: it is told on, and an extension takes effect */
create or replace function ms_request_signed() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare r ms_ticket_requests; v_end date;
begin
  if new.request_id is null or new.doc <> 'ticket' or new.revoked_at is not null then return new; end if;
  select * into r from ms_ticket_requests where id = new.request_id for update;
  if r.id is null or r.status <> 'awaiting_signatures' or (r.kind = 'book' and not r.detail ? 'later') then return new; end if;
  if (select count(distinct slot) from ms_form_signatures where request_id = r.id and slot in ('requester', 'manager') and revoked_at is null) < 2 then return new; end if;
  if new.slot not in ('requester', 'manager') or r.detail ? 'approved_at' then return new; end if;
  update ms_ticket_requests set detail = detail || jsonb_build_object('approved_at', now()),
    status = case when kind = 'extend' and not coalesce((detail ->> 'service')::boolean, true) then 'issued' else status end,
    issued_at = case when kind = 'extend' and not coalesce((detail ->> 'service')::boolean, true) then now() else issued_at end where id = r.id;
  insert into ms_events (mission_id, actor_id, event, comment, detail) values (r.mission_id, auth.uid(), 'approve_' || r.kind, '', jsonb_build_object('request', r.id));
  if r.kind = 'extend' then
    v_end := (r.detail ->> 'new_end')::date;
    perform set_config('ms.transition', 'on', true);
    update ms_missions set end_date = greatest(end_date, v_end) where id = r.mission_id;
    perform set_config('ms.transition', 'off', true);
    update ms_legs set proposed_date = greatest(proposed_date, v_end) where mission_id = r.mission_id and direction = 'back' and deferred;
  end if;
  return new;
end $f$;
drop trigger if exists ms_request_signed on ms_form_signatures;
create trigger ms_request_signed after insert on ms_form_signatures for each row execute function ms_request_signed();

/* sent to support: the new times stand from now on and the old tickets leave the trip; they stay in the request with their money */
create or replace function ms_apply_change(p_request uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare r ms_ticket_requests; m ms_missions; d text; n jsonb;
begin
  select * into r from ms_ticket_requests where id = p_request;
  if r.kind = 'cancel' then update ms_ticket_requests set detail = detail || jsonb_build_object('tickets', ms_ticket_copy(r.mission_id, r.directions)) where id = r.id; end if;
  if r.kind not in ('change', 'extend') or r.detail ? 'applied_at' then return; end if;
  update ms_ticket_requests set detail = detail || jsonb_build_object('tickets', ms_ticket_copy(r.mission_id, r.directions), 'applied_at', now()) where id = r.id;
  delete from ms_tickets t using ms_legs l where l.id = t.leg_id and t.mission_id = r.mission_id and l.direction = any (r.directions);
  foreach d in array r.directions loop
    n := r.detail -> 'new' -> d; continue when n is null;
    update ms_legs set proposed_date = (n ->> 'date')::date, proposed_time = n ->> 'time', transport = n ->> 'transport', deferred = false where mission_id = r.mission_id and direction = d;
  end loop;
  select * into m from ms_missions where id = r.mission_id;
  perform set_config('ms.transition', 'on', true);
  update ms_missions set start_date = x.s, end_date = greatest(x.s, x.e) from (select coalesce((r.detail #>> '{new,out,date}')::date, m.start_date) s,
    coalesce(case when r.kind = 'extend' then greatest(m.end_date, (r.detail #>> '{new,back,date}')::date) else (r.detail #>> '{new,back,date}')::date end, m.end_date) e) x where id = m.id;
  perform set_config('ms.transition', 'off', true);
end $f$;
revoke all on function ms_apply_change(uuid) from public, anon, authenticated;

/* support: the penalty and the refund of the tickets given back; for a cancellation this also completes the form */
create or replace function ms_ticket_refund(p_request uuid, p_items jsonb, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare r ms_ticket_requests; v jsonb;
begin
  select * into r from ms_ticket_requests where id = p_request for update;
  if not found then raise exception 'request_not_found'; end if;
  if not ms_is_support() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.kind = 'book' or r.status not in ('sent', 'issued') then raise exception 'request_not_sent'; end if;
  select coalesce(jsonb_agg(t.x || coalesce((select jsonb_strip_nulls(jsonb_build_object('penalty', nullif(i ->> 'penalty', '')::numeric, 'refund', nullif(i ->> 'refund', '')::numeric)) from jsonb_array_elements(p_items) i where i ->> 'id' = t.x ->> 'id' limit 1), '{}'::jsonb) order by t.o), '[]'::jsonb)
    into v from jsonb_array_elements(r.detail -> 'tickets') with ordinality t(x, o);
  if exists (select 1 from jsonb_array_elements(v) x where coalesce((x ->> 'penalty')::numeric, 0) < 0 or coalesce((x ->> 'refund')::numeric, 0) < 0) then raise exception 'refund_amount'; end if;
  update ms_ticket_requests set detail = jsonb_set(detail, '{tickets}', v), issue_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), issue_note) where id = r.id;
  if r.kind = 'cancel' and r.status = 'sent' then
    if exists (select 1 from jsonb_array_elements(v) x where not x ? 'penalty') then raise exception 'penalty_required'; end if;
    update ms_ticket_requests set status = 'issued', issued_by = auth.uid(), issued_at = now() where id = r.id;
    delete from ms_tickets t using ms_legs l where l.id = t.leg_id and t.mission_id = r.mission_id and l.direction = any (r.directions);
    -- the way back is open again: its ticket is asked for when the time is known
    if 'back' = any (r.directions) then update ms_legs set deferred = true where mission_id = r.mission_id and direction = 'back'; end if;
    insert into ms_events (mission_id, actor_id, event, comment, detail) values (r.mission_id, auth.uid(), 'cancel_ticket', btrim(coalesce(p_note, '')), jsonb_build_object('request', r.id));
    -- the trip itself is off: it ends here, when nothing of it has begun
    if r.detail ->> 'reason' = 'mission_off' and 'out' = any (r.directions) and exists (select 1 from ms_missions where id = r.mission_id and status = 'approved') then
      perform set_config('ms.transition', 'on', true);
      update ms_missions set status = 'cancelled' where id = r.mission_id;
      perform set_config('ms.transition', 'off', true);
      update ms_ticket_requests set status = 'cancelled', closed_at = now(), closed_by = auth.uid(), close_note = 'مأموریت لغو شد' where mission_id = r.mission_id and status in ('awaiting_signatures', 'sent');
      insert into ms_events (mission_id, actor_id, event, comment, detail) values (r.mission_id, auth.uid(), 'cancel', '', jsonb_build_object('from', 'approved', 'to', 'cancelled', 'request', r.id));
    end if;
  end if;
end $f$;

/* withdrawn by the applicant, or refused by the executive or Administrative Affairs, before it went to support */
create or replace function ms_close_ticket_request(p_request uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare r ms_ticket_requests; m ms_missions;
begin
  select * into r from ms_ticket_requests where id = p_request for update;
  if not found then raise exception 'request_not_found'; end if;
  select * into m from ms_missions where id = r.mission_id;
  if not (m.requester_id = auth.uid() or m.approver_id = auth.uid() or ms_is_manager() or ms_is_admin_affairs()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.status <> 'awaiting_signatures' or (r.kind = 'book' and not r.detail ? 'later') then raise exception 'request_already_sent'; end if;
  if r.kind = 'extend' and r.detail ? 'approved_at' then raise exception 'request_already_sent'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'comment_required'; end if;
  update ms_ticket_requests set status = 'cancelled', closed_by = auth.uid(), closed_at = now(), close_note = btrim(p_reason) where id = r.id;
  if r.kind = 'book' and r.directions = array['back'] then update ms_legs set deferred = true where mission_id = r.mission_id and direction = 'back'; end if;
  insert into ms_events (mission_id, actor_id, event, comment, detail) values (r.mission_id, auth.uid(), case when m.requester_id = auth.uid() then 'withdraw_request' else 'refuse_request' end, btrim(p_reason), jsonb_build_object('request', r.id, 'kind', r.kind));
end $f$;

do $g$ declare f text; begin
  foreach f in array array['ms_request_change(uuid, text, text[], text, text, jsonb, date)', 'ms_ticket_refund(uuid, jsonb, text)', 'ms_close_ticket_request(uuid, text)'] loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
  revoke all on function ms_request_signed() from public, anon, authenticated;
end $g$;

/* the two steps after the signatures know the new kinds */
do $p$ declare d text; a text; begin
  d := pg_get_functiondef('ms_send_ticket_request(uuid, text)'::regprocedure);
  if position('ms_apply_change' in d) = 0 then
    a := 'select * into m from ms_missions where id = r.mission_id for update;';
    if position(a in d) = 0 then raise exception '025: ms_send_ticket_request is not as expected'; end if;
    execute replace(d, a, 'perform ms_apply_change(r.id);' || E'\n  ' || a);
  end if;
  d := pg_get_functiondef('ms_issue_ticket_request(uuid, text)'::regprocedure);
  if position('kind = ''cancel''' in d) = 0 then
    a := 'if r.status <> ''sent'' then raise exception ''request_not_sent''; end if;';
    if position(a in d) = 0 then raise exception '025: ms_issue_ticket_request is not as expected'; end if;
    execute replace(d, a, a || E'\n  if r.kind = ''cancel'' then raise exception ''penalty_required''; end if;');
  end if;
  -- a return asked for later is marked, and a form that carries its own copy of the facts is not undone by a change of the legs
  d := pg_get_functiondef('ms_request_return(uuid, date, text, text, text)'::regprocedure);
  if position('"later"' in d) = 0 then
    if position('(mission_id, seq, directions, note)' in d) = 0 or position('array[''back''], coalesce(p_note, ''''))' in d) = 0 then raise exception '025: ms_request_return is not as expected'; end if;
    d := replace(d, '(mission_id, seq, directions, note)', '(mission_id, seq, directions, note, detail)');
    execute replace(d, 'array[''back''], coalesce(p_note, ''''))', 'array[''back''], coalesce(p_note, ''''), ''{"later": true}''::jsonb)');
  end if;
  d := pg_get_functiondef('ms_revoke_signatures_on_change()'::regprocedure);
  if position('r.kind = ''book''' in d) = 0 then
    a := 'r.status = ''awaiting_signatures''';
    if position(a in d) = 0 then raise exception '025: ms_revoke_signatures_on_change is not as expected'; end if;
    execute replace(d, a, a || ' and r.kind = ''book''');
  end if;
end $p$;

/* what a form is about, in words */
create or replace function ms_request_title(p_kind text, p_later boolean, p_directions text[]) returns text language sql immutable set search_path to 'public' as $f$
  select case p_kind when 'extend' then 'تمدید مأموریت' when 'book' then case when p_later then 'بلیت برگشت' else 'درخواست تهیهٔ بلیت' end
    else (case p_kind when 'cancel' then 'لغو بلیت ' else 'تغییر سفر ' end) || case when cardinality(p_directions) = 2 then 'رفت و برگشت' when p_directions = array['back'] then 'برگشت' else 'رفت' end end $f$;

/* the forms that wait for the signed-in person, or have just been answered — one source for the bell and the kartabl.
   state: sign (the applicant's own signature) · approve (executive) · send (Administrative Affairs) · issue (support) · done · refused */
create or replace function ms_my_requests() returns table (id uuid, mission_id uuid, code text, project_id uuid, state text, title text, body text, since timestamptz, urgent boolean, detail jsonb)
language plpgsql stable security definer set search_path to 'public' as $f$
declare me uuid := auth.uid(); is_mgr boolean := ms_is_manager(); is_aa boolean := ms_is_admin_affairs(); is_sup boolean := ms_is_support();
begin
  if me is null then return; end if;
  return query
  with q as (
    select t.*, m.code mcode, m.master_project_id pid, m.requester_id req, m.approver_id app, m.destination dest,
      exists (select 1 from ms_form_signatures s where s.request_id = t.id and s.slot = 'requester' and s.revoked_at is null) s1,
      exists (select 1 from ms_form_signatures s where s.request_id = t.id and s.slot = 'manager' and s.revoked_at is null) s2,
      ms_request_title(t.kind, t.detail ? 'later', t.directions) name
    from ms_ticket_requests t join ms_missions m on m.id = t.mission_id
    where (m.status not in ('cancelled', 'rejected') or t.status = 'issued') and (m.requester_id = me or m.approver_id = me or is_mgr or is_aa or is_sup)
      and (t.status in ('awaiting_signatures', 'sent') or (t.status = 'issued' and t.issued_at > now() - interval '7 days') or (t.status = 'cancelled' and t.closed_at > now() - interval '7 days'))
    order by t.created_at desc limit 200
  ), w as (
    select q.*, case
      when q.status = 'awaiting_signatures' and q.req = me and not q.s1 then 'sign'
      when q.status = 'awaiting_signatures' and (q.app = me or is_mgr) and (q.req <> me or is_admin_user()) and q.s1 and not q.s2 then 'approve'
      when q.status = 'awaiting_signatures' and is_aa and q.s1 and q.s2 and (q.req <> me or is_admin_user()) then 'send'
      when q.status = 'sent' and is_sup then 'issue'
      when q.status = 'issued' and q.req = me then 'done'
      when q.status = 'cancelled' and q.req = me and q.closed_by is distinct from me then 'refused' end st
    from q
  )
  select w.id, w.mission_id, w.mcode, w.pid, w.st, w.name,
    case w.st when 'sign' then w.name || ': منتظر امضای شما (متقاضی)' when 'approve' then w.name || ': منتظر تأیید شما (مجری طرح)' when 'send' then w.name || ': امضا و ارسال برای پشتیبانی'
      when 'issue' then case w.kind when 'cancel' then w.name || ': ابطال بلیت و ثبت جریمه و مبلغ برگشتی' when 'book' then w.name || ': تهیه و ثبت بلیت / خودرو' else w.name || ': تهیهٔ بلیت تازه' end
      when 'refused' then w.name || ' پذیرفته نشد: ' || coalesce(w.close_note, '')
      else case w.kind when 'cancel' then w.name || ' انجام شد' when 'extend' then w.name || case when (w.detail ->> 'service')::boolean then ' انجام شد؛ بلیت تازه را ببینید' else ' تأیید شد' end else w.name || ' تهیه شد؛ مشخصات را ببینید' end end
    || case when w.st in ('approve', 'send', 'issue') then ' · ' || coalesce((select f.full_name from profiles f where f.id = w.req), '') || coalesce(' · ' || nullif(w.dest, ''), '') else '' end,
    coalesce(w.closed_at, w.issued_at, w.sent_at, (w.detail ->> 'approved_at')::timestamptz, w.created_at),
    w.st in ('sign', 'approve', 'send', 'issue') and (coalesce(w.detail ->> 'reason', '') in ('airline', 'delay') or w.created_at < now() - interval '1 day'),
    jsonb_build_object('kind', w.kind, 'request', w.id, 'state', w.st, 'extra', w.kind <> 'book' or w.detail ? 'later')
  from w where w.st is not null;
end $f$;
revoke all on function ms_my_requests() from public, anon;
grant execute on function ms_my_requests() to authenticated;

/* the bell: the loop over the forms gives way to ms_my_requests; the kartabl gets them for the first time */
do $n$ declare d text; i int; j int; begin
  d := pg_get_functiondef('my_mission_notifications()'::regprocedure);
  if position('ms_my_requests' in d) = 0 then
    i := position('  for r in' || E'\n' || '    select t.id, t.seq, t.status' in d); j := position('  return v;' || E'\n' || 'end' in substr(d, i));
    if i = 0 or j = 0 then raise exception '025: my_mission_notifications is not as expected'; end if;
    execute left(d, i - 1) || $x$  for r in select * from ms_my_requests() loop
    v := v || jsonb_build_object('id', 'mst-' || r.id || '-' || r.state, 'source', 'missions', 'module', 'missions', 'severity', case when r.state in ('done', 'refused') then 'info' else 'action' end,
      'title', r.code, 'body', r.body, 'recordId', r.mission_id, 'requestId', r.id, 'at', r.since);
  end loop;
$x$ || substr(d, i + j - 1);
  end if;
  d := pg_get_functiondef('inbox_my_items()'::regprocedure);
  if position('ms_my_requests' in d) = 0 then
    j := position('return query select * from inbox_my_items_base();' in d);
    if j = 0 then raise exception '025: inbox_my_items is not as expected'; end if;
    execute replace(d, 'return query select * from inbox_my_items_base();', $x$return query select * from inbox_my_items_base();
  -- missions 025: ticket forms, and changes of a trip, that wait for this person
  return query select 'ms:ticket:' || q.id || ':' || q.state, 'missions', 'mission_ticket', q.project_id, coalesce(mp.short_name, mp.official_name, ''), q.title || ' — مأموریت ' || q.code,
    q.body, null::date, q.since, q.urgent, q.mission_id, q.detail
  from ms_my_requests() q left join master_projects mp on mp.id = q.project_id where q.state in ('sign', 'approve', 'send', 'issue');$x$);
  end if;
end $n$;
notify pgrst, 'reload schema';
