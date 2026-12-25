-- Undo of material/023_order_track.sql. Stages that were submitted from the records stay as they are; the order of a shipment line and the reasons are lost.
do $$ declare t text; begin
  foreach t in array array['mtl_po_lines','mtl_purchase_orders','mtl_manufacturing','mtl_inspections','mtl_release_lines','mtl_release_notes','mtl_shipment_lines','mtl_shipments','mtl_warehouse_lines','mtl_warehouse_receipts','mtl_package_items','mtl_item_stages'] loop
    execute format('drop trigger if exists trg_mtl_track on %I', t);
    execute format('drop trigger if exists trg_mtl_track_skip on %I', t);
  end loop;
end $$;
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
drop function if exists mtl_track_trg(), mtl_track_skip_guard(), mtl_track_feed(uuid, text[], boolean), mtl_track_done(uuid, uuid, text), mtl_track_records(uuid), mtl_track_item(uuid, uuid);
alter table mtl_shipment_lines drop column if exists po_id;
alter table mtl_manufacturing drop column if exists ready_qty, drop column if exists doc;
alter table mtl_release_notes drop column if exists doc, drop column if exists skip_reason;
alter table mtl_shipments drop column if exists doc, drop column if exists skip_reason;
alter table mtl_warehouse_receipts drop column if exists skip_reason;
