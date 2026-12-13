-- ============================================================================
-- «مدیریت دفتر و زمان مجری طرح» — stage 3: the office's own Bale bot and Google Calendar sync
-- ============================================================================
-- The functions office-bot and office-gcal work with the service key. Every change they make goes through the SECURITY
-- DEFINER functions below, so the rules of 001_core.sql (confirmed meetings, closing with a result, history) still apply:
--   * a staff action from Bale (confirm a meeting, approve a change…) runs as that person (ofc_bot_act sets the claims);
--   * a request typed by an outside person in Bale, and changes read from Google Calendar, run as «the system»
--     (GUC ofc.system=on, switched on and off again inside these functions; the tables stay closed to non-members by RLS).
-- Tables here have RLS on and no policies (service only), except what members may read through ofc_google_status().
-- Idempotent; no begin/commit of its own. Rollback: execution/rollback/office_002_rollback.sql.
-- ============================================================================

-- ── roles of any user (the bot asks on behalf of a linked person)
create or replace function ofc_role_of(p_user uuid) returns text language sql stable security definer set search_path = public as $f$
  select case
    when p_user is null then null
    when s.executive_id = p_user then 'executive'
    when p_user = any (s.manager_ids) then 'manager'
    when exists (select 1 from profiles p where p.id = p_user and p.is_admin and p.account_status = 'active') then 'admin'
    else null end
  from ofc_settings s where s.id = 1
$f$;
revoke execute on function ofc_role_of(uuid) from public, anon, authenticated;

create or replace function ofc_role() returns text language sql stable security definer set search_path = public as $f$
  select ofc_role_of(auth.uid())
$f$;

create or replace function ofc_is_system() returns boolean language sql stable as $f$
  select current_setting('ofc.system', true) = 'on'
$f$;

-- ── the rules learn «the system» (Bale requests, Google changes)
create or replace function ofc_stamp() returns trigger language plpgsql set search_path = public as $f$
begin
  if ofc_role() is null and not ofc_is_system() then raise exception 'دسترسی به دفتر مجری طرح ندارید'; end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now(); new.updated_by := auth.uid();
    new.created_by := old.created_by; new.created_at := old.created_at; new.code := old.code;
  end if;
  return new;
end $f$;

create or replace function ofc_meetings_rules() returns trigger language plpgsql set search_path = public as $f$
declare r text := ofc_role(); sys boolean := ofc_is_system(); boss boolean; can_confirm boolean; time_changed boolean;
begin
  boss := r in ('executive', 'admin') or sys;
  select boss or manager_can_confirm into can_confirm from ofc_settings where id = 1;
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' and not coalesce(can_confirm, false) then new.status := 'pending'; end if;
    new.original_starts_at := null; new.original_ends_at := null; new.pending_change := null;
    if not sys then new.sync_state := 'local'; new.google_event_id := null; new.google_etag := null; end if;
    return new;
  end if;
  time_changed := new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at;
  if old.status = 'confirmed' and not boss and (time_changed or new.status = 'cancelled') then
    raise exception 'جلسهٔ تأییدشده را فقط مجری طرح جابه‌جا یا لغو می‌کند؛ درخواست تغییر ثبت کنید';
  end if;
  if new.status = 'confirmed' and old.status <> 'confirmed' and not can_confirm then
    raise exception 'تأیید جلسه با مجری طرح است';
  end if;
  if old.status in ('cancelled', 'done') and time_changed then
    raise exception 'جلسهٔ لغوشده یا برگزارشده جابه‌جا نمی‌شود';
  end if;
  if time_changed and old.status = 'confirmed' and not sys then
    if coalesce(btrim(new.change_reason), '') = '' or new.change_reason is not distinct from old.change_reason then
      raise exception 'برای جابه‌جایی جلسهٔ تأییدشده دلیل لازم است';
    end if;
  end if;
  if new.status = 'cancelled' and old.status = 'confirmed' and not sys
     and (coalesce(btrim(new.change_reason), '') = '' or new.change_reason is not distinct from old.change_reason) then
    raise exception 'برای لغو جلسهٔ تأییدشده دلیل لازم است';
  end if;
  if time_changed then
    new.original_starts_at := coalesce(old.original_starts_at, old.starts_at);
    new.original_ends_at := coalesce(old.original_ends_at, old.ends_at);
  else
    new.original_starts_at := old.original_starts_at; new.original_ends_at := old.original_ends_at;
  end if;
  if new.pending_change is distinct from old.pending_change and current_setting('ofc.change_rpc', true) is distinct from 'on' then
    new.pending_change := old.pending_change;
  end if;
  -- what a person changes goes to Google on the next sync; what came from Google (the system) is already there
  if not sys then
    new.google_event_id := old.google_event_id; new.google_etag := old.google_etag;
    if (new.title, new.location, new.online_link, new.starts_at, new.ends_at, new.all_day, new.status, new.confidential, new.agenda, new.participants)
       is distinct from (old.title, old.location, old.online_link, old.starts_at, old.ends_at, old.all_day, old.status, old.confidential, old.agenda, old.participants) then
      new.sync_state := 'pending';
    else
      new.sync_state := old.sync_state;
    end if;
  end if;
  return new;
end $f$;

-- a meeting the executive confirms settles the request it came from
create or replace function ofc_meeting_settles_request() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if new.request_id is not null and new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    perform set_config('ofc.change_rpc', 'on', true);
    update ofc_requests set status = 'approved' where id = new.request_id and status in ('new', 'awaiting_decision');
    perform set_config('ofc.change_rpc', 'off', true);
  end if;
  return new;
end $f$;
drop trigger if exists ofc_meetings_settle on ofc_meetings;
create trigger ofc_meetings_settle after update on ofc_meetings for each row execute function ofc_meeting_settles_request();

-- ── Bale: staff links, requesters' conversations, messages to send
create table if not exists ofc_bale_links (
  user_id uuid primary key references profiles(id) on delete cascade,
  chat_id bigint not null unique,
  bale_name text,
  linked_at timestamptz not null default now()
);
create table if not exists ofc_bale_codes (
  code text primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
-- an outside person's conversation with the bot (the request being typed)
create table if not exists ofc_bale_chats (
  chat_id bigint primary key,
  step text not null default 'idle',
  draft jsonb not null default '{}'::jsonb,
  bale_name text,
  last_request_id uuid references ofc_requests(id) on delete set null,
  requests_today int not null default 0,
  day date,
  updated_at timestamptz not null default now()
);
-- staff reminders already sent (one per person and notification id)
create table if not exists ofc_bale_sent (
  user_id uuid not null,
  note_id text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, note_id)
);
-- messages to requesters, queued by triggers and sent by the bot's tick
create table if not exists ofc_outbox (
  id bigserial primary key,
  dedupe_key text not null unique,
  chat_id bigint not null,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  attempts int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists ofc_outbox_queued_idx on ofc_outbox (created_at) where status = 'queued';
create table if not exists ofc_kv (key text primary key, value text, updated_at timestamptz not null default now());

alter table ofc_bale_links enable row level security;
alter table ofc_bale_codes enable row level security;
alter table ofc_bale_chats enable row level security;
alter table ofc_bale_sent enable row level security;
alter table ofc_outbox enable row level security;
alter table ofc_kv enable row level security;
revoke all on ofc_bale_links, ofc_bale_codes, ofc_bale_chats, ofc_bale_sent, ofc_outbox, ofc_kv from anon, authenticated;

-- a requester hears what became of their request
create or replace function ofc_request_outbox() returns trigger language plpgsql security definer set search_path = public as $f$
declare m ofc_meetings;
begin
  if new.bale_chat_id is null or new.status is not distinct from old.status then return new; end if;
  if new.status not in ('approved', 'rejected', 'referred', 'closed') then return new; end if;
  select * into m from ofc_meetings where id = new.meeting_id;
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
  values ('req-' || new.id || '-' || new.status, new.bale_chat_id::bigint, 'request_' || new.status,
          jsonb_build_object('code', new.code, 'subject', new.subject, 'note', new.decision_note, 'referred_to', new.referred_to,
                             'starts_at', m.starts_at, 'ends_at', m.ends_at, 'location', m.location, 'link', m.online_link))
  on conflict (dedupe_key) do nothing;
  return new;
end $f$;
drop trigger if exists ofc_requests_outbox on ofc_requests;
create trigger ofc_requests_outbox after update on ofc_requests for each row execute function ofc_request_outbox();

-- …and when their confirmed meeting is moved or cancelled
create or replace function ofc_meeting_outbox() returns trigger language plpgsql security definer set search_path = public as $f$
declare q ofc_requests;
begin
  if new.request_id is null or old.status <> 'confirmed' then return new; end if;
  select * into q from ofc_requests where id = new.request_id;
  if q.bale_chat_id is null then return new; end if;
  if new.status = 'cancelled' then
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    values ('mtg-' || new.id || '-cancel', q.bale_chat_id::bigint, 'meeting_cancelled', jsonb_build_object('code', q.code, 'subject', q.subject, 'starts_at', old.starts_at))
    on conflict (dedupe_key) do nothing;
  elsif new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    values ('mtg-' || new.id || '-' || extract(epoch from new.starts_at)::bigint, q.bale_chat_id::bigint, 'meeting_moved',
            jsonb_build_object('code', q.code, 'subject', q.subject, 'starts_at', new.starts_at, 'ends_at', new.ends_at, 'location', new.location, 'link', new.online_link))
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end $f$;
drop trigger if exists ofc_meetings_outbox on ofc_meetings;
create trigger ofc_meetings_outbox after update on ofc_meetings for each row execute function ofc_meeting_outbox();

-- a one-time code for linking one's Bale chat (staff only)
create or replace function ofc_bale_new_code() returns text language plpgsql security definer set search_path = public as $f$
declare c text := lower(substr(md5(gen_random_uuid()::text), 1, 12));
begin
  if ofc_role() is null then raise exception 'دسترسی به دفتر مجری طرح ندارید'; end if;
  delete from ofc_bale_codes where user_id = auth.uid() or created_at < now() - interval '1 day';
  insert into ofc_bale_codes (code, user_id) values (c, auth.uid());
  return c;
end $f$;

create or replace function ofc_bale_status() returns jsonb language sql stable security definer set search_path = public as $f$
  select case when ofc_role() is null then null else jsonb_build_object(
    'linked', exists (select 1 from ofc_bale_links where user_id = auth.uid()),
    'bale_name', (select bale_name from ofc_bale_links where user_id = auth.uid()),
    'staff_linked', (select count(*) from ofc_bale_links l where ofc_role_of(l.user_id) in ('executive', 'manager')),
    'requests_via_bale', (select count(*) from ofc_requests where channel = 'bale'),
    'bot', (select value from ofc_kv where key = 'bot_username'),
    'last_tick', (select value from ofc_kv where key = 'last_tick')) end
$f$;

create or replace function ofc_bale_unlink() returns void language sql security definer set search_path = public as $f$
  delete from ofc_bale_links where user_id = auth.uid()
$f$;

-- the bell's office items for any person (the bot sends them to linked staff); my_office_notifications() is the caller's
create or replace function ofc_notifications_for(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare
  v jsonb := '[]'::jsonb; r record; role text := ofc_role_of(p_user); s ofc_settings;
  now_ir timestamp := now() at time zone 'Asia/Tehran';
  mins int; bucket int; lbl text;
begin
  if role is null or role = 'admin' then return v; end if;
  select * into s from ofc_settings where id = 1;
  for r in select id, code, subject, requester_name, status, urgency, received_at, channel from ofc_requests
            where (role = 'manager' and status = 'new') or (role = 'executive' and status = 'awaiting_decision')
            order by received_at desc limit 40 loop
    v := v || jsonb_build_object('id', 'ofr-' || r.id || '-' || r.status, 'source', 'office', 'module', 'office',
      'severity', case when r.urgency = 'urgent' then 'warn' else 'action' end, 'title', r.code,
      'body', case when r.status = 'new' then 'درخواست تازه' || case when r.channel = 'bale' then ' (از بله)' else '' end || ' از ' || r.requester_name || ': ' || r.subject
                   else 'درخواست ملاقات منتظر تصمیم شما: ' || r.requester_name || ' — ' || r.subject end,
      'recordId', r.id, 'at', r.received_at);
  end loop;
  if role = 'executive' then
    for r in select id, code, title, starts_at, pending_change, updated_at from ofc_meetings
              where status in ('pending', 'confirmed') and starts_at > now() - interval '1 hour'
                and (status = 'pending' or pending_change is not null) order by starts_at limit 40 loop
      v := v || jsonb_build_object('id', 'ofp-' || r.id || '-' || coalesce(r.pending_change ->> 'at', 'p'), 'source', 'office', 'module', 'office',
        'severity', 'action', 'title', r.code,
        'body', case when r.pending_change is null then 'جلسه منتظر تأیید شما: ' || r.title
                     when r.pending_change ->> 'action' = 'cancel' then 'درخواست لغو جلسه: ' || r.title || ' — ' || (r.pending_change ->> 'reason')
                     else 'درخواست جابه‌جایی جلسه: ' || r.title || ' — ' || (r.pending_change ->> 'reason') end,
        'recordId', r.id, 'at', r.updated_at, 'startsAt', r.starts_at, 'proposedAt', r.pending_change ->> 'starts_at');
    end loop;
  end if;
  for r in select id, code, title, starts_at, status, location from ofc_meetings
            where status in ('pending', 'confirmed') and starts_at > now() and starts_at <= now() + make_interval(mins => (select max(x) from unnest(s.reminder_min) x))
              and (not confidential or role = 'executive')
            order by starts_at limit 40 loop
    mins := ceil(extract(epoch from r.starts_at - now()) / 60)::int;
    select min(x) into bucket from unnest(s.reminder_min) x where x >= mins;
    lbl := case when mins < 60 then mins || ' دقیقهٔ دیگر'
                when (r.starts_at at time zone 'Asia/Tehran')::date = now_ir::date then 'امروز ساعت ' || to_char(r.starts_at at time zone 'Asia/Tehran', 'HH24:MI')
                when (r.starts_at at time zone 'Asia/Tehran')::date = now_ir::date + 1 then 'فردا ساعت ' || to_char(r.starts_at at time zone 'Asia/Tehran', 'HH24:MI')
                else to_char(r.starts_at at time zone 'Asia/Tehran', 'HH24:MI') end;
    v := v || jsonb_build_object('id', 'ofm-' || r.id || '-' || bucket, 'source', 'office', 'module', 'office',
      'severity', case when mins <= 30 then 'warn' when mins <= 120 then 'action' else 'info' end, 'title', r.code,
      'body', 'جلسه ' || lbl || ': ' || r.title || coalesce(' — ' || nullif(r.location, ''), '') || case when r.status = 'pending' then ' (هنوز تأیید نشده)' else '' end,
      'recordId', r.id, 'at', now(), 'startsAt', r.starts_at);
  end loop;
  for r in select id, code, title, due_date, priority from ofc_items
            where status in ('open', 'in_progress', 'waiting') and due_date is not null and due_date <= now_ir::date + 2
            order by due_date limit 40 loop
    v := v || jsonb_build_object('id', 'ofi-' || r.id || '-' || case when r.due_date < now_ir::date then 'late' else 'near' end,
      'source', 'office', 'module', 'office',
      'severity', case when r.due_date < now_ir::date then 'warn' else 'action' end, 'title', r.code,
      'body', case when r.due_date < now_ir::date then 'مهلت گذشته (' || (now_ir::date - r.due_date) || ' روز): ' else 'مهلت نزدیک: ' end || r.title,
      'recordId', r.id, 'at', now());
  end loop;
  for r in select a.id, a.code, a.title, b.id b_id, b.title b_title, a.starts_at from ofc_meetings a join ofc_meetings b
              on b.id <> a.id and b.status in ('pending', 'confirmed') and a.status in ('pending', 'confirmed')
             and b.starts_at < a.ends_at + make_interval(mins => s.buffer_min) and b.ends_at + make_interval(mins => s.buffer_min) > a.starts_at
             and (b.starts_at, b.id) > (a.starts_at, a.id)
            where a.starts_at > now() and a.starts_at < now() + interval '14 days' and not a.all_day and not b.all_day
              and (role = 'executive' or (not a.confidential and not b.confidential))
            order by a.starts_at limit 20 loop
    v := v || jsonb_build_object('id', 'ofc-' || r.id || '-' || r.b_id, 'source', 'office', 'module', 'office',
      'severity', 'warn', 'title', r.code, 'body', 'تداخل زمانی: ' || r.title || ' با ' || r.b_title, 'recordId', r.id, 'at', r.starts_at);
  end loop;
  return v;
end $f$;
revoke execute on function ofc_notifications_for(uuid) from public, anon, authenticated;

create or replace function my_office_notifications() returns jsonb language sql stable security definer set search_path = public as $f$
  select ofc_notifications_for(auth.uid())
$f$;

-- ── what the bot does (service key only)

-- one action of a linked staff member, done as that person
create or replace function ofc_bot_act(p_chat bigint, p_action text, p_id uuid) returns text
language plpgsql security definer set search_path = public as $f$
declare uid uuid; role text; m ofc_meetings;
begin
  select user_id into uid from ofc_bale_links where chat_id = p_chat;
  role := ofc_role_of(uid);
  if role is null then return 'حساب بلهٔ شما به دفتر مجری طرح وصل نیست.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  if p_action = 'confirm' then
    select * into m from ofc_meetings where id = p_id;
    if not found then return 'جلسه پیدا نشد.'; end if;
    if m.status <> 'pending' then return 'این جلسه دیگر منتظر تأیید نیست (' || m.status || ').'; end if;
    update ofc_meetings set status = 'confirmed' where id = p_id;
    return 'جلسهٔ «' || m.title || '» تأیید شد ✅';
  elsif p_action in ('approve', 'reject') then
    perform ofc_decide_change(p_id, p_action = 'approve', case when p_action = 'reject' then 'رد از بله' end);
    return case when p_action = 'approve' then 'درخواست تغییر پذیرفته و اعمال شد ✅' else 'درخواست تغییر رد شد.' end;
  elsif p_action = 'done' then
    select * into m from ofc_meetings where id = p_id;
    if not found or m.status <> 'confirmed' then return 'این جلسه قابل ثبت به‌عنوان برگزارشده نیست.'; end if;
    update ofc_meetings set status = 'done' where id = p_id;
    return 'جلسه برگزارشده ثبت شد.';
  end if;
  return 'دستور ناشناخته.';
exception when others then
  return 'انجام نشد: ' || sqlerrm;
end $f$;

-- a request typed in Bale by an outside person
create or replace function ofc_bot_new_request(p_chat bigint, p_name text, p_org text, p_role text, p_phone text, p_subject text, p_details text, p_mode text)
returns text language plpgsql security definer set search_path = public as $f$
declare c text; d date := (now() at time zone 'Asia/Tehran')::date; n int;
begin
  select case when day = d then requests_today else 0 end into n from ofc_bale_chats where chat_id = p_chat;
  if coalesce(n, 0) >= 3 then raise exception 'سقف ثبت درخواست امروز از این حساب پر شده است'; end if;
  perform set_config('ofc.system', 'on', true);
  insert into ofc_requests (channel, kind, requester_name, requester_org, requester_role, requester_phone, subject, details, meeting_mode, bale_chat_id, created_by)
  values ('bale', 'meeting', left(btrim(p_name), 120), nullif(left(btrim(p_org), 200), ''), nullif(left(btrim(p_role), 120), ''),
          case when p_phone ~ '^[0-9+()\- ]{4,20}$' then p_phone end, left(btrim(p_subject), 300), nullif(left(btrim(p_details), 2000), ''),
          case when p_mode in ('in_person', 'online', 'phone') then p_mode else 'in_person' end, p_chat::text, null)
  returning code into c;
  perform set_config('ofc.system', 'off', true);
  update ofc_bale_chats set requests_today = coalesce(case when day = d then requests_today else 0 end, 0) + 1, day = d,
         last_request_id = (select id from ofc_requests where code = c) where chat_id = p_chat;
  return c;
end $f$;

-- ── Google Calendar (one connection: the executive's calendar)
create table if not exists ofc_google (
  id smallint primary key default 1 check (id = 1),
  connected_by uuid references profiles(id),
  google_email text,
  calendar_id text not null default 'primary',
  refresh_token text,
  access_token text,
  access_expires timestamptz,
  sync_token text,
  last_sync_at timestamptz,
  last_error text,
  connected_at timestamptz
);
create table if not exists ofc_oauth_states (
  state text primary key,
  user_id uuid not null,
  return_url text not null,
  created_at timestamptz not null default now()
);
alter table ofc_google enable row level security;
alter table ofc_oauth_states enable row level security;
revoke all on ofc_google, ofc_oauth_states from anon, authenticated;

create or replace function ofc_google_status() returns jsonb language sql stable security definer set search_path = public as $f$
  select case when ofc_role() is null then null else coalesce((select jsonb_build_object(
    'connected', g.refresh_token is not null, 'email', g.google_email, 'last_sync_at', g.last_sync_at, 'last_error', g.last_error,
    'connected_at', g.connected_at, 'pending', (select count(*) from ofc_meetings where sync_state in ('local', 'pending') and ends_at > now() - interval '1 day'))
    from ofc_google g where g.id = 1), jsonb_build_object('connected', false)) end
$f$;

-- mark a meeting as pushed (or failed) — the system, so the person's rules do not stop it
create or replace function ofc_gcal_mark(p_id uuid, p_event text, p_etag text, p_state text) returns void
language plpgsql security definer set search_path = public as $f$
begin
  perform set_config('ofc.system', 'on', true);
  update ofc_meetings set google_event_id = p_event, google_etag = p_etag, sync_state = p_state where id = p_id;
  perform set_config('ofc.system', 'off', true);
end $f$;

-- one event read from Google: {id, etag, status, summary, location, start, end, all_day, farin_id}
create or replace function ofc_gcal_apply_x(p_ev jsonb) returns text
language plpgsql security definer set search_path = public as $f$
declare m ofc_meetings; s timestamptz := (p_ev ->> 'start')::timestamptz; e timestamptz := (p_ev ->> 'end')::timestamptz;
  t text := left(coalesce(nullif(btrim(p_ev ->> 'summary'), ''), 'رویداد تقویم گوگل'), 300);
begin
  select * into m from ofc_meetings
   where (p_ev ->> 'farin_id' is not null and id::text = p_ev ->> 'farin_id') or google_event_id = p_ev ->> 'id'
   limit 1;
  if p_ev ->> 'status' = 'cancelled' then
    if found and m.status in ('pending', 'confirmed') then
      update ofc_meetings set status = 'cancelled', change_reason = 'لغو در تقویم گوگل', sync_state = 'synced', google_etag = p_ev ->> 'etag' where id = m.id;
      return 'cancelled';
    end if;
    return 'skip';
  end if;
  if s is null or e is null or e <= s then return 'skip'; end if;
  if found then
    -- our own write coming back, or a meeting with changes of ours still to push: Farin wins
    if m.google_etag is not distinct from p_ev ->> 'etag' or m.sync_state <> 'synced' then return 'skip'; end if;
    if m.status in ('cancelled', 'done') then update ofc_meetings set google_etag = p_ev ->> 'etag' where id = m.id; return 'skip'; end if;
    update ofc_meetings set title = case when m.confidential then m.title else t end, location = coalesce(p_ev ->> 'location', m.location),
           starts_at = s, ends_at = e, all_day = coalesce((p_ev ->> 'all_day')::boolean, m.all_day),
           change_reason = case when s is distinct from m.starts_at or e is distinct from m.ends_at then 'تغییر در تقویم گوگل' else m.change_reason end,
           google_event_id = p_ev ->> 'id', google_etag = p_ev ->> 'etag', sync_state = 'synced'
     where id = m.id;
    return 'updated';
  end if;
  if p_ev ->> 'farin_id' is not null then return 'skip'; end if;
  if e < now() - interval '7 days' then return 'skip'; end if;
  insert into ofc_meetings (title, kind, location, starts_at, ends_at, all_day, status, google_event_id, google_etag, sync_state, notes)
  values (case when length(t) < 2 then t || ' .' else t end, 'commitment', p_ev ->> 'location', s, e, coalesce((p_ev ->> 'all_day')::boolean, false),
          'confirmed', p_ev ->> 'id', p_ev ->> 'etag', 'synced', 'از تقویم گوگل مجری طرح');
  return 'inserted';
end $f$;

-- the system flag is on only while one event is applied
create or replace function ofc_gcal_apply(p_ev jsonb) returns text
language plpgsql security definer set search_path = public as $f$
declare r text;
begin
  perform set_config('ofc.system', 'on', true);
  r := ofc_gcal_apply_x(p_ev);
  perform set_config('ofc.system', 'off', true);
  return r;
end $f$;
revoke execute on function ofc_gcal_apply_x(jsonb) from public, anon, authenticated, service_role;

-- after (re)connecting: everything still ahead goes to Google on the next sync
create or replace function ofc_gcal_reset() returns int
language plpgsql security definer set search_path = public as $f$
declare n int;
begin
  perform set_config('ofc.system', 'on', true);
  update ofc_meetings set sync_state = 'pending' where status in ('pending', 'confirmed') and ends_at > now() and sync_state <> 'pending';
  get diagnostics n = row_count;
  perform set_config('ofc.system', 'off', true);
  return n;
end $f$;
revoke execute on function ofc_gcal_reset() from public, anon, authenticated;
grant execute on function ofc_gcal_reset() to service_role;

revoke execute on function ofc_bot_act(bigint, text, uuid), ofc_bot_new_request(bigint, text, text, text, text, text, text, text),
  ofc_gcal_mark(uuid, text, text, text), ofc_gcal_apply(jsonb) from public, anon, authenticated;
grant execute on function ofc_bot_act(bigint, text, uuid), ofc_bot_new_request(bigint, text, text, text, text, text, text, text),
  ofc_gcal_mark(uuid, text, text, text), ofc_gcal_apply(jsonb), ofc_notifications_for(uuid), ofc_role_of(uuid) to service_role;
revoke execute on function ofc_bale_new_code(), ofc_bale_status(), ofc_bale_unlink(), ofc_google_status() from public, anon;
grant execute on function ofc_bale_new_code(), ofc_bale_status(), ofc_bale_unlink(), ofc_google_status() to authenticated;
