-- back to 006: open hydrotests are a warning on the page
create or replace function pssr_blocker(p_system uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case
    when not exists (select 1 from pssr_meetings where system_id = p_system) then 'pssr_no_meeting'
    when not exists (select 1 from pssr_checks where system_id = p_system and mandatory) then 'pssr_checks_open'
    when exists (select 1 from pssr_checks where system_id = p_system and mandatory and status not in ('ok', 'na')) then 'pssr_checks_open'
    when exists (select 1 from pssr_punches where system_id = p_system and category = 'A' and status <> 'verified') then 'pssr_punch_a_open'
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
drop function if exists pssr_hydro(uuid), pssr_hydro_left(uuid);
