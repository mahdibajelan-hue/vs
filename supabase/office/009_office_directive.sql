-- Office directive («دستورالعمل جامع مدیریت دفتر، تنظیم برنامه و اختصاص وقت ملاقات مجری طرح») in the office module:
--   * the daily base plan (time blocks: focused work, internal visits, contractor visits, project reviews …) in the settings;
--   * the requester's category, the kind of topic (suggested duration), the related project, the reasons of urgency,
--     the pre-approval checklist and «summary received» on requests;
--   * the priority class of meetings (crisis … routine), the organiser of an invitation, how necessary the executive's
--     attendance is, the project, the committee, and «documents needed / received»;
--   * committees and working groups the executive belongs to (ofc_committees), matched with invitations;
--   * a morning brief to the executive and the office managers and an end-of-day summary to the managers in Bale;
--   * bell items: documents still missing before a meeting, invitations (high priority classes) not yet decided.
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/office_009_rollback.sql

-- ── settings: the base daily plan and the project-review rule
alter table ofc_settings add column if not exists day_blocks jsonb not null default '[
  {"from":"08:00","to":"08:15","kind":"review","label":"هماهنگی و مرور برنامهٔ روز"},
  {"from":"08:15","to":"09:45","kind":"focus","label":"کار متمرکز مدیریتی، مکاتبات و تصمیم‌گیری"},
  {"from":"09:45","to":"10:00","kind":"prep","label":"آماده‌سازی ملاقات‌ها"},
  {"from":"10:00","to":"11:00","kind":"internal","label":"ملاقات کارکنان و کارشناسان داخلی"},
  {"from":"11:00","to":"12:30","kind":"external","label":"ملاقات پیمانکاران و مشاوران"},
  {"from":"12:30","to":"13:00","kind":"followup","label":"پیگیری تصمیمات و اقدامات"},
  {"from":"13:00","to":"13:30","kind":"break","label":"استراحت و ناهار"},
  {"from":"13:30","to":"15:30","kind":"projects","label":"جلسات تخصصی و پایش پروژه‌ها"},
  {"from":"15:30","to":"16:15","kind":"admin","label":"مکاتبات و امور اداری"},
  {"from":"16:15","to":"17:00","kind":"wrapup","label":"جمع‌بندی و برنامه‌ریزی روز بعد"}
]'::jsonb;
alter table ofc_settings add column if not exists review_projects uuid[] not null default '{}';
alter table ofc_settings add column if not exists review_per_month int not null default 1;
alter table ofc_settings add column if not exists brief_hours int not null default 2;
alter table ofc_settings add column if not exists bale_brief boolean not null default true;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ofc_settings_review_per_month_chk') then
    alter table ofc_settings add constraint ofc_settings_review_per_month_chk check (review_per_month between 0 and 8);
    alter table ofc_settings add constraint ofc_settings_brief_hours_chk check (brief_hours between 0 and 72);
    alter table ofc_settings add constraint ofc_settings_day_blocks_chk check (jsonb_typeof(day_blocks) = 'array' and jsonb_array_length(day_blocks) <= 24);
  end if;
end $$;

-- ── committees and working groups the executive belongs to (section 3-4)
create sequence if not exists ofc_committee_seq;
create table if not exists ofc_committees (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('C-' || lpad(nextval('ofc_committee_seq')::text, 3, '0')),
  title text not null check (length(btrim(title)) between 2 and 200),
  organizer text,
  exec_role text,
  frequency text not null default 'monthly' check (frequency in ('weekly', 'biweekly', 'monthly', 'quarterly', 'irregular')),
  weekday int check (weekday between 0 and 6),
  usual_time time,
  duration_min int not null default 90 check (duration_min between 15 and 600),
  location text,
  attendance_need text not null default 'required' check (attendance_need in ('required', 'recommended', 'optional', 'delegate')),
  start_date date,
  end_date date,
  active boolean not null default true,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
alter table ofc_committees enable row level security;
revoke all on ofc_committees from anon;
grant select, insert, update, delete on ofc_committees to authenticated;
drop policy if exists ofc_committees_sel on ofc_committees;
create policy ofc_committees_sel on ofc_committees for select to authenticated using (ofc_role() is not null);
drop policy if exists ofc_committees_ins on ofc_committees;
create policy ofc_committees_ins on ofc_committees for insert to authenticated with check (ofc_role() is not null);
drop policy if exists ofc_committees_upd on ofc_committees;
create policy ofc_committees_upd on ofc_committees for update to authenticated using (ofc_role() is not null) with check (ofc_role() is not null);
drop trigger if exists ofc_committees_stamp on ofc_committees;
create trigger ofc_committees_stamp before insert or update on ofc_committees for each row execute function ofc_stamp();
drop trigger if exists ofc_committees_log on ofc_committees;
create trigger ofc_committees_log after insert or update on ofc_committees for each row execute function ofc_log_change();

-- ── requests: who is asking, about what, for which project, why urgent, the checklist
alter table ofc_requests add column if not exists requester_type text;
alter table ofc_requests add column if not exists topic_kind text;
alter table ofc_requests add column if not exists project_id uuid references im_projects(id) on delete set null;
alter table ofc_requests add column if not exists urgent_reasons text[] not null default '{}';
alter table ofc_requests add column if not exists checklist jsonb not null default '{}'::jsonb;
alter table ofc_requests add column if not exists brief_received boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ofc_requests_requester_type_chk') then
    alter table ofc_requests add constraint ofc_requests_requester_type_chk
      check (requester_type is null or requester_type in ('staff', 'contractor', 'consultant', 'vendor', 'senior', 'other'));
    alter table ofc_requests add constraint ofc_requests_topic_kind_chk
      check (topic_kind is null or topic_kind in ('quick', 'brief', 'exec', 'negotiation', 'review'));
    alter table ofc_requests add constraint ofc_requests_urgent_reasons_chk
      check (urgent_reasons <@ array['financial', 'safety', 'stoppage', 'legal', 'opportunity', 'senior']::text[]);
    alter table ofc_requests add constraint ofc_requests_checklist_chk check (jsonb_typeof(checklist) = 'object');
  end if;
end $$;
create index if not exists ofc_requests_project_idx on ofc_requests (project_id) where project_id is not null;

-- ── meetings: priority class, organiser, attendance, project, committee, documents
alter table ofc_meetings add column if not exists priority_class text;
alter table ofc_meetings add column if not exists organizer text;
alter table ofc_meetings add column if not exists attendance_need text;
alter table ofc_meetings add column if not exists project_id uuid references im_projects(id) on delete set null;
alter table ofc_meetings add column if not exists committee_id uuid references ofc_committees(id) on delete set null;
alter table ofc_meetings add column if not exists brief_needed boolean not null default false;
alter table ofc_meetings add column if not exists brief_received boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ofc_meetings_priority_class_chk') then
    alter table ofc_meetings add constraint ofc_meetings_priority_class_chk check (priority_class is null or priority_class in
      ('crisis', 'ceo_ministry', 'mission', 'committee', 'project_review', 'staff', 'contractor', 'routine'));
    alter table ofc_meetings add constraint ofc_meetings_attendance_need_chk
      check (attendance_need is null or attendance_need in ('required', 'recommended', 'optional', 'delegate'));
  end if;
end $$;
create index if not exists ofc_meetings_project_idx on ofc_meetings (project_id, starts_at) where project_id is not null;
create index if not exists ofc_meetings_committee_idx on ofc_meetings (committee_id) where committee_id is not null;

-- a committee is ended (active = false, end date), not deleted, once meetings refer to it
drop policy if exists ofc_committees_del on ofc_committees;
create policy ofc_committees_del on ofc_committees for delete to authenticated
  using (ofc_role() is not null and not exists (select 1 from ofc_meetings m where m.committee_id = ofc_committees.id));

-- projects the office can choose from (every project, for the office only)
create or replace function ofc_projects() returns table (id uuid, name text, short_code text)
language sql stable security definer set search_path = public as $f$
  select p.id, p.name, p.short_code from im_projects p
   where ofc_role() is not null and p.scope_level <> 'organization' order by p.name
$f$;
revoke execute on function ofc_projects() from public, anon;
grant execute on function ofc_projects() to authenticated;

-- a request becomes a meeting with its project, its class (from the requester's category) and «documents needed»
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
  insert into ofc_meetings (title, kind, location, online_link, starts_at, ends_at, status, participants, agenda, request_id,
                            project_id, priority_class, brief_needed, brief_received)
  values (coalesce(nullif(btrim(p_title), ''), q.subject),
          case when q.meeting_mode = 'online' then 'online' when q.kind = 'session' then 'internal' else 'external' end,
          p_location, p_link, p_starts, p_ends,
          case when r in ('executive', 'admin') then 'confirmed' else 'pending' end,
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
  update ofc_requests set status = case when r in ('executive', 'admin') then 'approved' else 'awaiting_decision' end, meeting_id = mid where id = q.id;
  perform set_config('ofc.change_rpc', 'off', true);
  return mid;
end $f$;

-- ── bell items of the directive (office managers and the executive)
create or replace function ofc_directive_items(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare v jsonb := '[]'::jsonb; r record; role text := ofc_role_of(p_user); s ofc_settings;
begin
  if role is null or role = 'admin' then return v; end if;
  select * into s from ofc_settings where id = 1;
  -- documents and summary not yet received for a meeting that needs them (the office collects them)
  if role = 'manager' then
    for r in select id, code, title, starts_at from ofc_meetings
              where status in ('pending', 'confirmed') and brief_needed and not brief_received
                and starts_at > now() and starts_at <= now() + make_interval(hours => greatest(s.brief_hours, 1) + 22)
                and not confidential order by starts_at limit 20 loop
      v := v || jsonb_build_object('id', 'ofb-' || r.id, 'source', 'office', 'module', 'office',
        'severity', case when r.starts_at <= now() + make_interval(hours => greatest(s.brief_hours, 1)) then 'warn' else 'action' end, 'title', r.code,
        'body', 'خلاصهٔ موضوع و مستندات جلسه هنوز دریافت نشده: ' || r.title, 'recordId', r.id, 'at', now(), 'startsAt', r.starts_at);
    end loop;
  end if;
  -- an invitation of high priority that has waited more than a day without a decision
  for r in select id, code, title, starts_at, organizer, created_at from ofc_meetings
            where status = 'pending' and priority_class in ('crisis', 'ceo_ministry', 'committee') and starts_at > now()
              and created_at < now() - interval '1 day' order by starts_at limit 20 loop
    v := v || jsonb_build_object('id', 'ofv-' || r.id, 'source', 'office', 'module', 'office', 'severity', 'warn', 'title', r.code,
      'body', 'دعوت‌نامه تعیین تکلیف نشده: ' || r.title || coalesce(' — ' || nullif(r.organizer, ''), ''), 'recordId', r.id, 'at', r.created_at, 'startsAt', r.starts_at);
  end loop;
  return v;
end $f$;
revoke execute on function ofc_directive_items(uuid) from public, anon, authenticated;
grant execute on function ofc_directive_items(uuid) to service_role;

do $d$ begin
  if exists (select 1 from pg_proc where proname = 'ofc_office_bell_core' and pronamespace = 'public'::regnamespace) then
    execute $q$create or replace function ofc_office_bell_core() returns jsonb language sql stable security definer set search_path = public as $f$
      select ofc_notifications_for(auth.uid()) || ofc_directive_items(auth.uid())
    $f$$q$;
  else
    execute $q$create or replace function my_office_notifications() returns jsonb language sql stable security definer set search_path = public as $f$
      select ofc_notifications_for(auth.uid()) || ofc_directive_items(auth.uid())
    $f$$q$;
  end if;
end $d$;

-- ── Bale: the morning brief (executive and managers) and the end-of-day summary (managers), once a working day each
create or replace function ofc_queue_brief() returns int language plpgsql security definer set search_path = public as $f$
declare
  s ofc_settings; n int := 0; k int; r record; now_ir timestamp := now() at time zone 'Asia/Tehran'; today date := (now() at time zone 'Asia/Tehran')::date;
  h int := extract(hour from now() at time zone 'Asia/Tehran'); rows jsonb; mission text; role text;
begin
  select * into s from ofc_settings where id = 1;
  if not s.bale_brief or not (extract(dow from now_ir)::int = any (s.work_days)) then return 0; end if;
  for r in select l.user_id, l.chat_id from ofc_bale_links l
            where l.user_id = s.executive_id or l.user_id = any (s.manager_ids) loop
    role := ofc_role_of(r.user_id);
    if h between 6 and 9 then
      select coalesce(jsonb_agg(jsonb_build_object('title', case when m.confidential and role <> 'executive' then 'وقت رزرو‌شده' else m.title end,
               'starts_at', m.starts_at, 'ends_at', m.ends_at, 'status', m.status, 'location', m.location, 'all_day', m.all_day, 'class', m.priority_class) order by m.starts_at), '[]'::jsonb)
        into rows from ofc_meetings m
       where m.status in ('pending', 'confirmed') and (m.starts_at at time zone 'Asia/Tehran')::date = today;
      select string_agg(coalesce(nullif(x.destination_city, ''), x.destination, x.code), '، ') into mission from ms_missions x
       where x.requester_id = s.executive_id and x.start_date <= today and x.end_date >= today
         and x.status in ('approved', 'ticket_request', 'ticketing', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed');
      insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
      values ('brief-' || r.user_id || '-' || today, r.chat_id, 'day_brief', jsonb_build_object(
        'role', role, 'rows', rows, 'mission', mission,
        'awaiting', (select count(*) from ofc_requests where status = case when role = 'executive' then 'awaiting_decision' else 'new' end),
        'late_items', (select count(*) from ofc_items where status in ('open', 'in_progress', 'waiting') and due_date < today),
        'due_today', (select count(*) from ofc_items where status in ('open', 'in_progress', 'waiting') and due_date = today),
        'no_brief', (select count(*) from ofc_meetings where status in ('pending', 'confirmed') and brief_needed and not brief_received
                      and (starts_at at time zone 'Asia/Tehran')::date = today)))
      on conflict (dedupe_key) do nothing;
      get diagnostics k = row_count; n := n + k;
    elsif h between 16 and 18 and role = 'manager' then
      insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
      values ('close-' || r.user_id || '-' || today, r.chat_id, 'day_close', jsonb_build_object(
        'open_requests', (select count(*) from ofc_requests where status in ('new', 'awaiting_decision')),
        'not_closed', (select count(*) from ofc_meetings where status = 'confirmed' and ends_at < now() and (starts_at at time zone 'Asia/Tehran')::date = today),
        'late_items', (select count(*) from ofc_items where status in ('open', 'in_progress', 'waiting') and due_date < today),
        'tomorrow', (select count(*) from ofc_meetings where status in ('pending', 'confirmed') and (starts_at at time zone 'Asia/Tehran')::date = today + 1),
        'tomorrow_pending', (select count(*) from ofc_meetings where status = 'pending' and (starts_at at time zone 'Asia/Tehran')::date = today + 1)))
      on conflict (dedupe_key) do nothing;
      get diagnostics k = row_count; n := n + k;
    end if;
  end loop;
  return n;
end $f$;
revoke execute on function ofc_queue_brief() from public, anon, authenticated;
grant execute on function ofc_queue_brief() to service_role;
