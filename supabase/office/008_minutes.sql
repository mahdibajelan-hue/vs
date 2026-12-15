-- ============================================================================
-- «مرکز مدیریت جلسات و مصوبات» (Meeting & Resolution Management Center) — part of the office module.
--
-- A meeting's minutes (صورت‌جلسه): projects (none = a general/staff meeting), people with their role, attendance and
-- electronic approval, agenda topics with their discussion, and resolutions. A resolution that needs follow-up becomes
-- exactly one action (task) of the existing Issues & Actions module when the minutes are published: under the issue
-- the resolution names, or under one follow-up issue per minutes and project («پیگیری مصوبات صورت‌جلسهٔ …»). The task's
-- state flows back into the resolution; changes of owner or deadline after publication go to the task with a reason.
--
-- Workflow: draft → chair_review → (chair_returned → chair_review) → signing → final; final → draft again only as a new
-- version (the published one is kept in ofc_minutes_versions). Every approval is a row of ofc_minutes_signs (person,
-- time, version, kind, result, note) written only by the workflow functions, for the signed-in person themselves.
--
-- Reuses: profiles (people), im_projects + im_is_project_member (projects and access), im_issues / im_issue_tasks
-- (actions, their reminders and dashboards), ofc_log (history), the office bell and the office Bale bot.
-- Idempotent; no begin/commit of its own. Rollback: execution/rollback/office_008_rollback.sql.
-- ============================================================================

-- ── settings (one row): numbering, finalisation policy, reminders, the paper's header
create table if not exists ofc_mn_settings (
  id int primary key default 1 check (id = 1),
  number_pattern text not null default 'ص‌ج-{year}-{seq}',
  finalize_policy text not null default 'all_responded' check (finalize_policy in ('all_responded', 'all_approved', 'chair_only')),
  sign_days int not null default 3 check (sign_days between 1 and 30),
  reminder_days int[] not null default '{3,1,0}',
  org_title text not null default 'دفتر مجری طرح',
  logo_path text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
-- the header and footer lines of the official paper (editable by the admin and the executive)
alter table ofc_mn_settings add column if not exists paper jsonb not null default jsonb_build_object(
  'company_fa', 'شرکت مهندسی و توسعه گاز ایران', 'project_fa', 'طرح خط لوله ششم سراسری',
  'company_en', 'Iranian Gas Engineering & Development Company', 'project_en', '6th National Gas Pipeline Project',
  'office_en', 'Project Executive Office • IGEDC', 'address', '');
insert into ofc_mn_settings (id) values (1) on conflict (id) do nothing;
create table if not exists ofc_mn_counters (year int primary key, last int not null default 0);

-- ── the minutes
create table if not exists ofc_minutes (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  title text not null check (length(btrim(title)) >= 3),
  mtype text not null default 'coordination' check (mtype in ('management', 'technical', 'executive', 'contractual', 'coordination', 'supervisory', 'followup', 'other')),
  held_on date not null,
  starts_at time, ends_at time,
  location text,
  mode text not null default 'in_person' check (mode in ('in_person', 'online', 'hybrid')),
  chair_id uuid references profiles(id), chair_name text,
  secretary_id uuid references profiles(id), secretary_name text,
  agenda text, intro text, closing text,
  scope text not null default 'project' check (scope in ('project', 'general')),
  status text not null default 'draft' check (status in ('draft', 'chair_review', 'chair_returned', 'signing', 'final', 'cancelled')),
  version int not null default 1,
  chair_note text,
  sign_due date,
  finalized_at timestamptz, finalized_by uuid references profiles(id),
  exception_note text,
  cancel_reason text,
  office_meeting_id uuid references ofc_meetings(id) on delete set null,
  source_minutes_id uuid references ofc_minutes(id) on delete set null,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz,
  constraint ofc_minutes_time_ck check (starts_at is null or ends_at is null or ends_at > starts_at)
);
create unique index if not exists ofc_minutes_code_uq on ofc_minutes (code);
create index if not exists ofc_minutes_held_idx on ofc_minutes (held_on desc);
create index if not exists ofc_minutes_status_idx on ofc_minutes (status);
create index if not exists ofc_minutes_chair_idx on ofc_minutes (chair_id);
create index if not exists ofc_minutes_secretary_idx on ofc_minutes (secretary_id);
create index if not exists ofc_minutes_creator_idx on ofc_minutes (created_by);
create index if not exists ofc_minutes_meeting_idx on ofc_minutes (office_meeting_id);

create table if not exists ofc_minutes_projects (
  minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  project_id uuid not null references im_projects(id) on delete restrict,
  primary key (minutes_id, project_id)
);
create index if not exists ofc_minutes_projects_p_idx on ofc_minutes_projects (project_id);

-- people: from the users (user_id) or from outside the system (user_id null: name, position, organisation, phone by hand;
-- such a person never gets access to the system through these minutes)
create table if not exists ofc_minutes_people (
  id uuid primary key default gen_random_uuid(),
  minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  user_id uuid references profiles(id),
  name text not null check (length(btrim(name)) >= 2),
  position text, org text, phone text,
  role text not null default 'member' check (role in ('chair', 'secretary', 'member', 'guest', 'observer')),
  attendance text not null default 'present' check (attendance in ('present', 'online', 'absent', 'excused', 'no_show')),
  absence_reason text,
  must_sign boolean not null default true,
  sign_state text not null default 'none' check (sign_state in ('none', 'pending', 'approved', 'rejected', 'no_response', 'exempt')),
  sign_note text,
  signed_at timestamptz,
  signed_version int,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ofc_minutes_people_m_idx on ofc_minutes_people (minutes_id, sort);
create index if not exists ofc_minutes_people_u_idx on ofc_minutes_people (user_id);
create unique index if not exists ofc_minutes_people_uq on ofc_minutes_people (minutes_id, user_id) where user_id is not null;

create table if not exists ofc_minutes_topics (
  id uuid primary key default gen_random_uuid(),
  minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  sort int not null default 0,
  title text not null check (length(btrim(title)) >= 2),
  discussion text, notes text,
  project_id uuid references im_projects(id),
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ofc_minutes_topics_m_idx on ofc_minutes_topics (minutes_id, sort);

create table if not exists ofc_minutes_resolutions (
  id uuid primary key default gen_random_uuid(),
  minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  topic_id uuid references ofc_minutes_topics(id) on delete set null,
  seq int not null,
  code text not null,
  title text not null check (length(btrim(title)) >= 3),
  body text,
  rtype text not null default 'executive_action' check (rtype in ('decision', 'agreement', 'executive_action', 'technical_action', 'contractual_action', 'review_request', 'referral', 'issue_fix', 'other')),
  project_id uuid references im_projects(id),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  needs_followup boolean not null default true,
  owner_id uuid references profiles(id), owner_name text,
  collaborators uuid[] not null default '{}',
  follow_up_id uuid references profiles(id),
  approver_id uuid references profiles(id),
  org_unit text,
  start_date date, due_date date,
  notes text,
  attachments jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'pending_publish', 'published', 'in_progress', 'done_pending', 'approved', 'returned', 'cancelled')),
  cancel_reason text,
  issue_id uuid references im_issues(id) on delete set null,
  task_id uuid references im_issue_tasks(id) on delete set null,
  sort int not null default 0,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ofc_minutes_res_dates_ck check (start_date is null or due_date is null or due_date >= start_date),
  unique (minutes_id, seq)
);
create unique index if not exists ofc_minutes_res_task_uq on ofc_minutes_resolutions (task_id) where task_id is not null;
create index if not exists ofc_minutes_res_m_idx on ofc_minutes_resolutions (minutes_id, sort, seq);
create index if not exists ofc_minutes_res_owner_idx on ofc_minutes_resolutions (owner_id);
create index if not exists ofc_minutes_res_follow_idx on ofc_minutes_resolutions (follow_up_id);
create index if not exists ofc_minutes_res_due_idx on ofc_minutes_resolutions (due_date);

-- approvals and workflow steps: insert-only, written by the workflow functions
create table if not exists ofc_minutes_signs (
  id bigint generated always as identity primary key,
  minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  version int not null,
  user_id uuid not null references profiles(id),
  kind text not null check (kind in ('submit', 'chair', 'participant', 'exception', 'publish', 'amend', 'cancel', 'remind', 'new_version')),
  result text not null check (result in ('submitted', 'approved', 'rejected', 'returned', 'published', 'amended', 'cancelled', 'reminded', 'opened')),
  note text,
  ref_id uuid,
  at timestamptz not null default now(),
  client text
);
create index if not exists ofc_minutes_signs_m_idx on ofc_minutes_signs (minutes_id, at);

-- each published version, as it was
create table if not exists ofc_minutes_versions (
  minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  version int not null,
  snapshot jsonb not null,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  primary key (minutes_id, version)
);

-- ── who may do what
create or replace function ofc_mn_is_office() returns boolean language sql stable security definer set search_path = public as $f$
  select ofc_role() is not null or is_admin_user()
$f$;
create or replace function ofc_mn_is_boss() returns boolean language sql stable security definer set search_path = public as $f$
  select coalesce(ofc_role() in ('executive', 'admin'), false) or is_admin_user()
$f$;

create or replace function ofc_mn_can_see(p_minutes uuid) returns boolean language sql stable security definer set search_path = public as $f$
  select exists (
    select 1 from ofc_minutes x where x.id = p_minutes and auth.uid() is not null and (
         ofc_mn_is_office()
      or (x.deleted_at is null and (
           x.created_by = auth.uid() or auth.uid() in (x.chair_id, x.secretary_id)
        or exists (select 1 from ofc_minutes_people p where p.minutes_id = x.id and p.user_id = auth.uid())
        or exists (select 1 from ofc_minutes_resolutions r where r.minutes_id = x.id
                     and (auth.uid() in (r.owner_id, r.follow_up_id, r.approver_id) or auth.uid() = any (r.collaborators)))
        or exists (select 1 from ofc_minutes_projects mp where mp.minutes_id = x.id and im_is_project_member(mp.project_id))))))
$f$;

create or replace function ofc_mn_can_edit(p_minutes uuid) returns boolean language sql stable security definer set search_path = public as $f$
  select exists (
    select 1 from ofc_minutes x where x.id = p_minutes and x.deleted_at is null and x.status in ('draft', 'chair_returned')
      and (ofc_mn_is_office() or x.created_by = auth.uid() or x.secretary_id = auth.uid()))
$f$;

-- anyone in the office, or a member of at least one project, may write minutes (non-office people: for their projects)
create or replace function ofc_mn_can_create() returns boolean language sql stable security definer set search_path = public as $f$
  select auth.uid() is not null and (ofc_mn_is_office()
    or exists (select 1 from im_projects p where p.scope_level <> 'organization' and im_is_project_member(p.id)))
$f$;

-- the minutes a child row belongs to (for the history's access rule)
create or replace function ofc_mn_owner_of(p_tbl text, p_id uuid) returns uuid language sql stable security definer set search_path = public as $f$
  select case p_tbl
    when 'ofc_minutes' then p_id
    when 'ofc_minutes_people' then (select minutes_id from ofc_minutes_people where id = p_id)
    when 'ofc_minutes_topics' then (select minutes_id from ofc_minutes_topics where id = p_id)
    when 'ofc_minutes_resolutions' then (select minutes_id from ofc_minutes_resolutions where id = p_id)
    else null end
$f$;

-- ── numbering: «ص‌ج-۱۴۰۵-۰۰۷» style from the admin's pattern; {year} = Jalali year, {seq} = number in that year
create or replace function ofc_mn_jyear(d date) returns int language sql immutable as $f$
  select extract(year from d)::int - case when d >= make_date(extract(year from d)::int, 3, 21) then 621 else 622 end
$f$;
create or replace function ofc_mn_next_code(d date) returns text language plpgsql security definer set search_path = public as $f$
declare y int := ofc_mn_jyear(coalesce(d, current_date)); n int; pat text;
begin
  insert into ofc_mn_counters (year, last) values (y, 1) on conflict (year) do update set last = ofc_mn_counters.last + 1 returning last into n;
  select number_pattern into pat from ofc_mn_settings where id = 1;
  pat := coalesce(nullif(btrim(pat), ''), 'ص‌ج-{year}-{seq}');
  if position('{seq}' in pat) = 0 then pat := pat || '-{seq}'; end if;
  return replace(replace(pat, '{year}', y::text), '{seq}', lpad(n::text, 3, '0'));
end $f$;

-- ── row rules
create or replace function ofc_mn_rpc() returns boolean language sql stable as $f$ select current_setting('ofc.mn_rpc', true) = 'on' $f$;

create or replace function ofc_minutes_rules() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if tg_op = 'INSERT' then
    if not ofc_mn_rpc() and not ofc_mn_can_create() then raise exception 'ثبت صورت‌جلسه برای شما مجاز نیست'; end if;
    new.code := ofc_mn_next_code(new.held_on);
    new.status := 'draft'; new.version := 1; new.finalized_at := null; new.finalized_by := null; new.deleted_at := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
    if new.scope = 'general' and not ofc_mn_is_office() and not ofc_mn_rpc() then
      raise exception 'جلسهٔ عمومی (بدون پروژه) را فقط دفتر مجری طرح ثبت می‌کند';
    end if;
    return new;
  end if;
  new.code := old.code; new.created_by := old.created_by; new.created_at := old.created_at;
  new.updated_at := now(); new.updated_by := auth.uid();
  if not ofc_mn_rpc() then
    if old.status not in ('draft', 'chair_returned') then raise exception 'این صورت‌جلسه در گردش تأیید یا نهایی است و ویرایش مستقیم ندارد'; end if;
    -- the workflow fields move only through the workflow functions
    new.status := old.status; new.version := old.version; new.finalized_at := old.finalized_at; new.finalized_by := old.finalized_by;
    new.sign_due := old.sign_due; new.exception_note := old.exception_note; new.chair_note := old.chair_note; new.cancel_reason := old.cancel_reason;
    new.deleted_at := old.deleted_at;
    if new.scope = 'general' and old.scope <> 'general' and not ofc_mn_is_office() then raise exception 'جلسهٔ عمومی را فقط دفتر مجری طرح ثبت می‌کند'; end if;
  end if;
  return new;
end $f$;
drop trigger if exists ofc_minutes_rules on ofc_minutes;
create trigger ofc_minutes_rules before insert or update on ofc_minutes for each row execute function ofc_minutes_rules();

-- children change only while the minutes are a draft (or through the workflow functions)
create or replace function ofc_minutes_child_rules() returns trigger language plpgsql security definer set search_path = public as $f$
declare m uuid := coalesce(new.minutes_id, old.minutes_id); st text;
begin
  if ofc_mn_rpc() then return coalesce(new, old); end if;
  select status into st from ofc_minutes where id = m;
  if st is null then return coalesce(new, old); end if;   -- the minutes row is being deleted (cascade)
  if st not in ('draft', 'chair_returned') then raise exception 'این صورت‌جلسه در گردش تأیید یا نهایی است؛ برای اصلاح، نسخهٔ تازه بسازید'; end if;
  if tg_op = 'UPDATE' and tg_table_name = 'ofc_minutes_people' then
    -- the approval columns are the person's own, through ofc_mn_sign
    new.sign_state := old.sign_state; new.sign_note := old.sign_note; new.signed_at := old.signed_at; new.signed_version := old.signed_version;
  end if;
  return coalesce(new, old);
end $f$;

create or replace function ofc_minutes_res_rules() returns trigger language plpgsql security definer set search_path = public as $f$
declare mc text;
begin
  if tg_op = 'INSERT' then
    perform 1 from ofc_minutes where id = new.minutes_id for update;   -- one number at a time per minutes
    select coalesce(max(seq), 0) + 1 into new.seq from ofc_minutes_resolutions where minutes_id = new.minutes_id;
    select code into mc from ofc_minutes where id = new.minutes_id;
    new.code := mc || '/' || new.seq;
    new.status := 'draft'; new.task_id := null; new.created_by := coalesce(auth.uid(), new.created_by);
    if new.sort = 0 then new.sort := new.seq; end if;
  else
    new.seq := old.seq; new.code := old.code; new.created_by := old.created_by; new.created_at := old.created_at;
    if not ofc_mn_rpc() then new.status := old.status; new.task_id := old.task_id; new.cancel_reason := old.cancel_reason; end if;
    new.updated_at := now();
  end if;
  if new.collaborators is not null then new.collaborators := array(select distinct x from unnest(new.collaborators) x where x is not null and x is distinct from new.owner_id); end if;
  return new;
end $f$;

do $d$ declare t text;
begin
  foreach t in array array['ofc_minutes_people', 'ofc_minutes_topics', 'ofc_minutes_resolutions', 'ofc_minutes_projects'] loop
    execute format('drop trigger if exists %I on %I', t || '_lock', t);
    execute format('create trigger %I before insert or update or delete on %I for each row execute function ofc_minutes_child_rules()', t || '_lock', t);
  end loop;
  foreach t in array array['ofc_minutes', 'ofc_minutes_people', 'ofc_minutes_topics', 'ofc_minutes_resolutions'] loop
    execute format('drop trigger if exists %I on %I', t || '_log', t);
    execute format('create trigger %I after insert or update on %I for each row execute function ofc_log_change()', t || '_log', t);
  end loop;
end $d$;
drop trigger if exists ofc_minutes_res_rules on ofc_minutes_resolutions;
create trigger ofc_minutes_res_rules before insert or update on ofc_minutes_resolutions for each row execute function ofc_minutes_res_rules();

-- deletions of people, topics and resolutions are history too (ofc_log_change covers insert and update)
create or replace function ofc_minutes_log_delete() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  insert into ofc_log (tbl, record_id, action, changed, by_user) values (tg_table_name, old.minutes_id, 'delete', to_jsonb(old), auth.uid());
  return old;
end $f$;
do $d$ declare t text;
begin
  foreach t in array array['ofc_minutes_people', 'ofc_minutes_topics', 'ofc_minutes_resolutions', 'ofc_minutes_projects'] loop
    execute format('drop trigger if exists %I on %I', t || '_logdel', t);
    execute format('create trigger %I after delete on %I for each row execute function ofc_minutes_log_delete()', t || '_logdel', t);
  end loop;
end $d$;

-- ── row-level security
alter table ofc_mn_settings enable row level security;
alter table ofc_mn_counters enable row level security;
alter table ofc_minutes enable row level security;
alter table ofc_minutes_projects enable row level security;
alter table ofc_minutes_people enable row level security;
alter table ofc_minutes_topics enable row level security;
alter table ofc_minutes_resolutions enable row level security;
alter table ofc_minutes_signs enable row level security;
alter table ofc_minutes_versions enable row level security;

drop policy if exists ofc_mn_settings_sel on ofc_mn_settings;
create policy ofc_mn_settings_sel on ofc_mn_settings for select to authenticated using (true);
drop policy if exists ofc_mn_settings_upd on ofc_mn_settings;
create policy ofc_mn_settings_upd on ofc_mn_settings for update to authenticated using (ofc_mn_is_boss()) with check (ofc_mn_is_boss());

drop policy if exists ofc_minutes_sel on ofc_minutes;
-- the row's own columns are checked too: right after an insert the access function cannot see the new row yet
create policy ofc_minutes_sel on ofc_minutes for select to authenticated
  using (ofc_mn_is_office() or (deleted_at is null and (created_by = auth.uid() or auth.uid() in (chair_id, secretary_id))) or ofc_mn_can_see(id));
drop policy if exists ofc_minutes_ins on ofc_minutes;
create policy ofc_minutes_ins on ofc_minutes for insert to authenticated with check (ofc_mn_can_create());
drop policy if exists ofc_minutes_upd on ofc_minutes;
create policy ofc_minutes_upd on ofc_minutes for update to authenticated using (ofc_mn_can_edit(id)) with check (true);

do $d$ declare t text;
begin
  foreach t in array array['ofc_minutes_people', 'ofc_minutes_topics', 'ofc_minutes_resolutions'] loop
    execute format('drop policy if exists %I on %I', t || '_sel', t);
    execute format('create policy %I on %I for select to authenticated using (ofc_mn_can_see(minutes_id))', t || '_sel', t);
    execute format('drop policy if exists %I on %I', t || '_ins', t);
    execute format('create policy %I on %I for insert to authenticated with check (ofc_mn_can_edit(minutes_id))', t || '_ins', t);
    execute format('drop policy if exists %I on %I', t || '_upd', t);
    execute format('create policy %I on %I for update to authenticated using (ofc_mn_can_edit(minutes_id)) with check (ofc_mn_can_edit(minutes_id))', t || '_upd', t);
    execute format('drop policy if exists %I on %I', t || '_del', t);
    execute format('create policy %I on %I for delete to authenticated using (ofc_mn_can_edit(minutes_id))', t || '_del', t);
  end loop;
end $d$;
-- a project is linked only by someone who may work on it
drop policy if exists ofc_minutes_projects_sel on ofc_minutes_projects;
create policy ofc_minutes_projects_sel on ofc_minutes_projects for select to authenticated using (ofc_mn_can_see(minutes_id));
drop policy if exists ofc_minutes_projects_ins on ofc_minutes_projects;
create policy ofc_minutes_projects_ins on ofc_minutes_projects for insert to authenticated
  with check (ofc_mn_can_edit(minutes_id) and (ofc_mn_is_office() or im_is_project_member(project_id)));
drop policy if exists ofc_minutes_projects_del on ofc_minutes_projects;
create policy ofc_minutes_projects_del on ofc_minutes_projects for delete to authenticated using (ofc_mn_can_edit(minutes_id));
drop policy if exists ofc_minutes_signs_sel on ofc_minutes_signs;
create policy ofc_minutes_signs_sel on ofc_minutes_signs for select to authenticated using (ofc_mn_can_see(minutes_id));
drop policy if exists ofc_minutes_versions_sel on ofc_minutes_versions;
create policy ofc_minutes_versions_sel on ofc_minutes_versions for select to authenticated using (ofc_mn_can_see(minutes_id));
-- the history of minutes is readable by whoever can see them (the office's own history stays office-only)
drop policy if exists ofc_log_minutes_sel on ofc_log;
create policy ofc_log_minutes_sel on ofc_log for select to authenticated
  using (tbl like 'ofc_minutes%' and ofc_mn_can_see(coalesce(ofc_mn_owner_of(tbl, record_id), record_id)));

-- ── workflow helpers
create or replace function ofc_mn_step(p_minutes uuid, p_kind text, p_result text, p_note text, p_ref uuid default null) returns void
language sql security definer set search_path = public as $f$
  insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result, note, ref_id, client)
  select p_minutes, version, auth.uid(), p_kind, p_result, nullif(btrim(coalesce(p_note, '')), ''), p_ref,
         left(coalesce(current_setting('request.headers', true)::jsonb ->> 'user-agent', ''), 200)
    from ofc_minutes where id = p_minutes
$f$;

-- a message to a staff member linked to the office bot (no link: nothing is sent; the bell still shows it)
create or replace function ofc_mn_bale(p_user uuid, p_kind text, p_key text, p_payload jsonb) returns void
language plpgsql security definer set search_path = public as $f$
declare ch bigint;
begin
  if p_user is null then return; end if;
  select chat_id into ch from ofc_bale_links where user_id = p_user;
  if ch is null then return; end if;
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload) values (p_key, ch, p_kind, p_payload) on conflict (dedupe_key) do nothing;
end $f$;

-- the organisation-level project of the issues module that holds actions of general (staff) meetings
create or replace function ofc_mn_office_project() returns uuid language plpgsql security definer set search_path = public as $f$
declare pid uuid; s ofc_settings;
begin
  select id into pid from im_projects where scope_level = 'organization' and short_code = 'OFFICE' limit 1;
  if pid is null then
    insert into im_projects (name, description, scope_level, short_code, created_by)
    values ('دفتر مجری طرح — جلسات ستادی', 'اقدام‌های مصوبات جلسات عمومی و ستادی (ساخته‌شده از مرکز مدیریت جلسات و مصوبات)', 'organization', 'OFFICE', auth.uid())
    returning id into pid;
  end if;
  -- the executive and the office managers follow these actions in the issues module
  select * into s from ofc_settings where id = 1;
  insert into im_project_members (project_id, user_id, role)
  select pid, u, 'pursuer' from unnest(array_append(coalesce(s.manager_ids, '{}'), s.executive_id)) u where u is not null
  on conflict do nothing;
  return pid;
end $f$;

-- the action (task) of one resolution: created once, then kept in step with the resolution. Idempotent.
create or replace function ofc_mn_ensure_task(p_res uuid) returns uuid language plpgsql security definer set search_path = public as $f$
declare r ofc_minutes_resolutions; m ofc_minutes; pid uuid; iid uuid; tid uuid; t im_issue_tasks; nproj int;
begin
  select * into r from ofc_minutes_resolutions where id = p_res for update;
  if not found or not r.needs_followup or r.status = 'cancelled' then return null; end if;
  select * into m from ofc_minutes where id = r.minutes_id;
  perform set_config('ofc.mn_rpc', 'on', true);
  if r.task_id is not null then
    select * into t from im_issue_tasks where id = r.task_id;
    if found then
      -- keep the action in step with the resolution (owner, people, deadline, text)
      if (t.executor_id, t.accountable_id, t.approver_id, t.collaborators, t.due_date, t.start_date, t.title, t.description)
         is distinct from (r.owner_id, r.follow_up_id, r.approver_id, r.collaborators, r.due_date, r.start_date, r.code || ' — ' || r.title, coalesce(r.body, '')) then
        perform set_config('im.ext', 'on', true);
        update im_issue_tasks set executor_id = r.owner_id, accountable_id = r.follow_up_id, approver_id = r.approver_id, collaborators = r.collaborators,
               due_date = r.due_date, start_date = r.start_date, title = r.code || ' — ' || r.title, description = coalesce(r.body, '')
         where id = t.id;
        perform set_config('im.ext', 'off', true);
      end if;
      return t.id;
    end if;
  end if;
  if r.owner_id is null then raise exception 'مصوبهٔ % مسئول اصلی (کاربر سامانه) ندارد', r.code; end if;
  if r.due_date is null then raise exception 'مصوبهٔ % مهلت انجام ندارد', r.code; end if;
  -- where the action lives: the issue the resolution fixes, else the follow-up issue of these minutes for its project
  if r.issue_id is not null then
    iid := r.issue_id;
  else
    select count(*) into nproj from ofc_minutes_projects where minutes_id = m.id;
    pid := coalesce(r.project_id,
                    case when nproj = 1 then (select project_id from ofc_minutes_projects where minutes_id = m.id) end,
                    ofc_mn_office_project());
    -- one follow-up issue per minutes and project (the issues module keeps (source, source_ref_id) unique)
    select id into iid from im_issues where source = 'meeting' and source_ref_id = m.id::text || ':' || pid::text limit 1;
    if iid is null then
      insert into im_issues (project_id, title, description, priority, source, source_ref_type, source_ref_id, pursuer_id, owner_id, follow_up_id,
                             created_by, stage, source_snapshot)
      values (pid, 'پیگیری مصوبات صورت‌جلسهٔ ' || m.code || ': ' || m.title,
              'اقدام‌های این مسئله از مصوبات صورت‌جلسهٔ ' || m.code || ' (' || to_char(m.held_on, 'YYYY-MM-DD') || ') ساخته شده‌اند. هر اقدام به مصوبهٔ مبدأ خود پیوند دارد.',
              'medium', 'meeting', 'ofc_minutes', m.id::text || ':' || pid::text, coalesce(m.secretary_id, m.created_by), m.chair_id, coalesce(m.secretary_id, m.created_by),
              auth.uid(), 'action_plan', jsonb_build_object('minutes_code', m.code, 'minutes_title', m.title, 'held_on', m.held_on))
      returning id into iid;
    end if;
  end if;
  insert into im_issue_tasks (issue_id, title, description, expected_output, executor_id, accountable_id, approver_id, collaborators,
                              start_date, due_date, status, created_by)
  values (iid, r.code || ' — ' || r.title, coalesce(r.body, ''), coalesce(r.notes, ''), r.owner_id, r.follow_up_id, r.approver_id, r.collaborators,
          r.start_date, r.due_date, 'not_started', auth.uid())
  returning id into tid;
  update ofc_minutes_resolutions set task_id = tid, status = 'published' where id = r.id;
  return tid;
end $f$;

-- the problems of a draft before it goes to the chair (an empty array = ready)
create or replace function ofc_mn_problems(p_minutes uuid) returns text[] language plpgsql stable security definer set search_path = public as $f$
declare m ofc_minutes; out text[] := '{}'; r record;
begin
  select * into m from ofc_minutes where id = p_minutes;
  if m.chair_id is null then out := out || 'رئیس جلسه باید از کاربران سامانه انتخاب شود (برای تأیید الکترونیکی)'; end if;
  if m.secretary_id is null and coalesce(btrim(m.secretary_name), '') = '' then out := out || 'دبیر جلسه تعیین نشده است'; end if;
  if m.scope = 'project' and not exists (select 1 from ofc_minutes_projects where minutes_id = m.id) then
    out := out || 'دست‌کم یک پروژه انتخاب کنید یا جلسه را «عمومی / ستادی» ثبت کنید';
  end if;
  if not exists (select 1 from ofc_minutes_resolutions where minutes_id = m.id and status <> 'cancelled') then out := out || 'صورت‌جلسه هیچ مصوبه‌ای ندارد'; end if;
  for r in select code, owner_id, due_date from ofc_minutes_resolutions where minutes_id = m.id and needs_followup and status <> 'cancelled' loop
    if r.owner_id is null then out := out || ('مصوبهٔ ' || r.code || ': مسئول اصلی (کاربر سامانه) لازم است'); end if;
    if r.due_date is null then out := out || ('مصوبهٔ ' || r.code || ': مهلت انجام لازم است'); end if;
  end loop;
  return out;
end $f$;

-- ── workflow
-- 1) the secretary (or the office) sends the draft to the chair
create or replace function ofc_mn_submit(p_minutes uuid) returns void language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes; probs text[];
begin
  if not ofc_mn_can_edit(p_minutes) then raise exception 'ارسال این صورت‌جلسه برای شما مجاز نیست'; end if;
  probs := ofc_mn_problems(p_minutes);
  if array_length(probs, 1) > 0 then raise exception '%', array_to_string(probs, '؛ '); end if;
  select * into m from ofc_minutes where id = p_minutes for update;
  perform set_config('ofc.mn_rpc', 'on', true);
  -- the chair and the secretary are among the people of the minutes
  insert into ofc_minutes_people (minutes_id, user_id, name, position, org, role, sort)
  select m.id, p.id, coalesce(nullif(p.full_name, ''), p.email), p.position_title, p.organization, 'chair', -2 from profiles p
   where p.id = m.chair_id and not exists (select 1 from ofc_minutes_people x where x.minutes_id = m.id and x.user_id = p.id);
  update ofc_minutes_people set role = 'chair' where minutes_id = m.id and user_id = m.chair_id;
  if m.secretary_id is not null then
    insert into ofc_minutes_people (minutes_id, user_id, name, position, org, role, sort)
    select m.id, p.id, coalesce(nullif(p.full_name, ''), p.email), p.position_title, p.organization, 'secretary', -1 from profiles p
     where p.id = m.secretary_id and not exists (select 1 from ofc_minutes_people x where x.minutes_id = m.id and x.user_id = p.id);
    update ofc_minutes_people set role = 'secretary' where minutes_id = m.id and user_id = m.secretary_id and role <> 'chair';
  end if;
  update ofc_minutes set status = 'chair_review', chair_note = null where id = m.id;
  update ofc_minutes_resolutions set status = 'pending_publish' where minutes_id = m.id and status = 'draft';
  perform ofc_mn_step(m.id, 'submit', 'submitted', null);
  perform ofc_mn_bale(m.chair_id, 'mn_chair', 'mnc-' || m.id || '-' || m.version || '-' || extract(epoch from now())::bigint / 3600,
                      jsonb_build_object('code', m.code, 'title', m.title, 'held_on', m.held_on));
  perform set_config('ofc.mn_rpc', 'off', true);
end $f$;

-- 2) the chair approves (the participants are then asked) or returns it with a note
create or replace function ofc_mn_chair_decide(p_minutes uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes; s ofc_mn_settings; p record;
begin
  select * into m from ofc_minutes where id = p_minutes for update;
  if not found or m.deleted_at is not null then raise exception 'صورت‌جلسه پیدا نشد'; end if;
  if m.status <> 'chair_review' then raise exception 'این صورت‌جلسه منتظر تأیید رئیس جلسه نیست'; end if;
  if auth.uid() is distinct from m.chair_id then raise exception 'تأیید یا برگشت فقط با خود رئیس جلسه است'; end if;
  if not p_approve and length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'دلیل برگشت را بنویسید'; end if;
  select * into s from ofc_mn_settings where id = 1;
  perform set_config('ofc.mn_rpc', 'on', true);
  if not p_approve then
    update ofc_minutes set status = 'chair_returned', chair_note = btrim(p_note) where id = m.id;
    update ofc_minutes_resolutions set status = 'draft' where minutes_id = m.id and status = 'pending_publish';
    perform ofc_mn_step(m.id, 'chair', 'returned', p_note);
    perform ofc_mn_bale(coalesce(m.secretary_id, m.created_by), 'mn_returned', 'mnr-' || m.id || '-' || m.version || '-' || extract(epoch from now())::bigint,
                        jsonb_build_object('code', m.code, 'title', m.title, 'note', btrim(p_note)));
  else
    -- the participants who approve: users of the system, present (in person or online), not the chair, not exempted
    update ofc_minutes_people set sign_state = case
        when user_id is not null and user_id <> m.chair_id and must_sign and attendance in ('present', 'online') then 'pending'
        when user_id is not null and user_id <> m.chair_id and attendance in ('present', 'online') then 'exempt'
        else 'none' end,
      sign_note = null, signed_at = null, signed_version = null
     where minutes_id = m.id;
    update ofc_minutes set status = 'signing', chair_note = nullif(btrim(coalesce(p_note, '')), ''), sign_due = current_date + s.sign_days where id = m.id;
    perform ofc_mn_step(m.id, 'chair', 'approved', p_note);
    for p in select user_id from ofc_minutes_people where minutes_id = m.id and sign_state = 'pending' loop
      perform ofc_mn_bale(p.user_id, 'mn_sign', 'mns-' || m.id || '-' || m.version || '-' || p.user_id,
                          jsonb_build_object('code', m.code, 'title', m.title, 'held_on', m.held_on, 'due', current_date + s.sign_days));
    end loop;
  end if;
  perform set_config('ofc.mn_rpc', 'off', true);
end $f$;

-- 3) a participant approves, or objects with a reason (the text is not changed by an objection)
create or replace function ofc_mn_sign(p_minutes uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes; pid uuid;
begin
  select * into m from ofc_minutes where id = p_minutes;
  if not found or m.deleted_at is not null then raise exception 'صورت‌جلسه پیدا نشد'; end if;
  if m.status <> 'signing' then raise exception 'این صورت‌جلسه در مرحلهٔ تأیید شرکت‌کنندگان نیست'; end if;
  select id into pid from ofc_minutes_people where minutes_id = m.id and user_id = auth.uid() and sign_state in ('pending', 'approved', 'rejected') for update;
  if pid is null then raise exception 'تأیید این صورت‌جلسه از شما خواسته نشده است'; end if;
  if not p_approve and length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'علت مخالفت را بنویسید'; end if;
  perform set_config('ofc.mn_rpc', 'on', true);
  update ofc_minutes_people set sign_state = case when p_approve then 'approved' else 'rejected' end,
         sign_note = nullif(btrim(coalesce(p_note, '')), ''), signed_at = now(), signed_version = m.version where id = pid;
  perform ofc_mn_step(m.id, 'participant', case when p_approve then 'approved' else 'rejected' end, p_note);
  perform set_config('ofc.mn_rpc', 'off', true);
end $f$;

-- 4) finalise and communicate: the version is locked and kept, and the actions are made (once)
create or replace function ofc_mn_publish(p_minutes uuid, p_exception text default null) returns int
language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes; s ofc_mn_settings; pend int; rej int; ok boolean; r record; n int := 0; snap jsonb;
begin
  select * into m from ofc_minutes where id = p_minutes for update;
  if not found or m.deleted_at is not null then raise exception 'صورت‌جلسه پیدا نشد'; end if;
  if m.status <> 'signing' then raise exception 'صورت‌جلسه باید پس از تأیید رئیس جلسه نهایی شود'; end if;
  if not (ofc_mn_is_office() or auth.uid() in (m.chair_id, m.secretary_id, m.created_by)) then raise exception 'نهایی‌سازی و ابلاغ برای شما مجاز نیست'; end if;
  select * into s from ofc_mn_settings where id = 1;
  select count(*) filter (where sign_state = 'pending'), count(*) filter (where sign_state = 'rejected') into pend, rej
    from ofc_minutes_people where minutes_id = m.id;
  ok := case s.finalize_policy when 'chair_only' then true when 'all_approved' then pend = 0 and rej = 0 else pend = 0 end;
  perform set_config('ofc.mn_rpc', 'on', true);
  if not ok then
    if not ofc_mn_is_boss() then raise exception 'هنوز همهٔ شرکت‌کنندگان تأیید نکرده‌اند؛ ابلاغ با وجود تأییدنشده‌ها فقط با مجری طرح یا مدیر سامانه است'; end if;
    if length(btrim(coalesce(p_exception, ''))) < 5 then raise exception 'برای ابلاغ با وجود تأییدنشده‌ها، دلیل استثنا را بنویسید'; end if;
    update ofc_minutes_people set sign_state = 'no_response' where minutes_id = m.id and sign_state = 'pending';
    update ofc_minutes set exception_note = btrim(p_exception) where id = m.id;
    perform ofc_mn_step(m.id, 'exception', 'approved', p_exception);
  end if;
  update ofc_minutes set status = 'final', finalized_at = now(), finalized_by = auth.uid() where id = m.id;
  -- the actions: each resolution that needs follow-up gets one (an existing one is updated, never duplicated)
  for r in select id, needs_followup from ofc_minutes_resolutions where minutes_id = m.id and status <> 'cancelled' order by seq loop
    if r.needs_followup then
      perform ofc_mn_ensure_task(r.id); n := n + 1;
    else
      update ofc_minutes_resolutions set status = 'published' where id = r.id and status in ('draft', 'pending_publish');
    end if;
  end loop;
  perform set_config('ofc.mn_rpc', 'on', true);
  -- the published version as it is now
  select jsonb_build_object(
    'minutes', to_jsonb(x) - 'updated_at',
    'projects', (select coalesce(jsonb_agg(mp.project_id), '[]'::jsonb) from ofc_minutes_projects mp where mp.minutes_id = x.id),
    'people', (select coalesce(jsonb_agg(to_jsonb(p) order by p.sort), '[]'::jsonb) from ofc_minutes_people p where p.minutes_id = x.id),
    'topics', (select coalesce(jsonb_agg(to_jsonb(t) order by t.sort), '[]'::jsonb) from ofc_minutes_topics t where t.minutes_id = x.id),
    'resolutions', (select coalesce(jsonb_agg(to_jsonb(r2) order by r2.seq), '[]'::jsonb) from ofc_minutes_resolutions r2 where r2.minutes_id = x.id))
    into snap from ofc_minutes x where x.id = m.id;
  insert into ofc_minutes_versions (minutes_id, version, snapshot, created_by) values (m.id, m.version, snap, auth.uid())
  on conflict (minutes_id, version) do update set snapshot = excluded.snapshot, created_by = excluded.created_by, created_at = now();
  perform ofc_mn_step(m.id, 'publish', 'published', null);
  -- tell the people with a duty in the minutes
  for r in select distinct u from (
             select user_id u from ofc_minutes_people where minutes_id = m.id and user_id is not null
             union select owner_id from ofc_minutes_resolutions where minutes_id = m.id and status <> 'cancelled'
             union select follow_up_id from ofc_minutes_resolutions where minutes_id = m.id and status <> 'cancelled') q where u is not null loop
    perform ofc_mn_bale(r.u, 'mn_published', 'mnp-' || m.id || '-' || m.version || '-' || r.u,
      jsonb_build_object('code', m.code, 'title', m.title, 'held_on', m.held_on,
        'mine', (select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'title', x.title, 'due', x.due_date) order by x.seq), '[]'::jsonb)
                   from ofc_minutes_resolutions x where x.minutes_id = m.id and x.owner_id = r.u and x.needs_followup and x.status <> 'cancelled')));
  end loop;
  perform set_config('ofc.mn_rpc', 'off', true);
  return n;
end $f$;

-- after publication: a new owner, people or deadline for a resolution — with a reason, carried to its action
create or replace function ofc_mn_amend_resolution(p_res uuid, p_patch jsonb, p_reason text) returns void
language plpgsql security definer set search_path = public as $f$
declare r ofc_minutes_resolutions; m ofc_minutes; before jsonb;
begin
  select * into r from ofc_minutes_resolutions where id = p_res for update;
  if not found then raise exception 'مصوبه پیدا نشد'; end if;
  select * into m from ofc_minutes where id = r.minutes_id;
  if m.status <> 'final' then raise exception 'اصلاح پس از ابلاغ فقط برای صورت‌جلسهٔ نهایی است؛ پیش‌نویس را مستقیم ویرایش کنید'; end if;
  if not (ofc_mn_is_office() or auth.uid() in (m.chair_id, m.secretary_id)) then raise exception 'اصلاح مصوبهٔ ابلاغ‌شده برای شما مجاز نیست'; end if;
  if r.status in ('approved', 'cancelled') then raise exception 'مصوبهٔ تأییدشده یا لغوشده اصلاح نمی‌شود'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'دلیل اصلاح را بنویسید'; end if;
  before := jsonb_build_object('owner_id', r.owner_id, 'follow_up_id', r.follow_up_id, 'approver_id', r.approver_id, 'collaborators', r.collaborators,
                               'start_date', r.start_date, 'due_date', r.due_date, 'priority', r.priority, 'org_unit', r.org_unit);
  perform set_config('ofc.mn_rpc', 'on', true);
  update ofc_minutes_resolutions set
    owner_id = case when p_patch ? 'owner_id' then nullif(p_patch ->> 'owner_id', '')::uuid else owner_id end,
    follow_up_id = case when p_patch ? 'follow_up_id' then nullif(p_patch ->> 'follow_up_id', '')::uuid else follow_up_id end,
    approver_id = case when p_patch ? 'approver_id' then nullif(p_patch ->> 'approver_id', '')::uuid else approver_id end,
    collaborators = case when p_patch ? 'collaborators' then array(select jsonb_array_elements_text(p_patch -> 'collaborators')::uuid) else collaborators end,
    start_date = case when p_patch ? 'start_date' then nullif(p_patch ->> 'start_date', '')::date else start_date end,
    due_date = case when p_patch ? 'due_date' then nullif(p_patch ->> 'due_date', '')::date else due_date end,
    priority = case when p_patch ? 'priority' then p_patch ->> 'priority' else priority end,
    org_unit = case when p_patch ? 'org_unit' then nullif(p_patch ->> 'org_unit', '') else org_unit end
   where id = r.id;
  select * into r from ofc_minutes_resolutions where id = p_res;
  if r.needs_followup then
    if r.owner_id is null or r.due_date is null then raise exception 'مصوبهٔ نیازمند پیگیری، مسئول اصلی و مهلت لازم دارد'; end if;
    perform ofc_mn_ensure_task(r.id);
  end if;
  perform set_config('ofc.mn_rpc', 'on', true);
  perform ofc_mn_step(m.id, 'amend', 'amended', p_reason || ' | پیش از اصلاح: ' || before::text, r.id);
  perform ofc_mn_bale(r.owner_id, 'mn_amended', 'mna-' || r.id || '-' || extract(epoch from now())::bigint,
                      jsonb_build_object('code', r.code, 'title', r.title, 'due', r.due_date, 'reason', btrim(p_reason)));
  perform set_config('ofc.mn_rpc', 'off', true);
end $f$;

-- cancel one resolution (and its action) with a reason
create or replace function ofc_mn_cancel_resolution(p_res uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $f$
declare r ofc_minutes_resolutions; m ofc_minutes;
begin
  select * into r from ofc_minutes_resolutions where id = p_res for update;
  if not found then raise exception 'مصوبه پیدا نشد'; end if;
  select * into m from ofc_minutes where id = r.minutes_id;
  if m.status not in ('final') then raise exception 'مصوبهٔ پیش‌نویس را می‌توانید در ویرایشگر حذف کنید'; end if;
  if not (ofc_mn_is_boss() or auth.uid() = m.chair_id or ofc_role() = 'manager') then raise exception 'لغو مصوبهٔ ابلاغ‌شده فقط با رئیس جلسه، مجری طرح یا مسئول دفتر است'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'دلیل لغو را بنویسید'; end if;
  if r.status = 'approved' then raise exception 'مصوبهٔ تأییدشده لغو نمی‌شود'; end if;
  perform set_config('ofc.mn_rpc', 'on', true);
  update ofc_minutes_resolutions set status = 'cancelled', cancel_reason = btrim(p_reason) where id = r.id;
  if r.task_id is not null then update im_issue_tasks set status = 'cancelled' where id = r.task_id and status not in ('done', 'cancelled'); end if;
  perform ofc_mn_step(m.id, 'cancel', 'cancelled', p_reason, r.id);
  perform set_config('ofc.mn_rpc', 'off', true);
end $f$;

-- a new version of published minutes (the published one stays in ofc_minutes_versions; actions stay linked)
create or replace function ofc_mn_new_version(p_minutes uuid, p_reason text) returns int
language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes;
begin
  select * into m from ofc_minutes where id = p_minutes for update;
  if not found or m.status <> 'final' then raise exception 'نسخهٔ تازه فقط از صورت‌جلسهٔ نهایی ساخته می‌شود'; end if;
  if not (ofc_mn_is_office() or auth.uid() in (m.chair_id, m.secretary_id)) then raise exception 'ساخت نسخهٔ تازه برای شما مجاز نیست'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'دلیل اصلاح صورت‌جلسه را بنویسید'; end if;
  perform set_config('ofc.mn_rpc', 'on', true);
  update ofc_minutes set status = 'draft', version = m.version + 1, finalized_at = null, finalized_by = null, exception_note = null, chair_note = null, sign_due = null where id = m.id;
  update ofc_minutes_people set sign_state = 'none', sign_note = null, signed_at = null, signed_version = null where minutes_id = m.id;
  perform ofc_mn_step(m.id, 'new_version', 'opened', p_reason);
  perform set_config('ofc.mn_rpc', 'off', true);
  return m.version + 1;
end $f$;

-- cancel minutes that were never published (soft: the record and its history stay)
create or replace function ofc_mn_cancel(p_minutes uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes;
begin
  select * into m from ofc_minutes where id = p_minutes for update;
  if not found then raise exception 'صورت‌جلسه پیدا نشد'; end if;
  if m.status in ('final', 'cancelled') then raise exception 'صورت‌جلسهٔ نهایی یا لغوشده لغو نمی‌شود'; end if;
  if not (ofc_mn_is_office() or auth.uid() in (m.created_by, m.secretary_id, m.chair_id)) then raise exception 'لغو این صورت‌جلسه برای شما مجاز نیست'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'دلیل لغو را بنویسید'; end if;
  perform set_config('ofc.mn_rpc', 'on', true);
  update ofc_minutes set status = 'cancelled', cancel_reason = btrim(p_reason) where id = m.id;
  update ofc_minutes_resolutions set status = 'cancelled' where minutes_id = m.id and task_id is null;
  perform ofc_mn_step(m.id, 'cancel', 'cancelled', p_reason);
  perform set_config('ofc.mn_rpc', 'off', true);
end $f$;

-- remind the participants who have not answered yet (once a day per person)
create or replace function ofc_mn_remind(p_minutes uuid) returns int language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes; p record; n int := 0;
begin
  select * into m from ofc_minutes where id = p_minutes;
  if not found or m.status <> 'signing' then raise exception 'این صورت‌جلسه در مرحلهٔ تأیید شرکت‌کنندگان نیست'; end if;
  if not (ofc_mn_is_office() or auth.uid() in (m.chair_id, m.secretary_id, m.created_by)) then raise exception 'یادآوری برای شما مجاز نیست'; end if;
  for p in select user_id from ofc_minutes_people where minutes_id = m.id and sign_state = 'pending' loop
    perform ofc_mn_bale(p.user_id, 'mn_sign', 'mns-' || m.id || '-' || m.version || '-' || p.user_id || '-' || current_date,
                        jsonb_build_object('code', m.code, 'title', m.title, 'held_on', m.held_on, 'due', m.sign_due, 'again', true));
    n := n + 1;
  end loop;
  perform set_config('ofc.mn_rpc', 'on', true);
  perform ofc_mn_step(m.id, 'remind', 'reminded', n || ' نفر');
  perform set_config('ofc.mn_rpc', 'off', true);
  return n;
end $f$;

-- a new draft from earlier minutes: same people (attendance reset), projects and topic titles; open resolutions if asked
create or replace function ofc_mn_copy(p_minutes uuid, p_with_open boolean default false) returns uuid
language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes; nid uuid; tmap jsonb := '{}'::jsonb; t record; tid uuid;
begin
  if not ofc_mn_can_see(p_minutes) or not ofc_mn_can_create() then raise exception 'رونوشت این صورت‌جلسه برای شما مجاز نیست'; end if;
  select * into m from ofc_minutes where id = p_minutes;
  perform set_config('ofc.mn_rpc', 'on', true);
  insert into ofc_minutes (code, title, mtype, held_on, starts_at, ends_at, location, mode, chair_id, chair_name, secretary_id, secretary_name, agenda, scope, source_minutes_id)
  values ('-', m.title, m.mtype, current_date, m.starts_at, m.ends_at, m.location, m.mode, m.chair_id, m.chair_name, m.secretary_id, m.secretary_name, m.agenda, m.scope, m.id)
  returning id into nid;
  insert into ofc_minutes_projects (minutes_id, project_id)
  select nid, project_id from ofc_minutes_projects where minutes_id = m.id and (ofc_mn_is_office() or im_is_project_member(project_id));
  insert into ofc_minutes_people (minutes_id, user_id, name, position, org, phone, role, must_sign, sort)
  select nid, user_id, name, position, org, case when ofc_mn_is_office() then phone end, role, must_sign, sort from ofc_minutes_people where minutes_id = m.id;
  for t in select * from ofc_minutes_topics where minutes_id = m.id order by sort loop
    insert into ofc_minutes_topics (minutes_id, sort, title, project_id) values (nid, t.sort, t.title, t.project_id) returning id into tid;
    tmap := tmap || jsonb_build_object(t.id::text, tid);
  end loop;
  if p_with_open then
    insert into ofc_minutes_resolutions (minutes_id, topic_id, seq, code, title, body, rtype, project_id, priority, needs_followup, owner_id, owner_name,
                                         collaborators, follow_up_id, approver_id, org_unit, start_date, due_date, notes, issue_id, sort)
    select nid, (tmap ->> r.topic_id::text)::uuid, 0, '-', r.title, r.body, r.rtype, r.project_id, r.priority, r.needs_followup, r.owner_id, r.owner_name,
           r.collaborators, r.follow_up_id, r.approver_id, r.org_unit, null, null, r.notes, r.issue_id, r.sort
      from ofc_minutes_resolutions r where r.minutes_id = m.id and r.status not in ('approved', 'cancelled') order by r.seq;
  end if;
  perform set_config('ofc.mn_rpc', 'off', true);
  return nid;
end $f$;

-- ── the action's state flows back into its resolution (and a change made in the issues module is mirrored)
create or replace function ofc_mn_task_sync() returns trigger language plpgsql security definer set search_path = public as $f$
declare st text; prev text := coalesce(current_setting('ofc.mn_rpc', true), 'off');
begin
  if not exists (select 1 from ofc_minutes_resolutions where task_id = new.id) then return new; end if;
  st := case new.status
    when 'not_started' then 'published'
    when 'in_progress' then case when old.status in ('pending_verification', 'done') then 'returned' else 'in_progress' end
    when 'blocked' then 'in_progress'
    when 'pending_verification' then 'done_pending'
    when 'done' then 'approved'
    when 'cancelled' then 'cancelled' end;
  perform set_config('ofc.mn_rpc', 'on', true);
  update ofc_minutes_resolutions set
      status = case when new.status is distinct from old.status then st else status end,
      owner_id = coalesce(new.executor_id, owner_id), follow_up_id = new.accountable_id, approver_id = new.approver_id,
      collaborators = new.collaborators, due_date = new.due_date, start_date = new.start_date
   where task_id = new.id
     and (new.status is distinct from old.status or new.executor_id is distinct from old.executor_id or new.accountable_id is distinct from old.accountable_id
          or new.approver_id is distinct from old.approver_id or new.collaborators is distinct from old.collaborators
          or new.due_date is distinct from old.due_date or new.start_date is distinct from old.start_date);
  perform set_config('ofc.mn_rpc', prev, true);   -- a workflow function that changed the task keeps its own flag
  return new;
end $f$;
drop trigger if exists trg_ofc_mn_task_sync on im_issue_tasks;
create trigger trg_ofc_mn_task_sync after update on im_issue_tasks for each row execute function ofc_mn_task_sync();

-- ── look-ups for the forms
-- people of the system (phone only for the office), and people from outside used in earlier minutes
create or replace function ofc_mn_directory() returns table (user_id uuid, name text, job text, org text, phone text)
language sql stable security definer set search_path = public as $f$
  select p.id, coalesce(nullif(p.full_name, ''), p.email), p.position_title, p.organization, case when ofc_mn_is_office() then p.phone end
    from profiles p where auth.uid() is not null and coalesce(p.account_status, 'active') = 'active' and p.deleted_at is null
  union all
  select null, x.name, max(x.position), max(x.org), case when ofc_mn_is_office() then max(x.phone) end
    from ofc_minutes_people x where x.user_id is null and ofc_mn_can_see(x.minutes_id) group by x.name
$f$;
-- projects the user may link (the office: every project)
create or replace function ofc_mn_projects() returns table (id uuid, name text, short_code text)
language sql stable security definer set search_path = public as $f$
  select p.id, p.name, p.short_code from im_projects p
   where p.scope_level <> 'organization' and (ofc_mn_is_office() or im_is_project_member(p.id)) order by p.name
$f$;
-- names of projects linked to minutes the user can see (for lists and print)
create or replace function ofc_mn_project_names(p_ids uuid[]) returns table (id uuid, name text, short_code text)
language sql stable security definer set search_path = public as $f$
  select p.id, p.name, p.short_code from im_projects p where p.id = any (p_ids)
    and exists (select 1 from ofc_minutes_projects mp where mp.project_id = p.id and ofc_mn_can_see(mp.minutes_id))
  union
  select p.id, p.name, p.short_code from im_projects p where p.id = any (p_ids)
    and exists (select 1 from ofc_minutes_resolutions r where r.project_id = p.id and ofc_mn_can_see(r.minutes_id))
$f$;
-- the actions behind visible resolutions (state, progress, issue code) — read through the minutes' own access
create or replace function ofc_mn_actions(p_minutes uuid default null) returns table (resolution_id uuid, task_id uuid, status text, progress smallint,
  due_date date, issue_id uuid, issue_code text, completion_claimed_at timestamptz, verified_at timestamptz)
language sql stable security definer set search_path = public as $f$
  select r.id, t.id, t.status, t.progress, t.due_date, i.id, i.code, t.completion_claimed_at, t.verified_at
    from ofc_minutes_resolutions r join im_issue_tasks t on t.id = r.task_id join im_issues i on i.id = t.issue_id
   where (p_minutes is null or r.minutes_id = p_minutes) and ofc_mn_can_see(r.minutes_id)
$f$;
-- the resolution and minutes behind an action (for the issues module's task view)
create or replace function ofc_mn_source_of_task(p_task uuid) returns table (minutes_id uuid, minutes_code text, minutes_title text, held_on date,
  resolution_id uuid, resolution_code text, resolution_title text)
language sql stable security definer set search_path = public as $f$
  select m.id, m.code, m.title, m.held_on, r.id, r.code, r.title from ofc_minutes_resolutions r join ofc_minutes m on m.id = r.minutes_id
   where r.task_id = p_task and exists (select 1 from im_issue_tasks t where t.id = p_task and (im_can_see_issue(t.issue_id) or im_can_write_issue(t.issue_id)))
$f$;
-- whether the user may enter the minutes centre at all (the office tile shows for them)
create or replace function ofc_mn_access() returns boolean language sql stable security definer set search_path = public as $f$
  select ofc_mn_can_create()
      or exists (select 1 from ofc_minutes_people p join ofc_minutes m on m.id = p.minutes_id where p.user_id = auth.uid() and m.deleted_at is null)
      or exists (select 1 from ofc_minutes_resolutions r where auth.uid() in (r.owner_id, r.follow_up_id, r.approver_id) or auth.uid() = any (r.collaborators))
      or exists (select 1 from ofc_minutes m where auth.uid() in (m.chair_id, m.secretary_id, m.created_by))
$f$;

-- ── reminders through the office bot (called every minute by its timer; each message once)
create or replace function ofc_mn_queue() returns int language plpgsql security definer set search_path = public as $f$
declare s ofc_mn_settings; r record; n int := 0; today date := (now() at time zone 'Asia/Tehran')::date; left_days int;
begin
  if extract(hour from now() at time zone 'Asia/Tehran') not between 8 and 19 then return 0; end if;
  select * into s from ofc_mn_settings where id = 1;
  -- actions near their deadline (the configured days before, the day itself) and late ones (once a day)
  for r in select x.id, x.code, x.title, x.due_date, x.owner_id, x.follow_up_id from ofc_minutes_resolutions x join ofc_minutes m on m.id = x.minutes_id
            where m.status = 'final' and x.needs_followup and x.status in ('published', 'in_progress', 'returned') and x.due_date is not null loop
    left_days := r.due_date - today;
    if left_days = any (s.reminder_days) or left_days < 0 then
      perform ofc_mn_bale(r.owner_id, 'mn_due', 'mnd-' || r.id || '-' || today, jsonb_build_object('code', r.code, 'title', r.title, 'due', r.due_date, 'left', left_days));
      if left_days < 0 and r.follow_up_id is not null and r.follow_up_id <> r.owner_id then
        perform ofc_mn_bale(r.follow_up_id, 'mn_due', 'mnd-' || r.id || '-' || today || '-f', jsonb_build_object('code', r.code, 'title', r.title, 'due', r.due_date, 'left', left_days, 'follow', true));
      end if;
      n := n + 1;
    end if;
  end loop;
  -- approvals still awaited on the last day
  for r in select p.user_id, m.id, m.code, m.title, m.held_on, m.sign_due, m.version from ofc_minutes_people p join ofc_minutes m on m.id = p.minutes_id
            where m.status = 'signing' and p.sign_state = 'pending' and m.sign_due <= today loop
    perform ofc_mn_bale(r.user_id, 'mn_sign', 'mns-' || r.id || '-' || r.version || '-' || r.user_id || '-' || today,
                        jsonb_build_object('code', r.code, 'title', r.title, 'held_on', r.held_on, 'due', r.sign_due, 'again', true));
  end loop;
  return n;
end $f$;

-- ── the bell: the minutes items of anyone, then the office's own items (the earlier function, kept as it was)
do $d$ begin
  if not exists (select 1 from pg_proc where proname = 'ofc_office_bell_core' and pronamespace = 'public'::regnamespace) then
    alter function my_office_notifications() rename to ofc_office_bell_core;
  end if;
end $d$;
create or replace function ofc_mn_bell() returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare v jsonb := '[]'::jsonb; r record; me uuid := auth.uid(); today date := (now() at time zone 'Asia/Tehran')::date;
begin
  if me is null then return v; end if;
  for r in select id, code, title, status, version, updated_at, sign_due, chair_note from ofc_minutes
            where deleted_at is null and ((status = 'chair_review' and chair_id = me) or (status = 'chair_returned' and me in (secretary_id, created_by)))
            order by updated_at desc limit 30 loop
    v := v || jsonb_build_object('id', 'mn-' || r.id || '-' || r.status || '-' || r.version, 'source', 'office', 'module', 'office', 'severity', 'action',
      'title', r.code, 'body', case when r.status = 'chair_review' then 'صورت‌جلسه منتظر تأیید شما به‌عنوان رئیس جلسه: ' || r.title
                                    else 'صورت‌جلسه از رئیس جلسه برگشت خورد: ' || r.title || coalesce(' — ' || r.chair_note, '') end,
      'recordId', r.id, 'at', r.updated_at);
  end loop;
  for r in select m.id, m.code, m.title, m.version, m.sign_due from ofc_minutes_people p join ofc_minutes m on m.id = p.minutes_id
            where p.user_id = me and p.sign_state = 'pending' and m.status = 'signing' and m.deleted_at is null limit 30 loop
    v := v || jsonb_build_object('id', 'mns-' || r.id || '-' || r.version, 'source', 'office', 'module', 'office',
      'severity', case when r.sign_due <= today then 'warn' else 'action' end, 'title', r.code,
      'body', 'تأیید الکترونیکی صورت‌جلسه از شما خواسته شده است: ' || r.title, 'recordId', r.id, 'at', now());
  end loop;
  -- ready to publish (everyone answered) — for the secretary
  for r in select m.id, m.code, m.title, m.version, m.updated_at from ofc_minutes m
            where m.status = 'signing' and m.deleted_at is null and me in (m.secretary_id, m.created_by)
              and not exists (select 1 from ofc_minutes_people p where p.minutes_id = m.id and p.sign_state = 'pending') limit 20 loop
    v := v || jsonb_build_object('id', 'mnf-' || r.id || '-' || r.version, 'source', 'office', 'module', 'office', 'severity', 'action',
      'title', r.code, 'body', 'همهٔ تأییدها رسید؛ صورت‌جلسه را نهایی و ابلاغ کنید: ' || r.title, 'recordId', r.id, 'at', r.updated_at);
  end loop;
  -- newly published minutes in which the user has a duty (three days)
  for r in select distinct m.id, m.code, m.title, m.version, m.finalized_at from ofc_minutes m
            where m.status = 'final' and m.finalized_at > now() - interval '3 days' and m.deleted_at is null
              and (exists (select 1 from ofc_minutes_people p where p.minutes_id = m.id and p.user_id = me)
                or exists (select 1 from ofc_minutes_resolutions x where x.minutes_id = m.id and me in (x.owner_id, x.follow_up_id))) limit 20 loop
    v := v || jsonb_build_object('id', 'mnp-' || r.id || '-' || r.version, 'source', 'office', 'module', 'office', 'severity', 'info',
      'title', r.code, 'body', 'صورت‌جلسه ابلاغ شد: ' || r.title, 'recordId', r.id, 'at', r.finalized_at);
  end loop;
  return v;
end $f$;
create or replace function my_office_notifications() returns jsonb language plpgsql stable security definer set search_path = public as $f$
begin
  return coalesce(ofc_mn_bell(), '[]'::jsonb) || coalesce(ofc_office_bell_core(), '[]'::jsonb);
end $f$;

-- ── files of minutes (private): <minutes id>/<file>
insert into storage.buckets (id, name, public) values ('office-minutes', 'office-minutes', false) on conflict (id) do nothing;
create or replace function ofc_mn_path_minutes(p_name text) returns uuid language plpgsql immutable as $f$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then return null;
end $f$;
drop policy if exists office_minutes_read on storage.objects;
create policy office_minutes_read on storage.objects for select to authenticated
  using (bucket_id = 'office-minutes' and (ofc_mn_can_see(ofc_mn_path_minutes(name)) or (split_part(name, '/', 1) = 'settings')));
drop policy if exists office_minutes_write on storage.objects;
create policy office_minutes_write on storage.objects for insert to authenticated
  with check (bucket_id = 'office-minutes' and (ofc_mn_can_edit(ofc_mn_path_minutes(name)) or (split_part(name, '/', 1) = 'settings' and ofc_mn_is_boss())));

-- ── grants
revoke execute on function ofc_mn_next_code(date), ofc_mn_ensure_task(uuid), ofc_mn_office_project(), ofc_mn_bale(uuid, text, text, jsonb),
  ofc_mn_step(uuid, text, text, text, uuid), ofc_mn_queue(), ofc_mn_task_sync(), ofc_minutes_rules(), ofc_minutes_child_rules(), ofc_minutes_res_rules(),
  ofc_minutes_log_delete() from public, anon, authenticated;
grant execute on function ofc_mn_queue() to service_role;
revoke execute on function ofc_mn_is_office(), ofc_mn_is_boss(), ofc_mn_can_see(uuid), ofc_mn_can_edit(uuid), ofc_mn_can_create(), ofc_mn_owner_of(text, uuid),
  ofc_mn_problems(uuid), ofc_mn_submit(uuid), ofc_mn_chair_decide(uuid, boolean, text), ofc_mn_sign(uuid, boolean, text), ofc_mn_publish(uuid, text),
  ofc_mn_amend_resolution(uuid, jsonb, text), ofc_mn_cancel_resolution(uuid, text), ofc_mn_new_version(uuid, text), ofc_mn_cancel(uuid, text),
  ofc_mn_remind(uuid), ofc_mn_copy(uuid, boolean), ofc_mn_directory(), ofc_mn_projects(), ofc_mn_project_names(uuid[]), ofc_mn_actions(uuid),
  ofc_mn_source_of_task(uuid), ofc_mn_access(), ofc_mn_bell(), my_office_notifications() from public, anon;
grant execute on function ofc_mn_is_office(), ofc_mn_is_boss(), ofc_mn_can_see(uuid), ofc_mn_can_edit(uuid), ofc_mn_can_create(), ofc_mn_owner_of(text, uuid),
  ofc_mn_problems(uuid), ofc_mn_submit(uuid), ofc_mn_chair_decide(uuid, boolean, text), ofc_mn_sign(uuid, boolean, text), ofc_mn_publish(uuid, text),
  ofc_mn_amend_resolution(uuid, jsonb, text), ofc_mn_cancel_resolution(uuid, text), ofc_mn_new_version(uuid, text), ofc_mn_cancel(uuid, text),
  ofc_mn_remind(uuid), ofc_mn_copy(uuid, boolean), ofc_mn_directory(), ofc_mn_projects(), ofc_mn_project_names(uuid[]), ofc_mn_actions(uuid),
  ofc_mn_source_of_task(uuid), ofc_mn_access(), ofc_mn_bell(), my_office_notifications() to authenticated;
