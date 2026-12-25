-- Undo of 020: the employer's list and its tests are lost; the goods, receipts and shipments stay (without their source); new uploads fall back to the rule of 019.
drop policy if exists mtl_old_files_read on storage.objects;
drop policy if exists mtl_docs_insert on storage.objects;
create policy mtl_docs_insert on storage.objects for insert to authenticated with check (bucket_id = 'mtl-docs' and (mtl_allows(mtl_file_project(name), 'edit_items') or mtl_allows(mtl_file_project(name), 'decide_discrepancy') or mtl_allows(mtl_file_project(name), 'approve_change')));
create or replace function mtl_settle_discrepancy(p_id uuid, p_decision text, p_note text default '', p_responsible uuid default null, p_due date default null, p_impact text default null, p_new_qty numeric default null, p_doc text default '')
returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare x mtl_discrepancies; m mtl_materials; c mtl_changes; v_status text; v_old numeric; v_new numeric; v_change uuid; v_closed boolean; v_note text := btrim(coalesce(p_note, ''));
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

  if x.change_id is not null then
    select * into c from mtl_changes where id = x.change_id for update;
    if c.status = 'approved' and v_closed then raise exception 'change_already_approved'; end if;
    update mtl_discrepancies set change_id = null where id = p_id;
    if c.status = 'requested' then update mtl_changes set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = 'تصمیم مغایرت عوض شد' where id = c.id; end if;
  end if;

  if p_decision in ('deduct','extra') then
    if x.kind not in ('not_in_contract','qty_diff','no_order','under_ordered') then raise exception 'decision_invalid'; end if;
    select * into m from mtl_materials where id = x.material_id for update;
    if m.id is null then raise exception 'not_found'; end if;
    v_old := coalesce(m.contract_qty, 0); v_new := coalesce(p_new_qty, m.detail_qty, 0);
    if v_new < 0 or (p_decision = 'deduct' and v_new >= v_old) or (p_decision = 'extra' and v_new <= v_old) then raise exception 'settle_qty_invalid'; end if;
    if exists (select 1 from mtl_changes where material_id = m.id and field = 'contract_qty' and status = 'requested') then raise exception 'change_pending'; end if;
    insert into mtl_changes (master_project_id, material_id, field, old_value, new_value, reason, doc_ref)
    values (x.master_project_id, m.id, 'contract_qty', v_old::text, v_new::text, case p_decision when 'deduct' then 'کسر کار — ' else 'اضافه کار — ' end || v_note, coalesce(p_doc, '')) returning id into v_change;
  end if;

  update mtl_discrepancies set status = v_status, decision = nullif(p_decision, 'review'), change_id = v_change, resolution = case when v_note = '' then resolution else v_note end,
    responsible = coalesce(p_responsible, responsible), due_date = coalesce(p_due, due_date), impact = coalesce(p_impact, impact),
    decided_diff = case when v_status = 'in_review' then null else diff_qty end,
    decided_by = case when p_decision = 'review' then decided_by else auth.uid() end, decided_at = case when p_decision = 'review' then decided_at else now() end
  where id = p_id;
  return v_change;
end $f$;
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
    insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, condition, inspection_status, inspected_by, inspected_at, heat_no, cert_no, expires_on, inspect_note, inspect_report)
    values (l.receipt_id, l.material_id, l.quantity_received - p_accepted, l.condition, 'rejected', auth.uid(), now(), l.heat_no, l.cert_no, l.expires_on, v_note, coalesce(p_report, ''));
  end if;
end $f$;
create or replace function mtl_stage_limit(p_stage uuid) returns numeric language plpgsql stable security definer set search_path to 'public' as $f$
declare s mtl_item_stages; i mtl_package_items;
begin
  select * into s from mtl_item_stages where id = p_stage;
  select * into i from mtl_package_items where id = s.item_id;
  if s.stage_key in ('po_issue','manufacturing','inspection','release','shipping') then
    return (select coalesce(sum(l.quantity_ordered), 0) from mtl_po_lines l join mtl_purchase_orders o on o.id = l.po_id where l.material_id = i.material_id and o.status in ('issued','active','completed'));
  elsif s.stage_key = 'site_receipt' then
    return (select coalesce(sum(w.quantity_received), 0) from mtl_warehouse_lines w where w.material_id = i.material_id and w.condition <> 'shortage');
  elsif s.stage_key = 'entry_inspection' then
    return (select coalesce(sum(w.quantity_received), 0) from mtl_warehouse_lines w where w.material_id = i.material_id and w.condition = 'ok' and w.inspection_status = 'accepted');
  end if;
  return null;
end $f$;
create or replace function mtl_required_qty(p_material uuid) returns numeric language sql stable as $f$
  select coalesce(detail_qty, contract_qty, mto_quantity, 0) from mtl_materials where id = p_material
$f$;
drop trigger if exists trg_mtl_employer_line on mtl_shipment_lines;
drop trigger if exists trg_mtl_employer_line on mtl_warehouse_lines;
alter table mtl_shipment_lines drop column if exists employer_item_id;
alter table mtl_warehouse_lines drop column if exists employer_item_id;
drop table if exists mtl_employer_test_lines;
drop table if exists mtl_employer_tests;
drop table if exists mtl_employer_items;
drop function if exists mtl_employer_can(uuid), mtl_employer_released(uuid), mtl_employer_moved(uuid), mtl_employer_in_test(uuid), mtl_employer_line_guard(), mtl_employer_qty(uuid), mtl_employer_save(uuid, jsonb, text),
  mtl_employer_remove(uuid), mtl_employer_test_request(uuid, jsonb, jsonb), mtl_employer_test_step(uuid, text, jsonb), mtl_may_upload(text), mtl_old_file_ok(text);
delete from mtl_discrepancies where kind = 'employer_open';
alter table mtl_discrepancies drop constraint if exists mtl_discrepancies_kind_check;
alter table mtl_discrepancies add constraint mtl_discrepancies_kind_check check (kind in ('not_in_contract','qty_diff','no_order','under_ordered','delay_risk','unallocated','spec_mismatch','unit_mismatch','code_mismatch','location_mismatch','manual'));
