-- 095: the site minutes count in the statements exactly as they count in the progress.
--
-- Before: the page's physical progress read the minutes' counters linked to price-list rows (ex_form_activity_map), but the
-- database's statement basis (046, 047), the check of measured quantities and the statements module read only rows typed in
-- the daily work reports. Quantities are entered in the minutes, so a statement stayed behind the progress.
--
-- 1. ex_form_activity_map: `factor` (quantity of the row per unit of the counter, e.g. metres of sand padding → m³), and one
--    counter may feed several rows (an item and its surcharge).
-- 2. ex_form_metric(): the counters of the shipped forms, as in src/modules/execution/lib/formCatalog.ts (a test keeps the
--    two alike); a project's own forms bring theirs in the settings.
-- 3. ex_form_basis(project, until, activity): approved quantity of every linked row from the minutes — the same rules as
--    formWorkRows() in the app: approved rows only; a link made for that very group beats the general one; a minute a sent
--    work report copied in, or whose row a sent work report of the same day and front carries, is not counted again; an
--    approved completion report takes its source's place.
-- 4. ex_payable_basis_core, ex_measurements_guard_trg and ex_line_amend count them. Statements already approved are not touched.
-- Rollback: rollback/095_rollback.sql.

alter table public.ex_form_activity_map add column if not exists factor numeric not null default 1;
do $m$ begin
  if not exists (select 1 from pg_constraint where conname = 'ex_form_activity_map_factor_chk') then
    alter table public.ex_form_activity_map add constraint ex_form_activity_map_factor_chk check (factor > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ex_form_activity_map_link_key') then
    alter table public.ex_form_activity_map drop constraint if exists ex_form_activity_map_project_id_form_key_metric_key_group_v_key;
    alter table public.ex_form_activity_map add constraint ex_form_activity_map_link_key unique (project_id, form_key, metric_key, group_value, activity_id);
  end if;
end $m$;
-- a link to a counter the welding minute never had («welds»): it is «joints»
update public.ex_form_activity_map m set metric_key = 'joints' where form_key = 'welding' and metric_key = 'welds'
  and project_id::text not like '53ea4e50%' and project_id::text not like '07b39e09%'
  and not exists (select 1 from public.ex_form_activity_map x where x.project_id = m.project_id and x.form_key = 'welding' and x.metric_key = 'joints' and x.group_value = m.group_value and x.activity_id = m.activity_id);

create or replace function public.ex_form_metric()
returns table (form_key text, metric_key text, op text, fields text, group_by text, where_field text, where_eq text)
language sql immutable set search_path to 'public' as $f$
  values
    ('pipe_entry', 'joints', 'count', '', 'thkIn', '', ''),
    ('pipe_entry', 'length', 'sum', 'lengthM', 'thkIn', '', ''),
    ('pipe_permit', 'joints', 'count', '', '', '', ''),
    ('pipe_permit', 'length', 'sum', 'lengthM', '', '', ''),
    ('string', 'joints', 'count', '', 'thkIn', '', ''),
    ('string', 'length', 'sum', 'lengthM', 'thkIn', '', ''),
    ('bend', 'bends', 'count', '', '', '', ''),
    ('bend', 'accepted', 'count', '', '', 'result', 'acc'),
    ('fitup', 'len', 'sum', 'lengthM', 'thkIn', '', ''),
    ('fitup', 'joints', 'count', '', 'thkIn', '', ''),
    ('welding', 'len', 'sum', 'lengthM', 'thkIn', '', ''),
    ('welding', 'joints', 'count', '', 'thkIn', '', ''),
    ('welding', 'vtAcc', 'count', '', '', 'vt', 'acc'),
    ('weld_repair', 'repairs', 'count', '', '', '', ''),
    ('weld_repair', 'done', 'count', '', '', 'repairDone', 'done'),
    ('tie_in', 'welds', 'count', '', 'thkIn', '', ''),
    ('tie_in', 'length', 'sum', 'lengthM', 'thkIn', '', ''),
    ('rt_request', 'welds', 'count', '', '', '', ''),
    ('rt_request_rp', 'welds', 'count', '', '', '', ''),
    ('rt_report', 'films', 'count', '', '', '', ''),
    ('rt_report', 'accepted', 'count', '', '', 'result', 'acc'),
    ('rt_report', 'repair', 'count', '', '', 'result', 'rep'),
    ('coating_line', 'joints', 'count', '', '', '', ''),
    ('coating_line', 'length', 'sum', 'lengthM', '', '', ''),
    ('coating_daily', 'joints', 'count', '', '', '', ''),
    ('coating_daily', 'length', 'sum', 'lengthM', '', '', ''),
    ('fj_coating', 'joints', 'count', '', '', '', ''),
    ('fj_coating', 'accepted', 'count', '', '', 'result', 'acc'),
    ('bond_test', 'tests', 'count', '', '', '', ''),
    ('bond_test', 'accepted', 'count', '', '', 'result', 'acc'),
    ('route', 'vol', 'sum', 'volM3', 'gsi', '', ''),
    ('route', 'length', 'sum', 'lengthM', '', '', ''),
    ('trench', 'length', 'sum', 'lengthM', '', '', ''),
    ('trench', 'soil', 'sum', 'soilM3', '', '', ''),
    ('trench', 'rock', 'sum', 'rockM3', '', '', ''),
    ('trench', 'vol', 'sum', 'volM3', '', '', ''),
    ('lowering', 'lowM', 'sum', 'loweredM', '', '', ''),
    ('lowering', 'lowN', 'sum', 'loweredNo', '', '', ''),
    ('lowering', 'holidayOk', 'count', '', '', 'holiday', 'acc'),
    ('sand', 'length', 'sum', 'lengthM', '', '', ''),
    ('backfill', 'backfill', 'sum', 'lengthM', '', 'kind', 'backfill'),
    ('backfill', 'bund', 'sum', 'lengthM', '', 'kind', 'bund'),
    ('rock_shield', 'length', 'sum', 'lengthM', '', '', ''),
    ('geotextile', 'length', 'sum', 'lengthM', '', '', ''),
    ('geogrid', 'length', 'sum', 'lengthM', '', '', ''),
    ('pqr', 'passes', 'count', '', '', '', ''),
    ('wqt', 'tests', 'count', '', '', '', '')
$f$;

-- a number as the app reads it: anything else is 0
create or replace function public.ex_num(p text)
returns numeric language sql immutable set search_path to 'public' as $f$
  select case when replace(btrim(coalesce(p, '')), '٫', '.') ~ '^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)$' then replace(btrim(p), '٫', '.')::numeric else 0 end
$f$;
create or replace function public.ex_same_group(a text, b text)
returns boolean language sql immutable set search_path to 'public' as $f$
  select a = b or (replace(btrim(a), '٫', '.') ~ '^-?[0-9]+(\.[0-9]+)?$' and replace(btrim(b), '٫', '.') ~ '^-?[0-9]+(\.[0-9]+)?$' and ex_num(a) = ex_num(b))
$f$;

-- the reports whose figures count: an approved completion report takes its source's place, any other completion waits
create or replace function public.ex_counted_reports(p_project uuid)
returns setof public.ex_reports language sql stable security definer set search_path to 'public' as $f$
  select r.* from ex_reports r where r.project_id = p_project and (r.completion_of is null or r.status = 'approved')
    and not exists (select 1 from ex_reports c where c.completion_of = r.id and c.status = 'approved')
$f$;
revoke all on function public.ex_counted_reports(uuid) from public, anon, authenticated;

create or replace function public.ex_form_basis(p_project uuid, p_until date default null, p_activity uuid default null)
returns table (activity_id uuid, report_id uuid, qty numeric, employer_qty numeric)
language plpgsql stable security definer set search_path to 'public' as $f$
#variable_conflict use_column
begin
  return query
  with links as materialized (select * from ex_form_activity_map m where m.project_id = p_project),
  want as materialized (select distinct l.form_key from links l where p_activity is null or l.activity_id = p_activity),
  met as materialized (
    select m.* from ex_form_metric() m
    union all
    select c ->> 'key', k ->> 'key', k ->> 'op', coalesce((select string_agg(x, ',') from jsonb_array_elements_text(case when jsonb_typeof(k -> 'fields') = 'array' then k -> 'fields' else '[]' end) x), ''),
           coalesce(k ->> 'groupBy', ''), coalesce(k -> 'where' ->> 'field', ''), coalesce(k -> 'where' ->> 'eq', '')
      from ex_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.values_json -> 'formDefs' -> 'custom') = 'array' then s.values_json -> 'formDefs' -> 'custom' else '[]' end) c
      cross join lateral jsonb_array_elements(case when jsonb_typeof(c -> 'metrics') = 'array' then c -> 'metrics' else '[]' end) k
     where s.project_id = p_project and (c ->> 'key') not in (select f.form_key from ex_form_metric() f)
  ),
  rep as materialized (select r.id, r.form_key, r.report_date, coalesce(r.front, '') front, r.status from ex_counted_reports(p_project) r where r.form_key = 'work' or r.form_key in (select w.form_key from want w)),
  sent as materialized (
    select l.source_report_id src, r.report_date, r.front, coalesce(l.activity_id, a.activity_id) act
      from ex_report_lines l join rep r on r.id = l.report_id and r.form_key = 'work' and r.status in ('submitted','partially_approved','approved')
      left join lateral (select x.activity_id from ex_action_map x where l.activity_id is null and coalesce(l.detail ->> 'actionKey', '') <> '' and x.project_id = p_project and x.action_key = l.detail ->> 'actionKey'
                           and (x.when_field = '' or btrim(coalesce(l.detail ->> x.when_field, '')) = x.when_value) and ex_mult(l.detail, x.mult_fields) is not null
                         order by (x.when_field <> '') desc, x.created_at, x.id limit 1) a on true
     where l.status in ('approved','pending')
  ),
  cnt as (
    select r.id, r.report_date, r.front, r.form_key, m.metric_key,
           case when m.group_by = '' then '' else coalesce(nullif(btrim(coalesce(l.detail ->> m.group_by, '')), ''), '—') end grp,
           coalesce(l.employer_status, '') = 'approved' emp,
           sum(case when m.op = 'count' then 1 else (select coalesce(sum(ex_num(l.detail ->> btrim(f))), 0) from unnest(string_to_array(m.fields, ',')) f) end) v
      from rep r join met m on m.form_key = r.form_key join ex_report_lines l on l.report_id = r.id and l.status = 'approved'
     where r.form_key <> 'work' and r.status in ('submitted','partially_approved','approved') and (p_until is null or r.report_date <= p_until)
       and exists (select 1 from links k where k.form_key = m.form_key and k.metric_key = m.metric_key)
       and (m.where_field = '' or btrim(coalesce(l.detail ->> m.where_field, '')) = m.where_eq)
       and not exists (select 1 from sent s where s.src = r.id)
     group by 1, 2, 3, 4, 5, 6, 7
  )
  select k.activity_id, c.id, sum(c.v * k.factor), sum(case when c.emp then c.v * k.factor else 0 end)
    from cnt c join links k on k.form_key = c.form_key and k.metric_key = c.metric_key
     and case when exists (select 1 from links o where o.form_key = c.form_key and o.metric_key = c.metric_key and o.group_value <> '' and ex_same_group(o.group_value, c.grp))
              then k.group_value <> '' and ex_same_group(k.group_value, c.grp) else k.group_value = '' end
   where c.v > 0 and (p_activity is null or k.activity_id = p_activity)
     and not exists (select 1 from sent s where s.act = k.activity_id and s.report_date = c.report_date and s.front = c.front)
   group by 1, 2;
end $f$;
revoke all on function public.ex_form_basis(uuid, date, uuid) from public, anon, authenticated;

-- the statement basis: typed work rows and the site minutes. (The old two-argument form stays as the name everybody calls.)
create or replace function public.ex_payable_basis_core(p_project uuid, p_until date, p_activity uuid)
returns table (activity_id uuid, sys_qty numeric, unit_price numeric, base_qty numeric, line_count int)
language plpgsql stable security definer set search_path to 'public' as $f$
declare binding boolean;
begin
  select coalesce(values_json ->> 'employerStep', 'off') = 'binding' into binding from ex_settings where project_id = p_project;
  binding := coalesce(binding, false);
  return query
  with val as (
    select l.id, l.activity_id act, l.detail,
           case when binding then case when l.employer_status = 'approved' then coalesce(l.employer_qty, 0) else 0 end
                else coalesce(l.approved_qty, l.qty) end v
      from ex_report_lines l join ex_counted_reports(p_project) r on r.id = l.report_id
     where r.form_key = 'work' and r.status in ('submitted','partially_approved','approved')
       and l.status = 'approved' and r.report_date <= p_until
  ), parts as (
    select val.act, val.v from val where val.act is not null
    union all
    select m.activity_id, val.v * m.factor * k.k
      from val
      cross join lateral (select x.activity_id, x.factor, x.mult_fields from ex_action_map x
                           where x.project_id = p_project and x.action_key = val.detail ->> 'actionKey'
                             and (x.when_field = '' or btrim(coalesce(val.detail ->> x.when_field, '')) = x.when_value)
                           order by (x.when_field <> '') desc, x.created_at, x.id limit 1) m
      cross join lateral (select ex_mult(val.detail, m.mult_fields) k) k
     where val.act is null and coalesce(val.detail ->> 'actionKey', '') <> '' and k.k is not null
       and not exists (select 1 from ex_work_actions w where w.project_id = p_project and w.key = val.detail ->> 'actionKey' and w.billable = false)
    union all
    select f.activity_id, case when binding then f.employer_qty else f.qty end from ex_form_basis(p_project, p_until, p_activity) f
  ), basis as (
    select parts.act, sum(parts.v) q, count(*)::int n from parts where p_activity is null or parts.act = p_activity group by parts.act
  )
  select a.id, coalesce(b.q, 0), coalesce(bl.unit_price, a.unit_price), coalesce(bl.base_qty, a.base_qty), coalesce(b.n, 0)
    from ex_activities a
    left join basis b on b.act = a.id
    left join lateral (select x.unit_price, x.base_qty from ex_baseline_lines x join ex_baselines y on y.id = x.baseline_id
                        where y.project_id = p_project and y.status = 'approved' and y.effective_date <= p_until and x.activity_id = a.id
                        order by y.version desc limit 1) bl on true
   where a.project_id = p_project and (p_activity is null or a.id = p_activity);
end $f$;
revoke all on function public.ex_payable_basis_core(uuid, date, uuid) from public, anon, authenticated;
create or replace function public.ex_payable_basis_core(p_project uuid, p_until date)
returns table (activity_id uuid, sys_qty numeric, unit_price numeric, base_qty numeric, line_count int)
language sql stable security definer set search_path to 'public' as $f$ select * from ex_payable_basis_core(p_project, p_until, null::uuid) $f$;
revoke all on function public.ex_payable_basis_core(uuid, date) from public, anon, authenticated;

create or replace function public.pst_lines_verify_trg()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare s pst_statements%rowtype; b record;
begin
  if new.source_kind <> 'activity' then new.srv_ok := true; return new; end if;
  select * into s from pst_statements where id = new.statement_id;
  select x.sys_qty, x.unit_price into b from ex_payable_basis_core(s.master_project_id, s.period_to, new.source_id) x;
  new.srv_qty := coalesce(b.sys_qty, 0);
  new.srv_price := b.unit_price;
  new.srv_ok := abs(coalesce(new.sys_cum_qty, 0) - new.srv_qty) <= greatest(1e-6, abs(new.srv_qty) * 1e-9)
                and (b.unit_price is null or abs(coalesce(new.unit_price, 0) - b.unit_price) <= 0.01);
  return new;
end $f$;

-- the supervision-approved quantity of one row to date: typed rows and minutes (measured ≤ approved)
create or replace function public.ex_approved_total(p_activity uuid)
returns numeric language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select sum(coalesce(l.approved_qty, l.qty)) from ex_report_lines l join ex_reports r on r.id = l.report_id where l.activity_id = p_activity and r.form_key = 'work' and l.status = 'approved'), 0)
       + coalesce((select sum(f.qty) from ex_activities a cross join lateral ex_form_basis(a.project_id, null, a.id) f where a.id = p_activity), 0)
$f$;
revoke all on function public.ex_approved_total(uuid) from public, anon, authenticated;

create or replace function public.ex_measurements_guard_trg()
returns trigger language plpgsql security definer set search_path to 'public', 'extensions', 'pg_catalog' as $f$
declare cum_app numeric; s_meas numeric; s_bill numeric; s_paid numeric;
begin
  cum_app := ex_approved_total(new.activity_id);
  select coalesce(sum(measured_qty), 0), coalesce(sum(billed_qty), 0), coalesce(sum(paid_qty), 0) into s_meas, s_bill, s_paid
    from ex_measurements where activity_id = new.activity_id and id <> new.id;
  s_meas := s_meas + new.measured_qty; s_bill := s_bill + new.billed_qty; s_paid := s_paid + new.paid_qty;
  if s_meas > cum_app + 1e-9 then raise exception 'measured_exceeds_approved'; end if;
  if s_bill > s_meas + 1e-9 then raise exception 'billed_exceeds_measured'; end if;
  if s_paid > s_bill + 1e-9 then raise exception 'paid_exceeds_billed'; end if;
  new.updated_at := now();
  return new;
end $f$;

create or replace function public.ex_line_amend(p_line uuid, p_qty numeric, p_reason text)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare l ex_report_lines; r ex_reports; a ex_activities; old numeric; cum numeric; meas numeric; v int;
begin
  select * into l from ex_report_lines where id = p_line;
  if l.id is null then raise exception 'not_found'; end if;
  select * into r from ex_reports where id = l.report_id;
  if not ex_allows(r.project_id, 'reopen') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.status not in ('approved','partially_approved') or l.status <> 'approved' then raise exception 'bad_state'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'note_required'; end if;
  if p_qty is null or p_qty < 0 or p_qty > l.qty then raise exception 'bad_qty'; end if;
  old := coalesce(l.approved_qty, l.qty);
  if p_qty = old then return; end if;
  if l.activity_id is not null and p_qty < old then
    cum := ex_approved_total(l.activity_id);
    select coalesce(sum(measured_qty), 0) into meas from ex_measurements where project_id = r.project_id and activity_id = l.activity_id;
    if cum - old + p_qty < meas - 1e-9 then raise exception 'below_measured'; end if;
  end if;
  perform set_config('ex.rpc', '1', true);
  update ex_report_lines set approved_qty = p_qty, review_note = btrim(p_reason), reviewed_by = auth.uid(), reviewed_at = now(),
    employer_status = null, employer_qty = null, employer_note = '', employer_by = null, employer_at = null
   where id = p_line;
  select * into a from ex_activities where id = l.activity_id;
  perform ex_hist(r.id, 'amend_line', format('%s: %s → %s — %s', coalesce(nullif(a.item_no, ''), a.title, l.detail ->> 'actionTitle', 'ردیف ' || l.line_no), old, p_qty, btrim(p_reason)));
  select coalesce(max(version), 0) + 1 into v from ex_report_versions where report_id = r.id;
  insert into ex_report_versions (report_id, version, status, snapshot)
  values (r.id, v, r.status, jsonb_build_object('report', to_jsonb(r), 'amended_line', p_line,
    'lines', coalesce((select jsonb_agg(to_jsonb(x) order by x.line_no) from ex_report_lines x where x.report_id = r.id), '[]'::jsonb),
    'resources', coalesce((select jsonb_agg(to_jsonb(x)) from ex_report_resources x where x.report_id = r.id), '[]'::jsonb),
    'stoppages', coalesce((select jsonb_agg(to_jsonb(x)) from ex_report_stoppages x where x.report_id = r.id), '[]'::jsonb)));
end $f$;
