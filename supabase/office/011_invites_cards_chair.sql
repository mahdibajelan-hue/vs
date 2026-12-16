-- Office meetings and invitations:
--   * the chair and the secretary are users of the system (chair_id / secretary_id; the name is kept beside them);
--   * each invitee has an honorific («جناب آقای» / «سرکار خانم»), a position and an organisation, and whether a
--     formal letter is printed for him (the CEOs and project managers outside the company); the others get the card;
--   * the invitation card (an image made in the app) is sent by the office's Bale bot with the invitation: the bot waits
--     a short moment for the card after the list is saved, and sends the text alone when there is none;
--   * the office manager confirms a meeting himself, or sends it to the executive for confirmation
--     (ofc_request_to_meeting(…, p_confirm)); the executive keeps full access.
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/office_011_rollback.sql

alter table ofc_meetings add column if not exists chair_id uuid references profiles(id) on delete set null;
alter table ofc_meetings add column if not exists secretary_id uuid references profiles(id) on delete set null;

alter table ofc_invites add column if not exists honorific text;
alter table ofc_invites add column if not exists position text;
alter table ofc_invites add column if not exists org text;
alter table ofc_invites add column if not exists formal boolean not null default false;
alter table ofc_invites add column if not exists card_path text;
alter table ofc_invites add column if not exists card_wait_until timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ofc_invites_honorific_chk') then
    alter table ofc_invites add constraint ofc_invites_honorific_chk check (honorific is null or honorific in ('جناب آقای', 'سرکار خانم', 'جناب آقای دکتر', 'سرکار خانم دکتر', 'جناب آقای مهندس', 'سرکار خانم مهندس'));
  end if;
end $$;

-- the directory of invitees, with the position and the organisation apart
drop function if exists ofc_invite_directory();
create or replace function ofc_invite_directory() returns table (user_id uuid, name text, phone text, note text, job text, org text)
language sql stable security definer set search_path = public as $f$
  select p.id, coalesce(nullif(p.full_name, ''), p.email), ofc_norm_phone(p.phone), nullif(concat_ws('، ', nullif(p.position_title, ''), nullif(p.organization, '')), ''),
         nullif(p.position_title, ''), nullif(p.organization, '')
    from profiles p where ofc_role() is not null and coalesce(p.account_status, 'active') = 'active'
  union all
  select null, c.profile->>'name', ofc_norm_phone(c.profile->>'phone'), nullif(concat_ws('، ', nullif(c.profile->>'org', ''), nullif(c.profile->>'role', '')), ''),
         nullif(c.profile->>'role', ''), nullif(c.profile->>'org', '')
    from ofc_bale_chats c where ofc_role() is not null and coalesce(c.profile->>'name', '') <> '' and coalesce(c.profile->>'phone', '') <> ''
$f$;
revoke execute on function ofc_invite_directory() from public, anon;
grant execute on function ofc_invite_directory() to authenticated;

-- the list of invitees, with the new details; a new or changed invitee waits up to two minutes for its card
create or replace function ofc_invites_set(p_meetings uuid[], p_list jsonb) returns int
language plpgsql security definer set search_path = public as $f$
declare mid uuid; e jsonb; nm text; ph text; uid uuid; keep uuid[]; got uuid; n int := 0; m ofc_meetings; hon text; pos text; org_ text; fml boolean;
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
      hon := nullif(btrim(coalesce(e->>'honorific', '')), '');
      pos := nullif(left(btrim(coalesce(e->>'position', '')), 160), '');
      org_ := nullif(left(btrim(coalesce(e->>'org', '')), 160), '');
      fml := coalesce((e->>'formal')::boolean, uid is null);
      if char_length(nm) < 2 then raise exception 'نام هر مدعو دست‌کم دو حرف باشد'; end if;
      if ph is not null and ph !~ '^\+?[0-9]{8,15}$' then raise exception 'شمارهٔ «%» درست نیست', nm; end if;
      if uid is null and ph is null then raise exception 'برای «%» شمارهٔ تلفن همراه (شمارهٔ بله) را بنویسید', nm; end if;
      select id into got from ofc_invites where meeting_id = mid and state <> 'removed'
        and ((uid is not null and user_id = uid) or (uid is null and user_id is null and phone = ph)) limit 1;
      if got is null then
        insert into ofc_invites (meeting_id, name, phone, user_id, honorific, position, org, formal, card_wait_until)
        values (mid, nm, ph, uid, hon, pos, org_, fml, now() + interval '2 minutes') returning id into got;
        n := n + 1;
      else
        update ofc_invites set name = nm, phone = coalesce(ph, phone), honorific = hon, position = pos, org = org_, formal = fml,
               card_path = case when name is distinct from nm or honorific is distinct from hon or position is distinct from pos then null else card_path end,
               card_wait_until = case when state <> 'sent' and (name is distinct from nm or honorific is distinct from hon or position is distinct from pos) then now() + interval '2 minutes' else card_wait_until end,
               state = case when state = 'no_bale' and ph is distinct from phone then 'waiting' else state end
         where id = got;
      end if;
      keep := keep || got;
    end loop;
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    select 'inv-' || i.id || '-removed', i.chat_id, 'invite_cancelled',
           jsonb_build_object('name', i.name, 'title', m.title, 'starts_at', m.starts_at, 'removed', true)
      from ofc_invites i where i.meeting_id = mid and i.state = 'sent' and i.via = 'bale' and i.chat_id is not null and not (i.id = any (keep))
    on conflict (dedupe_key) do nothing;
    update ofc_invites set state = 'removed' where meeting_id = mid and state <> 'removed' and not (id = any (keep));
  end loop;
  return n;
end $f$;

-- the app hands over the card it made for one invitee (a path in the office bucket)
create or replace function ofc_invite_card(p_invite uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $f$
begin
  if ofc_role() is null then raise exception 'دسترسی ندارید'; end if;
  if p_path is not null and p_path !~ '^invites/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.png$' then raise exception 'مسیر کارت درست نیست'; end if;
  update ofc_invites set card_path = p_path, card_wait_until = null where id = p_invite;
end $f$;
revoke execute on function ofc_invite_card(uuid, text) from public, anon;
grant execute on function ofc_invite_card(uuid, text) to authenticated;

-- a card shows the time and the place: when they change, the old card is no longer sent
create or replace function ofc_meeting_card_stale() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at or new.location is distinct from old.location
     or new.title is distinct from old.title or new.chair is distinct from old.chair or new.secretary is distinct from old.secretary then
    update ofc_invites set card_path = null where meeting_id = new.id and card_path is not null;
  end if;
  return new;
end $f$;
drop trigger if exists ofc_meeting_card_stale on ofc_meetings;
create trigger ofc_meeting_card_stale after update on ofc_meetings for each row execute function ofc_meeting_card_stale();

-- the bot's tick: as before, with the card (when ready) and the honorific; an invitee still waiting for his card waits
create or replace function ofc_queue_invites() returns int language plpgsql security definer set search_path = public as $f$
declare r record; ch bigint; boss text; n int := 0;
begin
  select coalesce(nullif(p.full_name, ''), 'مجری طرح') into boss from ofc_settings s left join profiles p on p.id = s.executive_id where s.id = 1;
  for r in
    select i, m, q.bale_chat_id as req_chat
      from ofc_invites i join ofc_meetings m on m.id = i.meeting_id left join ofc_requests q on q.id = m.request_id
     where i.state in ('waiting', 'no_bale') and m.status = 'confirmed' and m.ends_at > now()
       and not (i.card_path is null and i.card_wait_until is not null and i.card_wait_until > now())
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
            jsonb_build_object('id', (r.i).id, 'name', (r.i).name, 'honorific', (r.i).honorific, 'title', (r.m).title, 'starts_at', (r.m).starts_at, 'ends_at', (r.m).ends_at,
                               'all_day', (r.m).all_day, 'location', (r.m).location, 'link', (r.m).online_link, 'agenda', (r.m).agenda,
                               'mkind', (r.m).kind, 'mode', case when (r.m).kind = 'online' or ((r.m).online_link is not null and (r.m).location is null) then 'online' else 'in_person' end,
                               'host', boss, 'chair', (r.m).chair, 'secretary', (r.m).secretary, 'card', (r.i).card_path))
    on conflict (dedupe_key) do nothing;
    update ofc_invites set state = 'sent', via = 'bale', chat_id = ch, sent_at = now(), sent_for = (r.m).starts_at where id = (r.i).id;
    n := n + 1;
  end loop;
  return n;
end $f$;
revoke execute on function ofc_queue_invites() from public, anon, authenticated;
grant execute on function ofc_queue_invites() to service_role;

-- a request becomes a meeting: confirmed by the executive, or by the office manager when he chooses to (p_confirm),
-- otherwise waiting for the executive's confirmation
drop function if exists ofc_request_to_meeting(uuid, timestamptz, timestamptz, text, text, text);
create or replace function ofc_request_to_meeting(p_request uuid, p_starts timestamptz, p_ends timestamptz,
  p_title text default null, p_location text default null, p_link text default null, p_confirm boolean default true)
returns uuid language plpgsql security invoker set search_path = public as $f$
declare q ofc_requests; mid uuid; r text := ofc_role(); can_confirm boolean; ok boolean;
begin
  if r is null then raise exception 'دسترسی به دفتر مجری طرح ندارید'; end if;
  select * into q from ofc_requests where id = p_request for update;
  if not found then raise exception 'درخواست پیدا نشد'; end if;
  if q.meeting_id is not null then raise exception 'برای این درخواست قبلاً جلسه ساخته شده است'; end if;
  if q.status in ('rejected', 'referred', 'closed') then raise exception 'درخواست بسته‌شده به جلسه تبدیل نمی‌شود'; end if;
  select r in ('executive', 'admin') or manager_can_confirm into can_confirm from ofc_settings where id = 1;
  ok := can_confirm and coalesce(p_confirm, true);
  insert into ofc_meetings (title, kind, location, online_link, starts_at, ends_at, status, participants, agenda, request_id,
                            project_id, priority_class, brief_needed, brief_received)
  values (coalesce(nullif(btrim(p_title), ''), q.subject),
          case when q.meeting_mode = 'online' then 'online' when q.kind = 'session' then 'internal' else 'external' end,
          p_location, p_link, p_starts, p_ends, case when ok then 'confirmed' else 'pending' end,
          null, q.details, q.id, q.project_id,
          case when 'safety' = any (q.urgent_reasons) or 'stoppage' = any (q.urgent_reasons) then 'crisis'
               when q.requester_type = 'senior' then 'ceo_ministry'
               when q.requester_type = 'staff' then 'staff'
               when q.requester_type in ('contractor', 'consultant', 'vendor') then 'contractor'
               when q.topic_kind = 'review' then 'project_review' end,
          coalesce(q.topic_kind in ('exec', 'negotiation', 'review'), false) or coalesce(q.requester_type in ('contractor', 'consultant'), false),
          q.brief_received)
  returning id into mid;
  perform set_config('ofc.change_rpc', 'on', true);
  update ofc_requests set status = case when ok then 'approved' else 'awaiting_decision' end, meeting_id = mid where id = q.id;
  perform set_config('ofc.change_rpc', 'off', true);
  return mid;
end $f$;
revoke execute on function ofc_request_to_meeting(uuid, timestamptz, timestamptz, text, text, text, boolean) from public, anon;
grant execute on function ofc_request_to_meeting(uuid, timestamptz, timestamptz, text, text, text, boolean) to authenticated;

-- the office manager may confirm meetings (he can still send any of them to the executive)
alter table ofc_settings alter column manager_can_confirm set default true;
alter table ofc_settings disable trigger ofc_settings_rules;
update ofc_settings set manager_can_confirm = true where id = 1 and not manager_can_confirm;
alter table ofc_settings enable trigger ofc_settings_rules;

-- the office manager decides on requests too (approve through a meeting, reject, refer) when the setting allows it
create or replace function ofc_requests_rules() returns trigger language plpgsql set search_path = public as $f$
begin
  if new.status in ('approved', 'rejected') and ofc_role() = 'manager' and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and not coalesce((select manager_can_confirm from ofc_settings where id = 1), false) then
    if current_setting('ofc.change_rpc', true) is distinct from 'on' then
      raise exception 'تصمیم دربارهٔ درخواست ملاقات با مجری طرح است؛ آن را برای تصمیم بفرستید';
    end if;
  end if;
  if new.status in ('rejected', 'referred', 'closed') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.closed_at := now();
  elsif new.status not in ('rejected', 'referred', 'closed', 'approved') then
    new.closed_at := null;
  end if;
  return new;
end $f$;
