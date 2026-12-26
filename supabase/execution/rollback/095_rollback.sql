-- back to 047: the statement basis reads only typed work rows. The `factor` column and the wider unique key stay (links added since may need them).
create or replace function public.ex_payable_basis_core(p_project uuid, p_until date)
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
      from ex_report_lines l join ex_reports r on r.id = l.report_id
     where r.project_id = p_project and r.form_key = 'work' and r.status in ('submitted','partially_approved','approved')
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
  ), basis as (
    select parts.act, sum(parts.v) q, count(*)::int n from parts group by parts.act
  )
  select a.id, coalesce(b.q, 0), coalesce(bl.unit_price, a.unit_price), coalesce(bl.base_qty, a.base_qty), coalesce(b.n, 0)
    from ex_activities a
    left join basis b on b.act = a.id
    left join lateral (select x.unit_price, x.base_qty from ex_baseline_lines x join ex_baselines y on y.id = x.baseline_id
                        where y.project_id = p_project and y.status = 'approved' and y.effective_date <= p_until and x.activity_id = a.id
                        order by y.version desc limit 1) bl on true
   where a.project_id = p_project;
end $f$;
create or replace function public.pst_lines_verify_trg()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare s pst_statements%rowtype; b record;
begin
  if new.source_kind <> 'activity' then new.srv_ok := true; return new; end if;
  select * into s from pst_statements where id = new.statement_id;
  select x.sys_qty, x.unit_price into b from ex_payable_basis_core(s.master_project_id, s.period_to) x where x.activity_id = new.source_id;
  new.srv_qty := coalesce(b.sys_qty, 0);
  new.srv_price := b.unit_price;
  new.srv_ok := abs(coalesce(new.sys_cum_qty, 0) - new.srv_qty) <= greatest(1e-6, abs(new.srv_qty) * 1e-9)
                and (b.unit_price is null or abs(coalesce(new.unit_price, 0) - b.unit_price) <= 0.01);
  return new;
end $f$;
create or replace function public.ex_measurements_guard_trg()
returns trigger language plpgsql set search_path to 'public', 'extensions', 'pg_catalog' as $f$
declare cum_app numeric; s_meas numeric; s_bill numeric; s_paid numeric;
begin
  select coalesce(sum(case when l.status = 'approved' then coalesce(l.approved_qty, l.qty) else 0 end), 0) into cum_app
    from ex_report_lines l join ex_reports r on r.id = l.report_id where l.activity_id = new.activity_id and r.form_key = 'work';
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
    select coalesce(sum(coalesce(x.approved_qty, x.qty)), 0) into cum from ex_report_lines x join ex_reports y on y.id = x.report_id
     where y.project_id = r.project_id and y.form_key = 'work' and x.activity_id = l.activity_id and x.status = 'approved';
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
drop function if exists public.ex_approved_total(uuid);
drop function if exists public.ex_payable_basis_core(uuid, date, uuid);
drop function if exists public.ex_form_basis(uuid, date, uuid);
drop function if exists public.ex_counted_reports(uuid);
drop function if exists public.ex_same_group(text, text);
drop function if exists public.ex_num(text);
drop function if exists public.ex_form_metric();
