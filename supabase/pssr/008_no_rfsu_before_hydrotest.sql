-- 008 — no RFSU signature and no gas-in permit while a hydrotest of the system is not accepted. Until now it was a warning.
-- Only tests that are defined count: a project that does not keep its hydrotests here is judged by its checklist as before.
-- Certificates already signed stay signed. Rollback: rollback/008_rollback.sql
/** the hydrotests of a system not yet accepted: the line sections its stretch crosses, the packages of its stations, the compressor station's packs */
create or replace function pssr_hydro_left(p_system uuid) returns table (code text, failed boolean) language sql stable security definer set search_path to 'public' as $f$
  with s as (select id, master_project_id p, kind, km_from a, km_to b, coalesce(km_to > km_from, false) as long from pssr_systems where id = p_system),
  k as (select h.code, h.failed, coalesce((select t.km from sp_stations t where t.master_project_id = h.master_project_id and not t.archived and t.code = h.station limit 1), (select x.km from pdt_assets x where x.master_project_id = h.master_project_id and x.tag = h.station limit 1)) km
    from ht_packs h join s on s.p = h.master_project_id where h.category = 'station' and (h.stage <> 'accepted' or h.failed))
  select h.code, h.failed from ht_sections h join s on s.p = h.master_project_id
    where (h.stage <> 'accepted' or h.failed) and ((s.long and h.km_to > s.a + .001 and h.km_from < s.b - .001) or (s.a is null and s.kind = 'pipeline'))
  union all select k.code, k.failed from k, s where not s.long and s.a is not null and abs(k.km - s.a) <= .5
  -- a package of a station that is a system of its own is not asked again from the stretch that passes it
  union all select k.code, k.failed from k, s where s.long and k.km between s.a and s.b
    and not exists (select 1 from pssr_systems o where o.master_project_id = s.p and o.km_from is not null and not coalesce(o.km_to > o.km_from, false) and abs(o.km_from - k.km) <= .5)
  union all select c.pack_no, false from cs_test_packs c join s on s.id = c.pssr_system_id where not c.archived and c.status not in ('tested', 'reinstated')
$f$;

/** the same for the whole project, for the page and the radar */
create or replace function pssr_hydro(p_project uuid) returns table (system_id uuid, code text, failed boolean) language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or not app_module_open('pssr') or p_project not in (select my_projects()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select s.id, h.code, h.failed from pssr_systems s cross join lateral pssr_hydro_left(s.id) h where s.master_project_id = p_project order by 1, 2;
end $f$;

create or replace function pssr_blocker(p_system uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case
    when not exists (select 1 from pssr_meetings where system_id = p_system) then 'pssr_no_meeting'
    when not exists (select 1 from pssr_checks where system_id = p_system and mandatory) then 'pssr_checks_open'
    when exists (select 1 from pssr_checks where system_id = p_system and mandatory and status not in ('ok', 'na')) then 'pssr_checks_open'
    when exists (select 1 from pssr_punches where system_id = p_system and category = 'A' and status <> 'verified') then 'pssr_punch_a_open'
    when exists (select 1 from pssr_hydro_left(p_system)) then 'pssr_hydro_open'
    when exists (select 1 from pssr_checks where system_id = p_system and priority <> '')
      and exists (select 1 from pssr_systems s, unnest(array['design','maint','safety','pha','training','moc']) k where s.id = p_system and coalesce(s.summary ->> k, 'false') <> 'true') then 'pssr_summary_open'
  end
$f$;

create or replace function pssr_permit_set(p_system uuid, p_status text, p_pressure numeric default null, p_note text default '')
returns void language plpgsql security definer set search_path to 'public' as $f$
declare g pssr_gasin_permits; v_step int; v_named boolean; v_ok boolean; v_text text;
begin
  if not pssr_may(p_system) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into g from pssr_gasin_permits where system_id = p_system for update;
  if g.id is null then raise exception 'not_found'; end if;
  if not ((g.status in ('draft', 'aborted') and p_status = 'approved') or (g.status = 'approved' and p_status in ('in_progress', 'draft')) or (g.status = 'in_progress' and p_status in ('completed', 'aborted')) or (g.status = 'aborted' and p_status = 'draft')) then
    raise exception 'pssr_permit_step'; end if;
  if p_status = 'aborted' and btrim(coalesce(p_note, '')) = '' then raise exception 'reason_required'; end if;
  if p_status in ('approved', 'in_progress') then
    if exists (select 1 from pssr_hydro_left(p_system)) then raise exception 'pssr_hydro_open'; end if;
    if pssr_blocker(p_system) is not null or pssr_turn(p_system) is not null then raise exception 'pssr_rfsu_missing'; end if;
    if btrim(g.ptw_no) = '' then raise exception 'pssr_ptw_missing'; end if;
    if exists (select 1 from unnest(array['rfsu_onsite','ptw','loto','purge','detectors','fire','medical','dispatch','comms']) k where coalesce(g.checks -> k ->> 'ok', 'false') <> 'true') then raise exception 'pssr_day_checks_open'; end if;
  end if;
  if p_status = 'approved' then
    -- the last step signed in the system is the employer's: one of its persons issues the permit
    select max(s.seq) into v_step from pssr_signers s join pssr_systems y on y.master_project_id = s.master_project_id where y.id = p_system and not s.is_manual;
    select coalesce(bool_or(btrim(s.signer_email) <> ''), false), coalesce(bool_or(lower(btrim(s.signer_email)) = pssr_me() and pssr_me() <> ''), false) into v_named, v_ok
      from pssr_signers s join pssr_systems y on y.master_project_id = s.master_project_id where y.id = p_system and s.seq = v_step and not s.is_manual;
    if not (v_ok or (not v_named and is_admin_user())) then raise exception 'pssr_not_approver' using errcode = '42501'; end if;
    perform sec_require_step_up();
  end if;
  perform set_config('pssr.rpc', '1', true);
  update pssr_gasin_permits set status = p_status,
    approved_by = case p_status when 'approved' then pssr_me() when 'draft' then null else approved_by end, approved_at = case p_status when 'approved' then now() when 'draft' then null else approved_at end,
    started_at = case p_status when 'in_progress' then now() when 'draft' then null when 'approved' then null else started_at end,
    completed_at = case p_status when 'completed' then now() when 'draft' then null when 'approved' then null else completed_at end,
    final_pressure = case p_status when 'completed' then p_pressure else final_pressure end where id = g.id;
  perform set_config('pssr.rpc', '', true);
  v_text := case p_status when 'approved' then 'مجوز تزریق گاز صادر شد' when 'in_progress' then 'شروع عملیات تزریق گاز' when 'completed' then 'پایان تزریق گاز — سیستم تحت گاز' when 'aborted' then 'توقف عملیات تزریق گاز' else 'مجوز به پیش‌نویس برگشت' end;
  insert into pssr_gasin_logs (permit_id, kind, pressure, note, by_user)
  values (g.id, case p_status when 'aborted' then 'incident' else 'note' end, p_pressure, v_text || case when btrim(coalesce(p_note, '')) <> '' then ': ' || btrim(p_note) else '' end, pssr_me());
end $f$;

revoke all on function pssr_hydro_left(uuid), pssr_blocker(uuid), pssr_hydro(uuid), pssr_permit_set(uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function pssr_hydro(uuid), pssr_permit_set(uuid, text, numeric, text) to authenticated;
