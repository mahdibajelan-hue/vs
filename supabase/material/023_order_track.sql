-- Material control: the file of a purchase order. What is recorded for an order — making and FAT, third-party inspection, release, shipment,
-- receipt, entry inspection — is written once, and the weighted stage of the package item is submitted for approval from it.
-- Undo: rollback/023_order_track.sql.
--  1. a shipment line names its order; making, release and shipment keep their paper, and how much of a line is made
--  2. mtl_track_records: the one list of what was done for an item, by order and step
--  3. mtl_track_feed: the stage takes the recorded quantity (submitted, never approved); a submitted stage waits as it is, the rest follows its approval
--  4. going ahead of a step (shipping without release, ...) is allowed, but only with a written reason

-- ───────────── 1. columns
alter table mtl_shipment_lines add column if not exists po_id uuid references mtl_purchase_orders (id) on delete set null;
create index if not exists mtl_shipment_lines_po on mtl_shipment_lines (po_id) where po_id is not null;
create index if not exists mtl_release_lines_release on mtl_release_lines (release_id);
alter table mtl_manufacturing add column if not exists ready_qty numeric check (ready_qty >= 0), add column if not exists doc text not null default '';
alter table mtl_release_notes add column if not exists doc text not null default '', add column if not exists skip_reason text not null default '';
alter table mtl_shipments add column if not exists doc text not null default '', add column if not exists skip_reason text not null default '';
alter table mtl_warehouse_receipts add column if not exists skip_reason text not null default '';

-- ───────────── 2. what was done, by order and step (the same rules as lib/control/orderTrack.ts)
-- grp: visits of one kind add up, two kinds of visit to the same goods do not. Goods of the employer belong to no order of the contractor.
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

create or replace function mtl_track_done(p_po uuid, p_material uuid, p_step text) returns numeric language sql stable security definer set search_path to 'public' as $f$
  select coalesce(max(q), 0) from (select sum(qty) as q from mtl_track_records(p_material) where po = p_po and step = p_step group by grp) x
$f$;

-- the package item an order buys the goods for; a record that names no order (or an order of no package) belongs to the first item of these goods
create or replace function mtl_track_item(p_po uuid, p_material uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select i.id from mtl_package_items i where i.material_id = p_material order by (i.package_id = (select package_id from mtl_purchase_orders where id = p_po)) desc nulls last, i.created_at, i.id limit 1
$f$;

create or replace function mtl_stage_limit(p_stage uuid) returns numeric language plpgsql stable security definer set search_path to 'public' as $f$
declare s mtl_item_stages; v_mat uuid;
begin
  select * into s from mtl_item_stages where id = p_stage;
  if s.stage_key not in ('po_issue','manufacturing','inspection','release','shipping','site_receipt','entry_inspection') then return null; end if;
  select material_id into v_mat from mtl_package_items where id = s.item_id;
  return (select coalesce(sum(q), 0) from (select max(q) as q from (select r.po, r.grp, sum(r.qty) as q from mtl_track_records(v_mat) r where r.step = s.stage_key group by r.po, r.grp) a
    where mtl_track_item(a.po, v_mat) = s.item_id group by a.po) b);
end $f$;

-- ───────────── 3. the stage follows the records
create or replace function mtl_track_feed(p_material uuid, p_steps text[], p_new_only boolean default false) returns void language plpgsql security definer set search_path to 'public' as $f$
declare s record; d record; v_real numeric; v_rpc text := coalesce(current_setting('mtl.rpc', true), '');
begin
  perform set_config('mtl.rpc', '1', true);
  for s in select x.*, i.qty as item_qty from mtl_item_stages x join mtl_package_items i on i.id = x.item_id
    where i.material_id = p_material and x.stage_key = any (p_steps) and x.applicable and x.weight > 0 and (not p_new_only or x.status = 'pending') order by x.id for update of x loop
    v_real := least(coalesce(mtl_stage_limit(s.id), 0), s.item_qty);
    if s.status in ('submitted','reviewed') then
      -- a decision is about the quantity the person sees: more goods wait for their own turn, fewer are taken back at once
      if v_real < coalesce(s.done_qty, s.item_qty) - 0.000001 then
        update mtl_item_stages set done_qty = greatest(v_real, approved_qty), reviewed_by = null, reviewed_at = null,
          status = case when v_real > s.approved_qty + 0.000001 then 'submitted' when s.approved_qty > 0 then 'approved' else 'pending' end where id = s.id;
      end if;
      continue;
    end if;
    continue when v_real <= s.approved_qty + 0.000001;
    select string_agg(l, '، ' order by n) as note, (array_agg(on_date order by n))[1] as on_date, coalesce((array_agg(doc order by n) filter (where doc <> ''))[1], '') as doc, (array_agg(by_user order by n) filter (where by_user is not null))[1] as by_user into d
      from (select label as l, on_date, r.doc, by_user, row_number() over (order by on_date desc nulls last, label desc) as n from mtl_track_records(p_material) r
        where r.step = s.stage_key and r.qty > 0 and mtl_track_item(r.po, p_material) = s.item_id) x where n <= 4;
    update mtl_item_stages set status = 'submitted', actual_date = coalesce(d.on_date, current_date), done_qty = v_real, evidence_url = coalesce(nullif(d.doc, ''), evidence_url), evidence_note = coalesce(d.note, ''),
      submitted_by = coalesce(d.by_user, auth.uid()), submitted_at = now(), reviewed_by = null, reviewed_at = null, reject_reason = '' where id = s.id;
  end loop;
  perform set_config('mtl.rpc', v_rpc, true);
end $f$;

create or replace function mtl_track_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end; n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  j jsonb := coalesce(n, o); v_steps text[] := '{po_issue,manufacturing,inspection,release,shipping,site_receipt,entry_inspection}'; v_mats uuid[]; m uuid;
begin
  case tg_table_name
    when 'mtl_purchase_orders' then select array_agg(material_id) into v_mats from mtl_po_lines where po_id = (j->>'id')::uuid;
    when 'mtl_manufacturing' then v_steps := '{manufacturing}'; select array_agg(material_id) into v_mats from mtl_po_lines where id = (j->>'po_line_id')::uuid;
    when 'mtl_inspections' then v_steps := '{inspection}'; select array_agg((g->>'material_id')::uuid) into v_mats from jsonb_array_elements(coalesce(o->'items', '[]') || coalesce(n->'items', '[]')) g;
    when 'mtl_release_notes' then v_steps := '{release}'; select array_agg(material_id) into v_mats from mtl_release_lines where release_id = (j->>'id')::uuid;
    when 'mtl_shipments' then v_steps := '{shipping}'; select array_agg(material_id) into v_mats from mtl_shipment_lines where shipment_id = (j->>'id')::uuid;
    when 'mtl_warehouse_receipts' then v_steps := '{site_receipt,entry_inspection}'; select array_agg(material_id) into v_mats from mtl_warehouse_lines where receipt_id = (j->>'id')::uuid;
    when 'mtl_item_stages' then v_steps := array[j->>'stage_key']; select array_agg(material_id) into v_mats from mtl_package_items where id = (j->>'item_id')::uuid;
    else
      v_steps := case tg_table_name when 'mtl_release_lines' then '{release}' when 'mtl_shipment_lines' then '{shipping,site_receipt,entry_inspection}' when 'mtl_warehouse_lines' then '{site_receipt,entry_inspection}' else v_steps end;
      v_mats := array[(o->>'material_id')::uuid, (n->>'material_id')::uuid];
  end case;
  for m in select distinct x from unnest(v_mats) x where x is not null loop perform mtl_track_feed(m, v_steps); end loop;
  return null;
end $f$;

do $$ declare r record; begin
  for r in select * from (values
    ('mtl_po_lines', 'insert or update or delete', ''), ('mtl_purchase_orders', 'update of status, package_id', ''), ('mtl_manufacturing', 'insert or update or delete', ''),
    ('mtl_inspections', 'update of status, decision or delete', ''), ('mtl_release_lines', 'insert or update or delete', ''), ('mtl_release_notes', 'update of po_id, doc', ''),
    ('mtl_shipment_lines', 'insert or update or delete', ''), ('mtl_shipments', 'update of status, doc', ''),
    ('mtl_warehouse_lines', 'insert or update or delete', ''), ('mtl_warehouse_receipts', 'update of po_id, shipment_id', ''), ('mtl_package_items', 'insert or update of qty', ''),
    -- after an approval the goods recorded meanwhile are submitted; so are the records of a stage that applies again
    ('mtl_item_stages', 'update of status, applicable', 'when (new.applicable and ((new.status = ''approved'' and old.status in (''submitted'',''reviewed'')) or not old.applicable))')
  ) as v(tbl, ev, cond) loop
    execute format('drop trigger if exists trg_mtl_track on %I', r.tbl);
    execute format('create trigger trg_mtl_track after %s on %I for each row %s execute function mtl_track_trg()', r.ev, r.tbl, r.cond);
  end loop;
end $$;

-- ───────────── 4. a step taken before the one ahead of it needs its reason on the paper (release note, shipment, receipt)
create or replace function mtl_track_skip_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare j jsonb := to_jsonb(new); v_step text; v_po uuid; v_ship uuid; v_reason text; v_qty numeric; v_item uuid; v_before text[]; k text; s record;
begin
  if auth.uid() is null or j->>'employer_item_id' is not null then return new; end if;
  if tg_table_name = 'mtl_release_lines' then
    v_step := 'release'; v_before := '{inspection,manufacturing}'; v_qty := new.quantity_released; select po_id, skip_reason into v_po, v_reason from mtl_release_notes where id = new.release_id;
  elsif tg_table_name = 'mtl_shipment_lines' then
    v_step := 'shipping'; v_before := '{release,inspection,manufacturing}'; v_qty := new.quantity_shipped; v_po := new.po_id; select skip_reason into v_reason from mtl_shipments where id = new.shipment_id;
  else
    -- a line that the inspection split off is not a new arrival
    if new.condition = 'shortage' or new.inspection_status <> 'pending' then return new; end if;
    v_step := 'site_receipt'; v_before := '{shipping,release,inspection,manufacturing}'; v_qty := new.quantity_received; select po_id, shipment_id, skip_reason into v_po, v_ship, v_reason from mtl_warehouse_receipts where id = new.receipt_id;
    if v_ship is not null then return new; end if;
  end if;
  if v_po is null or btrim(coalesce(v_reason, '')) <> '' then return new; end if;
  v_item := mtl_track_item(v_po, new.material_id);
  foreach k in array v_before loop
    select applicable, weight into s from mtl_item_stages where item_id = v_item and stage_key = k;
    -- a step that does not apply to these goods is looked past; the nearest one that does is what must be done first
    if found and (not s.applicable or s.weight <= 0) then continue; end if;
    if v_qty > mtl_track_done(v_po, new.material_id, k) - mtl_track_done(v_po, new.material_id, v_step) + 0.000001 then raise exception 'skip_reason_required'; end if;
    exit;
  end loop;
  return new;
end $f$;
do $$ declare t text; begin
  foreach t in array array['mtl_release_lines','mtl_shipment_lines','mtl_warehouse_lines'] loop
    execute format('drop trigger if exists trg_mtl_track_skip on %I', t);
    execute format('create trigger trg_mtl_track_skip before insert on %I for each row execute function mtl_track_skip_guard()', t);
  end loop;
end $$;

revoke all on function mtl_track_records(uuid), mtl_track_done(uuid, uuid, text), mtl_track_item(uuid, uuid), mtl_track_feed(uuid, text[], boolean), mtl_track_trg(), mtl_track_skip_guard() from public, anon, authenticated;

-- what is already recorded: only the stages nobody has touched
do $$ declare m uuid; begin
  for m in select distinct material_id from mtl_package_items loop perform mtl_track_feed(m, '{po_issue,manufacturing,inspection,release,shipping,site_receipt,entry_inspection}', true); end loop;
end $$;
