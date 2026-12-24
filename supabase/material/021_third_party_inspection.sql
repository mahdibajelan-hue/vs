-- Material control: third-party inspection of goods at the factory, by the ITP. Undo: rollback/021_third_party_inspection.sql.
--  the contractor asks for it on a form → the consultant sends it to the inspection company → the inspector's report comes to the consultant →
--  the consultant writes a one-page analysis → the employer decides. One row is one visit, so it can be counted and paid by whoever bears the cost.

create table if not exists mtl_inspections (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects (id) on delete cascade,
  req_no text not null, status text not null default 'requested' check (status in ('requested','returned','assigned','reported','analysed','closed','cancelled')),
  parent_id uuid references mtl_inspections (id) on delete set null, -- the visit it repeats
  po_id uuid references mtl_purchase_orders (id) on delete set null,
  -- the request: items [{material_id, title, specs, qty, unit}]
  items jsonb not null default '[]', itp_ref text not null default '', itp_clause text not null default '', point text not null default 'witness' check (point in ('hold','witness','review','surveillance','final')),
  scope text not null default '', manufacturer text not null default '', place text not null default '', contact text not null default '',
  wanted_on date, wanted_time text not null default '', wanted_days numeric not null default 1 check (wanted_days > 0), standards text not null default '', ready_note text not null default '', attachments jsonb not null default '[]',
  requested_by uuid default auth.uid(), requested_at timestamptz not null default now(),
  -- the call to the inspection company
  agency text not null default '', agreed_on date, inspector text not null default '', call_note text not null default '',
  payer text not null default 'contractor' check (payer in ('contractor','consultant','employer')),
  -- its report
  report_no text not null default '', visited_on date, report_on date, result text check (result in ('accepted','conditional','rejected','not_done')), report_note text not null default '', report_files jsonb not null default '[]', reported_by uuid,
  -- the consultant's page: {summary, findings, risks, advice, verdict}
  analysis jsonb not null default '{}', analysis_no text not null default '', analysis_on date, analysis_file text, analysed_by uuid,
  decision text check (decision in ('release','conditional','hold','reinspect')), decision_note text not null default '', decided_by uuid, decided_at timestamptz,
  -- money, only when the contractor does not pay
  man_days numeric check (man_days >= 0), day_rate numeric check (day_rate >= 0), expenses numeric check (expenses >= 0), invoice_no text not null default '', paid_on date,
  log jsonb not null default '[]', -- [{at, by, step, note}]
  constraint mtl_inspections_cost check (payer <> 'contractor' or (man_days is null and day_rate is null and expenses is null and invoice_no = '' and paid_on is null))
);
create index if not exists mtl_inspections_project on mtl_inspections (master_project_id);
create unique index if not exists mtl_inspections_no on mtl_inspections (master_project_id, req_no);
alter table mtl_inspections enable row level security;
revoke all on mtl_inspections from anon;
revoke insert, update, delete, truncate on mtl_inspections from authenticated;
grant select on mtl_inspections to authenticated;
drop policy if exists mtl_inspections_sel on mtl_inspections;
create policy mtl_inspections_sel on mtl_inspections for select to authenticated using ((select is_admin_user()) or rasta_user_can_access_master_project(master_project_id));
drop trigger if exists trg_mtl_audit on mtl_inspections;
create trigger trg_mtl_audit after insert or update or delete on mtl_inspections for each row execute function mtl_audit_trg();

-- the request: new, or corrected while nobody has acted on it
create or replace function mtl_inspection_save(p_project uuid, p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_inspections; v_id uuid; v_no text := btrim(coalesce(p->>'req_no', ''));
begin
  if not (mtl_allows(p_project, 'submit_stage') or mtl_allows(p_project, 'edit_packages')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_no = '' or jsonb_array_length(coalesce(p->'items', '[]')) = 0 or btrim(coalesce(p->>'scope', '')) = '' or btrim(coalesce(p->>'manufacturer', '')) = '' or btrim(coalesce(p->>'place', '')) = '' or nullif(p->>'wanted_on', '') is null then raise exception 'inspection_incomplete'; end if;
  if p_id is not null then
    select * into i from mtl_inspections where id = p_id for update;
    if i.id is null or i.master_project_id <> p_project then raise exception 'not_found'; end if;
    if i.status not in ('requested','returned') then raise exception 'not_pending'; end if;
  end if;
  if exists (select 1 from mtl_inspections where master_project_id = p_project and req_no = v_no and id is distinct from p_id) then raise exception 'inspection_no_used'; end if;
  if nullif(p->>'po_id', '') is not null and not exists (select 1 from mtl_purchase_orders where id = (p->>'po_id')::uuid and master_project_id = p_project) then raise exception 'not_found'; end if;
  if nullif(p->>'parent_id', '') is not null and not exists (select 1 from mtl_inspections where id = (p->>'parent_id')::uuid and master_project_id = p_project) then raise exception 'not_found'; end if;
  if p_id is null then insert into mtl_inspections (master_project_id, req_no, parent_id) values (p_project, v_no, nullif(p->>'parent_id', '')::uuid) returning id into v_id; else v_id := p_id; end if;
  update mtl_inspections set req_no = v_no, status = 'requested', po_id = nullif(p->>'po_id', '')::uuid, items = p->'items', itp_ref = coalesce(p->>'itp_ref', ''), itp_clause = coalesce(p->>'itp_clause', ''), point = coalesce(nullif(p->>'point', ''), 'witness'),
    scope = btrim(p->>'scope'), manufacturer = btrim(p->>'manufacturer'), place = btrim(p->>'place'), contact = coalesce(p->>'contact', ''), wanted_on = (p->>'wanted_on')::date, wanted_time = coalesce(p->>'wanted_time', ''), wanted_days = coalesce(nullif(p->>'wanted_days', '')::numeric, 1),
    standards = coalesce(p->>'standards', ''), ready_note = coalesce(p->>'ready_note', ''), attachments = coalesce(p->'attachments', '[]'), requested_by = auth.uid(), requested_at = now(),
    log = log || jsonb_build_object('at', now(), 'by', auth.uid(), 'step', case when p_id is null then 'request' else 'resubmit' end, 'note', '')
  where id = v_id;
  return v_id;
end $f$;

-- p_step: assign | return (consultant), report (inspector, or the consultant for them), analyse (consultant), back | decide (employer), cost, cancel
create or replace function mtl_inspection_step(p_id uuid, p_step text, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_inspections; v_note text := btrim(coalesce(p->>'note', '')); v_pr uuid;
begin
  select * into i from mtl_inspections where id = p_id for update;
  if i.id is null then raise exception 'not_found'; end if;
  v_pr := i.master_project_id;
  if not (case p_step
    when 'assign' then mtl_allows(v_pr, 'decide_discrepancy') when 'return' then mtl_allows(v_pr, 'decide_discrepancy') when 'analyse' then mtl_allows(v_pr, 'decide_discrepancy')
    when 'report' then mtl_allows(v_pr, 'inspect') or mtl_allows(v_pr, 'decide_discrepancy')
    when 'decide' then mtl_allows(v_pr, 'approve_stage') when 'back' then mtl_allows(v_pr, 'approve_stage')
    when 'cost' then mtl_allows(v_pr, 'decide_discrepancy') or mtl_allows(v_pr, 'approve_stage')
    when 'cancel' then i.requested_by = auth.uid() or mtl_allows(v_pr, 'decide_discrepancy') else false end) then raise exception 'not_allowed' using errcode = '42501'; end if;

  if p_step = 'assign' then
    if i.status not in ('requested','assigned') then raise exception 'not_pending'; end if;
    if btrim(coalesce(p->>'agency', '')) = '' or nullif(p->>'agreed_on', '') is null then raise exception 'inspection_incomplete'; end if;
    update mtl_inspections set status = 'assigned', agency = btrim(p->>'agency'), agreed_on = (p->>'agreed_on')::date, inspector = coalesce(p->>'inspector', ''), call_note = v_note, payer = coalesce(nullif(p->>'payer', ''), 'contractor') where id = p_id;
  elsif p_step = 'return' then
    if i.status <> 'requested' then raise exception 'not_pending'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    update mtl_inspections set status = 'returned' where id = p_id;
  elsif p_step = 'report' then
    if i.status not in ('assigned','reported') then raise exception 'not_pending'; end if;
    if btrim(coalesce(p->>'report_no', '')) = '' or nullif(p->>'visited_on', '') is null or nullif(p->>'result', '') is null then raise exception 'inspection_incomplete'; end if;
    if jsonb_array_length(coalesce(p->'files', '[]')) = 0 then raise exception 'evidence_required'; end if;
    update mtl_inspections set status = 'reported', report_no = btrim(p->>'report_no'), visited_on = (p->>'visited_on')::date, report_on = coalesce(nullif(p->>'report_on', '')::date, current_date), inspector = coalesce(nullif(p->>'inspector', ''), inspector),
      result = p->>'result', report_note = v_note, report_files = p->'files', reported_by = auth.uid(),
      man_days = case when payer <> 'contractor' then coalesce(nullif(p->>'man_days', '')::numeric, man_days) end where id = p_id;
  elsif p_step = 'analyse' then
    if i.status not in ('reported','analysed') then raise exception 'not_pending'; end if;
    if btrim(coalesce(p->>'analysis_no', '')) = '' or btrim(coalesce(p->'analysis'->>'summary', '')) = '' or btrim(coalesce(p->'analysis'->>'advice', '')) = '' or coalesce(p->'analysis'->>'verdict', '') not in ('release','conditional','hold','reinspect') then raise exception 'inspection_incomplete'; end if;
    if mtl_file_project(p->>'file') is distinct from v_pr then raise exception 'evidence_required'; end if;
    update mtl_inspections set status = 'analysed', analysis = p->'analysis', analysis_no = btrim(p->>'analysis_no'), analysis_on = coalesce(nullif(p->>'analysis_on', '')::date, current_date), analysis_file = p->>'file', analysed_by = auth.uid() where id = p_id;
  elsif p_step = 'back' then
    if i.status <> 'analysed' then raise exception 'not_pending'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    update mtl_inspections set status = 'reported' where id = p_id;
  elsif p_step = 'decide' then
    if i.status <> 'analysed' then raise exception 'not_pending'; end if;
    if coalesce(p->>'decision', '') not in ('release','conditional','hold','reinspect') then raise exception 'decision_invalid'; end if;
    if p->>'decision' <> 'release' and v_note = '' then raise exception 'reason_required'; end if;
    if i.analysed_by = auth.uid() and not is_admin_user() then raise exception 'separation_of_duties'; end if;
    update mtl_inspections set status = 'closed', decision = p->>'decision', decision_note = v_note, decided_by = auth.uid(), decided_at = now() where id = p_id;
  elsif p_step = 'cost' then
    if i.status not in ('reported','analysed','closed') then raise exception 'not_pending'; end if;
    if coalesce(p->>'payer', '') not in ('contractor','consultant','employer') then raise exception 'inspection_incomplete'; end if;
    if p->>'payer' = 'contractor' then update mtl_inspections set payer = 'contractor', man_days = null, day_rate = null, expenses = null, invoice_no = '', paid_on = null where id = p_id;
    else update mtl_inspections set payer = p->>'payer', man_days = nullif(p->>'man_days', '')::numeric, day_rate = nullif(p->>'day_rate', '')::numeric, expenses = nullif(p->>'expenses', '')::numeric, invoice_no = coalesce(p->>'invoice_no', ''), paid_on = nullif(p->>'paid_on', '')::date where id = p_id; end if;
  else
    if i.status not in ('requested','returned','assigned') then raise exception 'not_pending'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    update mtl_inspections set status = 'cancelled' where id = p_id;
  end if;
  update mtl_inspections set log = log || jsonb_build_object('at', now(), 'by', auth.uid(), 'step', p_step, 'note', v_note) where id = p_id;
end $f$;

revoke all on function mtl_inspection_save(uuid, uuid, jsonb), mtl_inspection_step(uuid, text, jsonb) from public, anon;
grant execute on function mtl_inspection_save(uuid, uuid, jsonb), mtl_inspection_step(uuid, text, jsonb) to authenticated;
