-- Office bot: a preparation note for requesters (with the approval and again the day before the meeting),
-- and the office can correct a bot contact's details from the app.
-- Idempotent; no begin/commit of its own.

-- the approval message carries the meeting's kind and mode, so the bot can say what to bring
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
                             'starts_at', m.starts_at, 'ends_at', m.ends_at, 'location', m.location, 'link', m.online_link, 'kind', new.kind,
                             'mkind', m.kind, 'mode', case when new.kind = 'call_back' then 'phone' else new.meeting_mode end))
  on conflict (dedupe_key) do nothing;
  return new;
end $f$;

-- the day before a confirmed meeting (daytime in Tehran only), its requester gets the preparation note once per start time.
-- Skipped when the approval itself came inside that window: the approval message already carried the same note.
create or replace function ofc_queue_prep() returns int language plpgsql security definer set search_path = public as $f$
declare n int;
begin
  if extract(hour from now() at time zone 'Asia/Tehran') not between 7 and 20 then return 0; end if;
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
  select 'prep-' || m.id || '-' || extract(epoch from m.starts_at)::bigint, q.bale_chat_id::bigint, 'meeting_prep',
         jsonb_build_object('code', q.code, 'subject', q.subject, 'starts_at', m.starts_at, 'ends_at', m.ends_at, 'location', m.location,
                            'link', m.online_link, 'mkind', m.kind, 'mode', case when q.kind = 'call_back' then 'phone' else q.meeting_mode end)
    from ofc_meetings m join ofc_requests q on q.id = m.request_id
   where m.status = 'confirmed' and q.bale_chat_id is not null and q.bale_chat_id ~ '^-?[0-9]+$'
     and m.starts_at between now() + interval '1 hour' and now() + interval '26 hours'
     and not exists (select 1 from ofc_outbox o where o.dedupe_key = 'req-' || q.id || '-approved' and o.created_at > m.starts_at - interval '26 hours')
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $f$;
revoke execute on function ofc_queue_prep() from public, anon, authenticated;
grant execute on function ofc_queue_prep() to service_role;

-- the people who wrote to the bot, for the office (executive, office managers, admins)
drop function if exists ofc_bot_contacts();
create or replace function ofc_bot_contacts() returns table (chat_id text, name text, org text, role text, phone text, bale_name text, requests int, last_at timestamptz, staff boolean)
language plpgsql stable security definer set search_path = public as $f$
begin
  if ofc_role() is null then raise exception 'دسترسی ندارید'; end if;
  return query
    select c.chat_id::text, c.profile->>'name', c.profile->>'org', c.profile->>'role', c.profile->>'phone', c.bale_name,
           (select count(*)::int from ofc_requests r where r.bale_chat_id = c.chat_id::text), c.updated_at,
           exists (select 1 from ofc_bale_links l where l.chat_id = c.chat_id)
      from ofc_bale_chats c
     order by c.updated_at desc
     limit 300;
end $f$;

-- correct a contact's details; their requests still under review take the corrected name too
create or replace function ofc_bot_contact_save(p_chat text, p_name text, p_org text, p_role text, p_phone text) returns void
language plpgsql security definer set search_path = public as $f$
declare ph text := nullif(regexp_replace(translate(coalesce(p_phone, ''), '۰۱۲۳۴۵۶۷۸۹', '0123456789'), '[\s\-()]', '', 'g'), '');
begin
  if ofc_role() is null then raise exception 'دسترسی ندارید'; end if;
  if length(btrim(coalesce(p_name, ''))) < 3 then raise exception 'نام دست‌کم سه حرف باشد'; end if;
  if ph is not null and ph !~ '^\+?[0-9]{8,15}$' then raise exception 'شمارهٔ تلفن درست نیست'; end if;
  update ofc_bale_chats set profile = jsonb_strip_nulls(coalesce(profile, '{}'::jsonb) || jsonb_build_object(
           'name', left(btrim(p_name), 120), 'org', coalesce(left(btrim(p_org), 200), ''), 'role', coalesce(left(btrim(p_role), 120), ''), 'phone', ph)),
         updated_at = now()
   where chat_id::text = p_chat;
  if not found then raise exception 'این مخاطب پیدا نشد'; end if;
  update ofc_requests set requester_name = left(btrim(p_name), 120), requester_org = nullif(left(btrim(p_org), 200), ''),
         requester_role = nullif(left(btrim(p_role), 120), ''), requester_phone = coalesce(ph, requester_phone)
   where bale_chat_id = p_chat and status in ('new', 'awaiting_decision');
end $f$;
revoke execute on function ofc_bot_contacts(), ofc_bot_contact_save(text, text, text, text, text) from public, anon;
grant execute on function ofc_bot_contacts(), ofc_bot_contact_save(text, text, text, text, text) to authenticated;
