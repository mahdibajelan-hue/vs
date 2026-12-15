-- Office: «درخواست جلسه» (a request for a meeting with several people, beside a visit request), and a meeting's chair
-- and secretary, named by the office; they are shown on the meeting, its print and the invitations.
-- Idempotent; no begin/commit of its own.

alter table ofc_requests drop constraint if exists ofc_requests_kind_check;
alter table ofc_requests add constraint ofc_requests_kind_check check (kind in ('meeting', 'session', 'call_back', 'message'));

alter table ofc_meetings add column if not exists chair text;
alter table ofc_meetings add column if not exists secretary text;

-- a request becomes a meeting: a session request becomes an internal meeting (online when asked so). The free-text
-- participants note is no longer written: who attends is the invitee list, and the requester shows on the meeting itself.
create or replace function ofc_request_to_meeting(p_request uuid, p_starts timestamptz, p_ends timestamptz,
  p_title text default null, p_location text default null, p_link text default null)
returns uuid language plpgsql security invoker set search_path = public as $f$
declare q ofc_requests; mid uuid; r text := ofc_role(); can_confirm boolean;
begin
  if r is null then raise exception 'دسترسی به دفتر مجری طرح ندارید'; end if;
  select * into q from ofc_requests where id = p_request for update;
  if not found then raise exception 'درخواست پیدا نشد'; end if;
  if q.meeting_id is not null then raise exception 'برای این درخواست قبلاً جلسه ساخته شده است'; end if;
  if q.status in ('rejected', 'referred', 'closed') then raise exception 'درخواست بسته‌شده به جلسه تبدیل نمی‌شود'; end if;
  select r in ('executive', 'admin') or manager_can_confirm into can_confirm from ofc_settings where id = 1;
  insert into ofc_meetings (title, kind, location, online_link, starts_at, ends_at, status, participants, agenda, request_id)
  values (coalesce(nullif(btrim(p_title), ''), q.subject),
          case when q.meeting_mode = 'online' then 'online' when q.kind = 'session' then 'internal' else 'external' end,
          p_location, p_link, p_starts, p_ends,
          case when r in ('executive', 'admin') then 'confirmed' else 'pending' end,
          null, q.details, q.id)
  returning id into mid;
  perform set_config('ofc.change_rpc', 'on', true);
  update ofc_requests set status = case when r in ('executive', 'admin') then 'approved' else 'awaiting_decision' end, meeting_id = mid where id = q.id;
  perform set_config('ofc.change_rpc', 'off', true);
  return mid;
end $f$;

-- a session request can come from the office's Bale bot too
create or replace function ofc_bot_new_request(p_chat bigint, p_name text, p_org text, p_role text, p_phone text, p_subject text, p_details text, p_mode text, p_kind text default 'meeting')
returns text language plpgsql security definer set search_path = public as $f$
declare c text; d date := (now() at time zone 'Asia/Tehran')::date; n int;
begin
  select case when day = d then requests_today else 0 end into n from ofc_bale_chats where chat_id = p_chat;
  if coalesce(n, 0) >= 5 then raise exception 'سقف ثبت درخواست امروز از این حساب پر شده است؛ فردا دوباره تلاش کنید'; end if;
  perform set_config('ofc.system', 'on', true);
  insert into ofc_requests (channel, kind, requester_name, requester_org, requester_role, requester_phone, subject, details, meeting_mode, bale_chat_id, created_by)
  values ('bale', case when p_kind in ('meeting', 'session', 'call_back', 'message') then p_kind else 'meeting' end,
          left(btrim(p_name), 120), nullif(left(btrim(p_org), 200), ''), nullif(left(btrim(p_role), 120), ''),
          case when p_phone ~ '^[0-9+()\- ]{4,20}$' then p_phone end, left(btrim(p_subject), 300), nullif(left(btrim(p_details), 2000), ''),
          case when p_kind = 'call_back' then 'phone' when p_mode in ('in_person', 'online', 'phone') then p_mode else 'in_person' end, p_chat::text, null)
  returning code into c;
  perform set_config('ofc.system', 'off', true);
  update ofc_bale_chats set requests_today = coalesce(case when day = d then requests_today else 0 end, 0) + 1, day = d,
         last_request_id = (select id from ofc_requests where code = c) where chat_id = p_chat;
  return c;
end $f$;

-- the invitation names the chair and the secretary too
create or replace function ofc_queue_invites() returns int language plpgsql security definer set search_path = public as $f$
declare r record; ch bigint; boss text; n int := 0;
begin
  select coalesce(nullif(p.full_name, ''), 'مجری طرح') into boss from ofc_settings s left join profiles p on p.id = s.executive_id where s.id = 1;
  for r in
    select i, m, q.bale_chat_id as req_chat
      from ofc_invites i join ofc_meetings m on m.id = i.meeting_id left join ofc_requests q on q.id = m.request_id
     where i.state in ('waiting', 'no_bale') and m.status = 'confirmed' and m.ends_at > now()
  loop
    ch := ofc_invite_chat((r.i)::ofc_invites);
    if ch is null then
      if (r.i).state <> 'no_bale' then update ofc_invites set state = 'no_bale' where id = (r.i).id; end if;
      continue;
    end if;
    if r.req_chat is not null and r.req_chat = ch::text then
      update ofc_invites set state = 'sent', via = 'request', chat_id = ch, sent_at = now(), sent_for = (r.m).starts_at where id = (r.i).id;
      continue;
    end if;
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    values ('inv-' || (r.i).id || '-' || extract(epoch from (r.m).starts_at)::bigint, ch, 'invite',
            jsonb_build_object('id', (r.i).id, 'name', (r.i).name, 'title', (r.m).title, 'starts_at', (r.m).starts_at, 'ends_at', (r.m).ends_at,
                               'all_day', (r.m).all_day, 'location', (r.m).location, 'link', (r.m).online_link, 'agenda', (r.m).agenda,
                               'mkind', (r.m).kind, 'mode', case when (r.m).kind = 'online' or ((r.m).online_link is not null and (r.m).location is null) then 'online' else 'in_person' end,
                               'host', boss, 'chair', (r.m).chair, 'secretary', (r.m).secretary))
    on conflict (dedupe_key) do nothing;
    update ofc_invites set state = 'sent', via = 'bale', chat_id = ch, sent_at = now(), sent_for = (r.m).starts_at where id = (r.i).id;
    n := n + 1;
  end loop;
  return n;
end $f$;
revoke execute on function ofc_queue_invites() from public, anon, authenticated;
grant execute on function ofc_queue_invites() to service_role;

-- the module's new name: «سامانه هوشمند مدیریت دفتر مجری طرح»
update rasta_modules set label_fa = 'سامانه هوشمند مدیریت دفتر مجری طرح' where key = 'office';
