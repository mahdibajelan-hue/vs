-- 017 — who holds the phone, several check-ins a day, and the forgotten check-out.
--
-- 1. Face: each person records their face once (looking straight, turning right and left, coming nearer); the head of supervision approves it with
--    the person in front of them. Every check-in is then compared on the server (edge function sv-face).
--      sv_settings.face_mode   off | trial (compare and mark, refuse nobody) | on (no match, no check-in)
--      sv_faces                one row per recording · sv_face_templates: the numbers of the face, no client can read them
--      sv_face_checks          one row per comparison, made by the server; used once by sv_punch
--    Pictures are in the private bucket sv-faces, opened only through sv-face for the head and the project manager.
-- 2. Fingerprint: sv_devices.bio_* hold a second key of the same phone, opened by its fingerprint, face or screen lock.
-- 3. Several check-ins a day: hours are the sum of the stays, not first-in to last-out. A gap up to break_free_min is not
--    taken off. A second «ورود» without «خروج» (and the other way round) is refused with the reason.
-- 4. Forgotten check-out: a stay stays open for max_open_hours at most; after that «خروج» no longer closes it (it used to
--    give up to 24 hours). The day counts the standard hours without overtime, is marked, the person writes the hour they
--    left (sv_claim_out), and the head confirms or corrects it (sv_decide_out).
-- Idempotent. Rollback: rollback/017_face_and_sessions.sql

alter table sv_settings add column if not exists face_mode text not null default 'trial';
alter table sv_settings add column if not exists face_since timestamptz not null default now();
alter table sv_settings add column if not exists break_free_min int not null default 30;
alter table sv_settings add column if not exists max_open_hours int not null default 16;
alter table sv_settings drop constraint if exists sv_settings_face_mode_check, add constraint sv_settings_face_mode_check check (face_mode in ('off', 'trial', 'on')),
  drop constraint if exists sv_settings_break_free_check, add constraint sv_settings_break_free_check check (break_free_min between 0 and 240),
  drop constraint if exists sv_settings_max_open_check, add constraint sv_settings_max_open_check check (max_open_hours between 9 and 24);

alter table sv_devices add column if not exists bio_credential_id text, add column if not exists bio_public_key text, add column if not exists bio_count bigint not null default 0, add column if not exists bio_at timestamptz;
alter table sv_passkey_challenges drop constraint if exists sv_passkey_challenges_kind_check, add constraint sv_passkey_challenges_kind_check check (kind in ('register', 'punch', 'bio'));
alter table sv_punch_tokens add column if not exists bio boolean not null default false;
alter table sv_self_punches add column if not exists bio boolean not null default false, add column if not exists face text not null default '', add column if not exists face_check_id uuid;
alter table sv_attendance add column if not exists out_claim time, add column if not exists out_claim_note text not null default '', add column if not exists out_decided_by uuid;

-- ── who may look at faces: the head of supervision, the project manager, the system admin
create or replace function sv_face_viewer(p_project uuid) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (sv_is_head(p_project) or exists (select 1 from master_project_team where project_id = p_project and user_id = auth.uid() and position_key = 'project_manager'));
$$;
revoke all on function sv_face_viewer(uuid) from public, anon;
grant execute on function sv_face_viewer(uuid) to authenticated;

create table if not exists sv_faces (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects(id) on delete cascade,
  person_id uuid not null references sv_people(id) on delete cascade,
  user_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'revoked')),
  photos jsonb not null default '{}'::jsonb,       -- {front, right, left, near} → path in the bucket
  warning text not null default '',                -- e.g. the same face recorded for somebody else
  consent_at timestamptz not null default now(),
  consent_text text not null default '',
  created_at timestamptz not null default now(),
  decided_by uuid, decided_at timestamptz, decide_note text not null default ''
);
create index if not exists idx_sv_faces_person on sv_faces (person_id, status);
create index if not exists idx_sv_faces_project on sv_faces (master_project_id, created_at desc);
create unique index if not exists uq_sv_faces_active on sv_faces (person_id) where status = 'active';

create table if not exists sv_face_templates (
  face_id uuid primary key references sv_faces(id) on delete cascade,
  vectors jsonb not null
);

create table if not exists sv_face_checks (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects(id) on delete cascade,
  person_id uuid not null references sv_people(id) on delete cascade,
  user_id uuid not null,
  face_id uuid references sv_faces(id) on delete set null,
  moves text[] not null default '{}',              -- the movements asked this time, in order
  result text not null default '' check (result in ('', 'match', 'unsure', 'mismatch', 'not_live', 'unchecked')),
  score numeric(5,4),
  detail text not null default '',
  photo text not null default '',
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  used_at timestamptz,
  reviewed_by uuid, reviewed_at timestamptz, review text not null default '' check (review in ('', 'same', 'other'))
);
create index if not exists idx_sv_face_checks_project on sv_face_checks (master_project_id, created_at desc);
create index if not exists idx_sv_face_checks_person on sv_face_checks (person_id, created_at desc);

alter table sv_faces enable row level security;
alter table sv_face_templates enable row level security;   -- no policy: only the server
alter table sv_face_checks enable row level security;
drop policy if exists sv_faces_read on sv_faces;
create policy sv_faces_read on sv_faces for select to authenticated using ((select sv_face_viewer(master_project_id)) or user_id = (select auth.uid()));
drop policy if exists sv_face_checks_read on sv_face_checks;
create policy sv_face_checks_read on sv_face_checks for select to authenticated using ((select sv_face_viewer(master_project_id)) or user_id = (select auth.uid()));
do $$ declare t text; begin
  if to_regprocedure('public.app_module_open(text)') is not null then
    foreach t in array array['sv_faces', 'sv_face_checks'] loop
      execute format('drop policy if exists app_module_gate on %I', t);
      execute format('create policy app_module_gate on %I as restrictive for all to authenticated using ((select public.app_module_open(''supervision''))) with check ((select public.app_module_open(''supervision'')))', t);
    end loop;
  end if;
end $$;
revoke all on sv_faces, sv_face_templates, sv_face_checks from anon;
grant select on sv_faces, sv_face_checks to authenticated;
revoke insert, update, delete on sv_faces, sv_face_templates, sv_face_checks from authenticated;
revoke select on sv_face_templates from authenticated;

insert into storage.buckets (id, name, public, file_size_limit) values ('sv-faces', 'sv-faces', false, 20971520) on conflict (id) do update set public = false, file_size_limit = 20971520;

-- approve or refuse a recording. The numbers of a refused or replaced face are removed at once.
create or replace function sv_decide_face(p_face uuid, p_status text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare f sv_faces%rowtype;
begin
  if p_status not in ('active', 'revoked') then raise exception 'bad_status'; end if;
  select * into f from sv_faces where id = p_face for update;
  if not found then raise exception 'not_found'; end if;
  if not sv_face_viewer(f.master_project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  -- nobody approves their own face: the head's is approved by the project manager
  if f.user_id = auth.uid() and not is_admin_user() then raise exception 'own_face' using errcode = '42501'; end if;
  if f.status = 'revoked' then raise exception 'already_closed'; end if;
  if p_status = 'active' then
    delete from sv_face_templates where face_id in (select id from sv_faces where person_id = f.person_id and status = 'active' and id <> f.id);
    update sv_faces set status = 'revoked', decided_by = auth.uid(), decided_at = now(), decide_note = 'جایگزین با ثبت تازه' where person_id = f.person_id and status = 'active' and id <> f.id;
  else
    delete from sv_face_templates where face_id = f.id;
  end if;
  update sv_faces set status = p_status, decided_by = auth.uid(), decided_at = now(), decide_note = left(coalesce(p_note, ''), 300) where id = f.id;
  return jsonb_build_object('ok', true);
end $$;
-- the head looked at the two pictures: the same person, or somebody else
create or replace function sv_review_face(p_check uuid, p_review text) returns void
language plpgsql security definer set search_path = public as $$
declare v_project uuid;
begin
  if p_review not in ('same', 'other') then raise exception 'bad_review'; end if;
  select master_project_id into v_project from sv_face_checks where id = p_check;
  if v_project is null then raise exception 'not_found'; end if;
  if not sv_face_viewer(v_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update sv_face_checks set review = p_review, reviewed_by = auth.uid(), reviewed_at = now() where id = p_check;
  update sv_self_punches set face = p_review where face_check_id = p_check;
end $$;

-- ── the stays of a day
-- p_out: an hour of leaving given by the head for a stay that was never closed
create or replace function sv_day_stays(p_person uuid, p_day date, p_free_min int, p_out timestamptz default null)
returns table (minutes numeric, first_in timestamptz, last_out timestamptz, is_open boolean, stays int)
language plpgsql stable security definer set search_path = public as $$
declare x record; v_in timestamptz; v_out timestamptz; v_min numeric := 0; v_first timestamptz; v_n int := 0;
begin
  for x in select kind, date_trunc('minute', at) at from sv_self_punches where person_id = p_person and day = p_day and accepted order by sv_self_punches.at, id loop
    if x.kind = 'in' then
      if v_in is null then
        -- a short gap is not taken off
        if v_out is not null and extract(epoch from x.at - v_out) / 60 <= p_free_min then v_min := v_min + extract(epoch from x.at - v_out) / 60; end if;
        v_in := x.at; v_first := coalesce(v_first, x.at); v_n := v_n + 1;
      end if;
    elsif v_in is not null then v_min := v_min + greatest(0, extract(epoch from x.at - v_in) / 60); v_in := null; v_out := x.at;
    elsif v_out is not null then v_min := v_min + extract(epoch from x.at - v_out) / 60; v_out := x.at;   -- before 017 the last «خروج» of the day counted
    end if;
  end loop;
  if v_in is not null and p_out is not null then v_min := v_min + greatest(0, extract(epoch from p_out - v_in) / 60); v_in := null; v_out := p_out; end if;
  minutes := v_min; first_in := v_first; last_out := v_out; is_open := v_in is not null; stays := v_n;
  return next;
end $$;
revoke all on function sv_day_stays(uuid, date, int, timestamptz) from public, anon, authenticated;

-- the last accepted check-in or check-out of a person, and whether «خروج» can still close it
create or replace function sv_open_stay(p_person uuid) returns table (day date, since timestamptz, live boolean)
language sql stable security definer set search_path = public as $$
  select l.day, l.at, l.at > now() - make_interval(hours => coalesce(st.max_open_hours, 16))
    from (select s.day, s.at, s.kind, s.master_project_id from sv_self_punches s where s.person_id = p_person and s.accepted order by s.at desc, s.id desc limit 1) l
    left join sv_settings st on st.master_project_id = l.master_project_id
    join sv_attendance a on a.person_id = p_person and a.day = l.day and a.check_in is not null and a.check_out is null and a.source = 'gps'
   where l.kind = 'in';
$$;
revoke all on function sv_open_stay(uuid) from public, anon, authenticated;
create index if not exists idx_sv_self_punches_person_at on sv_self_punches (person_id, at desc) where accepted;

drop function if exists sv_punch(uuid, text, double precision, double precision, double precision, text, text, text);
create or replace function sv_punch(p_person uuid, p_kind text, p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_device text default '', p_install text default '', p_token text default null, p_face uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); p sv_people%rowtype; t sv_punch_tokens%rowtype;
  v_today date := (now() at time zone 'Asia/Tehran')::date;
  v_time time := date_trunc('minute', now() at time zone 'Asia/Tehran')::time;
  v_site uuid; v_site_name text; v_radius int; v_dist double precision; v_acc double precision := coalesce(p_accuracy, 99999);
  v_netmax int; v_quality text := 'gps'; v_req boolean; v_verified boolean := false; v_dev uuid; v_bio boolean := false; v_has_bio boolean := false;
  v_ok boolean := true; v_reason text := ''; v_day date := v_today; r sv_attendance%rowtype; v_std numeric; v_h numeric;
  v_mode text; v_free int; c sv_face_checks%rowtype; v_face text := ''; o record; v_open boolean := false; v_night boolean; y record; v_stays int;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  -- one check-in at a time per person: a double tap is one
  select * into p from sv_people where id = p_person and user_id = v_uid and active for update;
  if not found then raise exception 'not_linked' using errcode = '42501'; end if;
  if p_kind not in ('in', 'out') then raise exception 'bad_kind'; end if;
  if p_lat is null or p_lng is null then raise exception 'no_location'; end if;
  -- the phone's signed token: one use, a few minutes, for this account and this person
  if coalesce(p_token, '') <> '' then
    select * into t from sv_punch_tokens where token = p_token for update;
    if not found or t.user_id <> v_uid or t.person_id <> p.id or t.used_at is not null or t.expires_at < now() then raise exception 'bad_token' using errcode = '42501'; end if;
    update sv_punch_tokens set used_at = now() where token = p_token;
    select bio_credential_id is not null into v_has_bio from sv_devices where id = t.device_id and status = 'active';
    if found then v_verified := true; v_dev := t.device_id; v_bio := t.bio; end if;
  end if;
  -- the face comparison: one use, made by the server in the last five minutes for this account and this person
  if p_face is not null then
    select * into c from sv_face_checks where id = p_face and person_id = p.id and user_id = v_uid and used_at is null and checked_at > now() - interval '5 minutes' for update;
    if found then v_face := c.result; update sv_face_checks set used_at = now() where id = c.id; end if;
  end if;
  select s.id, s.name, s.radius_m,
         2 * 6371000 * asin(sqrt(power(sin(radians(p_lat - s.lat) / 2), 2) + cos(radians(s.lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - s.lng) / 2), 2)))
    into v_site, v_site_name, v_radius, v_dist
    from sv_sites s where s.master_project_id = p.master_project_id and s.active
   order by 4 limit 1;
  if v_site is null then raise exception 'no_site'; end if;
  select coalesce(max(network_max_m), 2000), coalesce(max(standard_hours), 8), coalesce(bool_or(require_device), false), coalesce(max(face_mode), 'trial'), coalesce(max(break_free_min), 30)
    into v_netmax, v_std, v_req, v_mode, v_free from sv_settings where master_project_id = p.master_project_id;
  if v_req and not v_verified then
    v_ok := false;
    v_reason := case when exists (select 1 from sv_devices where person_id = p.id and status = 'active') then 'device_required'
                     when exists (select 1 from sv_devices where person_id = p.id and status = 'pending') then 'device_pending'
                     else 'no_device' end;
  elsif v_acc <= 150 then
    if v_dist > v_radius + least(v_acc, 50) then v_ok := false; v_reason := 'outside'; end if;
  elsif v_acc <= v_netmax then
    v_quality := 'network';
    if v_dist - v_acc > v_radius then v_ok := false; v_reason := 'outside'; end if;
  else
    v_ok := false; v_reason := 'low_accuracy';
  end if;
  -- who holds the phone: refused only when the project has made it obligatory ('unchecked' = the comparison itself was out of order)
  if v_ok and v_mode = 'on' then
    if v_face in ('match', 'unsure') and not exists (select 1 from sv_faces where id = c.face_id and status = 'active') then v_face := ''; end if;
    if v_face not in ('match', 'unsure', 'unchecked') then
      v_ok := false;
      v_reason := case v_face when 'mismatch' then 'face_mismatch' when 'not_live' then 'face_not_live'
        else case when exists (select 1 from sv_faces where person_id = p.id and status = 'active') then 'face_required'
                  when exists (select 1 from sv_faces where person_id = p.id and status = 'pending') then 'face_pending' else 'no_face' end end;
    elsif v_has_bio and v_verified and not v_bio then v_ok := false; v_reason := 'bio_required';
    end if;
  end if;

  -- which stay this belongs to
  if v_ok then
    v_night := p.shift_start is not null and p.shift_end is not null and p.shift_end < p.shift_start;
    select * into o from sv_open_stay(p.id);
    v_open := found and o.live;
    if p_kind = 'in' then
      if v_open and (o.day = v_today or v_night) then v_ok := false; v_reason := 'already_in'; v_day := o.day; end if;
    elsif v_open then v_day := o.day;
    else
      select * into r from sv_attendance where person_id = p.id and day = v_today;
      if found and r.check_in is not null and r.check_out is null and r.source <> 'gps' then null;          -- arrival typed by the head
      elsif found and r.check_in is not null and r.check_out is not null then v_ok := false; v_reason := 'already_out';
      elsif o.day is not null then v_ok := false; v_reason := 'out_too_late'; v_day := o.day;
      else v_ok := false; v_reason := 'no_check_in';
      end if;
    end if;
  end if;
  if v_ok and sv_day_locked(p.master_project_id, v_day) then v_ok := false; v_reason := 'locked'; end if;
  insert into sv_self_punches (master_project_id, person_id, user_id, kind, day, lat, lng, accuracy_m, site_id, distance_m, accepted, reason, device, quality, install_id, ip, device_id, verified, bio, face, face_check_id)
  values (p.master_project_id, p.id, v_uid, p_kind, v_day, p_lat, p_lng, p_accuracy, v_site, round(v_dist::numeric, 1), v_ok, v_reason, left(coalesce(p_device, ''), 200), v_quality,
          left(coalesce(p_install, ''), 64), coalesce(sv_client_ip(), ''), v_dev, v_verified, v_bio, v_face, c.id);
  if v_ok then
    if p_kind = 'in' then
      insert into sv_attendance (master_project_id, person_id, day, status, check_in, hours, overtime, breakfast, lunch, dinner, source)
      values (p.master_project_id, p.id, v_day, 'present', v_time, v_std, 0, true, true, true, 'gps')
      on conflict (person_id, day) do update set status = 'present', breakfast = true, lunch = true, dinner = true, late_reason = '', note = case when sv_attendance.source = 'auto' then '' else sv_attendance.note end,
        check_in = case when sv_attendance.source = 'gps' and sv_attendance.check_in is not null then sv_attendance.check_in else excluded.check_in end,
        check_out = null, out_claim = null, out_claim_note = '',
        source = 'gps'
      -- a day the head has already written with both hours stays as it is
      where not (sv_attendance.source in ('manual', 'clock') and sv_attendance.status = 'present' and sv_attendance.check_in is not null and sv_attendance.check_out is not null);
    else
      update sv_attendance set check_out = v_time, source = 'gps', status = 'present' where person_id = p.id and day = v_day;
    end if;
    select * into r from sv_attendance where person_id = p.id and day = v_day;
    select * into y from sv_day_stays(p.id, v_day, v_free); v_stays := y.stays;
    if r.source = 'gps' then
      if y.stays > 0 and to_char(y.first_in at time zone 'Asia/Tehran', 'HH24:MI') = to_char(r.check_in, 'HH24:MI') then
        -- while the first stay is open the day shows the standard hours; from the second on, only the closed ones
        if y.is_open and y.stays = 1 then v_h := null; else v_h := y.minutes / 60; end if;
      elsif r.check_out is not null then
        v_h := extract(epoch from (r.check_out - r.check_in)) / 3600; if v_h < 0 then v_h := v_h + 24; end if;
      else v_h := null;
      end if;
      update sv_attendance set hours = case when v_h is null then v_std else round(least(24, v_h), 2) end, overtime = case when v_h is null then 0 else round(greatest(0, least(24, v_h) - v_std), 2) end where id = r.id;
      select * into r from sv_attendance where id = r.id;
    end if;
  else
    select * into r from sv_attendance where person_id = p.id and day = v_day;
  end if;
  return jsonb_build_object('accepted', v_ok, 'reason', v_reason, 'quality', v_quality, 'verified', v_verified, 'bio', v_bio, 'face', v_face, 'distance_m', round(v_dist::numeric), 'radius_m', v_radius, 'site', v_site_name, 'day', v_day,
    'accuracy_m', round(v_acc::numeric), 'network_max_m', v_netmax, 'stays', v_stays,
    'check_in', to_char(r.check_in, 'HH24:MI'), 'check_out', to_char(r.check_out, 'HH24:MI'), 'hours', r.hours, 'overtime', r.overtime);
end $$;
revoke all on function sv_punch(uuid, text, double precision, double precision, double precision, text, text, text, uuid) from public, anon;
grant execute on function sv_punch(uuid, text, double precision, double precision, double precision, text, text, text, uuid) to authenticated;
create or replace function sv_self_punch(p_person uuid, p_kind text, p_lat double precision, p_lng double precision, p_accuracy double precision, p_device text default '')
returns jsonb language sql security definer set search_path = public as $$
  select sv_punch(p_person, p_kind, p_lat, p_lng, p_accuracy, p_device, '', null, null);
$$;

-- ── the person writes the hour they left, for a day whose «خروج» was never pressed
create or replace function sv_claim_out(p_person uuid, p_day date, p_out time, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare p sv_people%rowtype; a sv_attendance%rowtype;
begin
  select * into p from sv_people where id = p_person and user_id = auth.uid() and active;
  if not found then raise exception 'not_linked' using errcode = '42501'; end if;
  if p_out is null then raise exception 'no_time'; end if;
  select * into a from sv_attendance where person_id = p.id and day = p_day for update;
  if not found or a.source <> 'gps' or a.check_in is null or a.check_out is not null then raise exception 'not_open'; end if;
  if exists (select 1 from sv_open_stay(p.id) o where o.day = p_day and o.live and p_day = (now() at time zone 'Asia/Tehran')::date) then raise exception 'still_open'; end if;
  if sv_day_locked(p.master_project_id, p_day) then raise exception 'locked'; end if;
  update sv_attendance set out_claim = p_out, out_claim_note = left(btrim(coalesce(p_note, '')), 200) where id = a.id;
end $$;
-- the head confirms that hour or writes another one
create or replace function sv_decide_out(p_person uuid, p_day date, p_out time) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a sv_attendance%rowtype; v_std numeric; v_free int; v_in timestamptz; v_out timestamptz; y record; v_h numeric;
begin
  select * into a from sv_attendance where person_id = p_person and day = p_day for update;
  if not found or a.source <> 'gps' or a.check_in is null or a.check_out is not null then raise exception 'not_open'; end if;
  if not sv_is_head(a.master_project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if sv_day_locked(a.master_project_id, p_day) then raise exception 'locked'; end if;
  if p_out is null then raise exception 'no_time'; end if;
  select coalesce(max(standard_hours), 8), coalesce(max(break_free_min), 30) into v_std, v_free from sv_settings where master_project_id = a.master_project_id;
  select max(at) into v_in from sv_self_punches where person_id = p_person and day = p_day and accepted and kind = 'in';
  v_in := coalesce(date_trunc('minute', v_in), (p_day + a.check_in) at time zone 'Asia/Tehran');
  v_out := (((v_in at time zone 'Asia/Tehran')::date) + p_out) at time zone 'Asia/Tehran';
  if v_out <= v_in then v_out := v_out + interval '1 day'; end if;
  if v_out - v_in > interval '16 hours' then raise exception 'too_long'; end if;
  if v_out > now() then raise exception 'in_future'; end if;
  select * into y from sv_day_stays(p_person, p_day, v_free, v_out);
  v_h := case when y.stays > 0 then y.minutes / 60 else extract(epoch from v_out - v_in) / 3600 end;
  update sv_attendance set check_out = p_out, hours = round(least(24, v_h), 2), overtime = round(greatest(0, least(24, v_h) - v_std), 2), out_decided_by = auth.uid(), late_reason = case when late_reason = '' then 'ساعت خروج ثبت نشده بود؛ با تأیید سرپرست' else late_reason end where id = a.id;
  return jsonb_build_object('hours', round(least(24, v_h), 2));
end $$;
revoke all on function sv_decide_face(uuid, text, text), sv_review_face(uuid, text), sv_claim_out(uuid, date, time, text), sv_decide_out(uuid, date, time) from public, anon;
grant execute on function sv_decide_face(uuid, text, text), sv_review_face(uuid, text), sv_claim_out(uuid, date, time, text), sv_decide_out(uuid, date, time) to authenticated;

-- ── what the person's own page needs, in one answer
create or replace function sv_my_state(p_person uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p sv_people%rowtype; o record; v_free int; v_mode text; v_hours int;
begin
  select * into p from sv_people where id = p_person and user_id = auth.uid() and active;
  if not found then raise exception 'not_linked' using errcode = '42501'; end if;
  select coalesce(max(break_free_min), 30), coalesce(max(face_mode), 'trial'), coalesce(max(max_open_hours), 16) into v_free, v_mode, v_hours from sv_settings where master_project_id = p.master_project_id;
  select * into o from sv_open_stay(p.id);
  return jsonb_build_object(
    'open', case when o.day is not null and o.live then jsonb_build_object('day', o.day, 'since', o.since) end,
    'break_free_min', v_free, 'max_open_hours', v_hours, 'face_mode', v_mode,
    'face', (select jsonb_build_object('status', f.status, 'at', f.created_at, 'note', f.decide_note) from sv_faces f where f.person_id = p.id order by (f.status = 'active') desc, f.created_at desc limit 1),
    'face_pending', exists (select 1 from sv_faces f where f.person_id = p.id and f.status = 'pending'),
    'bio', (select coalesce(jsonb_agg(d.credential_id), '[]'::jsonb) from sv_devices d where d.person_id = p.id and d.kind = 'key' and d.status = 'active' and d.bio_credential_id is not null),
    'forgotten', (select coalesce(jsonb_agg(jsonb_build_object('day', a.day, 'check_in', to_char(a.check_in, 'HH24:MI'), 'claim', to_char(a.out_claim, 'HH24:MI'), 'shift_end', to_char(p.shift_end, 'HH24:MI')) order by a.day desc), '[]'::jsonb)
       from sv_attendance a where a.person_id = p.id and a.source = 'gps' and a.status = 'present' and a.check_in is not null and a.check_out is null
        and a.day < (now() at time zone 'Asia/Tehran')::date and a.day >= (now() at time zone 'Asia/Tehran')::date - 31 and not (o.day is not null and o.live and o.day = a.day) and not sv_day_locked(p.master_project_id, a.day)));
end $$;
revoke all on function sv_my_state(uuid) from public, anon;
grant execute on function sv_my_state(uuid) to authenticated;

-- ── the bell
create or replace function public.my_supervision_notifications() returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (   -- projects whose supervision this account runs
    select h.master_project_id pid from sv_people h where h.is_head and h.active and h.user_id = auth.uid()
    union select t.project_id from master_project_team t where t.user_id = auth.uid() and t.position_key = 'project_manager'),
  lines as (
    select 'sv-phone-' || d.id id, 'warn' sev, 'گوشی تازهٔ ' || p.full_name || ' منتظر تأیید است' title, d.master_project_id pid, coalesce(nullif(d.label, ''), 'گوشی') || ' — در «تنظیمات ← گوشی‌های ثبت‌شده» تأیید یا رد کنید.' body, d.created_at at
      from sv_devices d join sv_people p on p.id = d.person_id and p.active where d.status = 'pending' and d.master_project_id in (select pid from mine)
    union all
    select 'sv-face-' || f.id, 'warn', 'چهرهٔ ' || p.full_name || ' منتظر تأیید است', f.master_project_id, 'با دیدن خود او، در «تنظیمات ← تشخیص چهره» تأیید یا رد کنید.', f.created_at
      from sv_faces f join sv_people p on p.id = f.person_id and p.active where f.status = 'pending' and f.master_project_id in (select pid from mine)
    union all
    select 'sv-face-no-' || x.person_id || '-' || x.d, 'action', 'چهرهٔ ثبت حضور ' || p.full_name || ' با خود او نمی‌خواند', x.pid, x.n || ' بار در این روز؛ عکس‌ها را در «تنظیمات ← تشخیص چهره» ببینید.', x.at
      from (select c.person_id, c.master_project_id pid, (c.created_at at time zone 'Asia/Tehran')::date d, count(*) n, max(c.created_at) at from sv_face_checks c
             where c.result = 'mismatch' and c.review = '' and c.created_at > now() - interval '3 days' and c.master_project_id in (select pid from mine) group by 1, 2, 3) x join sv_people p on p.id = x.person_id
    union all
    select 'sv-out-' || a.person_id || '-' || a.day, 'warn', 'ساعت خروج ' || p.full_name || ' را تأیید کنید', a.master_project_id, 'خروج ثبت نشده بود؛ خودش ساعت ' || to_char(a.out_claim, 'HH24:MI') || ' را نوشته است — در «حضور و غیاب».', a.updated_at
      from sv_attendance a join sv_people p on p.id = a.person_id and p.active where a.out_claim is not null and a.check_out is null and a.source = 'gps' and a.day > current_date - 40 and a.master_project_id in (select pid from mine)
    union all
    select 'sv-open-' || p.id || '-' || o.day, 'info', 'خروج خود را ثبت نکرده‌اید', p.master_project_id, 'اگر از کارگاه رفته‌اید، «ثبت خروج» را بزنید.', o.since
      from sv_people p left join sv_settings st on st.master_project_id = p.master_project_id cross join lateral sv_open_stay(p.id) o
     where p.user_id = auth.uid() and p.active and o.live and o.since < now() - make_interval(mins => (coalesce(st.standard_hours, 8) * 60)::int + 60)
    union all
    select 'sv-forgot-' || p.id || '-' || a.day, 'warn', 'ساعت خروج یک روز ثبت نشده است', p.master_project_id, 'در «ورود و خروج من» ساعت خروج آن روز را بنویسید تا سرپرست تأیید کند.', a.updated_at
      from sv_people p join sv_attendance a on a.person_id = p.id
     where p.user_id = auth.uid() and p.active and a.source = 'gps' and a.status = 'present' and a.check_in is not null and a.check_out is null and a.out_claim is null
       and a.day < (now() at time zone 'Asia/Tehran')::date and a.day > current_date - 7 and not exists (select 1 from sv_open_stay(p.id) o where o.live and o.day = a.day))
  select coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'source', 'supervision', 'module', 'supervision', 'severity', l.sev, 'title', l.title,
           'body', coalesce(nullif(m.short_name, ''), m.official_name) || ': ' || l.body, 'at', l.at) order by l.at desc) from lines l join master_projects m on m.id = l.pid where auth.uid() is not null), '[]'::jsonb)
    || coalesce(sv_notifications_base(), '[]'::jsonb);
$$;
revoke all on function public.my_supervision_notifications() from public, anon;
grant execute on function public.my_supervision_notifications() to authenticated;
notify pgrst, 'reload schema';
