-- Undo of 016: the functions as they were before it, and its columns (heat number, certificate, expiry, inspection reasons and the order of a receipt are lost).
drop trigger if exists trg_mtl_line_inspect_guard on mtl_warehouse_lines;
drop trigger if exists trg_mtl_req_signer_guard on mtl_requisition_signers;
drop trigger if exists trg_mtl_req_status_guard on mtl_requisitions;
drop function if exists mtl_line_inspect_guard();
drop function if exists mtl_req_signer_guard();
drop function if exists mtl_req_status_guard();
drop function if exists mtl_inspect(uuid, text, numeric, text, text);
create or replace function mtl_inspect_part(p_line uuid, p_accepted numeric) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l mtl_warehouse_lines;
begin
  select * into l from mtl_warehouse_lines where id = p_line for update;
  if l.id is null then raise exception 'not_found'; end if;
  if not mtl_allows((select master_project_id from mtl_warehouse_receipts where id = l.receipt_id), 'inspect') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if l.condition <> 'ok' or l.inspection_status not in ('pending','quarantine') then raise exception 'not_pending'; end if;
  if p_accepted is null or p_accepted <= 0 or p_accepted >= l.quantity_received then raise exception 'part_qty_invalid'; end if;
  update mtl_warehouse_lines set quantity_received = p_accepted, inspection_status = 'accepted', inspected_by = auth.uid(), inspected_at = now() where id = p_line;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, condition, inspection_status, inspected_by, inspected_at)
  values (l.receipt_id, l.material_id, l.quantity_received - p_accepted, l.condition, 'rejected', auth.uid(), now());
end $f$;
revoke all on function mtl_inspect_part(uuid, numeric) from public, anon;
grant execute on function mtl_inspect_part(uuid, numeric) to authenticated;
create or replace function mtl_stage_limit(p_stage uuid) returns numeric language plpgsql stable security definer set search_path to 'public' as $f$
declare s mtl_item_stages; i mtl_package_items;
begin
  select * into s from mtl_item_stages where id = p_stage;
  select * into i from mtl_package_items where id = s.item_id;
  if s.stage_key in ('po_issue','manufacturing','inspection','release','shipping') then
    return (select coalesce(sum(l.quantity_ordered), 0) from mtl_po_lines l join mtl_purchase_orders o on o.id = l.po_id where l.material_id = i.material_id and o.status in ('issued','active','completed'));
  elsif s.stage_key in ('site_receipt','entry_inspection') then
    return (select coalesce(sum(w.quantity_received), 0) from mtl_warehouse_lines w where w.material_id = i.material_id);
  end if;
  return null;
end $f$;
create or replace function mtl_post_txn(p_material uuid, p_kind text, p_qty numeric, p_date date, p_from text default '', p_to text default '', p_facility text default '', p_front text default '', p_allocation uuid default null,
  p_op text default '', p_activity_qty numeric default null, p_activity_unit text default '', p_contractor uuid default null, p_doc text default '', p_notes text default '', p_sign smallint default null) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare m mtl_materials; v_id uuid; v_status text;
begin
  select * into m from mtl_materials where id = p_material;
  if m.id is null then raise exception 'not_found'; end if;
  if not mtl_allows(m.master_project_id, 'post_txn') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'qty_must_be_positive'; end if;
  if p_kind = 'adjust' and p_sign is null then raise exception 'adjust_sign_required'; end if;
  if p_kind in ('issue','scrap') or (p_kind = 'adjust' and p_sign = -1) then
    if p_qty > mtl_onhand(p_material) then raise exception 'insufficient_stock'; end if;
  end if;
  v_status := case when p_kind in ('scrap','adjust') then 'pending' else 'posted' end;
  insert into mtl_txns (master_project_id, material_id, kind, qty, adjust_sign, txn_date, from_loc, to_loc, facility, front, allocation_id, work_op, activity_qty, activity_unit, contractor_org_id, doc_ref, notes, status)
  values (m.master_project_id, p_material, p_kind, p_qty, p_sign, coalesce(p_date, current_date), coalesce(p_from, ''), coalesce(p_to, ''), coalesce(p_facility, ''), coalesce(p_front, ''), p_allocation, coalesce(p_op, ''), p_activity_qty, coalesce(p_activity_unit, ''), p_contractor, coalesce(p_doc, ''), coalesce(p_notes, ''), v_status)
  returning id into v_id;
  return v_id;
end $f$;
create or replace function mtl_sync_discrepancies(p_project uuid, p_items jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare it jsonb; v_new int := 0; v_upd int := 0; v_clr int; v_fps text[];
begin
  if not (mtl_allows(p_project, 'sync') or mtl_allows(p_project, 'edit_items')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select coalesce(array_agg(x->>'fingerprint'), '{}') into v_fps from jsonb_array_elements(p_items) x;
  for it in select * from jsonb_array_elements(p_items) loop
    insert into mtl_discrepancies (master_project_id, material_id, package_id, kind, fingerprint, diff_qty, probable_cause, usage_location, impact, due_date)
    values (p_project, nullif(it->>'material_id', '')::uuid, nullif(it->>'package_id', '')::uuid, it->>'kind', it->>'fingerprint', nullif(it->>'diff_qty', '')::numeric,
      coalesce(it->>'probable_cause', ''), coalesce(it->>'usage_location', ''), coalesce(it->>'impact', ''), nullif(it->>'due_date', '')::date)
    on conflict (master_project_id, fingerprint) do update set diff_qty = excluded.diff_qty, probable_cause = excluded.probable_cause, impact = excluded.impact, usage_location = excluded.usage_location, last_seen_at = now(),
      status = case when mtl_discrepancies.status = 'cleared' then 'open' else mtl_discrepancies.status end;
    if found then v_upd := v_upd + 1; end if;
  end loop;
  update mtl_discrepancies set status = 'cleared', last_seen_at = now() where master_project_id = p_project and source = 'auto' and status in ('open','in_review') and not (fingerprint = any(v_fps));
  get diagnostics v_clr = row_count;
  return jsonb_build_object('upserted', v_upd, 'cleared', v_clr);
end $f$;
create or replace function mtl_decide_discrepancy(p_id uuid, p_status text, p_resolution text default '', p_responsible uuid default null, p_due date default null, p_impact text default null) returns void language plpgsql security definer set search_path to 'public' as $f$
declare x mtl_discrepancies;
begin
  select * into x from mtl_discrepancies where id = p_id;
  if x.id is null then raise exception 'not_found'; end if;
  if p_status in ('resolved','accepted','rejected','escalated') then
    if not mtl_allows(x.master_project_id, 'decide_discrepancy') then raise exception 'not_allowed' using errcode = '42501'; end if;
    if p_status in ('resolved','accepted','rejected') and coalesce(btrim(p_resolution), '') = '' then raise exception 'resolution_required'; end if;
  elsif not (mtl_allows(x.master_project_id, 'edit_items') or mtl_allows(x.master_project_id, 'decide_discrepancy')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update mtl_discrepancies set status = p_status, resolution = coalesce(nullif(p_resolution, ''), resolution), responsible = coalesce(p_responsible, responsible), due_date = coalesce(p_due, due_date), impact = coalesce(p_impact, impact),
    decided_by = case when p_status in ('resolved','accepted','rejected','escalated') then auth.uid() else decided_by end, decided_at = case when p_status in ('resolved','accepted','rejected','escalated') then now() else decided_at end where id = p_id;
end $f$;
drop function if exists mtl_onhand_at(uuid, text);
drop function if exists mtl_reserved_for_others(uuid, text, text);
alter table mtl_discrepancies drop column if exists decided_diff;
alter table mtl_warehouse_lines drop column if exists heat_no, drop column if exists cert_no, drop column if exists expires_on, drop column if exists inspect_note, drop column if exists inspect_report;
alter table mtl_warehouse_receipts drop column if exists po_id;
