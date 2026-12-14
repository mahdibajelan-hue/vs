-- ============================================================================
-- «مدیریت دفتر و زمان مجری طرح» — the office bot remembers who is writing, and offers a menu
-- ============================================================================
-- A person introduces themselves once (name, organisation and role, phone); the bot keeps it in ofc_bale_chats.profile
-- and from then on only asks what they want: a meeting, a phone call back, a message, or the state of their requests
-- (and they may withdraw one still under review). Requests keep channel «bale» and the chat id, as before.
-- Idempotent; no begin/commit of its own. Rollback: execution/rollback/office_003_rollback.sql.
-- ============================================================================

alter table ofc_bale_chats add column if not exists profile jsonb not null default '{}'::jsonb;

-- a request from the bot, of any kind (meeting / call_back / message); at most 5 a day from one chat
drop function if exists ofc_bot_new_request(bigint, text, text, text, text, text, text, text);
create or replace function ofc_bot_new_request(p_chat bigint, p_name text, p_org text, p_role text, p_phone text, p_subject text, p_details text, p_mode text, p_kind text default 'meeting')
returns text language plpgsql security definer set search_path = public as $f$
declare c text; d date := (now() at time zone 'Asia/Tehran')::date; n int;
begin
  select case when day = d then requests_today else 0 end into n from ofc_bale_chats where chat_id = p_chat;
  if coalesce(n, 0) >= 5 then raise exception 'سقف ثبت درخواست امروز از این حساب پر شده است؛ فردا دوباره تلاش کنید'; end if;
  perform set_config('ofc.system', 'on', true);
  insert into ofc_requests (channel, kind, requester_name, requester_org, requester_role, requester_phone, subject, details, meeting_mode, bale_chat_id, created_by)
  values ('bale', case when p_kind in ('meeting', 'call_back', 'message') then p_kind else 'meeting' end,
          left(btrim(p_name), 120), nullif(left(btrim(p_org), 200), ''), nullif(left(btrim(p_role), 120), ''),
          case when p_phone ~ '^[0-9+()\- ]{4,20}$' then p_phone end, left(btrim(p_subject), 300), nullif(left(btrim(p_details), 2000), ''),
          case when p_kind = 'call_back' then 'phone' when p_mode in ('in_person', 'online', 'phone') then p_mode else 'in_person' end, p_chat::text, null)
  returning code into c;
  perform set_config('ofc.system', 'off', true);
  update ofc_bale_chats set requests_today = coalesce(case when day = d then requests_today else 0 end, 0) + 1, day = d,
         last_request_id = (select id from ofc_requests where code = c) where chat_id = p_chat;
  return c;
end $f$;

-- the person withdraws their own request while it is still under review (a meeting proposed for it is cancelled too)
create or replace function ofc_bot_cancel_request(p_chat bigint, p_code text) returns text
language plpgsql security definer set search_path = public as $f$
declare q ofc_requests;
begin
  select * into q from ofc_requests where code = p_code and bale_chat_id = p_chat::text;
  if not found then return 'این درخواست پیدا نشد.'; end if;
  if q.status not in ('new', 'awaiting_decision') then return 'درخواست ' || q.code || ' دیگر در حال بررسی نیست و از اینجا لغو نمی‌شود؛ با دفتر تماس بگیرید.'; end if;
  perform set_config('ofc.system', 'on', true);
  if q.meeting_id is not null then
    update ofc_meetings set status = 'cancelled', change_reason = 'لغو توسط درخواست‌کننده (بله)' where id = q.meeting_id and status = 'pending';
  end if;
  update ofc_requests set status = 'closed', decision_note = 'لغو توسط درخواست‌کننده (بله)' where id = q.id;
  perform set_config('ofc.system', 'off', true);
  return 'درخواست ' || q.code || ' لغو شد.';
end $f$;

revoke execute on function ofc_bot_new_request(bigint, text, text, text, text, text, text, text, text), ofc_bot_cancel_request(bigint, text) from public, anon, authenticated;
grant execute on function ofc_bot_new_request(bigint, text, text, text, text, text, text, text, text), ofc_bot_cancel_request(bigint, text) to service_role;

-- no «your request was closed» message for a request the person withdrew themselves (the bot has just told them)
create or replace function ofc_request_outbox() returns trigger language plpgsql security definer set search_path = public as $f$
declare m ofc_meetings;
begin
  if new.bale_chat_id is null or new.status is not distinct from old.status then return new; end if;
  if new.status not in ('approved', 'rejected', 'referred', 'closed') then return new; end if;
  if new.status = 'closed' and coalesce(new.decision_note, '') like 'لغو توسط درخواست‌کننده%' then return new; end if;
  select * into m from ofc_meetings where id = new.meeting_id;
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
  values ('req-' || new.id || '-' || new.status, new.bale_chat_id::bigint, 'request_' || new.status,
          jsonb_build_object('code', new.code, 'subject', new.subject, 'note', new.decision_note, 'referred_to', new.referred_to,
                             'starts_at', m.starts_at, 'ends_at', m.ends_at, 'location', m.location, 'link', m.online_link, 'kind', new.kind))
  on conflict (dedupe_key) do nothing;
  return new;
end $f$;

-- people who already wrote to the bot: their profile comes from their latest request, and an unfinished old-style
-- conversation starts again at the menu
update ofc_bale_chats c set profile = (
         select jsonb_strip_nulls(jsonb_build_object('name', r.requester_name, 'org', r.requester_org, 'role', r.requester_role, 'phone', r.requester_phone))
           from ofc_requests r where r.bale_chat_id = c.chat_id::text order by r.received_at desc limit 1),
       step = 'idle', draft = '{}'::jsonb
 where c.profile = '{}'::jsonb and exists (select 1 from ofc_requests r where r.bale_chat_id = c.chat_id::text);
update ofc_bale_chats set step = 'idle', draft = '{}'::jsonb
 where step not in ('idle', 'menu', 'p_name', 'p_org', 'p_phone', 'm_subject', 'm_mode', 'm_time', 'm_confirm', 'c_phone', 'c_subject', 'c_time', 'c_confirm', 'g_text', 'g_confirm');
