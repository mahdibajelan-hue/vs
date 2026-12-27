-- rollback of 017: the check-in as before (one stay a day, no face). The recordings are kept; delete the sv_face* tables and
-- the bucket sv-faces by hand if they are no longer wanted. Run 012 (sv_punch, sv_self_punch) and 016 (bell) again after this.
drop function if exists sv_punch(uuid, text, double precision, double precision, double precision, text, text, text, uuid);
drop function if exists sv_my_state(uuid), sv_claim_out(uuid, date, time, text), sv_decide_out(uuid, date, time), sv_open_stay(uuid), sv_day_stays(uuid, date, int, timestamptz);
create or replace function sv_punch(p_person uuid, p_kind text, p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_device text default '', p_install text default '', p_token text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); p sv_people%rowtype; t sv_punch_tokens%rowtype;
  v_today date := (now() at time zone 'Asia/Tehran')::date;
  v_time time := date_trunc('minute', now() at time zone 'Asia/Tehran')::time;
  v_site uuid; v_site_name text; v_radius int; v_dist double precision; v_acc double precision := coalesce(p_accuracy, 99999);
  v_netmax int; v_quality text := 'gps'; v_req boolean; v_verified boolean := false; v_dev uuid;
  v_ok boolean := true; v_reason text := ''; v_day date := v_today; r sv_attendance%rowtype; v_std numeric; v_h numeric;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into p from sv_people where id = p_person and user_id = v_uid and active;
  if not found then raise exception 'not_linked' using errcode = '42501'; end if;
  if p_kind not in ('in', 'out') then raise exception 'bad_kind'; end if;
  if p_lat is null or p_lng is null then raise exception 'no_location'; end if;
  -- the phone's signed token: one use, two minutes, for this account and this person
  if coalesce(p_token, '') <> '' then
    select * into t from sv_punch_tokens where token = p_token for update;
    if not found or t.user_id <> v_uid or t.person_id <> p.id or t.used_at is not null or t.expires_at < now() then raise exception 'bad_token' using errcode = '42501'; end if;
    update sv_punch_tokens set used_at = now() where token = p_token;
    if exists (select 1 from sv_devices where id = t.device_id and status = 'active') then v_verified := true; v_dev := t.device_id; end if;
  end if;
  select s.id, s.name, s.radius_m,
         2 * 6371000 * asin(sqrt(power(sin(radians(p_lat - s.lat) / 2), 2) + cos(radians(s.lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - s.lng) / 2), 2)))
    into v_site, v_site_name, v_radius, v_dist
    from sv_sites s where s.master_project_id = p.master_project_id and s.active
   order by 4 limit 1;
  if v_site is null then raise exception 'no_site'; end if;
  select coalesce(max(network_max_m), 2000), coalesce(max(standard_hours), 8), coalesce(bool_or(require_device), false) into v_netmax, v_std, v_req from sv_settings where master_project_id = p.master_project_id;
  v_netmax := coalesce(v_netmax, 2000); v_std := coalesce(v_std, 8); v_req := coalesce(v_req, false);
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
  if v_ok and p_kind = 'out' then
    select * into r from sv_attendance where person_id = p.id and day = v_today;
    if not found or r.check_in is null then
      select * into r from sv_attendance where person_id = p.id and day = v_today - 1 and check_in is not null and check_out is null;
      if found and v_time < time '12:00' then v_day := v_today - 1; else v_ok := false; v_reason := 'no_check_in'; end if;
    end if;
  end if;
  if v_ok and sv_day_locked(p.master_project_id, v_day) then v_ok := false; v_reason := 'locked'; end if;
  insert into sv_self_punches (master_project_id, person_id, user_id, kind, day, lat, lng, accuracy_m, site_id, distance_m, accepted, reason, device, quality, install_id, ip, device_id, verified)
  values (p.master_project_id, p.id, v_uid, p_kind, v_day, p_lat, p_lng, p_accuracy, v_site, round(v_dist::numeric, 1), v_ok, v_reason, left(coalesce(p_device, ''), 200), v_quality,
          left(coalesce(p_install, ''), 64), coalesce(sv_client_ip(), ''), v_dev, v_verified);
  if v_ok then
    if p_kind = 'in' then
      insert into sv_attendance (master_project_id, person_id, day, status, check_in, hours, overtime, breakfast, lunch, dinner, source)
      values (p.master_project_id, p.id, v_day, 'present', v_time, v_std, 0, true, true, true, 'gps')
      on conflict (person_id, day) do update set status = 'present', breakfast = true, lunch = true, dinner = true, late_reason = '', note = case when sv_attendance.source = 'auto' then '' else sv_attendance.note end,
        check_in = case when sv_attendance.source = 'gps' and sv_attendance.check_in is not null then sv_attendance.check_in else excluded.check_in end,
        check_out = case when sv_attendance.source = 'gps' then sv_attendance.check_out else null end,
        source = 'gps';
    else
      update sv_attendance set check_out = v_time, source = 'gps', status = 'present' where person_id = p.id and day = v_day;
    end if;
    select * into r from sv_attendance where person_id = p.id and day = v_day;
    if r.check_in is not null and r.check_out is not null then
      v_h := extract(epoch from (r.check_out - r.check_in)) / 3600;
      if v_h < 0 then v_h := v_h + 24; end if;
      update sv_attendance set hours = round(least(24, v_h), 2), overtime = round(greatest(0, least(24, v_h) - v_std), 2) where id = r.id;
      select * into r from sv_attendance where id = r.id;
    end if;
  end if;
  return jsonb_build_object('accepted', v_ok, 'reason', v_reason, 'quality', v_quality, 'verified', v_verified, 'distance_m', round(v_dist::numeric), 'radius_m', v_radius, 'site', v_site_name, 'day', v_day,
    'accuracy_m', round(v_acc::numeric), 'network_max_m', v_netmax,
    'check_in', to_char(r.check_in, 'HH24:MI'), 'check_out', to_char(r.check_out, 'HH24:MI'), 'hours', r.hours, 'overtime', r.overtime);
end $$;
grant execute on function sv_punch(uuid, text, double precision, double precision, double precision, text, text, text) to authenticated;

-- the older entry point stays for clients not yet updated: no phone token, so it is refused where a phone is required
create or replace function sv_self_punch(p_person uuid, p_kind text, p_lat double precision, p_lng double precision, p_accuracy double precision, p_device text default '')
returns jsonb language sql security definer set search_path = public as $$
  select sv_punch(p_person, p_kind, p_lat, p_lng, p_accuracy, p_device, '', null);
$$;


create or replace function public.my_supervision_notifications() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_agg(jsonb_build_object('id', 'sv-phone-' || d.id, 'source', 'supervision', 'module', 'supervision', 'severity', 'warn',
           'title', 'گوشی تازهٔ ' || p.full_name || ' منتظر تأیید است',
           'body', coalesce(nullif(m.short_name, ''), m.official_name) || ': ' || coalesce(nullif(d.label, ''), 'گوشی') || ' — در «تنظیمات ← گوشی‌های ثبت‌شده» تأیید یا رد کنید.', 'at', d.created_at) order by d.created_at desc)
      from sv_devices d join sv_people p on p.id = d.person_id and p.active join master_projects m on m.id = d.master_project_id
     where auth.uid() is not null and d.status = 'pending'
       and (exists (select 1 from sv_people h where h.master_project_id = d.master_project_id and h.is_head and h.active and h.user_id = auth.uid())
         or exists (select 1 from master_project_team t where t.project_id = d.master_project_id and t.user_id = auth.uid() and t.position_key = 'project_manager'))), '[]'::jsonb)
    || coalesce(sv_notifications_base(), '[]'::jsonb);
$$;

notify pgrst, 'reload schema';
