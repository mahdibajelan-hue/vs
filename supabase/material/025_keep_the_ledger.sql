-- 025 — what the store has recorded is not lost with a deletion, and an MRS is signed by four different people.
--  1. An item with a record (ledger, order, shipment, receipt, reservation, voucher, package) is not deleted: its rows
--     went with it by cascade. An order that goods have already moved on is likewise kept. Sample rows (is_demo) still
--     go with «پاک‌سازی دادهٔ آزمایشی», and a real row cannot be turned into a sample one to get round it.
--  2. mtl_mrs_sign: one person gives one signature on a receipt, even when they hold two of the four positions.
-- Rollback: rollback/025_rollback.sql

create or replace function mtl_keep_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' then
    if new.is_demo and not old.is_demo then new.is_demo := false; end if;
    return new;
  end if;
  -- together with its project (that has a guard of its own), or a sample row
  if pg_trigger_depth() > 1 or old.is_demo then return old; end if;
  if tg_table_name = 'mtl_materials' then
    if exists (select 1 from mtl_txns where material_id = old.id) or exists (select 1 from mtl_warehouse_lines where material_id = old.id)
      or exists (select 1 from mtl_po_lines where material_id = old.id) or exists (select 1 from mtl_shipment_lines where material_id = old.id)
      or exists (select 1 from mtl_release_lines where material_id = old.id) or exists (select 1 from mtl_allocations where material_id = old.id)
      or exists (select 1 from mtl_requisition_lines where material_id = old.id) or exists (select 1 from mtl_package_items where material_id = old.id)
      or exists (select 1 from mtl_procurement_lines where material_id = old.id) then raise exception 'item_has_records'; end if;
  elsif tg_table_name = 'mtl_purchase_orders' then
    if exists (select 1 from mtl_release_notes where po_id = old.id)
      or exists (select 1 from mtl_shipment_lines s where to_jsonb(s) ->> 'po_id' = old.id::text and s.material_id in (select material_id from mtl_po_lines where po_id = old.id))
      or exists (select 1 from mtl_warehouse_receipts r where r.master_project_id = old.master_project_id and to_jsonb(r) ->> 'po_id' = old.id::text) then raise exception 'order_has_records'; end if;
  end if;
  return old;
end $f$;
create or replace trigger trg_mtl_keep before delete or update of is_demo on mtl_materials for each row execute function mtl_keep_guard();
create or replace trigger trg_mtl_keep before delete or update of is_demo on mtl_purchase_orders for each row execute function mtl_keep_guard();
revoke all on function mtl_keep_guard() from public, anon, authenticated;

create or replace function mtl_mrs_sign(p_receipt uuid, p_role text) returns text language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_warehouse_receipts; v_order text[] := array['storekeeper','site_head','supervisor','supervision_head'];
begin
  perform mtl_sign_code();
  select * into r from mtl_warehouse_receipts where id = p_receipt for update;
  if r.id is null then raise exception 'not_found'; end if;
  if p_role is null or p_role <> all (v_order) then raise exception 'invalid_kind'; end if;
  -- the position itself is needed: being an administrator does not make someone the supervisor
  if not exists (select 1 from mtl_mrs_signers(r.master_project_id) x where x.user_id = auth.uid() and x.role = p_role) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if exists (select 1 from mtl_mrs_signatures where receipt_id = p_receipt and role = p_role) then raise exception 'mrs_already_signed'; end if;
  if exists (select 1 from mtl_mrs_signatures where receipt_id = p_receipt and user_id = auth.uid()) then raise exception 'mrs_same_person'; end if;
  if exists (select 1 from mtl_warehouse_lines where receipt_id = p_receipt and condition = 'ok' and inspection_status in ('pending','quarantine')) then raise exception 'mrs_not_inspected'; end if;
  if not exists (select 1 from mtl_warehouse_lines where receipt_id = p_receipt and condition = 'ok' and inspection_status = 'accepted' and quantity_received > 0) then raise exception 'mrs_nothing_sound'; end if;
  if exists (select 1 from unnest(v_order[1:array_position(v_order, p_role) - 1]) x where not exists (select 1 from mtl_mrs_signatures s where s.receipt_id = p_receipt and s.role = x)) then raise exception 'previous_signature_missing'; end if;
  insert into mtl_mrs_signatures (receipt_id, role, user_id, user_name, signature_image)
  values (p_receipt, p_role, auth.uid(), coalesce((select full_name from profiles where id = auth.uid()), ''), (select image from user_signatures where user_id = auth.uid()));
  if (select count(*) from mtl_mrs_signatures where receipt_id = p_receipt) < 4 then return 'signed'; end if;
  perform set_config('mtl.mrs', '1', true);
  update mtl_warehouse_receipts set mrs_date = (now() at time zone 'Asia/Tehran')::date where id = p_receipt;
  perform set_config('mtl.mrs', '', true);
  return 'completed';
end $f$;
