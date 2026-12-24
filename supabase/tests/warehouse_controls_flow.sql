-- The warehouse controls (material/016) on an EMPTY local database: small stand-ins for the tables it reads, the migration twice, the checks.
--   createdb wh_test && psql -d wh_test -v ON_ERROR_STOP=1 -f supabase/tests/warehouse_controls_flow.sql      (never on the real database)
create schema auth;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table mtl_project_roles (project_id uuid, user_id uuid, role text, active boolean default true);
create function mtl_allows(p uuid, a text) returns boolean language sql stable as $$ select exists (select 1 from mtl_project_roles r where r.project_id = p and r.user_id = auth.uid() and r.active and (r.role = 'manager' or (r.role = 'inspector' and a = 'inspect') or (r.role = 'storekeeper' and a = 'post_txn') or (r.role = 'employer' and a = 'decide_discrepancy') or (r.role = 'controller' and a in ('sync','post_txn')))) $$;
create table mtl_materials (id uuid primary key default gen_random_uuid(), master_project_id uuid);
create table mtl_purchase_orders (id uuid primary key default gen_random_uuid(), status text);
create table mtl_po_lines (po_id uuid, material_id uuid, quantity_ordered numeric);
create table mtl_package_items (id uuid primary key default gen_random_uuid(), material_id uuid);
create table mtl_item_stages (id uuid primary key default gen_random_uuid(), item_id uuid, stage_key text);
create table mtl_warehouse_receipts (id uuid primary key default gen_random_uuid(), master_project_id uuid, warehouse_location text not null default '');
create table mtl_warehouse_lines (id uuid primary key default gen_random_uuid(), receipt_id uuid, material_id uuid, quantity_received numeric, condition text default 'ok', inspection_status text default 'pending', inspected_by uuid, inspected_at timestamptz);
create table mtl_allocations (material_id uuid, facility text not null default '', front text not null default '', quantity_allocated numeric, status text default 'allocated');
create table mtl_txns (id uuid primary key default gen_random_uuid(), master_project_id uuid, material_id uuid, kind text, qty numeric, adjust_sign smallint, txn_date date, from_loc text not null default '', to_loc text not null default '', facility text not null default '', front text not null default '', allocation_id uuid, work_op text, activity_qty numeric, activity_unit text, contractor_org_id uuid, doc_ref text, notes text, status text);
create table mtl_requisitions (id uuid primary key default gen_random_uuid(), master_project_id uuid, status text default 'awaiting_signatures', issued_at timestamptz);
create table mtl_requisition_signers (id uuid primary key default gen_random_uuid(), requisition_id uuid, role text, sort int, user_id uuid);
create table mtl_discrepancies (id uuid primary key default gen_random_uuid(), master_project_id uuid, material_id uuid, package_id uuid, kind text, source text default 'auto', fingerprint text, diff_qty numeric, probable_cause text, usage_location text, impact text, due_date date, status text default 'open', resolution text default '', responsible uuid, decided_by uuid, decided_at timestamptz, last_seen_at timestamptz, unique (master_project_id, fingerprint));
create function mtl_onhand(p_material uuid) returns numeric language sql stable as $f$
  select coalesce((select sum(quantity_received) from mtl_warehouse_lines where material_id = p_material and condition = 'ok' and inspection_status = 'accepted'), 0)
    - coalesce((select sum(qty) from mtl_txns where material_id = p_material and status = 'posted' and (kind in ('issue','scrap') or (kind = 'adjust' and adjust_sign = -1))), 0)
    + coalesce((select sum(qty) from mtl_txns where material_id = p_material and status = 'posted' and (kind = 'return' or (kind = 'adjust' and adjust_sign = 1))), 0) $f$;
insert into mtl_discrepancies (fingerprint, diff_qty, status) values ('old', 4, 'accepted');
\ir ../material/016_warehouse_controls.sql
\ir ../material/016_warehouse_controls.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function post(m uuid, k text, q numeric, src text, dst text, fac text, fr text) returns uuid language sql as $$ select mtl_post_txn(m, k, q, current_date, src, dst, fac, fr) $$;
do $t$
declare p uuid := gen_random_uuid(); s uuid := gen_random_uuid(); i uuid := gen_random_uuid(); e uuid := gen_random_uuid(); c uuid := gen_random_uuid(); g uuid := gen_random_uuid();
  m uuid; r uuid; r2 uuid; l uuid; l2 uuid; it uuid; st1 uuid; st2 uuid; q uuid; d uuid;
begin
  assert (select decided_diff from mtl_discrepancies where fingerprint = 'old') = 4, 'decisions taken before keep their difference';
  insert into mtl_project_roles values (p, s, 'storekeeper'), (p, i, 'inspector'), (p, e, 'employer'), (p, c, 'controller'), (p, g, 'manager');
  insert into mtl_materials (master_project_id) values (p) returning id into m;
  insert into mtl_warehouse_receipts (master_project_id, warehouse_location) values (p, 'A') returning id into r;
  insert into mtl_warehouse_receipts (master_project_id, warehouse_location) values (p, 'B') returning id into r2;

  -- inspection: the recorder records, the inspector decides
  perform set_config('t.uid', s::text, true);
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, heat_no) values (r, m, 100, 'H1') returning id into l;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received) values (r2, m, 50) returning id into l2;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, condition) values (r, m, 7, 'shortage');
  perform fails(format('insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, inspection_status) values (%L, %L, 1, ''accepted'')', r, m), 'not_allowed');
  perform fails(format('update mtl_warehouse_lines set inspection_status = ''accepted'' where id = %L', l), 'not_allowed');
  perform fails(format('select mtl_inspect(%L, ''accepted'')', l), 'not_allowed');
  update mtl_warehouse_lines set quantity_received = 100 where id = l;
  perform set_config('t.uid', i::text, true);
  perform fails(format('select mtl_inspect(%L, ''rejected'')', l), 'reason_required');
  perform fails(format('select mtl_inspect(%L, ''accepted'', 80)', l), 'reason_required');
  perform fails(format('select mtl_inspect(%L, ''accepted'', 101, ''x'')', l), 'part_qty_invalid');
  perform fails(format('update mtl_warehouse_lines set inspection_status = ''quarantine'' where id = %L', l), 'reason_required');
  perform mtl_inspect(l, 'quarantine', null, 'no certificate');
  perform mtl_inspect(l, 'accepted', 80, 'dented', 'u');
  perform mtl_inspect(l2, 'accepted');
  assert (select array_agg(quantity_received || inspection_status || heat_no || inspect_note order by quantity_received) from mtl_warehouse_lines where receipt_id = r and condition = 'ok') = array['20rejectedH1dented','80acceptedH1dented'];
  perform fails(format('select mtl_inspect(%L, ''rejected'', null, ''x'')', l), 'not_pending');
  perform set_config('t.uid', s::text, true);
  perform fails(format('update mtl_warehouse_lines set quantity_received = 90 where id = %L', l), 'not_allowed');

  -- what backs the site stages
  insert into mtl_package_items (material_id) values (m) returning id into it;
  insert into mtl_item_stages (item_id, stage_key) values (it, 'site_receipt') returning id into st1;
  insert into mtl_item_stages (item_id, stage_key) values (it, 'entry_inspection') returning id into st2;
  assert mtl_stage_limit(st1) = 150 and mtl_stage_limit(st2) = 130, mtl_stage_limit(st1) || '/' || mtl_stage_limit(st2);

  -- stock of a store, and reservations
  assert mtl_onhand_at(m, 'A') = 80 and mtl_onhand_at(m, 'B') = 50;
  perform fails(format('select post(%L, ''issue'', 60, ''B'', '''', ''S1'', ''F1'')', m), 'insufficient_in_store');
  perform post(m, 'transfer', 30, 'A', 'B', '', '');
  assert mtl_onhand_at(m, 'A') = 50 and mtl_onhand_at(m, 'B') = 80 and mtl_onhand(m) = 130;
  perform fails(format('select post(%L, ''transfer'', 60, ''A'', ''B'', '''', '''')', m), 'insufficient_in_store');
  insert into mtl_allocations (material_id, facility, front, quantity_allocated) values (m, 'S1', 'F1', 100), (m, 'S1', 'F9', 0);
  assert mtl_reserved_for_others(m, 'S2', '') = 100 and mtl_reserved_for_others(m, 'S1', 'F1') = 0 and mtl_reserved_for_others(m, 'S1', '') = 100;
  perform fails(format('select post(%L, ''issue'', 31, '''', '''', ''S2'', '''')', m), 'reserved_for_other');
  perform post(m, 'issue', 30, 'B', '', 'S2', '');
  perform post(m, 'issue', 60, '', '', 'S1', 'F1');
  assert mtl_reserved_for_others(m, 'S2', '') = 40 and mtl_onhand(m) = 40;
  perform fails(format('select post(%L, ''issue'', 1, '''', '''', ''S2'', '''')', m), 'reserved_for_other');
  perform fails(format('select post(%L, ''issue'', 41, '''', '''', ''S1'', ''F1'')', m), 'insufficient_stock');
  perform post(m, 'issue', 40, '', '', 'S1', 'F1');
  assert mtl_onhand(m) = 0;

  -- signers
  insert into mtl_requisitions (master_project_id) values (p) returning id into q;
  perform fails(format('insert into mtl_requisition_signers (requisition_id, role, user_id) values (%L, ''storekeeper'', %L)', q, i), 'signer_role_missing');
  perform fails(format('insert into mtl_requisition_signers (requisition_id, role, user_id) values (%L, ''site_supervisor'', %L), (%L, ''supervision_supervisor'', %L)', q, g, q, g), 'signers_must_differ');
  insert into mtl_requisition_signers (requisition_id, role, user_id) values (q, 'requester', i), (q, 'site_supervisor', c), (q, 'supervision_supervisor', i), (q, 'storekeeper', c);
  update mtl_requisitions set status = 'issued', issued_at = now() where id = q;
  perform fails(format('update mtl_requisitions set status = ''issued'', issued_at = clock_timestamp() where id = %L', q), 'not_pending');
  perform fails(format('update mtl_requisitions set status = ''cancelled'' where id = %L', q), 'not_pending');

  -- discrepancies
  perform set_config('t.uid', c::text, true);
  perform mtl_sync_discrepancies(p, '[{"kind":"qty_diff","fingerprint":"a","diff_qty":"10"},{"kind":"spec_mismatch","fingerprint":"s","probable_cause":"X/Y"}]');
  perform set_config('t.uid', e::text, true);
  for d in select id from mtl_discrepancies where master_project_id = p loop perform mtl_decide_discrepancy(d, 'accepted', 'letter 12'); end loop;
  perform set_config('t.uid', c::text, true);
  perform mtl_sync_discrepancies(p, '[{"kind":"qty_diff","fingerprint":"a","diff_qty":"8"},{"kind":"spec_mismatch","fingerprint":"s","probable_cause":"X/Y"}]');
  assert (select bool_and(status = 'accepted') from mtl_discrepancies where master_project_id = p), 'the same or a smaller difference stays decided';
  perform mtl_sync_discrepancies(p, '[{"kind":"qty_diff","fingerprint":"a","diff_qty":"25"},{"kind":"spec_mismatch","fingerprint":"s","probable_cause":"X/Z"}]');
  assert (select bool_and(status = 'open' and resolution = 'letter 12') from mtl_discrepancies where master_project_id = p), 'a larger one opens again and still shows the earlier decision';
  perform set_config('t.uid', e::text, true);
  perform mtl_decide_discrepancy((select id from mtl_discrepancies where fingerprint = 'a'), 'accepted', 'letter 20');
  perform set_config('t.uid', c::text, true);
  perform mtl_sync_discrepancies(p, '[{"kind":"qty_diff","fingerprint":"a","diff_qty":"-3"}]');
  assert (select status from mtl_discrepancies where fingerprint = 'a') = 'open', 'surplus after an accepted shortage is a new question';
  raise notice 'warehouse controls: ok';
end $t$;
