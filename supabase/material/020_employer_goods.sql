-- Material control: goods the employer supplies (from its stores or by buying), their test / overhaul / repair before they go to site, and the
-- files of the supply stages and inspections. Undo: rollback/020_employer_goods.sql.
--  need = design; cover = contract + employer. The employer's goods count as stock only after they arrive and are inspected, like all goods, and are
--  never payable to the contractor: every shipment and receipt line of them names its row here (employer_item_id).

create table if not exists mtl_employer_items (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects (id) on delete cascade,
  material_id uuid not null references mtl_materials (id) on delete cascade,
  line_no text not null default '', qty numeric not null check (qty > 0),
  source text not null default 'store' check (source in ('store','purchase')), place text not null default '', -- the store it lies in, or where it is bought
  delivery_date date,
  test_need text not null default 'unknown' check (test_need in ('unknown','none','required')), test_note text not null default '',
  cleared_qty numeric not null default 0, -- went to site before anyone asked for a test
  note text not null default '', file_name text not null default '',
  discrepancy_id uuid references mtl_discrepancies (id) on delete set null, -- made by the decision «the employer supplies it»
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists mtl_employer_items_project on mtl_employer_items (master_project_id);
create index if not exists mtl_employer_items_material on mtl_employer_items (material_id);
alter table mtl_shipment_lines add column if not exists employer_item_id uuid references mtl_employer_items (id);
alter table mtl_warehouse_lines add column if not exists employer_item_id uuid references mtl_employer_items (id);
create index if not exists mtl_shipment_lines_employer on mtl_shipment_lines (employer_item_id) where employer_item_id is not null;
create index if not exists mtl_warehouse_lines_employer on mtl_warehouse_lines (employer_item_id) where employer_item_id is not null;

-- requested (employer or consultant) → taken (contractor, to the workshop) → reported (contractor) → closed (employer or consultant)
create table if not exists mtl_employer_tests (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects (id) on delete cascade,
  test_no text not null, status text not null default 'requested' check (status in ('requested','taken','reported','closed','cancelled')),
  kinds text[] not null default '{test}' check (kinds <@ '{test,overhaul,repair}' and cardinality(kinds) > 0),
  requested_on date not null default current_date, due_on date, scope text not null default '', attachments jsonb not null default '[]',
  workshop text not null default '', taken_on date, expected_on date, plan_note text not null default '',
  report_no text not null default '', report_on date, report_note text not null default '', report_files jsonb not null default '[]', cost numeric check (cost >= 0), -- rial
  decision_note text not null default '', parent_id uuid references mtl_employer_tests (id) on delete set null,
  requested_by uuid default auth.uid(), created_at timestamptz not null default now(), taken_by uuid, reported_by uuid, reported_at timestamptz, decided_by uuid, decided_at timestamptz
);
create unique index if not exists mtl_employer_tests_no on mtl_employer_tests (master_project_id, test_no);
create table if not exists mtl_employer_test_lines (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references mtl_employer_tests (id) on delete cascade,
  employer_item_id uuid not null references mtl_employer_items (id) on delete cascade,
  qty numeric not null check (qty > 0), passed numeric check (passed >= 0 and passed <= qty), result_note text not null default '',
  action text check (action in ('repair','replace','accept')), -- what happens to the part that did not pass
  released numeric not null default 0 check (released >= 0 and released <= qty),
  unique (test_id, employer_item_id)
);
create index if not exists mtl_employer_test_lines_item on mtl_employer_test_lines (employer_item_id);

do $$ declare t text; begin
  foreach t in array array['mtl_employer_items','mtl_employer_tests','mtl_employer_test_lines'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke insert, update, delete, truncate on %I from authenticated', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists %I on %I', t || '_sel', t);
    execute format('create policy %I on %I for select to authenticated using (%s)', t || '_sel', t, case when t = 'mtl_employer_test_lines'
      then 'test_id in (select id from mtl_employer_tests)' else '(select is_admin_user()) or rasta_user_can_access_master_project(master_project_id)' end);
    if t <> 'mtl_employer_test_lines' then
      execute format('drop trigger if exists trg_mtl_audit on %I', t);
      execute format('create trigger trg_mtl_audit after insert or update or delete on %I for each row execute function mtl_audit_trg()', t);
    end if;
  end loop;
end $$;

-- ───────────── who keeps the list, and how much of a row is free, tested or on its way
create or replace function mtl_employer_can(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select mtl_allows(p_project, 'decide_discrepancy') or mtl_allows(p_project, 'sync')
$f$;
create or replace function mtl_employer_released(p_item uuid) returns numeric language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select cleared_qty from mtl_employer_items where id = p_item), 0) + coalesce((select sum(l.released) from mtl_employer_test_lines l join mtl_employer_tests t on t.id = l.test_id where l.employer_item_id = p_item and t.status = 'closed'), 0)
$f$;
create or replace function mtl_employer_moved(p_item uuid) returns numeric language sql stable security definer set search_path to 'public' as $f$
  select greatest((select coalesce(sum(quantity_shipped), 0) from mtl_shipment_lines where employer_item_id = p_item),
    (select coalesce(sum(quantity_received), 0) from mtl_warehouse_lines where employer_item_id = p_item and condition = 'ok' and inspection_status <> 'rejected'))
$f$;
create or replace function mtl_employer_in_test(p_item uuid) returns numeric language sql stable security definer set search_path to 'public' as $f$
  select coalesce(sum(l.qty), 0) from mtl_employer_test_lines l join mtl_employer_tests t on t.id = l.test_id where l.employer_item_id = p_item and t.status in ('requested','taken','reported')
$f$;

-- goods that need a test do not leave for the site, and are not received there, before they are released
create or replace function mtl_employer_line_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare e mtl_employer_items; v_proj uuid; v_sum numeric;
begin
  if new.employer_item_id is null then return new; end if;
  select * into e from mtl_employer_items where id = new.employer_item_id for update;
  if tg_table_name = 'mtl_shipment_lines' then
    select master_project_id into v_proj from mtl_shipments where id = new.shipment_id;
    select coalesce(sum(quantity_shipped), 0) + new.quantity_shipped into v_sum from mtl_shipment_lines where employer_item_id = e.id and id <> new.id;
  else
    select master_project_id into v_proj from mtl_warehouse_receipts where id = new.receipt_id;
    select coalesce(sum(quantity_received), 0) + case when new.condition = 'ok' and new.inspection_status <> 'rejected' then new.quantity_received else 0 end into v_sum
      from mtl_warehouse_lines where employer_item_id = e.id and id <> new.id and condition = 'ok' and inspection_status <> 'rejected';
  end if;
  if e.id is null or v_proj is distinct from e.master_project_id or new.material_id <> e.material_id then raise exception 'employer_item_mismatch'; end if;
  if e.test_need = 'required' and v_sum > mtl_employer_released(e.id) + 0.000001 then raise exception 'employer_not_released'; end if;
  return new;
end $f$;
drop trigger if exists trg_mtl_employer_line on mtl_shipment_lines;
create trigger trg_mtl_employer_line before insert or update on mtl_shipment_lines for each row execute function mtl_employer_line_guard();
drop trigger if exists trg_mtl_employer_line on mtl_warehouse_lines;
create trigger trg_mtl_employer_line before insert or update on mtl_warehouse_lines for each row execute function mtl_employer_line_guard();

-- ───────────── the list: [{id?, material_id? | new_key + goods, line_no, qty, source, place, delivery_date, test_need, test_note, note}]
-- a row without id updates the row of the same goods, line, source and place, so the same file can be loaded again
create or replace function mtl_employer_save(p_project uuid, p_rows jsonb, p_file text default '') returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare r jsonb; e mtl_employer_items; v_mat uuid; v_new jsonb := '{}'; v_qty numeric; v_need text; v_add int := 0; v_chg int := 0; v_goods int := 0;
begin
  if not mtl_employer_can(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_qty := (r->>'qty')::numeric; if coalesce(v_qty, 0) <= 0 then raise exception 'qty_must_be_positive'; end if;
    e := null; v_mat := nullif(r->>'material_id', '')::uuid;
    if nullif(r->>'id', '') is not null then
      select * into e from mtl_employer_items where id = (r->>'id')::uuid and master_project_id = p_project for update;
      if e.id is null then raise exception 'not_found'; end if;
      v_mat := e.material_id;
    elsif v_mat is null then
      -- goods that are in neither list yet: an item without a contract quantity
      v_mat := (v_new->>(r->>'new_key'))::uuid;
      if v_mat is null then
        if btrim(coalesce(r->>'description', '') || coalesce(r->>'material_code', '')) = '' then raise exception 'not_found'; end if;
        insert into mtl_materials (master_project_id, material_code, description, commodity_type, size, rating, spec, unit, facility, usage_location, tag_number, need_date, group_id, contract_qty)
        values (p_project, coalesce(r->>'material_code', ''), coalesce(r->>'description', ''), coalesce(nullif(r->>'commodity_type', ''), 'other'), coalesce(r->>'size', ''), coalesce(r->>'rating', ''), coalesce(r->>'spec', ''), coalesce(r->>'unit', ''),
          coalesce(r->>'facility', ''), coalesce(r->>'usage_location', ''), coalesce(r->>'tag_number', ''), nullif(r->>'need_date', '')::date, nullif(r->>'group_id', '')::uuid, null) returning id into v_mat;
        v_new := v_new || jsonb_build_object(coalesce(r->>'new_key', v_mat::text), v_mat); v_goods := v_goods + 1;
      end if;
    elsif not exists (select 1 from mtl_materials where id = v_mat and master_project_id = p_project) then raise exception 'not_found';
    end if;
    if e.id is null then
      select * into e from mtl_employer_items where master_project_id = p_project and material_id = v_mat and line_no = coalesce(r->>'line_no', '') and source = coalesce(nullif(r->>'source', ''), 'store') and place = coalesce(r->>'place', '') and discrepancy_id is null limit 1 for update;
    end if;
    -- a file that says nothing about the test does not undo a decision
    v_need := case when coalesce(r->>'test_need', '') in ('', 'unknown') then coalesce(e.test_need, 'unknown') else r->>'test_need' end;
    if e.id is null then
      insert into mtl_employer_items (master_project_id, material_id, line_no, qty, source, place, delivery_date, test_need, test_note, note, file_name)
      values (p_project, v_mat, coalesce(r->>'line_no', ''), v_qty, coalesce(nullif(r->>'source', ''), 'store'), coalesce(r->>'place', ''), nullif(r->>'delivery_date', '')::date, v_need, coalesce(r->>'test_note', ''), coalesce(r->>'note', ''), coalesce(p_file, ''));
      v_add := v_add + 1;
    else
      if v_qty < greatest(mtl_employer_moved(e.id), mtl_employer_released(e.id) + mtl_employer_in_test(e.id)) - 0.000001 then raise exception 'employer_qty_used'; end if;
      if v_need = 'none' and mtl_employer_in_test(e.id) > 0 then raise exception 'employer_test_open'; end if;
      update mtl_employer_items set qty = v_qty, line_no = coalesce(r->>'line_no', line_no), source = coalesce(nullif(r->>'source', ''), source), place = coalesce(r->>'place', place),
        delivery_date = case when r ? 'delivery_date' then nullif(r->>'delivery_date', '')::date else delivery_date end, cleared_qty = case when v_need = 'required' and test_need <> 'required' then mtl_employer_moved(e.id) else cleared_qty end, test_need = v_need, test_note = coalesce(nullif(r->>'test_note', ''), test_note), note = coalesce(r->>'note', note), updated_at = now()
      where id = e.id;
      v_chg := v_chg + 1;
    end if;
  end loop;
  return jsonb_build_object('added', v_add, 'changed', v_chg, 'goods', v_goods);
end $f$;

create or replace function mtl_employer_remove(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare e mtl_employer_items;
begin
  select * into e from mtl_employer_items where id = p_id for update;
  if e.id is null then raise exception 'not_found'; end if;
  if not mtl_employer_can(e.master_project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if exists (select 1 from mtl_shipment_lines where employer_item_id = p_id) or exists (select 1 from mtl_warehouse_lines where employer_item_id = p_id) or exists (select 1 from mtl_employer_test_lines where employer_item_id = p_id) then raise exception 'employer_item_used'; end if;
  delete from mtl_employer_items where id = p_id;
end $f$;

-- ───────────── test, overhaul and repair before the goods go to site
create or replace function mtl_employer_test_request(p_project uuid, p jsonb, p_lines jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v_id uuid; l jsonb; e mtl_employer_items;
begin
  if not mtl_employer_can(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if btrim(coalesce(p->>'test_no', '')) = '' or jsonb_array_length(coalesce(p_lines, '[]')) = 0 or jsonb_array_length(coalesce(p->'kinds', '[]')) = 0 then raise exception 'test_incomplete'; end if;
  if exists (select 1 from mtl_employer_tests where master_project_id = p_project and test_no = btrim(p->>'test_no')) then raise exception 'test_no_used'; end if;
  insert into mtl_employer_tests (master_project_id, test_no, kinds, requested_on, due_on, scope, attachments)
  values (p_project, btrim(p->>'test_no'), array(select jsonb_array_elements_text(p->'kinds')), coalesce(nullif(p->>'requested_on', '')::date, current_date), nullif(p->>'due_on', '')::date, coalesce(p->>'scope', ''), coalesce(p->'attachments', '[]')) returning id into v_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    select * into e from mtl_employer_items where id = (l->>'employer_item_id')::uuid and master_project_id = p_project for update;
    if e.id is null then raise exception 'not_found'; end if;
    if e.test_need <> 'required' then update mtl_employer_items set cleared_qty = mtl_employer_moved(e.id), test_need = 'required', updated_at = now() where id = e.id; end if;
    if coalesce((l->>'qty')::numeric, 0) <= 0 or (l->>'qty')::numeric > e.qty - mtl_employer_in_test(e.id) - mtl_employer_released(e.id) + 0.000001 then raise exception 'test_qty_invalid'; end if;
    insert into mtl_employer_test_lines (test_id, employer_item_id, qty) values (v_id, e.id, (l->>'qty')::numeric);
  end loop;
  return v_id;
end $f$;

-- p_step: take | report | return | decide | cancel
create or replace function mtl_employer_test_step(p_id uuid, p_step text, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare t mtl_employer_tests; l mtl_employer_test_lines; x jsonb; v_next uuid; v_note text := btrim(coalesce(p->>'note', '')); v_pass numeric; v_act text; v_n int; v_base text;
begin
  select * into t from mtl_employer_tests where id = p_id for update;
  if t.id is null then raise exception 'not_found'; end if;
  if p_step in ('take','report') then
    if not (mtl_allows(t.master_project_id, 'submit_stage') or mtl_allows(t.master_project_id, 'edit_packages')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  elsif not mtl_employer_can(t.master_project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;

  if p_step = 'take' then
    if t.status not in ('requested','taken') then raise exception 'not_pending'; end if;
    if btrim(coalesce(p->>'workshop', '')) = '' or nullif(p->>'taken_on', '') is null then raise exception 'test_incomplete'; end if;
    update mtl_employer_tests set status = 'taken', workshop = btrim(p->>'workshop'), taken_on = (p->>'taken_on')::date, expected_on = nullif(p->>'expected_on', '')::date, plan_note = v_note, taken_by = auth.uid() where id = p_id;
  elsif p_step = 'report' then
    if t.status <> 'taken' then raise exception 'not_pending'; end if;
    if nullif(p->>'report_on', '') is null or jsonb_array_length(coalesce(p->'files', '[]')) = 0 then raise exception 'evidence_required'; end if;
    for l in select * from mtl_employer_test_lines where test_id = p_id loop
      select (j->>'passed')::numeric, j into v_pass, x from jsonb_array_elements(p->'lines') j where j->>'id' = l.id::text;
      if v_pass is null or v_pass < 0 or v_pass > l.qty then raise exception 'test_qty_invalid'; end if;
      update mtl_employer_test_lines set passed = v_pass, result_note = coalesce(x->>'note', '') where id = l.id;
    end loop;
    update mtl_employer_tests set status = 'reported', report_no = coalesce(p->>'report_no', ''), report_on = (p->>'report_on')::date, report_note = v_note, report_files = p->'files', cost = nullif(p->>'cost', '')::numeric, reported_by = auth.uid(), reported_at = now() where id = p_id;
  elsif p_step = 'return' then
    if t.status <> 'reported' then raise exception 'not_pending'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    update mtl_employer_tests set status = 'taken', decision_note = v_note, decided_by = auth.uid(), decided_at = now() where id = p_id;
  elsif p_step = 'decide' then
    if t.status <> 'reported' then raise exception 'not_pending'; end if;
    if t.reported_by = auth.uid() and not is_admin_user() then raise exception 'separation_of_duties'; end if;
    for l in select * from mtl_employer_test_lines where test_id = p_id loop
      v_act := null;
      if l.passed < l.qty then
        select j->>'action' into v_act from jsonb_array_elements(coalesce(p->'lines', '[]')) j where j->>'id' = l.id::text;
        if v_act is null or v_act not in ('repair','replace','accept') then raise exception 'test_action_required'; end if;
        if v_act = 'accept' and v_note = '' then raise exception 'reason_required'; end if;
      end if;
      update mtl_employer_test_lines set action = v_act, released = case when v_act = 'accept' then qty else passed end where id = l.id;
    end loop;
    update mtl_employer_tests set status = 'closed', decision_note = v_note, decided_by = auth.uid(), decided_at = now() where id = p_id;
    -- what is repaired is tested again: its own request, to the same workshop
    if exists (select 1 from mtl_employer_test_lines where test_id = p_id and action = 'repair') then
      v_base := regexp_replace(t.test_no, '/R\d+$', '');
      select count(*) + 1 into v_n from mtl_employer_tests where master_project_id = t.master_project_id and starts_with(test_no, v_base || '/R');
      insert into mtl_employer_tests (master_project_id, test_no, kinds, scope, parent_id)
      values (t.master_project_id, v_base || '/R' || v_n, '{repair,test}', case when v_note = '' then t.scope else v_note end, p_id) returning id into v_next;
      insert into mtl_employer_test_lines (test_id, employer_item_id, qty) select v_next, employer_item_id, qty - passed from mtl_employer_test_lines where test_id = p_id and action = 'repair';
    end if;
  elsif p_step = 'cancel' then
    if t.status not in ('requested','taken') then raise exception 'not_pending'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    update mtl_employer_tests set status = 'cancelled', decision_note = v_note, decided_by = auth.uid(), decided_at = now() where id = p_id;
  else raise exception 'decision_invalid'; end if;
end $f$;

-- ───────────── what the contractor buys is what the employer does not give; the employer's goods back no stage of the contractor
create or replace function mtl_employer_qty(p_material uuid) returns numeric language sql stable security definer set search_path to 'public' as $f$
  select coalesce(sum(qty), 0) from mtl_employer_items where material_id = p_material
$f$;
create or replace function mtl_required_qty(p_material uuid) returns numeric language sql stable security definer set search_path to 'public' as $f$
  select case when detail_qty is not null then greatest(0, detail_qty - mtl_employer_qty(id)) else coalesce(contract_qty, mto_quantity, 0) end from mtl_materials where id = p_material
$f$;
create or replace function mtl_stage_limit(p_stage uuid) returns numeric language plpgsql stable security definer set search_path to 'public' as $f$
declare s mtl_item_stages; i mtl_package_items;
begin
  select * into s from mtl_item_stages where id = p_stage;
  select * into i from mtl_package_items where id = s.item_id;
  if s.stage_key in ('po_issue','manufacturing','inspection','release','shipping') then
    return (select coalesce(sum(l.quantity_ordered), 0) from mtl_po_lines l join mtl_purchase_orders o on o.id = l.po_id where l.material_id = i.material_id and o.status in ('issued','active','completed'));
  elsif s.stage_key = 'site_receipt' then
    return (select coalesce(sum(w.quantity_received), 0) from mtl_warehouse_lines w where w.material_id = i.material_id and w.condition <> 'shortage' and w.employer_item_id is null);
  elsif s.stage_key = 'entry_inspection' then
    return (select coalesce(sum(w.quantity_received), 0) from mtl_warehouse_lines w where w.material_id = i.material_id and w.condition = 'ok' and w.inspection_status = 'accepted' and w.employer_item_id is null);
  end if;
  return null;
end $f$;

-- as in 016; the rejected part keeps its source
create or replace function mtl_inspect(p_line uuid, p_status text, p_accepted numeric default null, p_note text default '', p_report text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare l mtl_warehouse_lines; v_note text := btrim(coalesce(p_note, '')); v_part boolean;
begin
  select * into l from mtl_warehouse_lines where id = p_line for update;
  if l.id is null then raise exception 'not_found'; end if;
  if not mtl_allows((select master_project_id from mtl_warehouse_receipts where id = l.receipt_id), 'inspect') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if l.condition <> 'ok' or l.inspection_status not in ('pending','quarantine') then raise exception 'not_pending'; end if;
  if p_status is null or p_status not in ('accepted','quarantine','rejected') then raise exception 'invalid_decision'; end if;
  v_part := p_status = 'accepted' and p_accepted is not null and p_accepted <> l.quantity_received;
  if v_part and (p_accepted <= 0 or p_accepted > l.quantity_received) then raise exception 'part_qty_invalid'; end if;
  if v_note = '' and (p_status <> 'accepted' or v_part) then raise exception 'reason_required'; end if;
  update mtl_warehouse_lines set quantity_received = case when v_part then p_accepted else quantity_received end, inspection_status = p_status,
    inspect_note = v_note, inspect_report = coalesce(nullif(p_report, ''), inspect_report), inspected_by = auth.uid(), inspected_at = now() where id = p_line;
  if v_part then
    insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, condition, inspection_status, inspected_by, inspected_at, heat_no, cert_no, expires_on, inspect_note, inspect_report, employer_item_id)
    values (l.receipt_id, l.material_id, l.quantity_received - p_accepted, l.condition, 'rejected', auth.uid(), now(), l.heat_no, l.cert_no, l.expires_on, v_note, coalesce(p_report, ''), l.employer_item_id);
  end if;
end $f$;

-- ───────────── discrepancies: a kind for goods of the employer that are not at site, and the decision «the employer supplies it» puts them on the list
alter table mtl_discrepancies drop constraint if exists mtl_discrepancies_kind_check;
alter table mtl_discrepancies add constraint mtl_discrepancies_kind_check check (kind in ('not_in_contract','qty_diff','no_order','under_ordered','delay_risk','unallocated','spec_mismatch','unit_mismatch','code_mismatch','location_mismatch','manual','employer_open'));

-- as in 019, with the employer's list
create or replace function mtl_settle_discrepancy(p_id uuid, p_decision text, p_note text default '', p_responsible uuid default null, p_due date default null, p_impact text default null, p_new_qty numeric default null, p_doc text default '')
returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare x mtl_discrepancies; m mtl_materials; c mtl_changes; v_status text; v_old numeric; v_new numeric; v_change uuid; v_closed boolean; v_note text := btrim(coalesce(p_note, '')); v_item uuid; v_listed boolean := false;
begin
  select * into x from mtl_discrepancies where id = p_id for update;
  if x.id is null then raise exception 'not_found'; end if;
  if x.status = 'cleared' then raise exception 'not_pending'; end if;
  v_status := case when p_decision in ('review','order','fix_design','quote') then 'in_review' when p_decision in ('deduct','extra','keep','employer_supply') then 'accepted'
    when p_decision = 'reject' then 'rejected' when p_decision = 'fixed' then 'resolved' end;
  if v_status is null then raise exception 'decision_invalid'; end if;
  v_closed := x.status in ('accepted','rejected','resolved','escalated');
  -- naming who follows it up is open to the people who edit items; everything else, and taking back a decision, is for those who decide
  if not (mtl_allows(x.master_project_id, 'decide_discrepancy') or (p_decision in ('review','order') and not v_closed and x.decision is distinct from 'quote' and mtl_allows(x.master_project_id, 'edit_items'))) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_decision not in ('review','order') and v_note = '' then raise exception 'resolution_required'; end if;

  if p_decision = 'quote' and x.kind <> 'not_in_contract' then raise exception 'decision_invalid'; end if;
  if p_decision = 'employer_supply' and (x.kind not in ('not_in_contract','qty_diff') or coalesce(x.diff_qty, 0) <= 0) then raise exception 'decision_invalid'; end if;

  if x.change_id is not null then
    select * into c from mtl_changes where id = x.change_id for update;
    if c.status = 'approved' and v_closed then raise exception 'change_already_approved'; end if;
    update mtl_discrepancies set change_id = null where id = p_id;
    if c.status = 'requested' then update mtl_changes set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = 'تصمیم مغایرت عوض شد' where id = c.id; end if;
  end if;

  -- another decision instead of «the employer supplies it»: what it put on the list goes, unless something already happened with it
  if v_closed and x.decision = 'employer_supply' then
    select id into v_item from mtl_employer_items where discrepancy_id = p_id order by created_at desc limit 1;
    if v_item is not null then
      if exists (select 1 from mtl_shipment_lines where employer_item_id = v_item) or exists (select 1 from mtl_warehouse_lines where employer_item_id = v_item) or exists (select 1 from mtl_employer_test_lines where employer_item_id = v_item) then raise exception 'employer_item_used'; end if;
      delete from mtl_employer_items where id = v_item;
    end if;
  end if;
  if p_decision = 'employer_supply' then
    insert into mtl_employer_items (master_project_id, material_id, qty, source, note, discrepancy_id) values (x.master_project_id, x.material_id, x.diff_qty, 'purchase', v_note, p_id);
    v_listed := true;
  end if;

  if p_decision in ('deduct','extra') then
    if x.kind not in ('not_in_contract','qty_diff','no_order','under_ordered') then raise exception 'decision_invalid'; end if;
    select * into m from mtl_materials where id = x.material_id for update;
    if m.id is null then raise exception 'not_found'; end if;
    v_old := coalesce(m.contract_qty, 0); v_new := coalesce(p_new_qty, greatest(0, coalesce(m.detail_qty, 0) - mtl_employer_qty(m.id)));
    if v_new < 0 or (p_decision = 'deduct' and v_new >= v_old) or (p_decision = 'extra' and v_new <= v_old) then raise exception 'settle_qty_invalid'; end if;
    if exists (select 1 from mtl_changes where material_id = m.id and field = 'contract_qty' and status = 'requested') then raise exception 'change_pending'; end if;
    insert into mtl_changes (master_project_id, material_id, field, old_value, new_value, reason, doc_ref)
    values (x.master_project_id, m.id, 'contract_qty', v_old::text, v_new::text, case p_decision when 'deduct' then 'کسر کار — ' else 'اضافه کار — ' end || v_note, coalesce(p_doc, '')) returning id into v_change;
  end if;

  update mtl_discrepancies set status = v_status, decision = nullif(p_decision, 'review'), change_id = v_change, resolution = case when v_note = '' then resolution else v_note end,
    responsible = coalesce(p_responsible, responsible), due_date = coalesce(p_due, due_date), impact = coalesce(p_impact, impact),
    -- goods on the employer's list close the difference: any later one is a new question
    decided_diff = case when v_status = 'in_review' then null when v_listed then 0 else diff_qty end,
    decided_by = case when p_decision = 'review' then decided_by else auth.uid() end, decided_at = case when p_decision = 'review' then decided_at else now() end
  where id = p_id;
  return v_change;
end $f$;

-- decisions «the employer supplies it» taken before this list existed
insert into mtl_employer_items (master_project_id, material_id, qty, source, note, discrepancy_id, created_by)
select d.master_project_id, d.material_id, d.diff_qty, 'purchase', d.resolution, d.id, d.decided_by from mtl_discrepancies d
 where d.decision = 'employer_supply' and d.status = 'accepted' and d.diff_qty > 0 and d.material_id is not null and not exists (select 1 from mtl_employer_items e where e.discrepancy_id = d.id);
update mtl_discrepancies set decided_diff = 0 where decision = 'employer_supply' and status = 'accepted' and diff_qty > 0 and decided_diff is distinct from 0;

-- ───────────── files: everyone who has something to hand in may upload to the module's own bucket (the old place, finance-docs, takes files of administrators only)
create or replace function mtl_may_upload(p_name text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from unnest(array['edit_items','edit_packages','decide_discrepancy','approve_change','submit_stage','review_stage','approve_stage','inspect','post_txn']) a where mtl_allows(mtl_file_project(p_name), a))
$f$;
drop policy if exists mtl_docs_insert on storage.objects;
create policy mtl_docs_insert on storage.objects for insert to authenticated with check (bucket_id = 'mtl-docs' and mtl_may_upload(name));
-- the evidence and reports stored in the old place open for the members of their project
create or replace function mtl_old_file_ok(p_name text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and (
    (p_name like 'material-stages/%' and exists (select 1 from mtl_item_stages s join mtl_package_items i on i.id = s.item_id join mtl_packages p on p.id = i.package_id where s.evidence_url = p_name and rasta_user_can_access_master_project(p.master_project_id)))
    or (p_name like 'material-inspection/%' and exists (select 1 from mtl_warehouse_lines l join mtl_warehouse_receipts r on r.id = l.receipt_id where l.inspect_report = p_name and rasta_user_can_access_master_project(r.master_project_id))))
$f$;
drop policy if exists mtl_old_files_read on storage.objects;
create policy mtl_old_files_read on storage.objects for select to authenticated using (bucket_id = 'finance-docs' and mtl_old_file_ok(name));

revoke all on function mtl_employer_can(uuid), mtl_employer_released(uuid), mtl_employer_moved(uuid), mtl_employer_in_test(uuid), mtl_employer_line_guard(), mtl_employer_qty(uuid), mtl_required_qty(uuid) from public, anon, authenticated;
revoke all on function mtl_employer_save(uuid, jsonb, text), mtl_employer_remove(uuid), mtl_employer_test_request(uuid, jsonb, jsonb), mtl_employer_test_step(uuid, text, jsonb), mtl_may_upload(text), mtl_old_file_ok(text) from public, anon;
grant execute on function mtl_employer_save(uuid, jsonb, text), mtl_employer_remove(uuid), mtl_employer_test_request(uuid, jsonb, jsonb), mtl_employer_test_step(uuid, text, jsonb), mtl_may_upload(text), mtl_old_file_ok(text) to authenticated;
