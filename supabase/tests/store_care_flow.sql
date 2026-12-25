-- Care of the goods in the stores (material/024) on an EMPTY local database: small stand-ins, the real 012, 014 and 016, the migration twice, the checks, the rollback. Never on the real database.
--   createdb care_test && psql -d care_test -v ON_ERROR_STOP=1 -f supabase/tests/store_care_flow.sql
create schema auth;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table master_projects (id uuid primary key);
create table master_project_team (project_id uuid, user_id uuid, position_key text);
create table profiles (id uuid primary key, full_name text);
create table user_signatures (user_id uuid, image text);
create function is_admin_user() returns boolean language sql stable as $$ select false $$;
create function rasta_user_can_access_master_project(p uuid) returns boolean language sql stable as $$ select true $$;
create function sec_require_step_up() returns void language sql as $$ select $$;
create function esg_step_up() returns jsonb language sql stable as $$ select case when current_setting('t.code', true) = '1' then '{}'::jsonb end $$;
create function esg_sha256(t text) returns text language sql immutable as $$ select md5(t) $$;
create table mtl_project_roles (project_id uuid, user_id uuid, role text, active boolean default true);
create function mtl_is_member(p uuid) returns boolean language sql stable as $$ select exists (select 1 from mtl_project_roles r where r.project_id = p and r.user_id = auth.uid()) $$;
create function mtl_can_configure() returns boolean language sql stable as $$ select false $$;
create function mtl_allows(p uuid, a text) returns boolean language sql stable as $$ select exists (select 1 from mtl_project_roles r where r.project_id = p and r.user_id = auth.uid() and (r.role = 'manager' or (r.role in ('storekeeper','controller','contractor') and a in ('post_txn','edit_items')) or (r.role = 'inspector' and a = 'inspect'))) $$;
create table mtl_audit (table_name text, row_id uuid, master_project_id uuid, action text, old_row jsonb, new_row jsonb);
create function mtl_audit_trg() returns trigger language plpgsql as $$ begin return coalesce(new, old); end $$;
create table mtl_materials (id uuid primary key default gen_random_uuid(), master_project_id uuid, facility text, area text, front text, usage_location text, pipeline_no text);
create table mtl_purchase_orders (id uuid primary key default gen_random_uuid(), status text);
create table mtl_po_lines (po_id uuid, material_id uuid, quantity_ordered numeric);
create table mtl_package_items (id uuid primary key default gen_random_uuid(), material_id uuid);
create table mtl_item_stages (id uuid primary key default gen_random_uuid(), item_id uuid, stage_key text);
create table mtl_warehouse_receipts (id uuid primary key default gen_random_uuid(), master_project_id uuid, receipt_number text default 'R-1', receipt_date date default current_date, warehouse_location text not null default '');
create table mtl_warehouse_lines (id uuid primary key default gen_random_uuid(), receipt_id uuid, material_id uuid, quantity_received numeric, condition text default 'ok', inspection_status text default 'pending', inspected_by uuid, inspected_at timestamptz);
create table mtl_allocations (material_id uuid, master_project_id uuid, facility text not null default '', front text not null default '', quantity_allocated numeric, status text default 'allocated');
create table mtl_txns (id uuid primary key default gen_random_uuid(), master_project_id uuid, material_id uuid, kind text, qty numeric, adjust_sign smallint, txn_date date, from_loc text not null default '', to_loc text not null default '', facility text not null default '', front text not null default '', allocation_id uuid, work_op text, activity_qty numeric, activity_unit text, contractor_org_id uuid, doc_ref text, notes text, status text, void_reason text, created_by uuid default auth.uid(), approved_by uuid, approved_at timestamptz);
create table mtl_requisitions (id uuid primary key default gen_random_uuid(), master_project_id uuid, number text, requester_id uuid, operation text, facility text, front text, purpose text, needed_by date, notes text, from_loc text, to_loc text, work_op text, activity_qty numeric, activity_unit text, contractor_org_id uuid, adjust_sign smallint, reason text, status text default 'awaiting_signatures', reject_reason text, issued_at timestamptz);
create table mtl_requisition_lines (id uuid primary key default gen_random_uuid(), requisition_id uuid, material_id uuid, qty_requested numeric, stock_at_request numeric, qty_issued numeric default 0, notes text);
create table mtl_requisition_signers (id uuid primary key default gen_random_uuid(), requisition_id uuid, role text, sort int, user_id uuid, decision text default 'pending', signed_at timestamptz, note text, signature_image text);
create table mtl_discrepancies (id uuid primary key default gen_random_uuid(), master_project_id uuid, material_id uuid, package_id uuid, kind text, source text default 'auto', fingerprint text, diff_qty numeric, probable_cause text, usage_location text, impact text, due_date date, status text default 'open', resolution text default '', responsible uuid, decided_by uuid, decided_at timestamptz, last_seen_at timestamptz, detected_at timestamptz);
create function mtl_onhand(p_material uuid) returns numeric language sql stable as $f$
  select coalesce((select sum(quantity_received) from mtl_warehouse_lines where material_id = p_material and condition = 'ok' and inspection_status = 'accepted'), 0)
    + coalesce((select sum(case when kind in ('issue','scrap') or (kind = 'adjust' and adjust_sign = -1) then -qty when kind = 'transfer' then 0 else qty end) from mtl_txns where material_id = p_material and status = 'posted'), 0) $f$;
\ir ../material/012_warehouse_voucher.sql
-- the light mark as esign/005 leaves it, and the function of 004 that voids a movement
create function mtl_void_txn(p_id uuid, p_reason text) returns void language sql as $$ select $$;
create function esg_light_now(p_table text, p_id uuid) returns jsonb language plpgsql stable security definer as $f$
declare o jsonb;
begin
  if p_table = 'none' then
    return null;
  elsif p_table = 'mtl_requisitions' then
    select jsonb_build_object('title', 'سند انبار ' || r.number,
        'sha256', esg_sha256((select to_jsonb(r)::text || coalesce(string_agg(to_jsonb(l)::text, '|' order by l.id), '') from mtl_requisition_lines l where l.requisition_id = r.id)))
      into o from mtl_requisitions r where r.id = p_id;
  end if;
  return o;
end $f$;
create table mtl_lookups (master_project_id uuid, kind text, label text, active boolean default true, unique (master_project_id, kind, label));
create function mtl_lookup_rename(p_project uuid, p_kind text, p_old text, p_new text) returns int language plpgsql as $f$
begin
  if p_kind = 'warehouse' then
    update mtl_txns set to_loc = p_new where master_project_id = p_project and to_loc = p_old;
  end if;
  return 0;
end $f$;
\ir ../material/014_mrs_signature.sql
\ir ../material/016_warehouse_controls.sql
insert into mtl_requisitions (id, number, requester_id) values ('00000000-0000-0000-0000-0000000000a1', 'OLD', null);
insert into mtl_requisition_lines (requisition_id, qty_requested) values ('00000000-0000-0000-0000-0000000000a1', 1);
create temp table before_mark as select esg_light_now('mtl_requisitions', '00000000-0000-0000-0000-0000000000a1') as o;
\ir ../material/024_store_care.sql
\ir ../material/024_store_care.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function me(u uuid) returns void language sql as $$ select set_config('t.uid', u::text, false) $$;
do $t$
declare p uuid := gen_random_uuid(); s uuid := gen_random_uuid(); h uuid := gen_random_uuid(); c uuid := gen_random_uuid(); e uuid := gen_random_uuid(); g uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  m uuid; m2 uuid; r uuid; q uuid; n uuid; k uuid; old text;
  mk text := 'select mtl_req_create(%L, ''issue'', ''S1'', '''', '''', null, '''', jsonb_build_array(jsonb_build_object(''material_id'', %L, ''qty'', 10)), %L::jsonb, ''A'')'; sg jsonb;
begin
  assert (select o from before_mark) = esg_light_now('mtl_requisitions', '00000000-0000-0000-0000-0000000000a1'), 'papers printed before keep their mark';
  assert not has_function_privilege('authenticated', 'mtl_void_txn(uuid,text)', 'execute');
  assert (select bool_and(not has_function_privilege('authenticated', oid, 'execute')) from pg_proc where proname = 'mtl_post_txn');
  insert into master_projects values (p);
  insert into profiles values (s, 'store'), (h, 'head'), (c, 'cons'), (e, 'emp'), (g, 'sv');
  insert into mtl_project_roles values (p, s, 'storekeeper'), (p, h, 'contractor'), (p, c, 'consultant'), (p, e, 'employer'), (p, x, 'controller');
  insert into master_project_team values (p, h, 'site_manager'), (p, c, 'site_supervisor'), (p, g, 'supervision_head');
  insert into mtl_materials (master_project_id) values (p) returning id into m;
  insert into mtl_materials (master_project_id) values (p) returning id into m2;
  insert into mtl_warehouse_receipts (master_project_id, warehouse_location) values (p, 'A') returning id into r;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received) values (r, m, 100), (r, m2, 5);
  update mtl_warehouse_lines set inspection_status = 'accepted' where receipt_id = r and false;
  alter table mtl_warehouse_lines disable trigger user; update mtl_warehouse_lines set inspection_status = 'accepted' where receipt_id = r; alter table mtl_warehouse_lines enable trigger user;

  -- the MRS: a code, and the order
  perform me(s); perform fails(format('select mtl_mrs_sign(%L, ''storekeeper'')', r), 'step_up_required');
  perform set_config('t.code', '1', false);
  perform me(h); perform fails(format('select mtl_mrs_sign(%L, ''site_head'')', r), 'previous_signature_missing');
  perform me(s); perform mtl_mrs_sign(r, 'storekeeper');
  perform me(c); perform fails(format('select mtl_mrs_sign(%L, ''supervisor'')', r), 'previous_signature_missing');
  perform me(h); perform mtl_mrs_sign(r, 'site_head'); perform me(c); perform mtl_mrs_sign(r, 'supervisor');
  assert esg_light_now('mtl_warehouse_receipts', r) is null;
  perform me(g); assert mtl_mrs_sign(r, 'supervision_head') = 'completed';
  assert jsonb_array_length(esg_light_now('mtl_warehouse_receipts', r)->'signed') = 4;

  -- the voucher
  sg := jsonb_build_object('site_supervisor', h, 'supervision_supervisor', c, 'storekeeper', s);
  perform me(s); perform fails(format(mk, p, m, sg), 'requester_cannot_release');
  perform me(c); perform fails(format(mk, p, m, sg), 'requester_cannot_release');
  perform me(h); perform set_config('t.code', '', false); perform fails(format(mk, p, m, sg), 'step_up_required'); perform set_config('t.code', '1', false);
  execute format(mk, p, m, sg) into q; select id into n from mtl_requisition_lines where requisition_id = q;
  perform me(s); perform fails(format('select mtl_req_sign(%L, ''approve'')', q), 'previous_signature_missing');
  perform me(h); perform mtl_req_sign(q, 'approve'); perform me(c); perform mtl_req_sign(q, 'approve'); perform me(s);
  perform fails(format('select mtl_req_sign(%L, ''approve'')', q), 'quantities_in_voucher');
  perform fails(format('select mtl_req_sign(%L, ''approve'', '''', %L)', q, jsonb_build_array(jsonb_build_object('line_id', n, 'qty', 10))), 'receiver_required');
  perform fails(format('select mtl_req_sign(%L, ''approve'', '''', %L, ''Ali'')', q, jsonb_build_array(jsonb_build_object('line_id', n, 'qty', 11))), 'qty_exceeds_item');
  perform fails(format('select mtl_req_sign(%L, ''approve'', '''', %L, ''Ali'')', q, jsonb_build_array(jsonb_build_object('line_id', n, 'qty', 5), jsonb_build_object('line_id', n, 'qty', 5))), 'qty_exceeds_item');
  perform fails(format('select mtl_req_sign(%L, ''approve'', '''', %L, ''Ali'')', q, jsonb_build_array(jsonb_build_object('line_id', n, 'qty', 0))), 'nothing_carried_out');
  assert mtl_req_sign(q, 'approve', '', jsonb_build_array(jsonb_build_object('line_id', n, 'qty', 10, 'heat', ' H7 ')), 'Ali') = 'issued';
  assert (select receiver from mtl_requisitions where id = q) = 'Ali' and (select heat_no from mtl_requisition_lines where id = n) = 'H7' and mtl_onhand_at(m, 'A') = 90;
  -- an adjustment is held to the quantity that was signed
  perform me(h); q := mtl_req_create(p, 'adjust', '', '', '', null, '', jsonb_build_array(jsonb_build_object('material_id', m, 'qty', 1)), sg, 'A', p_sign => -1::smallint, p_reason => 'x');
  select id into n from mtl_requisition_lines where requisition_id = q; perform mtl_req_sign(q, 'approve'); perform me(c); perform mtl_req_sign(q, 'approve'); perform me(s);
  perform fails(format('select mtl_req_sign(%L, ''approve'', '''', %L)', q, jsonb_build_array(jsonb_build_object('line_id', n, 'qty', 80))), 'qty_exceeds_item');

  -- addresses
  perform mtl_bin_set(m, 'A', ' A-03-2 '); assert (select address from mtl_bins) = 'A-03-2';
  perform me(c); perform fails(format('select mtl_bin_set(%L, ''A'', ''z'')', m), 'not_allowed');

  -- a count by the consultant
  perform fails(format('select mtl_count_open(%L, ''employer'', ''A'', ''all'', '''', array[%L]::uuid[])', p, m), 'not_allowed');
  k := mtl_count_open(p, 'consultant', 'A', 'all', '', array[m]);
  perform fails(format('select mtl_count_open(%L, ''consultant'', ''A'', ''all'', '''', array[%L]::uuid[])', p, m), 'count_already_open');
  perform fails(format('select mtl_count_submit(%L)', k), 'count_incomplete');
  assert mtl_count_put(k, m, 85) = 'again';
  perform fails(format('select mtl_count_submit(%L)', k), 'count_again_needed');
  assert mtl_count_put(k, m, 86) = 'differs';
  perform fails(format('select mtl_count_submit(%L)', k), 'count_reason_needed');
  perform mtl_count_put(k, m, null, 'cut pieces');
  assert mtl_count_put(k, m2, 5) = 'ok', 'an item found that was not on the list';
  perform me(s); perform fails(format('select mtl_count_put(%L, %L, 1)', k, m), 'not_allowed');
  perform me(c); perform mtl_count_submit(k);
  perform fails(format('select mtl_count_sign(%L, true)', k), 'not_allowed');
  perform me(s); perform set_config('t.code', '', false); perform fails(format('select mtl_count_sign(%L, true)', k), 'step_up_required'); perform set_config('t.code', '1', false);
  assert mtl_count_sign(k, true) = 'signed';
  perform fails(format('select mtl_count_sign(%L, true)', k), 'not_allowed');
  perform me(e); perform fails(format('select mtl_count_sign(%L, true)', k), 'not_allowed');
  perform me(c); perform fails(format('select mtl_count_sign(%L, false)', k), 'reason_required');
  assert mtl_count_sign(k, false, 'row 1 again') = 'returned';
  assert (select keeper_id is null and status = 'counting' from mtl_counts where id = k);
  perform mtl_count_submit(k); perform me(s); perform mtl_count_sign(k, true);
  -- goods that moved after the count do not disturb it: the difference is what counts
  insert into mtl_txns (master_project_id, material_id, kind, qty, from_loc, status) values (p, m, 'issue', 20, 'A', 'posted');
  perform me(c); assert mtl_count_sign(k, true) = 'closed';
  assert mtl_onhand_at(m, 'A') = 66 and mtl_onhand(m) = 66, mtl_onhand_at(m, 'A')::text;
  assert (select count(*) from mtl_txns where doc_ref = 'CNT-001') = 1 and esg_light_now('mtl_counts', k)->>'sha256' is not null;
  perform fails(format('select mtl_count_sign(%L, true)', k), 'not_pending');
  -- one person cannot give both; a surplus; a count of the contractor signed by the employer; giving a count up
  insert into mtl_project_roles values (p, x, 'manager');
  perform me(x); k := mtl_count_open(p, 'contractor', 'A', 'sample', '', array[m]); perform mtl_count_put(k, m, 70); perform mtl_count_put(k, m, 70, 'found'); perform mtl_count_submit(k); perform mtl_count_sign(k, true);
  perform fails(format('select mtl_count_sign(%L, true)', k), 'signers_must_differ');
  perform me(e); perform mtl_count_sign(k, true); assert mtl_onhand_at(m, 'A') = 70;
  perform me(e); k := mtl_count_open(p, 'employer', 'A', 'all', '', array[m]);
  perform me(x); perform fails(format('select mtl_lookup_rename(%L, ''warehouse'', ''A'', ''A1'')', p), 'count_already_open');
  perform me(e); perform mtl_count_cancel(k, 'rain');
  perform mtl_lookup_rename(p, 'warehouse', 'A', 'A1'); assert (select store from mtl_bins) = 'A1';
  raise notice 'store care: ok';
end $t$;
\ir ../material/rollback/024_store_care.sql
select esg_light_now('mtl_requisitions', '00000000-0000-0000-0000-0000000000a1') = (select o from before_mark) as rolled_back, to_regclass('mtl_counts') is null as gone;
\ir ../material/024_store_care.sql
