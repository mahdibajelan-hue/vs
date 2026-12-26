-- Undo of 026. The records of the dossiers stay in their tables (closed to everybody); the controls, the functions and the pages' doors go.
do $$ declare r record; v text; begin
  for r in select tgname, tgrelid::regclass as t from pg_trigger where not tgisinternal and tgname in ('trg_mtl_dossier_gate','trg_mtl_dossier_order','trg_mtl_dossier_note','trg_mtl_visit_guard','trg_mtl_ncr_guard') loop execute format('drop trigger %I on %s', r.tgname, r.t); end loop;
  if to_regprocedure('my_material_notifications()') is not null then
    v := pg_get_functiondef('my_material_notifications()'::regprocedure); execute replace(v, 'return v || mtl_dossier_tasks();', 'return v;'); end if;
  if to_regprocedure('app_module_open(text)') is not null then
    v := pg_get_functiondef('app_module_open(text)'::regprocedure); execute replace(v, 'not mtl_inspector_only() and ', ''); end if;
  if to_regprocedure('rasta_my_accessible_modules()') is not null then
    v := pg_get_functiondef('rasta_my_accessible_modules()'::regprocedure); execute replace(v, ' and not mtl_inspector_only()', ''); end if;
  for r in select tablename as t from pg_policies where policyname = 'mtl_inspector_gate' and schemaname = 'public' loop execute format('drop policy mtl_inspector_gate on %I', r.t); end loop;
  if to_regclass('storage.objects') is not null then
    drop policy if exists mtl_insp_read on storage.objects; drop policy if exists mtl_insp_eng_read on storage.objects; drop policy if exists mtl_insp_insert on storage.objects; drop policy if exists mtl_itp_source_read on storage.objects; end if;
end $$;
-- the list of what was done, as 023 left it. The release notes made from dossiers stay in the register
create or replace function mtl_track_records(p_material uuid) returns table (po uuid, step text, qty numeric, grp text, on_date date, label text, doc text, by_user uuid) language sql stable security definer set search_path to 'public' as $f$
  with po as (select l.id as line_id, l.quantity_ordered as ordered, o.* from mtl_po_lines l join mtl_purchase_orders o on o.id = l.po_id where l.material_id = p_material and o.status in ('issued','active','completed')),
  wh as (select w.*, r.receipt_number, r.receipt_date, r.created_by as made_by, coalesce(r.po_id, (select s.po_id from mtl_shipment_lines s where s.shipment_id = r.shipment_id and s.material_id = w.material_id and s.po_id is not null order by s.id limit 1)) as order_id
    from mtl_warehouse_lines w join mtl_warehouse_receipts r on r.id = w.receipt_id where w.material_id = p_material and w.condition <> 'shortage' and w.employer_item_id is null)
  select po.id, 'po_issue', po.ordered, '', po.po_date, 'سفارش ' || po.po_number, '', po.created_by from po
  union all
  select po.id, 'manufacturing', least(po.ordered, case when f.status in ('fat_passed','ready_for_shipment') then coalesce(f.ready_qty, po.ordered) when f.status = 'fat_failed' then 0 else coalesce(f.ready_qty, 0) end), '',
    coalesce(f.actual_ready_date, f.fat_date, f.updated_at::date), 'ساخت و FAT سفارش ' || po.po_number, f.doc, coalesce(f.updated_by, f.created_by) from po join mtl_manufacturing f on f.po_line_id = po.line_id
  union all
  select i.po_id, 'inspection', (g->>'qty')::numeric, i.point, i.decided_at::date, 'بازرسی ' || i.req_no || ' · گزارش ' || i.report_no, coalesce(i.analysis_file, i.report_files->0->>'path', ''), i.requested_by
    from mtl_inspections i cross join lateral jsonb_array_elements(i.items) g where g->>'material_id' = p_material::text and i.status = 'closed' and i.decision in ('release','conditional')
  union all
  select r.po_id, 'release', l.quantity_released, '', r.release_date, 'گواهی ترخیص ' || r.release_number, r.doc, r.created_by from mtl_release_lines l join mtl_release_notes r on r.id = l.release_id where l.material_id = p_material
  union all
  select l.po_id, 'shipping', l.quantity_shipped, '', s.shipment_date, 'محموله ' || s.shipment_number, s.doc, s.created_by from mtl_shipment_lines l join mtl_shipments s on s.id = l.shipment_id
    where l.material_id = p_material and l.employer_item_id is null and s.status <> 'planned'
  union all
  select wh.order_id, 'site_receipt', wh.quantity_received, '', wh.receipt_date, 'رسید ' || wh.receipt_number, '', wh.made_by from wh
  union all
  select wh.order_id, 'entry_inspection', wh.quantity_received, '', coalesce(wh.inspected_at::date, wh.receipt_date), 'بازرسی ورودی رسید ' || wh.receipt_number, wh.inspect_report, wh.made_by from wh where wh.condition = 'ok' and wh.inspection_status = 'accepted'
$f$;
revoke all on function mtl_track_records(uuid) from public, anon, authenticated;
do $$ declare r record; begin
  for r in select p.oid::regprocedure as f from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname ~ '^mtl_(dossier_|itp_|book_|waiver_|remark_|release_(gaps|issue|decide)|insp_|inspector|visit_|template_editor|goods_ncr|ncr_|point_blockers|side$|need_side|files_ok|who$)') loop
    execute format('drop function %s cascade', r.f); end loop;
end $$;
