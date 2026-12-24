-- Material control: closes the gaps of the warehouse and progress flow. Undo: rollback/016_warehouse_controls.sql.
--  1. site stages are backed by what really arrived; the entry-inspection stage only by what the inspection accepted
--  2. a decided discrepancy opens again when its difference grows (or turns round), or its specification text changes
--  3. an issue cannot take what is reserved for another place, nor more than the named store holds
--  4. the signers of a warehouse voucher must hold the role they sign for; the contractor's and the supervision's signature are two people
--  5. only an inspector changes the inspection result; quarantine and rejection need a reason
--  6. receipts know their order / shipment; receipt lines keep heat number, certificate and expiry date

-- ───────────── columns
alter table mtl_warehouse_receipts add column if not exists po_id uuid references mtl_purchase_orders (id) on delete set null;
create index if not exists mtl_warehouse_receipts_po on mtl_warehouse_receipts (po_id);
alter table mtl_warehouse_lines
  add column if not exists heat_no text not null default '',
  add column if not exists cert_no text not null default '',
  add column if not exists expires_on date,
  add column if not exists inspect_note text not null default '',
  add column if not exists inspect_report text not null default '';
alter table mtl_discrepancies add column if not exists decided_diff numeric;
update mtl_discrepancies set decided_diff = diff_qty where decided_diff is null and diff_qty is not null and status in ('resolved','accepted','rejected');

-- ───────────── 1. what backs a stage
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

-- ───────────── 2. discrepancies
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
    decided_diff = case when p_status in ('resolved','accepted','rejected') then diff_qty else null end,
    decided_by = case when p_status in ('resolved','accepted','rejected','escalated') then auth.uid() else decided_by end, decided_at = case when p_status in ('resolved','accepted','rejected','escalated') then now() else decided_at end where id = p_id;
end $f$;

create or replace function mtl_sync_discrepancies(p_project uuid, p_items jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare it jsonb; v_upd int := 0; v_clr int; v_fps text[];
begin
  if not (mtl_allows(p_project, 'sync') or mtl_allows(p_project, 'edit_items')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select coalesce(array_agg(x->>'fingerprint'), '{}') into v_fps from jsonb_array_elements(p_items) x;
  for it in select * from jsonb_array_elements(p_items) loop
    insert into mtl_discrepancies as d (master_project_id, material_id, package_id, kind, fingerprint, diff_qty, probable_cause, usage_location, impact, due_date)
    values (p_project, nullif(it->>'material_id', '')::uuid, nullif(it->>'package_id', '')::uuid, it->>'kind', it->>'fingerprint', nullif(it->>'diff_qty', '')::numeric,
      coalesce(it->>'probable_cause', ''), coalesce(it->>'usage_location', ''), coalesce(it->>'impact', ''), nullif(it->>'due_date', '')::date)
    on conflict (master_project_id, fingerprint) do update set diff_qty = excluded.diff_qty, probable_cause = excluded.probable_cause, impact = excluded.impact, usage_location = excluded.usage_location, last_seen_at = now(),
      -- the decision was about the difference seen then: a larger one (1 % apart, rounding aside), the opposite one or another specification is a new question
      status = case when d.status = 'cleared' then 'open'
        when d.status in ('resolved','accepted','rejected') and d.decided_diff is not null and excluded.diff_qty is not null
          and (abs(excluded.diff_qty) > abs(d.decided_diff) * 1.01 + 0.000001 or (excluded.diff_qty <> 0 and sign(excluded.diff_qty) = -sign(d.decided_diff))) then 'open'
        when d.status in ('resolved','accepted','rejected') and d.kind in ('spec_mismatch','unit_mismatch') and excluded.probable_cause <> d.probable_cause then 'open'
        else d.status end;
    v_upd := v_upd + 1;
  end loop;
  update mtl_discrepancies set status = 'cleared', last_seen_at = now() where master_project_id = p_project and source = 'auto' and status in ('open','in_review') and not (fingerprint = any(v_fps));
  get diagnostics v_clr = row_count;
  return jsonb_build_object('upserted', v_upd, 'cleared', v_clr);
end $f$;

-- ───────────── 3. stock of one store, and what is reserved for other places
-- the store's own balance plus the goods whose place nobody wrote down (they may be anywhere, so they never refuse a voucher)
create or replace function mtl_onhand_at(p_material uuid, p_loc text) returns numeric language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select sum(l.quantity_received) from mtl_warehouse_lines l join mtl_warehouse_receipts r on r.id = l.receipt_id
      where l.material_id = p_material and l.condition = 'ok' and l.inspection_status = 'accepted' and btrim(coalesce(r.warehouse_location, '')) in ('', btrim(p_loc))), 0)
    + coalesce((select sum(case
        when t.kind = 'transfer' then (case when btrim(t.to_loc) = btrim(p_loc) then t.qty else 0 end) - (case when btrim(t.from_loc) = btrim(p_loc) then t.qty else 0 end)
        when t.kind = 'return' or (t.kind = 'adjust' and t.adjust_sign = 1) then case when btrim(coalesce(nullif(t.to_loc, ''), t.from_loc)) in ('', btrim(p_loc)) then t.qty else 0 end
        else case when btrim(t.from_loc) = btrim(p_loc) then -t.qty else 0 end end)
      from mtl_txns t where t.material_id = p_material and t.status = 'posted'), 0);
$f$;

-- An allocation is a reservation until that place has drawn it. A voucher that leaves the station or front blank counts for whatever it may belong to.
create or replace function mtl_reserved_for_others(p_material uuid, p_facility text, p_front text) returns numeric language sql stable security definer set search_path to 'public' as $f$
  select coalesce(sum(greatest(0, a.q - coalesce((select sum(case t.kind when 'issue' then t.qty else -t.qty end) from mtl_txns t
      where t.material_id = p_material and t.status = 'posted' and t.kind in ('issue','return') and (a.facility = '' or t.facility in ('', a.facility)) and (a.front = '' or t.front in ('', a.front))), 0))), 0)
  from (select coalesce(facility, '') as facility, coalesce(front, '') as front, sum(quantity_allocated) as q from mtl_allocations where material_id = p_material and status <> 'returned' group by 1, 2) a
  where not (a.facility in ('', coalesce(p_facility, '')) and a.front in ('', coalesce(p_front, '')));
$f$;

create or replace function mtl_post_txn(p_material uuid, p_kind text, p_qty numeric, p_date date, p_from text default '', p_to text default '', p_facility text default '', p_front text default '', p_allocation uuid default null, p_op text default '', p_activity_qty numeric default null, p_activity_unit text default '', p_contractor uuid default null, p_doc text default '', p_notes text default '', p_sign smallint default null) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare m mtl_materials; v_id uuid; v_status text;
begin
  -- one voucher at a time per item: two storekeepers cannot give out the same stock
  select * into m from mtl_materials where id = p_material for no key update;
  if m.id is null then raise exception 'not_found'; end if;
  if not mtl_allows(m.master_project_id, 'post_txn') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'qty_must_be_positive'; end if;
  if p_kind = 'adjust' and p_sign is null then raise exception 'adjust_sign_required'; end if;
  if p_kind in ('issue','scrap','transfer') or (p_kind = 'adjust' and p_sign = -1) then
    if p_qty > mtl_onhand(p_material) then raise exception 'insufficient_stock'; end if;
    if btrim(coalesce(p_from, '')) <> '' and p_qty > mtl_onhand_at(p_material, p_from) then raise exception 'insufficient_in_store'; end if;
    if p_kind = 'issue' and p_qty > mtl_onhand(p_material) - mtl_reserved_for_others(p_material, p_facility, p_front) then raise exception 'reserved_for_other'; end if;
  end if;
  v_status := case when p_kind in ('scrap','adjust') then 'pending' else 'posted' end;
  insert into mtl_txns (master_project_id, material_id, kind, qty, adjust_sign, txn_date, from_loc, to_loc, facility, front, allocation_id, work_op, activity_qty, activity_unit, contractor_org_id, doc_ref, notes, status)
  values (m.master_project_id, p_material, p_kind, p_qty, p_sign, coalesce(p_date, current_date), coalesce(p_from, ''), coalesce(p_to, ''), coalesce(p_facility, ''), coalesce(p_front, ''), p_allocation, coalesce(p_op, ''), p_activity_qty, coalesce(p_activity_unit, ''), p_contractor, coalesce(p_doc, ''), coalesce(p_notes, ''), v_status)
  returning id into v_id;
  return v_id;
end $f$;

-- ───────────── 4. voucher signers (the same lists as VOUCHER_SIGNER_ROLES in the app)
create or replace function mtl_req_signer_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_proj uuid; v_other uuid;
begin
  if new.role = 'requester' or new.user_id is null then return new; end if;
  select master_project_id into v_proj from mtl_requisitions where id = new.requisition_id;
  if not exists (select 1 from mtl_project_roles r where r.project_id = v_proj and r.user_id = new.user_id and r.active
    and r.role = any (case new.role when 'site_supervisor' then array['contractor','controller','manager'] when 'supervision_supervisor' then array['consultant','inspector','employer','manager'] else array['storekeeper','controller','manager'] end)) then
    raise exception 'signer_role_missing';
  end if;
  if new.role in ('site_supervisor','supervision_supervisor') then
    select user_id into v_other from mtl_requisition_signers where requisition_id = new.requisition_id and role in ('site_supervisor','supervision_supervisor') and role <> new.role;
    if v_other = new.user_id then raise exception 'signers_must_differ'; end if;
  end if;
  return new;
end $f$;
drop trigger if exists trg_mtl_req_signer_guard on mtl_requisition_signers;
create trigger trg_mtl_req_signer_guard before insert or update of user_id on mtl_requisition_signers for each row execute function mtl_req_signer_guard();

-- the storekeeper pressing twice (or two windows) must not post the voucher twice: the second one finds it already issued
create or replace function mtl_req_status_guard() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if old.status <> 'awaiting_signatures' and new.status is distinct from old.status or (old.status = 'issued' and new.issued_at is distinct from old.issued_at) then raise exception 'not_pending'; end if;
  return new;
end $f$;
drop trigger if exists trg_mtl_req_status_guard on mtl_requisitions;
create trigger trg_mtl_req_status_guard before update on mtl_requisitions for each row execute function mtl_req_status_guard();

-- ───────────── 5. entry inspection
create or replace function mtl_line_inspect_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_proj uuid;
begin
  if auth.uid() is null then return new; end if;
  select master_project_id into v_proj from mtl_warehouse_receipts where id = new.receipt_id;
  if tg_op = 'INSERT' then
    if new.inspection_status <> 'pending' and not mtl_allows(v_proj, 'inspect') then raise exception 'not_allowed' using errcode = '42501'; end if;
    return new;
  end if;
  if (new.inspection_status, new.inspect_note, new.inspect_report) is distinct from (old.inspection_status, old.inspect_note, old.inspect_report)
    or (old.inspection_status <> 'pending' and (new.quantity_received, new.material_id, new.condition, new.receipt_id) is distinct from (old.quantity_received, old.material_id, old.condition, old.receipt_id)) then
    if not mtl_allows(v_proj, 'inspect') then raise exception 'not_allowed' using errcode = '42501'; end if;
  end if;
  if new.inspection_status is distinct from old.inspection_status and new.inspection_status in ('quarantine','rejected') and btrim(new.inspect_note) = '' then raise exception 'reason_required'; end if;
  return new;
end $f$;
drop trigger if exists trg_mtl_line_inspect_guard on mtl_warehouse_lines;
create trigger trg_mtl_line_inspect_guard before insert or update on mtl_warehouse_lines for each row execute function mtl_line_inspect_guard();

-- one function for every inspection result. p_accepted below the line's quantity = only that part is sound: the rest becomes a rejected line of its own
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
drop function if exists mtl_inspect_part(uuid, numeric);

revoke all on function mtl_onhand_at(uuid, text), mtl_reserved_for_others(uuid, text, text), mtl_req_signer_guard(), mtl_req_status_guard(), mtl_line_inspect_guard() from public, anon, authenticated;
revoke all on function mtl_inspect(uuid, text, numeric, text, text) from public, anon;
grant execute on function mtl_inspect(uuid, text, numeric, text, text) to authenticated;
