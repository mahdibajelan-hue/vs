-- 006 — the RFSU signatures and the gas-in permit are decided by the server, not by the page.
-- Until now every member who could open the module could write a sign-off in anyone's name and turn a permit to
-- «approved» straight in the table. The rules are the ones of src/modules/pssr/lib/pssrCore.ts, checked here again:
--   sign-off   only through pssr_sign(): the person's own e-mail (an administrator only where no e-mail was given),
--              the step whose turn it is, nothing left open (meeting, mandatory checks, category-A punches, summary)
--   permit     only through pssr_permit_set(): RFSU complete, all day-of checks, PTW number, the employer's step
--   punches    closed and verified by two different people; the category is not lowered afterwards
--   checklist  answered or mandatory items are not taken off; the chain itself is an administrator's
-- Rows written on the server itself (auth.uid() is null) are left alone. Rollback: rollback/006_rollback.sql

create or replace function pssr_me() returns text language sql stable security definer set search_path to 'public' as $f$
  select lower(coalesce((select email from profiles where id = auth.uid()), ''))
$f$;

create or replace function pssr_may(p_system uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and app_module_open('pssr') and exists (select 1 from pssr_systems s where s.id = p_system and s.master_project_id in (select my_projects()))
$f$;

/** what still stands in the way of the signatures; null = nothing */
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

/** the step whose turn it is; null = the chain is complete (or there is no chain: 0) */
create or replace function pssr_turn(p_system uuid) returns int language sql stable security definer set search_path to 'public' as $f$
  with g as (select s.seq, s.person_label, s.step_rule,
      (select o.decision from pssr_signoffs o where o.system_id = p_system and o.seq = s.seq and o.person_label = s.person_label order by o.signed_at desc limit 1) = 'sign' as ok
    from pssr_signers s join pssr_systems y on y.master_project_id = s.master_project_id where y.id = p_system),
  st as (select seq, case when max(step_rule) = 'all' then bool_and(coalesce(ok, false)) else bool_or(coalesce(ok, false)) end as done from g group by seq)
  select case when not exists (select 1 from st) then 0 else (select min(seq) from st where not done) end
$f$;

create or replace function pssr_sign(p_system uuid, p_seq int, p_person text, p_decision text, p_comment text default '', p_manual_signer text default '', p_manual_on date default null, p_file text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare g pssr_signers; v uuid; v_block text; v_turn int;
begin
  if not pssr_may(p_system) then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform 1 from pssr_systems where id = p_system for update;
  if p_decision is null or p_decision not in ('sign', 'reject') then raise exception 'decision_invalid'; end if;
  if p_decision = 'reject' and btrim(coalesce(p_comment, '')) = '' then raise exception 'reason_required'; end if;
  v_turn := pssr_turn(p_system);
  if v_turn = 0 then raise exception 'pssr_chain_missing'; end if;
  v_block := pssr_blocker(p_system);
  if v_block is not null then raise exception '%', v_block; end if;
  if v_turn is null or v_turn is distinct from p_seq then raise exception 'pssr_not_turn'; end if;
  select s.* into g from pssr_signers s join pssr_systems y on y.master_project_id = s.master_project_id where y.id = p_system and s.seq = p_seq and s.person_label = p_person limit 1;
  if g.id is null then raise exception 'pssr_not_turn'; end if;
  if not (case when btrim(g.signer_email) = '' then is_admin_user() else lower(btrim(g.signer_email)) = pssr_me() end) then raise exception 'pssr_not_signer' using errcode = '42501'; end if;
  if (select o.decision from pssr_signoffs o where o.system_id = p_system and o.seq = p_seq and o.person_label = p_person order by o.signed_at desc limit 1) = 'sign' then raise exception 'pssr_already_signed'; end if;
  if g.is_manual and p_decision = 'sign' and (btrim(coalesce(p_manual_signer, '')) = '' or p_manual_on is null or coalesce(p_file, '') not like p_system::text || '/%') then raise exception 'pssr_scan_needed'; end if;
  perform sec_require_step_up();
  insert into pssr_signoffs (system_id, seq, role_label, person_label, decision, comment, signed_by, manual_signer, manual_signed_on, file_url)
  values (p_system, p_seq, g.role_label, g.person_label, p_decision, btrim(coalesce(p_comment, '')), pssr_me(), case when g.is_manual then btrim(coalesce(p_manual_signer, '')) else '' end, case when g.is_manual then p_manual_on end, case when g.is_manual then p_file end)
  returning id into v;
  return v;
end $f$;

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

create or replace function pssr_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_admin boolean;
begin
  -- the server's own work, and rows that go with their system or project
  if auth.uid() is null or pg_trigger_depth() > 1 then return coalesce(new, old); end if;
  v_admin := is_admin_user();
  if tg_table_name = 'pssr_gasin_permits' then
    if tg_op = 'DELETE' then raise exception 'pssr_permit_kept' using errcode = '42501'; end if;
    if coalesce(current_setting('pssr.rpc', true), '') = '1' then return new; end if;
    if tg_op = 'INSERT' then
      if new.status <> 'draft' or new.approved_by is not null or new.approved_at is not null or new.started_at is not null or new.completed_at is not null then raise exception 'use_rpc' using errcode = '42501'; end if;
      new.created_by := pssr_me();
    else
      if (new.status, new.approved_by, new.approved_at, new.started_at, new.completed_at, new.final_pressure, new.system_id) is distinct from (old.status, old.approved_by, old.approved_at, old.started_at, old.completed_at, old.final_pressure, old.system_id) then raise exception 'use_rpc' using errcode = '42501'; end if;
      if old.status not in ('draft', 'aborted') and (new.checks, new.ptw_no, new.planned_at) is distinct from (old.checks, old.ptw_no, old.planned_at) then raise exception 'pssr_permit_locked' using errcode = '42501'; end if;
    end if;
  elsif tg_table_name = 'pssr_punches' then
    if tg_op = 'DELETE' then
      if not v_admin then raise exception 'not_allowed' using errcode = '42501'; end if;
      return old;
    elsif tg_op = 'INSERT' then
      new.status := 'open'; new.raised_by := pssr_me(); new.closed_by := null; new.closed_at := null; new.verified_by := null; new.verified_at := null;
    else
      if new.category > old.category and not v_admin then raise exception 'pssr_category_locked' using errcode = '42501'; end if;
      if new.system_id <> old.system_id then raise exception 'not_allowed' using errcode = '42501'; end if;
      if new.status is distinct from old.status then
        if new.status = 'closed' and old.status = 'open' then new.closed_by := pssr_me(); new.closed_at := now(); new.verified_by := null; new.verified_at := null;
        elsif new.status = 'verified' and old.status = 'closed' then
          if lower(coalesce(old.closed_by, '')) = pssr_me() then raise exception 'separation_of_duties'; end if;
          new.closed_by := old.closed_by; new.closed_at := old.closed_at; new.verified_by := pssr_me(); new.verified_at := now();
        elsif new.status = 'open' then new.closed_by := null; new.closed_at := null; new.verified_by := null; new.verified_at := null;
        else raise exception 'not_pending'; end if;
      else
        new.closed_by := old.closed_by; new.closed_at := old.closed_at; new.verified_by := old.verified_by; new.verified_at := old.verified_at;
      end if;
    end if;
  elsif tg_table_name = 'pssr_checks' then
    if tg_op = 'DELETE' then
      -- the only removal the page does: unanswered sample items once the official form is on the system
      if not v_admin and (old.status <> 'pending' or old.evidence <> '' or old.priority <> '' or not exists (select 1 from pssr_checks c where c.system_id = old.system_id and c.priority <> '')) then raise exception 'not_allowed' using errcode = '42501'; end if;
      return old;
    elsif tg_op = 'UPDATE' then
      if not v_admin and (new.mandatory, new.priority, new.system_id, new.title) is distinct from (old.mandatory, old.priority, old.system_id, old.title) then raise exception 'not_allowed' using errcode = '42501'; end if;
      if new.status is distinct from old.status then new.checked_by := pssr_me(); new.checked_at := now(); end if;
    end if;
  elsif tg_table_name = 'pssr_signers' then
    if not v_admin then raise exception 'not_allowed' using errcode = '42501'; end if;
  elsif tg_table_name = 'pssr_systems' and tg_op = 'DELETE' then
    if exists (select 1 from pssr_signoffs where system_id = old.id) or exists (select 1 from pssr_gasin_permits where system_id = old.id and status <> 'draft') then raise exception 'pssr_system_signed' using errcode = '42501'; end if;
  end if;
  return coalesce(new, old);
end $f$;

do $$ declare t text; begin
  foreach t in array array['pssr_gasin_permits', 'pssr_punches', 'pssr_checks', 'pssr_signers'] loop
    execute format('create or replace trigger trg_pssr_guard before insert or update or delete on %I for each row execute function pssr_guard()', t);
  end loop;
end $$;
create or replace trigger trg_pssr_guard before delete on pssr_systems for each row execute function pssr_guard();

-- signatures are written by pssr_sign alone, and never changed; the operation log is only added to
revoke insert, update, delete, truncate on pssr_signoffs from anon, authenticated;
revoke update, delete, truncate on pssr_gasin_logs from anon, authenticated;

revoke all on function pssr_me(), pssr_may(uuid), pssr_blocker(uuid), pssr_turn(uuid), pssr_guard() from public, anon, authenticated;
revoke all on function pssr_sign(uuid, int, text, text, text, text, date, text), pssr_permit_set(uuid, text, numeric, text) from public, anon;
grant execute on function pssr_sign(uuid, int, text, text, text, text, date, text), pssr_permit_set(uuid, text, numeric, text) to authenticated;
