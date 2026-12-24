-- Goods of the employer, their tests (material/020) and third-party inspection (material/021) on an EMPTY local database: stand-ins, the files twice, the checks, the rollbacks. Never on the real database.
--   createdb emp_test && psql -d emp_test -v ON_ERROR_STOP=1 -f supabase/tests/employer_goods_flow.sql
create schema auth;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table t_can (user_id uuid, action text);
create function mtl_allows(p uuid, a text) returns boolean language sql stable security definer as $$ select exists (select 1 from t_can where user_id = auth.uid() and action = a) $$;
create function is_admin_user() returns boolean language sql stable as $$ select false $$;
create function rasta_user_can_access_master_project(uuid) returns boolean language sql stable as $$ select true $$;
create function mtl_audit_trg() returns trigger language plpgsql as $$ begin return coalesce(new, old); end $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
create table storage.objects (bucket_id text, name text);
alter table storage.objects enable row level security;
create table master_projects (id uuid primary key);
create table mtl_materials (id uuid primary key default gen_random_uuid(), master_project_id uuid references master_projects (id) on delete cascade, material_code text default '', description text default '', commodity_type text default 'other', size text default '', rating text default '', spec text default '',
  unit text default 'EA', facility text default '', usage_location text default '', tag_number text default '', need_date date, group_id uuid, contract_qty numeric, detail_qty numeric, mto_quantity numeric default 0, unit_price numeric default 0, currency text, fx_rate numeric);
create table mtl_changes (id uuid primary key default gen_random_uuid(), master_project_id uuid not null, material_id uuid not null, field text not null, old_value text not null default '', new_value text not null default '', reason text not null default '', doc_ref text not null default '',
  status text not null default 'requested', requested_by uuid default auth.uid(), requested_at timestamptz default now(), decided_by uuid, decided_at timestamptz, decision_note text not null default '');
create table mtl_discrepancies (id uuid primary key default gen_random_uuid(), master_project_id uuid not null, material_id uuid, kind text not null constraint mtl_discrepancies_kind_check check (kind <> 'employer_open'), fingerprint text, diff_qty numeric, impact text not null default '', responsible uuid, due_date date,
  status text not null default 'open', resolution text not null default '', decided_by uuid, decided_at timestamptz, decided_diff numeric);
create table mtl_purchase_orders (id uuid primary key default gen_random_uuid(), master_project_id uuid, status text);
create table mtl_po_lines (po_id uuid, material_id uuid, quantity_ordered numeric);
create table mtl_packages (id uuid primary key default gen_random_uuid(), master_project_id uuid);
create table mtl_package_items (id uuid primary key default gen_random_uuid(), package_id uuid, material_id uuid);
create table mtl_item_stages (id uuid primary key default gen_random_uuid(), item_id uuid, stage_key text, evidence_url text);
create table mtl_shipments (id uuid primary key default gen_random_uuid(), master_project_id uuid);
create table mtl_shipment_lines (id uuid primary key default gen_random_uuid(), shipment_id uuid references mtl_shipments (id) on delete cascade, material_id uuid references mtl_materials (id) on delete cascade, quantity_shipped numeric);
create table mtl_warehouse_receipts (id uuid primary key default gen_random_uuid(), master_project_id uuid);
create table mtl_warehouse_lines (id uuid primary key default gen_random_uuid(), receipt_id uuid, material_id uuid references mtl_materials (id) on delete cascade, quantity_received numeric, condition text default 'ok', inspection_status text default 'pending', inspected_by uuid, inspected_at timestamptz,
  heat_no text default '', cert_no text default '', expires_on date, inspect_note text default '', inspect_report text default '');
\ir ../material/018_discrepancy_decisions.sql
\ir ../material/019_letters_and_quotes.sql
-- a decision taken before the list existed
insert into master_projects values ('00000000-0000-0000-0000-000000000001');
insert into mtl_materials (id, master_project_id, detail_qty) values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 4);
insert into mtl_discrepancies (master_project_id, material_id, kind, diff_qty, decision, status) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'not_in_contract', 4, 'employer_supply', 'accepted');
\ir ../material/020_employer_goods.sql
\ir ../material/020_employer_goods.sql
\ir ../material/021_third_party_inspection.sql
\ir ../material/021_third_party_inspection.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
do $t$
declare p uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); adv uuid := gen_random_uuid(); con uuid := gen_random_uuid(); ins uuid := gen_random_uuid(); no uuid := gen_random_uuid();
  m uuid; n uuid; e uuid; e2 uuid; t uuid; t2 uuid; ln uuid; sh uuid; r uuid; w uuid; d uuid; i uuid; j jsonb; f text; st uuid; it uuid;
begin
  assert (select count(*) = 1 and min(qty) = 4 from mtl_employer_items) and (select decided_diff = 0 from mtl_discrepancies), 'older decisions are on the list, once';
  f := p || '/a.pdf';
  insert into master_projects values (p);
  insert into t_can values (boss, 'decide_discrepancy'), (boss, 'approve_stage'), (adv, 'decide_discrepancy'), (con, 'edit_items'), (con, 'submit_stage'), (con, 'edit_packages'), (con, 'post_txn'), (ins, 'inspect');
  insert into mtl_materials (master_project_id, contract_qty, detail_qty) values (p, 10, 16) returning id into m;

  -- the list: only the employer's side writes it; the same file again changes, not doubles
  j := jsonb_build_array(jsonb_build_object('material_id', m, 'qty', 6, 'source', 'store', 'place', 'A', 'test_need', 'required'),
    jsonb_build_object('new_key', 'k', 'description', 'valve', 'unit', 'EA', 'qty', 2), jsonb_build_object('new_key', 'k', 'description', 'valve', 'unit', 'EA', 'qty', 3, 'source', 'purchase'));
  perform set_config('t.uid', con::text, true);
  perform fails(format('select mtl_employer_save(%L, %L)', p, j), 'not_allowed');
  perform set_config('t.uid', adv::text, true);
  assert mtl_employer_save(p, j, 'x.xlsx') = '{"added":3,"changed":0,"goods":1}';
  j := jsonb_build_array(jsonb_build_object('material_id', m, 'qty', 5, 'source', 'store', 'place', 'A'));
  assert mtl_employer_save(p, j) = '{"added":0,"changed":1,"goods":0}';
  select id into e from mtl_employer_items where material_id = m;
  assert (select qty = 5 and test_need = 'required' from mtl_employer_items where id = e), 'a silent file keeps the decision about the test';
  perform mtl_employer_save(p, jsonb_build_array(jsonb_build_object('id', e, 'qty', 6)));
  assert mtl_required_qty(m) = 10;
  select id, material_id into e2, n from mtl_employer_items where master_project_id = p and material_id <> m and qty = 2;
  assert mtl_required_qty(n) = 0, 'nothing for the contractor to buy';

  -- goods that need a test do not travel before it
  perform set_config('t.uid', con::text, true);
  insert into mtl_shipments (master_project_id) values (p) returning id into sh;
  insert into mtl_warehouse_receipts (master_project_id) values (p) returning id into r;
  perform fails(format('insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, employer_item_id) values (%L, %L, 1, %L)', sh, m, e), 'employer_not_released');
  perform fails(format('insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, employer_item_id) values (%L, %L, 1, %L)', r, m, e), 'employer_not_released');
  perform fails(format('insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, employer_item_id) values (%L, %L, 1, %L)', sh, n, e), 'employer_item_mismatch');
  insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, employer_item_id) values (sh, n, 1, e2);
  insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped) values (sh, m, 1);

  -- request → taken → report → decision, the failed part repaired in its own request
  j := jsonb_build_object('test_no', 'T-1', 'kinds', '["test","overhaul"]'::jsonb);
  perform fails(format('select mtl_employer_test_request(%L, %L, %L)', p, j, jsonb_build_array(jsonb_build_object('employer_item_id', e, 'qty', 6))), 'not_allowed');
  perform set_config('t.uid', adv::text, true);
  perform fails(format('select mtl_employer_test_request(%L, %L, %L)', p, j, jsonb_build_array(jsonb_build_object('employer_item_id', e, 'qty', 7))), 'test_qty_invalid');
  perform fails(format('select mtl_employer_test_request(%L, %L, %L)', p, j, '[]'), 'test_incomplete');
  t := mtl_employer_test_request(p, j, jsonb_build_array(jsonb_build_object('employer_item_id', e, 'qty', 6)));
  perform fails(format('select mtl_employer_test_request(%L, %L, %L)', p, j, jsonb_build_array(jsonb_build_object('employer_item_id', e2, 'qty', 1))), 'test_no_used');
  perform fails(format('select mtl_employer_test_request(%L, %L, %L)', p, j || '{"test_no":"T-2"}', jsonb_build_array(jsonb_build_object('employer_item_id', e, 'qty', 1))), 'test_qty_invalid');
  perform fails(format('select mtl_employer_test_step(%L, ''take'', %L)', t, '{"workshop":"W","taken_on":"2026-01-01"}'), 'not_allowed');
  perform fails(format('select mtl_employer_save(%L, %L)', p, jsonb_build_array(jsonb_build_object('id', e, 'qty', 5))), 'employer_qty_used');
  perform fails(format('select mtl_employer_save(%L, %L)', p, jsonb_build_array(jsonb_build_object('id', e, 'qty', 6, 'test_need', 'none'))), 'employer_test_open');
  perform set_config('t.uid', con::text, true);
  select id into ln from mtl_employer_test_lines where test_id = t;
  j := jsonb_build_object('report_on', '2026-01-10', 'files', jsonb_build_array(jsonb_build_object('path', f, 'name', 'a')), 'lines', jsonb_build_array(jsonb_build_object('id', ln, 'passed', 4)));
  perform fails(format('select mtl_employer_test_step(%L, ''report'', %L)', t, j), 'not_pending');
  perform mtl_employer_test_step(t, 'take', '{"workshop":"W","taken_on":"2026-01-01"}');
  perform fails(format('select mtl_employer_test_step(%L, ''report'', %L)', t, j - 'files'), 'evidence_required');
  perform fails(format('select mtl_employer_test_step(%L, ''report'', %L)', t, j - 'lines'), 'test_qty_invalid|cannot extract|null');
  perform mtl_employer_test_step(t, 'report', j);
  perform fails(format('select mtl_employer_test_step(%L, ''decide'', ''{}'')', t), 'not_allowed');
  perform set_config('t.uid', boss::text, true);
  perform fails(format('select mtl_employer_test_step(%L, ''decide'', ''{}'')', t), 'test_action_required');
  perform mtl_employer_test_step(t, 'return', '{"note":"certificate missing"}');
  perform set_config('t.uid', con::text, true); perform mtl_employer_test_step(t, 'report', j); perform set_config('t.uid', boss::text, true);
  perform mtl_employer_test_step(t, 'decide', jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('id', ln, 'action', 'repair'))));
  select id into t2 from mtl_employer_tests where parent_id = t;
  assert (select test_no = 'T-1/R1' and status = 'requested' from mtl_employer_tests where id = t2) and (select qty = 2 from mtl_employer_test_lines where test_id = t2);
  assert mtl_employer_released(e) = 4;

  -- now the released part goes to site; the inspection keeps the source of the rejected part; none of it backs a stage of the contractor
  perform set_config('t.uid', con::text, true);
  insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, employer_item_id) values (sh, m, 4, e);
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, employer_item_id) values (r, m, 4, e) returning id into w;
  perform fails(format('insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, employer_item_id) values (%L, %L, 1, %L)', r, m, e), 'employer_not_released');
  perform set_config('t.uid', ins::text, true);
  perform mtl_inspect(w, 'accepted', 3, 'dent');
  assert (select count(*) = 2 from mtl_warehouse_lines where employer_item_id = e);
  insert into mtl_package_items (material_id) values (m) returning id into it; insert into mtl_item_stages (item_id, stage_key) values (it, 'entry_inspection') returning id into st;
  assert mtl_stage_limit(st) = 0;
  perform set_config('t.uid', adv::text, true);
  perform fails(format('select mtl_employer_remove(%L)', e), 'employer_item_used');
  -- asking for a test after part of the goods went to site: that part stays allowed
  t := mtl_employer_test_request(p, '{"test_no":"T-9","kinds":["test"]}', jsonb_build_array(jsonb_build_object('employer_item_id', e2, 'qty', 1)));
  assert mtl_employer_released(e2) = 1;
  perform mtl_employer_test_step(t, 'cancel', '{"note":"x"}');

  -- «the employer supplies it» puts the goods on the list, another decision takes them off
  insert into mtl_materials (master_project_id, contract_qty, detail_qty) values (p, 5, 9) returning id into n;
  insert into mtl_discrepancies (master_project_id, material_id, kind, diff_qty) values (p, n, 'qty_diff', 4) returning id into d;
  perform mtl_settle_discrepancy(d, 'employer_supply', 'ok');
  assert (select qty = 4 from mtl_employer_items where discrepancy_id = d) and (select decided_diff = 0 from mtl_discrepancies where id = d);
  -- the design grew by 2 more: a new question, the first answer stays
  update mtl_discrepancies set status = 'open', diff_qty = 2 where id = d;
  perform mtl_settle_discrepancy(d, 'employer_supply', 'ok');
  assert (select sum(qty) = 6 from mtl_employer_items where discrepancy_id = d);
  update mtl_materials set detail_qty = 11 where id = n;
  delete from mtl_employer_items where discrepancy_id = d and qty = 4;
  perform mtl_settle_discrepancy(d, 'extra', 'buy');
  assert not exists (select 1 from mtl_employer_items where discrepancy_id = d);
  assert (select new_value = '11' from mtl_changes where material_id = n and status = 'requested');

  -- files
  perform set_config('t.uid', ins::text, true); assert mtl_may_upload(f); perform set_config('t.uid', no::text, true); assert not mtl_may_upload(f);
  update mtl_warehouse_lines set inspect_report = 'material-inspection/q.pdf' where id = w; assert mtl_old_file_ok('material-inspection/q.pdf') and not mtl_old_file_ok('material-inspection/z.pdf') and not mtl_old_file_ok('contracts/q.pdf');

  -- ═════ third-party inspection
  j := jsonb_build_object('req_no', 'TPI-1', 'items', '[{"title":"valve","qty":2}]'::jsonb, 'scope', 'hydro', 'manufacturer', 'M', 'place', 'Tehran', 'wanted_on', '2026-02-01');
  perform fails(format('select mtl_inspection_save(%L, null, %L)', p, j), 'not_allowed');
  perform set_config('t.uid', con::text, true);
  perform fails(format('select mtl_inspection_save(%L, null, %L)', p, j - 'place'), 'inspection_incomplete');
  i := mtl_inspection_save(p, null, j);
  perform fails(format('select mtl_inspection_save(%L, null, %L)', p, j), 'inspection_no_used');
  perform fails(format('select mtl_inspection_step(%L, ''assign'', ''{}'')', i), 'not_allowed');
  perform set_config('t.uid', adv::text, true);
  perform fails(format('select mtl_inspection_step(%L, ''return'', ''{}'')', i), 'reason_required');
  perform mtl_inspection_step(i, 'return', '{"note":"no ITP"}');
  perform set_config('t.uid', con::text, true); assert mtl_inspection_save(p, i, j) = i; perform set_config('t.uid', adv::text, true);
  perform mtl_inspection_step(i, 'assign', '{"agency":"A","agreed_on":"2026-02-01","payer":"employer"}');
  perform set_config('t.uid', ins::text, true);
  perform fails(format('select mtl_inspection_step(%L, ''report'', %L)', i, '{"report_no":"1","visited_on":"2026-02-01","result":"accepted"}'), 'evidence_required');
  perform mtl_inspection_step(i, 'report', jsonb_build_object('report_no', '1', 'visited_on', '2026-02-01', 'result', 'conditional', 'man_days', 2, 'files', jsonb_build_array(jsonb_build_object('path', f, 'name', 'a'))));
  perform fails(format('select mtl_inspection_step(%L, ''analyse'', ''{}'')', i), 'not_allowed');
  perform set_config('t.uid', adv::text, true);
  j := jsonb_build_object('analysis_no', 'AN-1', 'file', f, 'analysis', '{"summary":"s","advice":"a","verdict":"conditional"}'::jsonb);
  perform fails(format('select mtl_inspection_step(%L, ''analyse'', %L)', i, j || '{"file":"x"}'), 'evidence_required');
  perform mtl_inspection_step(i, 'analyse', j);
  perform fails(format('select mtl_inspection_step(%L, ''decide'', ''{"decision":"release"}'')', i), 'not_allowed');
  perform mtl_inspection_step(i, 'cost', '{"payer":"employer","man_days":2,"day_rate":100,"expenses":50}');
  perform set_config('t.uid', boss::text, true);
  perform fails(format('select mtl_inspection_step(%L, ''decide'', ''{"decision":"hold"}'')', i), 'reason_required');
  perform mtl_inspection_step(i, 'back', '{"note":"unclear"}');
  perform set_config('t.uid', adv::text, true); perform mtl_inspection_step(i, 'analyse', j); perform set_config('t.uid', boss::text, true);
  perform mtl_inspection_step(i, 'decide', '{"decision":"release"}');
  assert (select status = 'closed' and man_days = 2 and jsonb_array_length(log) = 10 from mtl_inspections where id = i), (select status || jsonb_array_length(log) from mtl_inspections where id = i);
  perform mtl_inspection_step(i, 'cost', '{"payer":"contractor","man_days":2}');
  assert (select man_days is null and day_rate is null from mtl_inspections where id = i), 'no money when the contractor pays';

  -- goods and projects can still be removed with all of it
  delete from mtl_materials where id = m; delete from master_projects where id = p;
  assert not exists (select 1 from mtl_employer_items where master_project_id = p) and not exists (select 1 from mtl_inspections);
end $t$;
\ir ../material/rollback/021_third_party_inspection.sql
\ir ../material/rollback/020_employer_goods.sql
do $$ begin assert to_regclass('mtl_employer_items') is null and to_regclass('mtl_inspections') is null; end $$;
\echo EMPLOYER GOODS OK
