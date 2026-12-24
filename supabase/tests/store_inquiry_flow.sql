-- The inquiry to the employer's stores (material/022) on an EMPTY local database: stand-ins, the files twice, the checks, the rollback. Never on the real database.
--   createdb inq_test && psql -d inq_test -v ON_ERROR_STOP=1 -f supabase/tests/store_inquiry_flow.sql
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
alter table mtl_discrepancies add column if not exists source text not null default 'auto', add column if not exists last_seen_at timestamptz, add column if not exists probable_cause text not null default '', add column if not exists usage_location text not null default '';
create unique index on mtl_discrepancies (master_project_id, fingerprint);
\ir ../material/020_employer_goods.sql
\ir ../material/022_store_inquiry.sql
\ir ../material/022_store_inquiry.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function ln(i uuid, m uuid, x jsonb) returns jsonb language sql as $$ select x || jsonb_build_object('id', id) from mtl_inquiry_lines where inquiry_id = i and material_id = m $$;
do $t$
declare p uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); adv uuid := gen_random_uuid(); con uuid := gen_random_uuid(); a uuid; b uuid; c uuid; i uuid; i2 uuid; d uuid; e uuid; q uuid; f text; h jsonb; s jsonb; j jsonb; k jsonb;
begin
  f := p || '/a.pdf';
  insert into master_projects values (p);
  insert into t_can values (boss, 'decide_discrepancy'), (boss, 'approve_change'), (adv, 'decide_discrepancy'), (con, 'edit_items');
  insert into mtl_materials (master_project_id, contract_qty, detail_qty, unit_price) values (p, 10, 16, 5) returning id into a;   -- 6 more than the contract
  insert into mtl_materials (master_project_id, contract_qty, detail_qty, unit_price) values (p, null, 8, 0) returning id into b;   -- outside the contract
  insert into mtl_materials (master_project_id, contract_qty, detail_qty, unit_price) values (p, null, 3, 0) returning id into c;

  -- the letter
  h := jsonb_build_object('letter_no', 'S-1', 'letter_date', '2026-12-01', 'recipient', 'r', 'subject', 's', 'body', 'b', 'signer_name', 'n');
  s := jsonb_build_array(jsonb_build_object('material_id', a, 'qty', 6), jsonb_build_object('material_id', b, 'qty', 8), jsonb_build_object('material_id', c, 'qty', 3));
  perform set_config('t.uid', con::text, true);
  perform fails(format('select mtl_inquiry_save(%L, null, %L, %L)', p, h, s), 'not_allowed');
  perform set_config('t.uid', adv::text, true);
  i := mtl_inquiry_save(p, null, h - 'letter_no', s);
  perform fails(format('select mtl_inquiry_issue(%L, %L)', i, f), 'not_allowed');
  perform set_config('t.uid', boss::text, true);
  perform fails(format('select mtl_inquiry_issue(%L, %L)', i, f), 'letter_incomplete');
  perform mtl_inquiry_save(p, i, h, '[]');
  perform fails(format('select mtl_inquiry_issue(%L, %L)', i, f), 'letter_incomplete');
  perform mtl_inquiry_save(p, i, h, s);
  perform fails(format('select mtl_inquiry_issue(%L, %L)', i, gen_random_uuid() || '/a.pdf'), 'letter_incomplete');
  perform fails(format('select mtl_inquiry_answer(%L, ''{"reply_date":"2026-12-05"}'', ''[]'')', i), 'not_pending');
  perform mtl_inquiry_issue(i, f);
  perform fails(format('select mtl_inquiry_save(%L, %L, %L, %L)', p, i, h, s), 'letter_issued');
  i2 := mtl_inquiry_save(p, null, h, s);
  perform fails(format('select mtl_inquiry_issue(%L, %L)', i2, f), 'letter_no_used');
  perform mtl_inquiry_save(p, i2, h || '{"letter_no":"S-2"}', s);
  perform fails(format('select mtl_inquiry_issue(%L, %L)', i2, f), 'inquiry_open');
  perform mtl_inquiry_close(i2); assert not exists (select 1 from mtl_inquiries where id = i2);
  perform fails(format('select mtl_inquiry_to_contractor(%L, %L, ''x'')', p, array[a]), 'inquiry_open');

  -- the answer: a all there, b a part of it, c there but not suitable
  j := '{"reply_no":"R-1","reply_date":"2026-12-05"}';
  perform set_config('t.uid', con::text, true);
  perform fails(format('select mtl_inquiry_answer(%L, %L, ''[]'')', i, j), 'not_allowed');
  perform set_config('t.uid', adv::text, true);
  perform fails(format('select mtl_inquiry_answer(%L, %L, ''[]'')', i, j), 'inquiry_incomplete');
  k := jsonb_build_array(ln(i, a, '{"available":20,"suitable":true,"accepted":6,"place":"A","test_need":"none"}'), ln(i, b, '{"available":5,"suitable":true,"accepted":5}'));
  perform fails(format('select mtl_inquiry_answer(%L, %L, %L)', i, j, k), 'inquiry_incomplete');
  perform fails(format('select mtl_inquiry_answer(%L, %L, %L)', i, j, k || ln(i, c, '{"available":3,"suitable":false}')), 'reason_required');
  perform fails(format('select mtl_inquiry_answer(%L, %L, %L)', i, j, k || ln(i, c, '{"available":3,"suitable":false,"accepted":1,"note":"rust"}')), 'inquiry_qty_invalid');
  perform fails(format('select mtl_inquiry_answer(%L, %L, %L)', i, j, k || ln(i, c, '{"available":3,"suitable":true,"accepted":4}')), 'inquiry_qty_invalid');
  update mtl_materials set detail_qty = 14 where id = a;
  perform fails(format('select mtl_inquiry_answer(%L, %L, %L)', i, j, k || ln(i, c, '{"available":3,"suitable":false,"note":"rust"}')), 'inquiry_qty_high');
  update mtl_materials set detail_qty = 16 where id = a;
  k := k || ln(i, c, '{"available":3,"suitable":false,"note":"rust"}');
  perform mtl_inquiry_answer(i, j, k);
  assert (select count(*) = 2 and sum(qty) = 11 and bool_and(source = 'store' and line_no = 'خارج از MTO') from mtl_employer_items) and mtl_required_qty(a) = 10 and mtl_required_qty(b) = 3;
  assert (select test_need = 'none' and place = 'A' from mtl_employer_items where material_id = a);

  -- a correction replaces only what changed, and not goods that already left
  select id into e from mtl_employer_items where material_id = a;
  perform mtl_inquiry_answer(i, j, jsonb_build_array(ln(i, a, '{"available":20,"suitable":true,"accepted":6,"place":"A"}'), ln(i, b, '{"available":4,"suitable":true,"accepted":4}'), ln(i, c, '{"available":0}')));
  assert (select id = e from mtl_employer_items where material_id = a) and (select qty = 4 from mtl_employer_items where material_id = b);
  insert into mtl_shipments (master_project_id) values (p) returning id into d;
  insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, employer_item_id) values (d, a, 2, e);
  perform fails(format('select mtl_inquiry_answer(%L, %L, %L)', i, j, jsonb_build_array(ln(i, a, '{"available":0}'), ln(i, b, '{"available":0}'), ln(i, c, '{"available":0}'))), 'employer_item_used');
  assert (select count(*) from mtl_employer_items) = 2;

  -- the rest goes to the contractor: no price yet, so one is asked for exactly the rest; the item the employer covers is skipped
  insert into mtl_discrepancies (master_project_id, material_id, kind, fingerprint, diff_qty) values (p, b, 'not_in_contract', 'not_in_contract:' || b, 8);
  perform set_config('t.uid', con::text, true);
  perform fails(format('select mtl_inquiry_to_contractor(%L, %L, ''x'')', p, array[a, b, c]), 'not_allowed');
  perform set_config('t.uid', adv::text, true);
  assert mtl_inquiry_to_contractor(p, array[a, b, c], 'not in the stores') = 2;
  assert mtl_inquiry_to_contractor(p, array[a, b, c], 'again') = 0;
  assert (select status = 'cleared' from mtl_discrepancies where fingerprint = 'not_in_contract:' || b);
  select id into d from mtl_discrepancies where fingerprint = 'qty_diff:' || b; assert (select decision = 'quote' and diff_qty = 4 from mtl_discrepancies where id = d);
  perform set_config('t.uid', con::text, true); q := mtl_quote_submit(d, '{"unit_price":9}'); assert (select qty = 4 from mtl_quotes where id = q);
  perform set_config('t.uid', boss::text, true); perform mtl_quote_decide(q, true);
  assert (select contract_qty = 4 and unit_price = 9 from mtl_materials where id = b) and mtl_required_qty(b) = 4;

  -- with a price in the contract the rest is extra work, and waits for its approval
  update mtl_materials set detail_qty = 20 where id = a;
  assert mtl_inquiry_to_contractor(p, array[a], 'no more there') = 1;
  assert (select new_value = '14' and status = 'requested' from mtl_changes where material_id = a);
  i2 := mtl_inquiry_save(p, null, h || '{"letter_no":"S-2"}', jsonb_build_array(jsonb_build_object('material_id', a, 'qty', 4)));
  perform mtl_inquiry_issue(i2, f);
  perform fails(format('select mtl_inquiry_answer(%L, %L, %L)', i2, j, jsonb_build_array(ln(i2, a, '{"available":4,"suitable":true,"accepted":4}'))), 'change_pending');
  perform fails(format('select mtl_inquiry_close(%L)', i2), 'reason_required');
  perform mtl_inquiry_close(i2, 'no answer');
  perform fails(format('select mtl_inquiry_close(%L, ''x'')', i), 'not_pending');
  perform fails(format('select mtl_settle_discrepancy(%L, ''quote'', ''x'')', (select id from mtl_discrepancies where fingerprint = 'qty_diff:' || a)), 'decision_invalid');
end $t$;
\ir ../material/rollback/022_store_inquiry.sql
do $$ begin assert to_regclass('mtl_inquiries') is null; end $$;
select 'store inquiry ok';
