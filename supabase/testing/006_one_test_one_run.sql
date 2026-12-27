-- 006 — a hydrotest is decided by its own readings.
-- Until now: a test repeated after a failure was judged with the readings of the failed one, a stage could be written
-- straight in the table, a new section plan was a delete followed by an insert, and a repair's date was lost when it was verified.
--   run        every repeat is a new run; readings and minutes belong to the run in which they were written
--   stage      only through ht_stage_set(): one step at a time, the holds of strength and leak checked here as on the page
--   plan       ht_plan_replace(): all or nothing, and only while no section was started
-- Rows written on the server itself (auth.uid() is null) are left alone. Rollback: rollback/006_rollback.sql
alter table ht_sections add column if not exists run int not null default 1;
alter table ht_packs add column if not exists run int not null default 1;
alter table ht_readings add column if not exists run int not null default 1;
alter table ht_forms add column if not exists run int not null default 1;
alter table ct_defects add column if not exists verified_at date;

-- what is on record: a target repeated after n failures is in run n + 1; its readings and minutes after the k-th failure belong to run k + 1
with f as (select target_id, at, row_number() over (partition by target_id order by at, id) k from ht_events where failed),
     n as (select e.target_id, count(*) c from ht_events e where e.failed and exists (select 1 from ht_events x where x.target_id = e.target_id and not x.failed and x.stage = 'filling' and x.at > e.at) group by 1)
update ht_readings r set run = least(1 + (select count(*) from f where f.target_id = r.target_id and f.at < r.at), 1 + n.c) from n where n.target_id = r.target_id and r.run = 1;
with n as (select e.target_id, count(*) c from ht_events e where e.failed and exists (select 1 from ht_events x where x.target_id = e.target_id and not x.failed and x.stage = 'filling' and x.at > e.at) group by 1)
update ht_forms m set run = least(1 + (select count(*) from ht_events e where e.failed and e.target_id = m.target_id and e.at < m.updated_at), 1 + n.c) from n where n.target_id = m.target_id and m.run = 1;
with n as (select e.target_id, count(*) c from ht_events e where e.failed and exists (select 1 from ht_events x where x.target_id = e.target_id and not x.failed and x.stage = 'filling' and x.at > e.at) group by 1)
update ht_sections s set run = 1 + n.c from n where n.target_id = s.id and s.run = 1;
with n as (select e.target_id, count(*) c from ht_events e where e.failed and exists (select 1 from ht_events x where x.target_id = e.target_id and not x.failed and x.stage = 'filling' and x.at > e.at) group by 1)
update ht_packs s set run = 1 + n.c from n where n.target_id = s.id and s.run = 1;

create or replace function ht_may_write(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and p_project in (select my_projects()) and (is_admin_user() or exists (
    select 1 from unnest(array['testing', 'weldqc']) m(k) cross join unnest(array['create', 'edit', 'configure', 'review', 'approve']) a(x) where rasta_has_permission(auth.uid(), m.k, a.x)))
$f$;

/** what the readings of a phase still lack in the current run; null = nothing. Pressure is compared at one place only. */
create or replace function ht_hold_blocker(p_target uuid, p_run int, p_phase text, p_hours numeric, p_drop numeric, p_min numeric default null) returns text language sql stable security definer set search_path to 'public' as $f$
  with r as (select * from ht_readings where target_id = p_target and run = p_run and phase = p_phase),
  l as (select location, km, extract(epoch from max(at) - min(at)) / 3600 h, (array_agg(pressure_bar order by at, id))[1] - (array_agg(pressure_bar order by at desc, id desc))[1] d from r group by location, km having count(*) > 1)
  select case when coalesce((select max(h) from l), 0) < p_hours - 0.000001 then 'ht_hold_short'
    when p_min is not null and exists (select 1 from r where pressure_bar < p_min - 0.000001) then 'ht_below_minimum'
    when (select max(d) from l) > p_drop then 'ht_drop_high' end
$f$;

create or replace function ht_stage_set(p_kind text, p_id uuid, p_stage text, p_failed boolean, p_note text default '') returns ht_events language plpgsql security definer set search_path to 'public' as $f$
declare pid uuid; cur text; f boolean; r int; hold numeric; min_bar numeric; st ht_settings; v text; ev ht_events; i int;
  s text[] := case when p_kind = 'pack' then array['planned', 'filling', 'strength', 'stabilization', 'leak', 'dewatering', 'accepted'] else array['planned', 'cleaning', 'filling', 'strength', 'stabilization', 'leak', 'dewatering', 'accepted'] end;
begin
  if p_kind = 'section' then select master_project_id, stage, failed, run into pid, cur, f, r from ht_sections where id = p_id for update;
  elsif p_kind = 'pack' then select master_project_id, stage, failed, run, hold_h, test_pressure_bar into pid, cur, f, r, hold, min_bar from ht_packs where id = p_id for update; end if;
  if pid is null then raise exception 'not_found'; end if;
  if not ht_may_write(pid) then raise exception 'not_allowed' using errcode = '42501'; end if;
  i := array_position(s, cur);
  if p_failed then
    if f or cur in ('planned', 'accepted') or p_stage <> cur then raise exception 'ht_stage_changed'; end if;
    if btrim(coalesce(p_note, '')) = '' then raise exception 'reason_required'; end if;
  elsif f then
    if p_stage <> 'filling' then raise exception 'ht_stage_changed'; end if;
    r := r + 1;
  else
    if i is null or p_stage is distinct from s[i + 1] then raise exception 'ht_stage_changed'; end if;
    select * into st from ht_settings where master_project_id = pid;
    if cur = 'strength' then v := ht_hold_blocker(p_id, r, 'strength', coalesce(hold, st.strength_hold_h, 4), coalesce(st.allowed_drop_bar, 0.5), min_bar);
    elsif cur = 'leak' then v := ht_hold_blocker(p_id, r, 'leak', coalesce(st.leak_hold_h, 24), coalesce(st.allowed_drop_bar, 0.5)); end if;
    if v is not null then raise exception '%', v; end if;
    if p_stage = 'accepted' and exists (select 1 from ht_forms where target_id = p_id and kind in ('strength', 'leak') and result = 'fail') then raise exception 'ht_form_failed'; end if;
    if p_stage = 'accepted' and p_kind = 'pack' and not (is_admin_user() or ex_can_configure(pid) or rasta_has_permission(auth.uid(), 'testing', 'approve') or rasta_has_permission(auth.uid(), 'weldqc', 'approve')) then
      raise exception 'hydro_acceptance_requires_approver' using errcode = '42501'; end if;
  end if;
  perform set_config('ht.rpc', '1', true);
  if p_kind = 'section' then update ht_sections set stage = p_stage, failed = p_failed, failed_note = case when p_failed then btrim(p_note) else '' end, run = r, updated_at = now() where id = p_id;
  else update ht_packs set stage = p_stage, failed = p_failed, failed_note = case when p_failed then btrim(p_note) else '' end, run = r, updated_at = now() where id = p_id; end if;
  perform set_config('ht.rpc', '', true);
  insert into ht_events (master_project_id, target_kind, target_id, stage, failed, note, by_user) values (pid, p_kind, p_id, p_stage, p_failed, btrim(coalesce(p_note, '')), coalesce((select email from profiles where id = auth.uid()), '')) returning * into ev;
  return ev;
end $f$;

create or replace function ht_plan_replace(p_project uuid, p_rows jsonb) returns int language plpgsql security definer set search_path to 'public' as $f$
declare n int; m text := coalesce((select email from profiles where id = auth.uid()), '');
begin
  if not ht_may_write(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('ht_plan' || p_project::text));
  if exists (select 1 from ht_sections where master_project_id = p_project and (stage <> 'planned' or failed)) then raise exception 'ht_plan_started'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'ht_plan_empty'; end if;
  perform set_config('ht.rpc', '1', true);
  delete from ht_forms where target_id in (select id from ht_sections where master_project_id = p_project);
  delete from ht_sections where master_project_id = p_project;
  insert into ht_sections (master_project_id, seq, code, km_from, km_to, elev_min, elev_min_km, elev_max, elev_max_km, p_high, p_low, hoop_low_pct, head_km, p_head, volume_m3, cut, elev_start, elev_end, head_elev, created_by)
  select p_project, x.seq, x.code, x.km_from, x.km_to, x.elev_min, x.elev_min_km, x.elev_max, x.elev_max_km, x.p_high, x.p_low, x.hoop_low_pct, x.head_km, x.p_head, x.volume_m3, x.cut, x.elev_start, x.elev_end, x.head_elev, m
    from jsonb_populate_recordset(null::ht_sections, p_rows) x;
  get diagnostics n = row_count;
  perform set_config('ht.rpc', '', true);
  return n;
end $f$;

create or replace function ht_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare st text; f boolean; r int; o jsonb; w jsonb;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 or coalesce(current_setting('ht.rpc', true), '') = '1' then return coalesce(new, old); end if;
  if tg_table_name in ('ht_sections', 'ht_packs') then
    o := case when tg_op <> 'INSERT' then to_jsonb(old) end; w := case when tg_op <> 'DELETE' then to_jsonb(new) end;
    if tg_op = 'INSERT' then if w ->> 'stage' <> 'planned' or (w ->> 'failed')::boolean then raise exception 'use_rpc' using errcode = '42501'; end if;
    elsif tg_op = 'UPDATE' then
      if (w ->> 'stage', w ->> 'failed', w ->> 'run', w ->> 'failed_note') is distinct from (o ->> 'stage', o ->> 'failed', o ->> 'run', o ->> 'failed_note') then raise exception 'use_rpc' using errcode = '42501'; end if;
    elsif o ->> 'stage' <> 'planned' or (o ->> 'failed')::boolean then raise exception 'ht_test_started' using errcode = '42501'; end if;
  else
    if tg_table_name = 'ht_readings' and tg_op <> 'INSERT' then if is_admin_user() then return coalesce(new, old); end if; raise exception 'not_allowed' using errcode = '42501'; end if;
    if new.target_kind = 'section' then select stage, failed, run into st, f, r from ht_sections where id = new.target_id and master_project_id = new.master_project_id;
    else select stage, failed, run into st, f, r from ht_packs where id = new.target_id and master_project_id = new.master_project_id; end if;
    if st is null then raise exception 'not_found'; end if;
    if tg_table_name = 'ht_readings' then
      if f or st in ('planned', 'accepted') then raise exception 'ht_not_running'; end if;
      new.by_user := coalesce((select email from profiles where id = auth.uid()), '');
    elsif st = 'accepted' and tg_op = 'UPDATE' and new.result is distinct from old.result then raise exception 'ht_not_running'; end if;
    new.run := r;
  end if;
  return coalesce(new, old);
end $f$;
create or replace trigger trg_ht_guard before insert or update or delete on ht_sections for each row execute function ht_guard();
create or replace trigger trg_ht_guard before insert or update or delete on ht_packs for each row execute function ht_guard();
create or replace trigger trg_ht_guard before insert or update or delete on ht_readings for each row execute function ht_guard();
create or replace trigger trg_ht_guard before insert or update on ht_forms for each row execute function ht_guard();

revoke all on function ht_may_write(uuid), ht_hold_blocker(uuid, int, text, numeric, numeric, numeric), ht_guard() from public, anon, authenticated;
revoke all on function ht_stage_set(text, uuid, text, boolean, text), ht_plan_replace(uuid, jsonb) from public, anon;
grant execute on function ht_stage_set(text, uuid, text, boolean, text), ht_plan_replace(uuid, jsonb) to authenticated;
revoke insert, update, delete, truncate on ht_events from anon, authenticated;
