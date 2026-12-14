-- Office: invitations to a meeting's attendees through the office's Bale bot.
-- An invitee is a system user or anyone with a phone number. The bot can only write to people who opened it, so an
-- invitee is matched to a Bale chat by: the chat they opened from their own invite link, the staff link of a system
-- user, or the phone number they gave the bot. Who is not reachable yet gets a personal link to open the bot with;
-- opening it delivers the invitation at once. Invitations go out once the meeting is confirmed; a move or a cancel
-- reaches them too, and the day before they get the preparation note. They answer «I'll attend / I can't».
-- Idempotent; no begin/commit of its own.

-- phone numbers in one shape: 09xxxxxxxxx for Iranian mobiles, digits (and a leading +) otherwise
create or replace function ofc_norm_phone(p text) returns text language sql immutable as $f$
  select case
    when d is null or d = '' then null
    when d ~ '^\+?98(9[0-9]{9})$' then '0' || substring(d from '(9[0-9]{9})$')
    when d ~ '^0098(9[0-9]{9})$' then '0' || substring(d from '(9[0-9]{9})$')
    when d ~ '^9[0-9]{9}$' then '0' || d
    else d end
  from (select regexp_replace(translate(coalesce(p, ''), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[^0-9+]', '', 'g') as d) x
$f$;

create table if not exists ofc_invites (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references ofc_meetings(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  phone text,
  user_id uuid references profiles(id) on delete set null,
  chat_id bigint,
  token text not null unique default substr(md5(gen_random_uuid()::text), 1, 16),
  state text not null default 'waiting' check (state in ('waiting', 'no_bale', 'sent', 'removed')),
  via text,                           -- 'bale' (invitation sent) | 'request' (the requester, who hears through their request)
  sent_at timestamptz,
  sent_for timestamptz,               -- the start time the last message was about
  reply text check (reply in ('yes', 'no')),
  replied_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists ofc_invites_meeting_idx on ofc_invites (meeting_id);
create index if not exists ofc_invites_open_idx on ofc_invites (state) where state in ('waiting', 'no_bale');
create unique index if not exists ofc_invites_one_user on ofc_invites (meeting_id, user_id) where user_id is not null and state <> 'removed';
create unique index if not exists ofc_invites_one_phone on ofc_invites (meeting_id, phone) where user_id is null and phone is not null and state <> 'removed';

alter table ofc_invites enable row level security;
revoke all on ofc_invites from anon;
grant select on ofc_invites to authenticated;
-- the office sees the invitees of the meetings it can see (the meetings' own rule, confidential ones included)
drop policy if exists ofc_invites_sel on ofc_invites;
create policy ofc_invites_sel on ofc_invites for select to authenticated
  using (ofc_role() is not null and exists (select 1 from ofc_meetings m where m.id = meeting_id));

-- the chat an invitee can be reached at, or null
create or replace function ofc_invite_chat(i ofc_invites) returns bigint language sql stable security definer set search_path = public as $f$
  select coalesce(
    i.chat_id,
    (select l.chat_id from ofc_bale_links l where i.user_id is not null and l.user_id = i.user_id limit 1),
    (select c.chat_id from ofc_bale_chats c where i.phone is not null and ofc_norm_phone(c.profile->>'phone') = i.phone order by c.updated_at desc limit 1),
    (select l.chat_id from ofc_bale_links l join profiles p on p.id = l.user_id where i.phone is not null and ofc_norm_phone(p.phone) = i.phone limit 1))
$f$;
revoke execute on function ofc_invite_chat(ofc_invites) from public, anon, authenticated;

-- set a meeting's invitee list (the same list for several meetings, e.g. a new series); [{name, phone, user_id}]
create or replace function ofc_invites_set(p_meetings uuid[], p_list jsonb) returns int
language plpgsql security definer set search_path = public as $f$
declare mid uuid; e jsonb; nm text; ph text; uid uuid; keep uuid[]; got uuid; n int := 0; m ofc_meetings;
begin
  if ofc_role() is null then raise exception 'دسترسی ندارید'; end if;
  if jsonb_typeof(coalesce(p_list, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_list, '[]'::jsonb)) > 60 then raise exception 'فهرست مدعوین درست نیست (حداکثر ۶۰ نفر)'; end if;
  foreach mid in array coalesce(p_meetings, '{}') loop
    select * into m from ofc_meetings where id = mid;
    if not found then raise exception 'جلسه پیدا نشد'; end if;
    if m.confidential and ofc_role() not in ('executive', 'admin') and m.created_by is distinct from auth.uid() then raise exception 'دسترسی به این جلسه ندارید'; end if;
    keep := '{}';
    for e in select * from jsonb_array_elements(coalesce(p_list, '[]'::jsonb)) loop
      nm := left(btrim(coalesce(e->>'name', '')), 120);
      ph := ofc_norm_phone(e->>'phone');
      uid := nullif(e->>'user_id', '')::uuid;
      if char_length(nm) < 2 then raise exception 'نام هر مدعو دست‌کم دو حرف باشد'; end if;
      if ph is not null and ph !~ '^\+?[0-9]{8,15}$' then raise exception 'شمارهٔ «%» درست نیست', nm; end if;
      if uid is null and ph is null then raise exception 'برای «%» شمارهٔ تلفن همراه (شمارهٔ بله) را بنویسید', nm; end if;
      select id into got from ofc_invites where meeting_id = mid and state <> 'removed'
        and ((uid is not null and user_id = uid) or (uid is null and user_id is null and phone = ph)) limit 1;
      if got is null then
        insert into ofc_invites (meeting_id, name, phone, user_id) values (mid, nm, ph, uid) returning id into got;
        n := n + 1;
      else
        -- a corrected number is tried again
        update ofc_invites set name = nm, phone = coalesce(ph, phone),
               state = case when state = 'no_bale' and ph is distinct from phone then 'waiting' else state end
         where id = got;
      end if;
      keep := keep || got;
    end loop;
    -- taken off the list: told so, if the invitation had gone out
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    select 'inv-' || i.id || '-removed', i.chat_id, 'invite_cancelled',
           jsonb_build_object('name', i.name, 'title', m.title, 'starts_at', m.starts_at, 'removed', true)
      from ofc_invites i where i.meeting_id = mid and i.state = 'sent' and i.via = 'bale' and i.chat_id is not null and not (i.id = any (keep))
    on conflict (dedupe_key) do nothing;
    update ofc_invites set state = 'removed' where meeting_id = mid and state <> 'removed' and not (id = any (keep));
  end loop;
  return n;
end $f$;
revoke execute on function ofc_invites_set(uuid[], jsonb) from public, anon;
grant execute on function ofc_invites_set(uuid[], jsonb) to authenticated;

-- people to pick from: system users (with their phone when known) and the bot's contacts
create or replace function ofc_invite_directory() returns table (user_id uuid, name text, phone text, note text)
language sql stable security definer set search_path = public as $f$
  select p.id, coalesce(nullif(p.full_name, ''), p.email), ofc_norm_phone(p.phone), nullif(concat_ws('، ', nullif(p.position_title, ''), nullif(p.organization, '')), '')
    from profiles p where ofc_role() is not null and coalesce(p.account_status, 'active') = 'active'
  union all
  select null, c.profile->>'name', ofc_norm_phone(c.profile->>'phone'), nullif(concat_ws('، ', nullif(c.profile->>'org', ''), nullif(c.profile->>'role', '')), '')
    from ofc_bale_chats c where ofc_role() is not null and coalesce(c.profile->>'name', '') <> '' and coalesce(c.profile->>'phone', '') <> ''
$f$;
revoke execute on function ofc_invite_directory() from public, anon;
grant execute on function ofc_invite_directory() to authenticated;

-- the bot's tick: send what is due. Confirmed, future meetings only; who cannot be reached yet is marked so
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
                               'host', boss))
    on conflict (dedupe_key) do nothing;
    update ofc_invites set state = 'sent', via = 'bale', chat_id = ch, sent_at = now(), sent_for = (r.m).starts_at where id = (r.i).id;
    n := n + 1;
  end loop;
  return n;
end $f$;
revoke execute on function ofc_queue_invites() from public, anon, authenticated;
grant execute on function ofc_queue_invites() to service_role;

-- someone opened the bot from their personal invite link: that chat is theirs; a person new to the bot is known by name and phone
create or replace function ofc_bot_invite_claim(p_token text, p_chat bigint, p_bale_name text) returns text
language plpgsql security definer set search_path = public as $f$
declare i ofc_invites; m ofc_meetings;
begin
  select * into i from ofc_invites where token = p_token and state <> 'removed';
  if not found then return null; end if;
  select * into m from ofc_meetings where id = i.meeting_id;
  update ofc_invites set chat_id = p_chat, state = case when state = 'no_bale' then 'waiting' else state end where id = i.id and state <> 'sent';
  -- their other invitations by the same phone are reachable now too
  if i.phone is not null then update ofc_invites set chat_id = p_chat, state = 'waiting' where phone = i.phone and state = 'no_bale'; end if;
  insert into ofc_bale_chats (chat_id, profile, bale_name, step)
  values (p_chat, jsonb_strip_nulls(jsonb_build_object('name', i.name, 'phone', i.phone)), p_bale_name, 'menu')
  on conflict (chat_id) do update set profile = case when coalesce(ofc_bale_chats.profile->>'name', '') = '' then excluded.profile else ofc_bale_chats.profile end,
                                      bale_name = coalesce(excluded.bale_name, ofc_bale_chats.bale_name);
  return case when i.state = 'sent' then 'already' when m.status = 'confirmed' and m.ends_at > now() then 'ok' else 'later' end;
end $f$;

-- the invitee's answer from the bot's buttons
create or replace function ofc_bot_invite_reply(p_chat bigint, p_id uuid, p_yes boolean) returns text
language plpgsql security definer set search_path = public as $f$
declare i ofc_invites; m ofc_meetings;
begin
  select * into i from ofc_invites where id = p_id and chat_id = p_chat and state = 'sent';
  if not found then return 'این دعوت‌نامه دیگر معتبر نیست.'; end if;
  select * into m from ofc_meetings where id = i.meeting_id;
  if m.status <> 'confirmed' or m.ends_at < now() then return 'این جلسه دیگر برگزار نمی‌شود یا گذشته است.'; end if;
  update ofc_invites set reply = case when p_yes then 'yes' else 'no' end, replied_at = now() where id = i.id;
  return case when p_yes then '✅ حضور شما در جلسهٔ «' || m.title || '» ثبت شد. منتظر دیدارتان هستیم.'
              else 'پاسخ شما به دفتر مجری طرح اعلام شد. اگر کسی را به جای خود معرفی می‌کنید، از «✉️ پیام به دفتر» بنویسید.' end;
end $f$;
revoke execute on function ofc_bot_invite_claim(text, bigint, text), ofc_bot_invite_reply(bigint, uuid, boolean) from public, anon, authenticated;
grant execute on function ofc_bot_invite_claim(text, bigint, text), ofc_bot_invite_reply(bigint, uuid, boolean) to service_role;

-- a confirmed meeting moved or cancelled: the requester (as before) and the invitees who got the invitation hear of it
create or replace function ofc_meeting_outbox() returns trigger language plpgsql security definer set search_path = public as $f$
declare q ofc_requests; moved boolean;
begin
  if old.status <> 'confirmed' then return new; end if;
  moved := new.status = 'confirmed' and (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at);
  if new.status = 'cancelled' or moved then
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    select 'inv-' || i.id || '-' || case when moved then extract(epoch from new.starts_at)::bigint::text else 'cancel' end, i.chat_id,
           case when moved then 'invite_moved' else 'invite_cancelled' end,
           jsonb_build_object('id', i.id, 'name', i.name, 'title', new.title, 'starts_at', case when moved then new.starts_at else old.starts_at end,
                              'ends_at', new.ends_at, 'location', new.location, 'link', new.online_link)
      from ofc_invites i where i.meeting_id = new.id and i.state = 'sent' and i.via = 'bale' and i.chat_id is not null
    on conflict (dedupe_key) do nothing;
    if moved then update ofc_invites set sent_for = new.starts_at, reply = null, replied_at = null where meeting_id = new.id and state = 'sent' and via = 'bale'; end if;
  end if;
  if new.request_id is null then return new; end if;
  select * into q from ofc_requests where id = new.request_id;
  if q.bale_chat_id is null then return new; end if;
  if new.status = 'cancelled' then
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    values ('mtg-' || new.id || '-cancel', q.bale_chat_id::bigint, 'meeting_cancelled', jsonb_build_object('code', q.code, 'subject', q.subject, 'starts_at', old.starts_at))
    on conflict (dedupe_key) do nothing;
  elsif moved then
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    values ('mtg-' || new.id || '-' || extract(epoch from new.starts_at)::bigint, q.bale_chat_id::bigint, 'meeting_moved',
            jsonb_build_object('code', q.code, 'subject', q.subject, 'starts_at', new.starts_at, 'ends_at', new.ends_at, 'location', new.location, 'link', new.online_link))
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end $f$;

-- the day before: the requesters (as in 005) and the invitees who did not decline get the preparation note
create or replace function ofc_queue_prep() returns int language plpgsql security definer set search_path = public as $f$
declare n int; k int;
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
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
  select 'iprep-' || i.id || '-' || extract(epoch from m.starts_at)::bigint, i.chat_id, 'invite_prep',
         jsonb_build_object('id', i.id, 'name', i.name, 'title', m.title, 'starts_at', m.starts_at, 'ends_at', m.ends_at, 'location', m.location,
                            'link', m.online_link, 'mkind', m.kind, 'mode', case when m.kind = 'online' or (m.online_link is not null and m.location is null) then 'online' else 'in_person' end,
                            'replied', i.reply is not null)
    from ofc_invites i join ofc_meetings m on m.id = i.meeting_id
   where i.state = 'sent' and i.via = 'bale' and i.chat_id is not null and i.reply is distinct from 'no'
     and m.status = 'confirmed' and not m.all_day and m.starts_at between now() + interval '1 hour' and now() + interval '26 hours'
     and i.sent_at < m.starts_at - interval '26 hours'
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count;
  return n + k;
end $f$;
revoke execute on function ofc_queue_prep() from public, anon, authenticated;
grant execute on function ofc_queue_prep() to service_role;
