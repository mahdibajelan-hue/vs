-- The file of a purchase order (material/023) on an EMPTY local database: small stand-ins, the migration twice, the checks, the rollback. Never on the real database.
--   createdb track_test && psql -d track_test -v ON_ERROR_STOP=1 -f supabase/tests/order_track_flow.sql
create schema auth;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table mtl_purchase_orders (id uuid primary key default gen_random_uuid(), po_number text, po_date date default current_date, status text default 'issued', package_id uuid, created_by uuid default auth.uid());
create table mtl_po_lines (id uuid primary key default gen_random_uuid(), po_id uuid references mtl_purchase_orders (id) on delete cascade, material_id uuid, quantity_ordered numeric);
create table mtl_manufacturing (id uuid primary key default gen_random_uuid(), po_line_id uuid references mtl_po_lines (id) on delete cascade, status text default 'not_started', actual_ready_date date, fat_date date, created_by uuid default auth.uid(), updated_by uuid, updated_at timestamptz default now());
create table mtl_inspections (id uuid primary key default gen_random_uuid(), po_id uuid, req_no text, point text default 'witness', status text default 'requested', decision text, decided_at timestamptz, report_no text default '', analysis_file text, report_files jsonb default '[]', items jsonb default '[]', requested_by uuid default auth.uid());
create table mtl_release_notes (id uuid primary key default gen_random_uuid(), release_number text, release_date date default current_date, po_id uuid references mtl_purchase_orders (id) on delete set null, created_by uuid default auth.uid());
create table mtl_release_lines (id uuid primary key default gen_random_uuid(), release_id uuid references mtl_release_notes (id) on delete cascade, material_id uuid, quantity_released numeric);
create table mtl_shipments (id uuid primary key default gen_random_uuid(), shipment_number text, shipment_date date default current_date, status text default 'planned', created_by uuid default auth.uid());
create table mtl_shipment_lines (id uuid primary key default gen_random_uuid(), shipment_id uuid references mtl_shipments (id) on delete cascade, material_id uuid, quantity_shipped numeric, employer_item_id uuid);
create table mtl_warehouse_receipts (id uuid primary key default gen_random_uuid(), receipt_number text, receipt_date date default current_date, po_id uuid, shipment_id uuid, created_by uuid default auth.uid());
create table mtl_warehouse_lines (id uuid primary key default gen_random_uuid(), receipt_id uuid references mtl_warehouse_receipts (id) on delete cascade, material_id uuid, quantity_received numeric, condition text default 'ok', inspection_status text default 'pending', inspected_at timestamptz, inspect_report text default '', employer_item_id uuid);
create table mtl_package_items (id uuid primary key default gen_random_uuid(), package_id uuid, material_id uuid, qty numeric, created_at timestamptz default clock_timestamp());
create table mtl_stage_defs (key text primary key, review_level text default 'consultant', needs_evidence boolean default true);
insert into mtl_stage_defs (key) values ('rfq'), ('po_issue'), ('manufacturing'), ('inspection'), ('release'), ('shipping'), ('site_receipt'), ('entry_inspection');
create table mtl_item_stages (id uuid primary key default gen_random_uuid(), item_id uuid references mtl_package_items (id) on delete cascade, stage_key text, applicable boolean default true, weight numeric default 10, status text default 'pending', actual_date date, done_qty numeric,
  approved_qty numeric not null default 0, evidence_url text default '', evidence_note text default '', submitted_by uuid, submitted_at timestamptz, reviewed_by uuid, reviewed_at timestamptz, reject_reason text default '');
create function init_stages() returns trigger language plpgsql as $$ begin insert into mtl_item_stages (item_id, stage_key) select new.id, key from mtl_stage_defs; return new; end $$;
create trigger trg_mtl_init_stages after insert on mtl_package_items for each row execute function init_stages();
create function stage_guard() returns trigger language plpgsql as $$ begin if coalesce(current_setting('mtl.rpc', true), '') <> '1' and new.status is distinct from old.status then raise exception 'use_rpc'; end if; return new; end $$;
create trigger trg_mtl_stage_guard before update on mtl_item_stages for each row execute function stage_guard();
-- what mtl_stage_decide does, with its check of the backing records
create function decide(p_stage uuid, p_ok boolean) returns void language plpgsql as $$ declare s mtl_item_stages; begin
  select * into s from mtl_item_stages where id = p_stage;
  if s.status <> 'submitted' then raise exception 'not_awaiting_decision'; end if;
  if s.submitted_by = auth.uid() then raise exception 'separation_of_duties'; end if;
  if p_ok and s.done_qty > mtl_stage_limit(p_stage) + 0.000001 then raise exception 'stage_not_backed'; end if;
  perform set_config('mtl.rpc', '1', true);
  update mtl_item_stages set status = case when p_ok then 'approved' else 'rejected' end, approved_qty = case when p_ok then done_qty else approved_qty end, reject_reason = case when p_ok then '' else 'x' end where id = p_stage;
  perform set_config('mtl.rpc', '', true);
end $$;
-- an order recorded before the file existed
insert into mtl_package_items (id, package_id, material_id, qty) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', 5);
insert into mtl_purchase_orders (id, po_number, package_id) values ('00000000-0000-0000-0000-0000000000d1', 'OLD', '00000000-0000-0000-0000-0000000000b1');
insert into mtl_po_lines (po_id, material_id, quantity_ordered) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 5);
\ir ../material/023_order_track.sql
\ir ../material/023_order_track.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function st(i uuid, k text) returns mtl_item_stages language sql as $$ select * from mtl_item_stages where item_id = i and stage_key = k $$;
do $t$
declare con uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); store uuid := gen_random_uuid(); m uuid := gen_random_uuid(); p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
  i1 uuid; i2 uuid; o1 uuid; o2 uuid; o3 uuid; ln uuid; mf uuid; insp uuid; r uuid; sh uuid; w uuid; wl uuid; s mtl_item_stages;
begin
  assert (st('00000000-0000-0000-0000-0000000000a1', 'po_issue')).status = 'submitted', 'what was recorded before is submitted once';
  perform set_config('t.uid', con::text, true);
  insert into mtl_package_items (package_id, material_id, qty) values (p1, m, 100) returning id into i1;
  insert into mtl_package_items (package_id, material_id, qty) values (p2, m, 40) returning id into i2;

  -- the order itself, and only for its own package; a draft is not an order
  insert into mtl_purchase_orders (po_number, package_id, status) values ('PO-1', p1, 'draft') returning id into o1;
  insert into mtl_po_lines (po_id, material_id, quantity_ordered) values (o1, m, 100) returning id into ln;
  assert (st(i1, 'po_issue')).status = 'pending', 'a draft submits nothing';
  update mtl_purchase_orders set status = 'issued' where id = o1;
  s := st(i1, 'po_issue'); assert s.status = 'submitted' and s.done_qty = 100 and s.submitted_by = con and s.evidence_note like '%PO-1%', 'the order submits its stage';
  assert (st(i2, 'po_issue')).status = 'pending', 'not the same goods of another package';
  assert (st(i1, 'rfq')).status = 'pending', 'other stages stay in the hands of people';

  -- made in parts: a stage under decision waits, the rest follows the approval, submitted by the one who recorded it
  insert into mtl_manufacturing (po_line_id, status, ready_qty) values (ln, 'in_progress', 30) returning id into mf;
  assert (st(i1, 'manufacturing')).done_qty = 30, 'part of the line';
  update mtl_manufacturing set ready_qty = 80, doc = 'p/fat.pdf' where id = mf;
  assert (st(i1, 'manufacturing')).done_qty = 30, 'what is being decided does not change under the hand';
  perform fails(format('select decide(%L, true)', (st(i1, 'manufacturing')).id), 'separation_of_duties');
  perform set_config('t.uid', boss::text, true);
  perform decide((st(i1, 'manufacturing')).id, true);
  s := st(i1, 'manufacturing'); assert s.status = 'submitted' and s.approved_qty = 30 and s.done_qty = 80 and s.submitted_by = con and s.evidence_url = 'p/fat.pdf', 'the rest is submitted after the approval';
  -- fewer goods than were submitted
  perform set_config('t.uid', con::text, true);
  update mtl_manufacturing set ready_qty = 30 where id = mf;
  s := st(i1, 'manufacturing'); assert s.status = 'approved' and s.done_qty = 30, 'taken back to what was approved';
  -- a rejected stage goes again when its record is corrected, not when something else is recorded
  update mtl_manufacturing set ready_qty = 80 where id = mf;
  perform set_config('t.uid', boss::text, true); perform decide((st(i1, 'manufacturing')).id, false);
  perform set_config('t.uid', con::text, true);
  assert (st(i1, 'manufacturing')).status = 'rejected', 'rejected';
  update mtl_manufacturing set status = 'fat_passed' where id = mf;
  assert (st(i1, 'manufacturing')).status = 'submitted', 'corrected';

  -- third-party inspection: what the employer let go, two kinds of visit to the same goods counted once
  insert into mtl_inspections (po_id, req_no, items) values (o1, 'TPI-1', jsonb_build_array(jsonb_build_object('material_id', m, 'qty', 50))) returning id into insp;
  insert into mtl_inspections (po_id, req_no, items, point, status, decision) values (o1, 'TPI-0', jsonb_build_array(jsonb_build_object('material_id', m, 'qty', 50)), 'review', 'closed', 'release');
  assert (st(i1, 'inspection')).status = 'pending', 'a request is no result';
  perform set_config('t.uid', boss::text, true);
  update mtl_inspections set status = 'closed', decision = 'release', decided_at = now(), analysis_file = 'p/a.pdf' where id = insp;
  s := st(i1, 'inspection'); assert s.done_qty = 50 and s.submitted_by = con and s.evidence_url = 'p/a.pdf', 'inspected goods';

  -- release: only what was inspected, more needs a reason
  perform set_config('t.uid', con::text, true);
  insert into mtl_release_notes (release_number, po_id) values ('REL-1', o1) returning id into r;
  perform fails(format('insert into mtl_release_lines (release_id, material_id, quantity_released) values (%L, %L, 60)', r, m), 'skip_reason_required');
  insert into mtl_release_lines (release_id, material_id, quantity_released) values (r, m, 50);
  assert (st(i1, 'release')).done_qty = 50, 'released';
  insert into mtl_release_notes (release_number, po_id, skip_reason) values ('REL-2', o1, 'urgent') returning id into r;
  insert into mtl_release_lines (release_id, material_id, quantity_released) values (r, m, 10);

  -- shipment: counts when it leaves
  insert into mtl_shipments (shipment_number) values ('SH-1') returning id into sh;
  perform fails(format('insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, po_id) values (%L, %L, 61, %L)', sh, m, o1), 'skip_reason_required');
  insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, po_id) values (sh, m, 60, o1);
  assert (st(i1, 'shipping')).status = 'pending', 'planned only';
  update mtl_shipments set status = 'in_transit' where id = sh;
  assert (st(i1, 'shipping')).done_qty = 60, 'on its way';

  -- receipt of that shipment finds the order by itself; goods of the employer are not the contractor's
  perform set_config('t.uid', store::text, true);
  insert into mtl_warehouse_receipts (receipt_number, shipment_id) values ('R-1', sh) returning id into w;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received) values (w, m, 60) returning id into wl;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, employer_item_id) values (w, m, 7, gen_random_uuid());
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, condition) values (w, m, 2, 'shortage');
  assert (st(i1, 'site_receipt')).done_qty = 60 and (st(i1, 'entry_inspection')).status = 'pending' and (st(i2, 'site_receipt')).status = 'pending', 'received';
  perform set_config('t.uid', boss::text, true);
  update mtl_warehouse_lines set quantity_received = 55, inspection_status = 'accepted', inspected_at = now() where id = wl;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, inspection_status) values (w, m, 5, 'rejected');
  s := st(i1, 'entry_inspection'); assert s.done_qty = 55 and s.submitted_by = store, 'accepted part';
  assert (st(i1, 'site_receipt')).done_qty in (55, 60), 'received stays';

  -- straight from an order to the store, ahead of its shipment
  perform set_config('t.uid', store::text, true);
  insert into mtl_warehouse_receipts (receipt_number, po_id) values ('R-2', o1) returning id into w;
  perform fails(format('insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received) values (%L, %L, 10)', w, m), 'skip_reason_required');
  -- a step that does not apply is looked past; the nearest one that applies is what counts
  update mtl_item_stages set applicable = false where item_id = i2 and stage_key in ('manufacturing','inspection','release','shipping');
  insert into mtl_purchase_orders (po_number, package_id) values ('PO-2', p2) returning id into o2;
  insert into mtl_po_lines (po_id, material_id, quantity_ordered) values (o2, m, 40);
  insert into mtl_warehouse_receipts (receipt_number, po_id) values ('R-3', o2) returning id into w;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received) values (w, m, 40);
  assert (st(i2, 'site_receipt')).done_qty = 40, 'goods off the shelf need no reason';

  -- an order of no package belongs to the first item; a cancelled order takes its goods back
  insert into mtl_purchase_orders (po_number) values ('PO-3') returning id into o3;
  insert into mtl_po_lines (po_id, material_id, quantity_ordered) values (o3, m, 5);
  assert mtl_stage_limit((st(i1, 'po_issue')).id) = 105, 'both orders';
  update mtl_purchase_orders set status = 'cancelled' where id = o2;
  assert (st(i2, 'po_issue')).status = 'pending', 'nothing is ordered any more';
  delete from mtl_purchase_orders where id = o1;
  assert (st(i1, 'po_issue')).status = 'submitted' and (st(i1, 'po_issue')).done_qty = 5 and (st(i1, 'manufacturing')).status = 'approved', 'a removed order';
  assert coalesce(current_setting('mtl.rpc', true), '') = '', 'the lock on the stages is closed again';
end $t$;
\ir ../material/rollback/023_order_track.sql
\echo order track: ok
