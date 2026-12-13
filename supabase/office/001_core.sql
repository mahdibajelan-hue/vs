-- ============================================================================
-- «مدیریت دفتر و زمان مجری طرح» (office) — stage 2 core: one office, three operational tables
-- ============================================================================
-- Prefix ofc_. One office: a single row in ofc_settings names the project executive (مجری طرح) and the office
-- managers (مسئول دفتر). Only these people (and system admins) see or change office data; the module may show on
-- everyone's launchpad, but every table here is closed by RLS to non-members.
--
--   ofc_requests  تماس‌ها و درخواست‌های ملاقات
--   ofc_meetings  جلسات و تعهدات مجری طرح (a recurring meeting is stored as one row per occurrence, same series_id)
--   ofc_items     امور مهم و اقدامات قابل پیگیری
--   ofc_log       history of every change (filled by trigger, read-only)
--
-- Rules kept by the database (not only by the screen):
--   * nothing is deleted (cancel / close instead);
--   * a confirmed meeting is moved or cancelled only by the executive (or an admin); an office manager proposes the
--     change (pending_change) and the executive approves it with ofc_decide_change();
--   * a moved meeting keeps its first time (original_starts_at / original_ends_at) and needs a reason;
--   * only the executive confirms a meeting, unless the settings let the office manager do it;
--   * an important item is closed only with a result;
--   * confidential meetings are visible to the executive, admins and their creator; others see only a busy block
--     through ofc_busy();
--   * a requester's phone number is wiped one year (settings) after the request is closed (ofc_housekeep()).
-- Missions of the executive (module missions) come through ofc_missions() and count as absence.
-- Idempotent; no begin/commit of its own. Rollback: execution/rollback/office_001_rollback.sql (by hand only).
-- ============================================================================

-- ── module registration
insert into rasta_modules (key, label_fa, is_active) values ('office', 'مدیریت دفتر و زمان مجری طرح', true) on conflict (key) do nothing;
insert into rasta_permissions (module_key, action)
select 'office', a.a from (values ('view'), ('create'), ('edit'), ('delete'), ('submit'), ('review'), ('approve'), ('reject'), ('export'), ('configure')) a(a)
where not exists (select 1 from rasta_permissions p where p.module_key = 'office' and p.action = a.a);

-- ── settings (single row)
create table if not exists ofc_settings (
  id smallint primary key default 1 check (id = 1),
  executive_id uuid references profiles(id),
  manager_ids uuid[] not null default '{}',
  day_start time not null default '08:00',
  day_end time not null default '17:00',
  work_days int[] not null default '{6,0,1,2,3}',          -- extract(dow): 6=Saturday … 3=Wednesday
  buffer_min int not null default 15 check (buffer_min between 0 and 120),
  reminder_min int[] not null default '{1440,120,30}',
  manager_can_confirm boolean not null default false,
  contact_retention_days int not null default 365 check (contact_retention_days between 30 and 3650),
  bale_enabled boolean not null default false,
  google_state text not null default 'off',
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into ofc_settings (id) values (1) on conflict (id) do nothing;

-- 'executive' | 'manager' | 'admin' | null
create or replace function ofc_role() returns text language sql stable security definer set search_path = public as $f$
  select case
    when auth.uid() is null then null
    when s.executive_id = auth.uid() then 'executive'
    when auth.uid() = any (s.manager_ids) then 'manager'
    when is_admin_user() then 'admin'
    else null end
  from ofc_settings s where s.id = 1
$f$;
revoke execute on function ofc_role() from public, anon;
grant execute on function ofc_role() to authenticated;

-- ── sequences for readable codes
create sequence if not exists ofc_request_seq;
create sequence if not exists ofc_meeting_seq;
create sequence if not exists ofc_item_seq;

-- ── 1. calls and meeting requests
create table if not exists ofc_requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('R-' || lpad(nextval('ofc_request_seq')::text, 4, '0')),
  received_at timestamptz not null default now(),
  channel text not null default 'phone' check (channel in ('phone', 'in_person', 'bale', 'letter', 'email', 'other')),
  requester_name text not null check (length(btrim(requester_name)) between 2 and 120),
  requester_org text,
  requester_role text,
  requester_phone text check (requester_phone is null or requester_phone ~ '^[0-9+()\- ]{4,20}$'),
  subject text not null check (length(btrim(subject)) between 2 and 300),
  details text,
  urgency text not null default 'normal' check (urgency in ('normal', 'high', 'urgent')),
  kind text not null default 'meeting' check (kind in ('meeting', 'call_back', 'message')),
  meeting_mode text not null default 'in_person' check (meeting_mode in ('in_person', 'online', 'phone')),
  proposed_at timestamptz,
  duration_min int not null default 30 check (duration_min between 5 and 600),
  status text not null default 'new' check (status in ('new', 'awaiting_decision', 'approved', 'rejected', 'referred', 'closed')),
  decision_note text,
  referred_to text,
  meeting_id uuid,
  bale_chat_id text,
  closed_at timestamptz,
  contact_archived_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create index if not exists ofc_requests_status_idx on ofc_requests (status, received_at desc);

-- ── 2. meetings and commitments
create table if not exists ofc_meetings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('M-' || lpad(nextval('ofc_meeting_seq')::text, 4, '0')),
  title text not null check (length(btrim(title)) between 2 and 300),
  kind text not null default 'external' check (kind in ('internal', 'external', 'site_visit', 'online', 'commitment', 'personal')),
  location text,
  online_link text check (online_link is null or online_link ~* '^https?://'),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  original_starts_at timestamptz,
  original_ends_at timestamptz,
  change_reason text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled', 'done')),
  confidential boolean not null default false,
  free_in_mission boolean not null default false,
  participants text,
  agenda text,
  notes text,
  outcome text,
  request_id uuid references ofc_requests(id),
  series_id uuid,
  recurrence jsonb,
  attachment_path text,
  pending_change jsonb,
  google_event_id text,
  google_etag text,
  sync_state text not null default 'local' check (sync_state in ('local', 'synced', 'pending', 'error')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists ofc_meetings_time_idx on ofc_meetings (starts_at, ends_at);
create index if not exists ofc_meetings_series_idx on ofc_meetings (series_id) where series_id is not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ofc_requests_meeting_fk') then
    alter table ofc_requests add constraint ofc_requests_meeting_fk foreign key (meeting_id) references ofc_meetings(id);
  end if;
end $$;

-- ── 3. important items and follow-ups
create table if not exists ofc_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('T-' || lpad(nextval('ofc_item_seq')::text, 4, '0')),
  title text not null check (length(btrim(title)) between 2 and 300),
  details text,
  category text not null default 'followup' check (category in ('followup', 'letter', 'decision', 'commitment', 'report', 'other')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'critical')),
  owner_name text,
  owner_id uuid references profiles(id),
  due_date date,
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting', 'done', 'cancelled')),
  result text,
  request_id uuid references ofc_requests(id),
  meeting_id uuid references ofc_meetings(id),
  attachment_path text,
  closed_at timestamptz,
  closed_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create index if not exists ofc_items_status_idx on ofc_items (status, due_date);

-- ── history
create table if not exists ofc_log (
  id bigserial primary key,
  tbl text not null,
  record_id uuid not null,
  action text not null,
  changed jsonb,
  by_user uuid,
  at timestamptz not null default now()
);
create index if not exists ofc_log_record_idx on ofc_log (record_id, at desc);

-- ── triggers
create or replace function ofc_stamp() returns trigger language plpgsql set search_path = public as $f$
begin
  if ofc_role() is null then raise exception 'دسترسی به دفتر مجری طرح ندارید'; end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now(); new.updated_by := auth.uid();
    new.created_by := old.created_by; new.created_at := old.created_at; new.code := old.code;
  end if;
  return new;
end $f$;

create or replace function ofc_meetings_rules() returns trigger language plpgsql set search_path = public as $f$
declare r text := ofc_role(); boss boolean; can_confirm boolean; time_changed boolean;
begin
  boss := r in ('executive', 'admin');
  select boss or manager_can_confirm into can_confirm from ofc_settings where id = 1;
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' and not can_confirm then new.status := 'pending'; end if;
    new.original_starts_at := null; new.original_ends_at := null; new.pending_change := null;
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
  if time_changed and old.status = 'confirmed' then
    if coalesce(btrim(new.change_reason), '') = '' or new.change_reason is not distinct from old.change_reason then
      raise exception 'برای جابه‌جایی جلسهٔ تأییدشده دلیل لازم است';
    end if;
  end if;
  if new.status = 'cancelled' and old.status = 'confirmed'
     and (coalesce(btrim(new.change_reason), '') = '' or new.change_reason is not distinct from old.change_reason) then
    raise exception 'برای لغو جلسهٔ تأییدشده دلیل لازم است';
  end if;
  if time_changed then
    new.original_starts_at := coalesce(old.original_starts_at, old.starts_at);
    new.original_ends_at := coalesce(old.original_ends_at, old.ends_at);
    if new.google_event_id is not null then new.sync_state := 'pending'; end if;
  else
    new.original_starts_at := old.original_starts_at; new.original_ends_at := old.original_ends_at;
  end if;
  -- a proposed change is written only through ofc_propose_change / ofc_decide_change
  if new.pending_change is distinct from old.pending_change and current_setting('ofc.change_rpc', true) is distinct from 'on' then
    new.pending_change := old.pending_change;
  end if;
  return new;
end $f$;

create or replace function ofc_items_rules() returns trigger language plpgsql set search_path = public as $f$
begin
  if new.status = 'done' then
    if coalesce(btrim(new.result), '') = '' then raise exception 'بستن این مورد بدون ثبت نتیجه ممکن نیست'; end if;
    if tg_op = 'INSERT' or old.status <> 'done' then new.closed_at := now(); new.closed_by := auth.uid(); end if;
  elsif new.status = 'cancelled' then
    if tg_op = 'INSERT' or old.status <> 'cancelled' then new.closed_at := now(); new.closed_by := auth.uid(); end if;
  else
    new.closed_at := null; new.closed_by := null;
  end if;
  return new;
end $f$;

create or replace function ofc_requests_rules() returns trigger language plpgsql set search_path = public as $f$
begin
  if new.status in ('approved', 'rejected') and ofc_role() = 'manager' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    -- the office manager may approve only when the request already became a meeting through ofc_request_to_meeting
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

create or replace function ofc_log_change() returns trigger language plpgsql security definer set search_path = public as $f$
declare d jsonb := '{}'::jsonb; k text; o jsonb; n jsonb;
begin
  n := to_jsonb(new);
  if tg_op = 'UPDATE' then
    o := to_jsonb(old);
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at', 'updated_by') and (o -> k) is distinct from (n -> k) then
        d := d || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
      end if;
    end loop;
    if d = '{}'::jsonb then return new; end if;
  else
    d := n - 'requester_phone';
  end if;
  insert into ofc_log (tbl, record_id, action, changed, by_user) values (tg_table_name, new.id, lower(tg_op), d, auth.uid());
  return new;
end $f$;

drop trigger if exists ofc_requests_stamp on ofc_requests;
create trigger ofc_requests_stamp before insert or update on ofc_requests for each row execute function ofc_stamp();
drop trigger if exists ofc_requests_rules on ofc_requests;
create trigger ofc_requests_rules before insert or update on ofc_requests for each row execute function ofc_requests_rules();
drop trigger if exists ofc_requests_log on ofc_requests;
create trigger ofc_requests_log after insert or update on ofc_requests for each row execute function ofc_log_change();

drop trigger if exists ofc_meetings_stamp on ofc_meetings;
create trigger ofc_meetings_stamp before insert or update on ofc_meetings for each row execute function ofc_stamp();
drop trigger if exists ofc_meetings_rules on ofc_meetings;
create trigger ofc_meetings_rules before insert or update on ofc_meetings for each row execute function ofc_meetings_rules();
drop trigger if exists ofc_meetings_log on ofc_meetings;
create trigger ofc_meetings_log after insert or update on ofc_meetings for each row execute function ofc_log_change();

drop trigger if exists ofc_items_stamp on ofc_items;
create trigger ofc_items_stamp before insert or update on ofc_items for each row execute function ofc_stamp();
drop trigger if exists ofc_items_rules on ofc_items;
create trigger ofc_items_rules before insert or update on ofc_items for each row execute function ofc_items_rules();
drop trigger if exists ofc_items_log on ofc_items;
create trigger ofc_items_log after insert or update on ofc_items for each row execute function ofc_log_change();

-- settings: the executive and the managers are named by an admin only; members may tune the rest
create or replace function ofc_settings_rules() returns trigger language plpgsql set search_path = public as $f$
begin
  if (new.executive_id is distinct from old.executive_id or new.manager_ids is distinct from old.manager_ids) and not is_admin_user() then
    raise exception 'تعیین مجری طرح و مسئولان دفتر با مدیر سامانه است';
  end if;
  if ofc_role() is null then raise exception 'دسترسی به دفتر مجری طرح ندارید'; end if;
  if new.day_end <= new.day_start then raise exception 'پایان ساعت کاری باید بعد از شروع آن باشد'; end if;
  new.manager_ids := array(select distinct x from unnest(new.manager_ids) x where x is not null and x is distinct from new.executive_id);
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $f$;
drop trigger if exists ofc_settings_rules on ofc_settings;
create trigger ofc_settings_rules before update on ofc_settings for each row execute function ofc_settings_rules();
drop trigger if exists ofc_settings_log on ofc_settings;
create or replace function ofc_settings_log() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  insert into ofc_log (tbl, record_id, action, changed, by_user)
  values ('ofc_settings', '00000000-0000-0000-0000-000000000001', 'update', to_jsonb(new) - 'updated_at' - 'updated_by', auth.uid());
  return new;
end $f$;
create trigger ofc_settings_log after update on ofc_settings for each row execute function ofc_settings_log();

-- ── row-level security (no delete policies: nothing is deleted)
alter table ofc_settings enable row level security;
alter table ofc_requests enable row level security;
alter table ofc_meetings enable row level security;
alter table ofc_items enable row level security;
alter table ofc_log enable row level security;

drop policy if exists ofc_settings_sel on ofc_settings;
create policy ofc_settings_sel on ofc_settings for select to authenticated using (ofc_role() is not null);
drop policy if exists ofc_settings_upd on ofc_settings;
create policy ofc_settings_upd on ofc_settings for update to authenticated using (ofc_role() is not null) with check (ofc_role() is not null or is_admin_user());

drop policy if exists ofc_requests_sel on ofc_requests;
create policy ofc_requests_sel on ofc_requests for select to authenticated using (ofc_role() is not null);
drop policy if exists ofc_requests_ins on ofc_requests;
create policy ofc_requests_ins on ofc_requests for insert to authenticated with check (ofc_role() is not null);
drop policy if exists ofc_requests_upd on ofc_requests;
create policy ofc_requests_upd on ofc_requests for update to authenticated using (ofc_role() is not null) with check (ofc_role() is not null);

drop policy if exists ofc_meetings_sel on ofc_meetings;
create policy ofc_meetings_sel on ofc_meetings for select to authenticated
  using (ofc_role() is not null and (not confidential or ofc_role() in ('executive', 'admin') or created_by = auth.uid()));
drop policy if exists ofc_meetings_ins on ofc_meetings;
create policy ofc_meetings_ins on ofc_meetings for insert to authenticated with check (ofc_role() is not null);
drop policy if exists ofc_meetings_upd on ofc_meetings;
create policy ofc_meetings_upd on ofc_meetings for update to authenticated
  using (ofc_role() is not null and (not confidential or ofc_role() in ('executive', 'admin') or created_by = auth.uid()))
  with check (ofc_role() is not null);

drop policy if exists ofc_items_sel on ofc_items;
create policy ofc_items_sel on ofc_items for select to authenticated using (ofc_role() is not null);
drop policy if exists ofc_items_ins on ofc_items;
create policy ofc_items_ins on ofc_items for insert to authenticated with check (ofc_role() is not null);
drop policy if exists ofc_items_upd on ofc_items;
create policy ofc_items_upd on ofc_items for update to authenticated using (ofc_role() is not null) with check (ofc_role() is not null);

drop policy if exists ofc_log_sel on ofc_log;
create policy ofc_log_sel on ofc_log for select to authenticated using (ofc_role() is not null);

revoke all on ofc_settings, ofc_requests, ofc_meetings, ofc_items, ofc_log from anon;
grant select, update on ofc_settings to authenticated;
grant select, insert, update on ofc_requests, ofc_meetings, ofc_items to authenticated;
grant select on ofc_log to authenticated;
grant usage on sequence ofc_request_seq, ofc_meeting_seq, ofc_item_seq to authenticated;

-- ── RPCs

-- busy blocks in a window, confidential ones without details (for conflict checks by the office manager)
create or replace function ofc_busy(p_from timestamptz, p_to timestamptz)
returns table (id uuid, starts_at timestamptz, ends_at timestamptz, status text, confidential boolean, title text)
language sql stable security definer set search_path = public as $f$
  select m.id, m.starts_at, m.ends_at, m.status, m.confidential,
         case when m.confidential and ofc_role() not in ('executive', 'admin') and m.created_by is distinct from auth.uid() then 'وقت محرمانه' else m.title end
    from ofc_meetings m
   where ofc_role() is not null and m.status in ('pending', 'confirmed')
     and m.starts_at < p_to and m.ends_at > p_from
   order by m.starts_at
$f$;

-- the executive's missions (module missions) as absence
create or replace function ofc_missions(p_from date, p_to date)
returns table (id uuid, code text, destination text, start_date date, end_date date, status text)
language sql stable security definer set search_path = public as $f$
  select m.id, m.code, coalesce(nullif(m.destination_city, ''), m.destination), m.start_date, m.end_date, m.status
    from ms_missions m, ofc_settings s
   where s.id = 1 and ofc_role() is not null and s.executive_id is not null
     and m.requester_id = s.executive_id
     and m.status in ('approved', 'ticket_request', 'ticketing', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed')
     and m.start_date <= p_to and m.end_date >= p_from
   order by m.start_date
$f$;

-- an approved request becomes a meeting without typing it again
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
          case q.meeting_mode when 'online' then 'online' else 'external' end,
          p_location, p_link, p_starts, p_ends,
          case when r in ('executive', 'admin') then 'confirmed' else 'pending' end,
          concat_ws(' — ', q.requester_name, nullif(q.requester_role, ''), nullif(q.requester_org, '')),
          q.details, q.id)
  returning id into mid;
  perform set_config('ofc.change_rpc', 'on', true);
  update ofc_requests set status = case when r in ('executive', 'admin') then 'approved' else 'awaiting_decision' end, meeting_id = mid where id = q.id;
  perform set_config('ofc.change_rpc', 'off', true);
  return mid;
end $f$;

-- the office manager proposes a move or cancel of a confirmed meeting
create or replace function ofc_propose_change(p_meeting uuid, p_action text, p_starts timestamptz, p_ends timestamptz, p_reason text)
returns void language plpgsql security invoker set search_path = public as $f$
begin
  if ofc_role() is null then raise exception 'دسترسی به دفتر مجری طرح ندارید'; end if;
  if p_action not in ('move', 'cancel') then raise exception 'نوع تغییر نامعتبر است'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'دلیل تغییر لازم است'; end if;
  if p_action = 'move' and (p_starts is null or p_ends is null or p_ends <= p_starts) then raise exception 'زمان پیشنهادی نامعتبر است'; end if;
  perform set_config('ofc.change_rpc', 'on', true);
  update ofc_meetings set pending_change = jsonb_build_object('action', p_action, 'starts_at', p_starts, 'ends_at', p_ends,
      'reason', btrim(p_reason), 'by', auth.uid(), 'at', now())
   where id = p_meeting and status = 'confirmed';
  if not found then raise exception 'فقط برای جلسهٔ تأییدشده درخواست تغییر ثبت می‌شود'; end if;
  perform set_config('ofc.change_rpc', 'off', true);
end $f$;

-- the executive approves or rejects a proposed change
create or replace function ofc_decide_change(p_meeting uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security invoker set search_path = public as $f$
declare m ofc_meetings; c jsonb;
begin
  if ofc_role() not in ('executive', 'admin') then raise exception 'تصمیم دربارهٔ تغییر جلسه با مجری طرح است'; end if;
  select * into m from ofc_meetings where id = p_meeting for update;
  if not found or m.pending_change is null then raise exception 'درخواست تغییری برای این جلسه نیست'; end if;
  c := m.pending_change;
  perform set_config('ofc.change_rpc', 'on', true);
  if p_approve then
    if c ->> 'action' = 'cancel' then
      update ofc_meetings set status = 'cancelled', change_reason = c ->> 'reason', pending_change = null where id = p_meeting;
    else
      update ofc_meetings set starts_at = (c ->> 'starts_at')::timestamptz, ends_at = (c ->> 'ends_at')::timestamptz,
             change_reason = c ->> 'reason', pending_change = null where id = p_meeting;
    end if;
  else
    update ofc_meetings set pending_change = null,
           notes = concat_ws(E'\n', notes, 'درخواست تغییر رد شد' || coalesce(': ' || nullif(btrim(p_note), ''), '')) where id = p_meeting;
  end if;
  perform set_config('ofc.change_rpc', 'off', true);
end $f$;

-- wipe requesters' phone numbers after the retention period (called when the module opens; cheap)
create or replace function ofc_housekeep() returns int language plpgsql security definer set search_path = public as $f$
declare n int;
begin
  if ofc_role() is null then return 0; end if;
  update ofc_requests q set requester_phone = null, bale_chat_id = null, contact_archived_at = now()
    from ofc_settings s
   where s.id = 1 and q.contact_archived_at is null and q.closed_at is not null
     and q.closed_at < now() - make_interval(days => s.contact_retention_days)
     and (q.requester_phone is not null or q.bale_chat_id is not null);
  get diagnostics n = row_count;
  return n;
end $f$;

-- ── bell: what needs the executive or the office manager
create or replace function my_office_notifications() returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare
  v jsonb := '[]'::jsonb; r record; role text := ofc_role(); s ofc_settings;
  now_ir timestamp := now() at time zone 'Asia/Tehran';
  mins int; bucket int; lbl text;
begin
  if role is null or role = 'admin' then return v; end if;
  select * into s from ofc_settings where id = 1;
  -- new calls and requests (office manager), requests waiting for a decision (executive)
  for r in select id, code, subject, requester_name, status, urgency, received_at from ofc_requests
            where (role = 'manager' and status = 'new') or (role = 'executive' and status = 'awaiting_decision')
            order by received_at desc limit 40 loop
    v := v || jsonb_build_object('id', 'ofr-' || r.id || '-' || r.status, 'source', 'office', 'module', 'office',
      'severity', case when r.urgency = 'urgent' then 'warn' else 'action' end, 'title', r.code,
      'body', case when r.status = 'new' then 'درخواست تازه از ' || r.requester_name || ': ' || r.subject
                   else 'درخواست ملاقات منتظر تصمیم شما: ' || r.requester_name || ' — ' || r.subject end,
      'recordId', r.id, 'at', r.received_at);
  end loop;
  -- meetings waiting for confirmation, and proposed changes (executive)
  if role = 'executive' then
    for r in select id, code, title, starts_at, pending_change, updated_at from ofc_meetings
              where status in ('pending', 'confirmed') and starts_at > now() - interval '1 hour'
                and (status = 'pending' or pending_change is not null) order by starts_at limit 40 loop
      v := v || jsonb_build_object('id', 'ofp-' || r.id || '-' || coalesce(r.pending_change ->> 'at', 'p'), 'source', 'office', 'module', 'office',
        'severity', 'action', 'title', r.code,
        'body', case when r.pending_change is null then 'جلسه منتظر تأیید شما: ' || r.title || ' (' || to_char(r.starts_at at time zone 'Asia/Tehran', 'HH24:MI') || ')'
                     when r.pending_change ->> 'action' = 'cancel' then 'درخواست لغو جلسه: ' || r.title
                     else 'درخواست جابه‌جایی جلسه: ' || r.title end,
        'recordId', r.id, 'at', r.updated_at);
    end loop;
  end if;
  -- reminders before meetings (1 day / 2 hours / 30 minutes by default; one item per step, no repeats)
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
      'recordId', r.id, 'at', now());
  end loop;
  -- items overdue or due within two days
  for r in select id, code, title, due_date, priority from ofc_items
            where status in ('open', 'in_progress', 'waiting') and due_date is not null and due_date <= now_ir::date + 2
            order by due_date limit 40 loop
    v := v || jsonb_build_object('id', 'ofi-' || r.id || '-' || case when r.due_date < now_ir::date then 'late' else 'near' end,
      'source', 'office', 'module', 'office',
      'severity', case when r.due_date < now_ir::date then 'warn' else 'action' end, 'title', r.code,
      'body', case when r.due_date < now_ir::date then 'مهلت گذشته (' || (now_ir::date - r.due_date) || ' روز): ' else 'مهلت نزدیک: ' end || r.title,
      'recordId', r.id, 'at', now());
  end loop;
  -- overlapping meetings in the next 14 days (with the buffer)
  for r in select a.id, a.code, a.title, b.id b_id, b.title b_title, a.starts_at from ofc_meetings a join ofc_meetings b
              on b.id <> a.id and b.status in ('pending', 'confirmed') and a.status in ('pending', 'confirmed')
             and b.starts_at < a.ends_at + make_interval(mins => s.buffer_min) and b.ends_at + make_interval(mins => s.buffer_min) > a.starts_at
             and (b.starts_at, b.id) > (a.starts_at, a.id)
            where a.starts_at > now() and a.starts_at < now() + interval '14 days' and not a.all_day and not b.all_day
            order by a.starts_at limit 20 loop
    v := v || jsonb_build_object('id', 'ofc-' || r.id || '-' || r.b_id, 'source', 'office', 'module', 'office',
      'severity', 'warn', 'title', r.code, 'body', 'تداخل زمانی: ' || r.title || ' با ' || r.b_title, 'recordId', r.id, 'at', r.starts_at);
  end loop;
  return v;
end $f$;

revoke execute on function ofc_busy(timestamptz, timestamptz), ofc_missions(date, date), ofc_request_to_meeting(uuid, timestamptz, timestamptz, text, text, text),
  ofc_propose_change(uuid, text, timestamptz, timestamptz, text), ofc_decide_change(uuid, boolean, text), ofc_housekeep(), my_office_notifications() from public, anon;
grant execute on function ofc_busy(timestamptz, timestamptz), ofc_missions(date, date), ofc_request_to_meeting(uuid, timestamptz, timestamptz, text, text, text),
  ofc_propose_change(uuid, text, timestamptz, timestamptz, text), ofc_decide_change(uuid, boolean, text), ofc_housekeep(), my_office_notifications() to authenticated;

-- people the admin can pick as executive / office manager (names only)
create or replace function ofc_people() returns table (id uuid, full_name text)
language sql stable security definer set search_path = public as $f$
  select p.id, coalesce(nullif(p.full_name, ''), p.email) from profiles p
   where (ofc_role() is not null) and coalesce(p.account_status, 'active') = 'active' order by 2
$f$;
revoke execute on function ofc_people() from public, anon;
grant execute on function ofc_people() to authenticated;

-- ── private attachments bucket (invitations, letters)
insert into storage.buckets (id, name, public) values ('office', 'office', false) on conflict (id) do nothing;
drop policy if exists office_files_read on storage.objects;
create policy office_files_read on storage.objects for select to authenticated using (bucket_id = 'office' and ofc_role() is not null);
drop policy if exists office_files_write on storage.objects;
create policy office_files_write on storage.objects for insert to authenticated with check (bucket_id = 'office' and ofc_role() is not null);

-- ── the bell's single call now includes the office
create or replace function my_notifications_all()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v jsonb := '{}'::jsonb; f text; r jsonb;
begin
  foreach f in array array['my_notifications', 'my_finance_notifications', 'my_land_notifications', 'cm_my_notifications', 'my_material_notifications',
                           'my_engineering_notifications', 'my_execution_notifications', 'my_supervision_notifications', 'my_mission_notifications',
                           'my_office_notifications'] loop
    begin
      execute format('select %I()', f) into r;
      v := v || jsonb_build_object(f, coalesce(r, '[]'::jsonb));
    exception when others then
      v := v || jsonb_build_object(f, null, f || '__error', sqlerrm);
    end;
  end loop;
  return v;
end $$;
revoke execute on function my_notifications_all() from public, anon;
grant execute on function my_notifications_all() to authenticated;
