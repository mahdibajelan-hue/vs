-- The MRS signature (material/014) on an EMPTY local database: small stand-ins for the tables it reads, the migration, the checks.
--   createdb mrs_test && psql -d mrs_test -v ON_ERROR_STOP=1 -f supabase/tests/mrs_signature_flow.sql      (never on the real database)
create schema auth;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table profiles (id uuid primary key, full_name text, is_admin boolean default false);
create table user_signatures (user_id uuid primary key, image text);
create table mtl_project_roles (project_id uuid, user_id uuid, role text, active boolean default true);
create table mtl_audit (id bigserial, table_name text, row_id uuid, master_project_id uuid, action text, old_row jsonb, new_row jsonb);
create function is_admin_user() returns boolean language sql stable as $$ select coalesce((select is_admin from profiles where id = auth.uid()), false) $$;
create function rasta_user_can_access_master_project(uuid) returns boolean language sql as $$ select true $$;
create function sec_require_step_up() returns void language sql as $$ select $$;
create function mtl_allows(p uuid, a text) returns boolean language sql stable as $$ select is_admin_user() or exists (select 1 from mtl_project_roles r where r.project_id = p and r.user_id = auth.uid() and (r.role = 'manager' or (r.role = 'inspector' and a = 'inspect'))) $$;
create table master_projects (id uuid primary key);
create table master_project_team (project_id uuid, user_id uuid, position_key text);
create table mtl_warehouse_receipts (id uuid primary key default gen_random_uuid(), master_project_id uuid references master_projects (id) on delete cascade, receipt_number text, receipt_date date);
create table mtl_warehouse_lines (id uuid primary key default gen_random_uuid(), receipt_id uuid references mtl_warehouse_receipts (id) on delete cascade, material_id uuid, quantity_received numeric, condition text default 'ok', inspection_status text default 'pending', inspected_by uuid, inspected_at timestamptz);
\ir ../material/014_mrs_signature.sql
\ir ../material/014_mrs_signature.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
do $t$
declare p uuid := gen_random_uuid(); s uuid := gen_random_uuid(); i uuid := gen_random_uuid(); c uuid := gen_random_uuid(); a uuid := gen_random_uuid(); h uuid := gen_random_uuid(); r uuid; l uuid; x text;
begin
  insert into profiles values (s, 'store', false), (i, 'insp', false), (c, 'cons', false), (a, 'admin', true);
  insert into master_projects values (p);
  insert into mtl_project_roles values (p, s, 'storekeeper'), (p, i, 'inspector'), (p, h, 'storekeeper');
  update mtl_project_roles set active = false where user_id = h;
  insert into master_project_team values (p, i, 'site_supervisor'), (p, c, 'supervision_head'), (p, s, 'contractor_rep'), (p, null, 'supervision_head'), (gen_random_uuid(), h, 'supervision_head');
  insert into mtl_warehouse_receipts (master_project_id, receipt_number) values (p, 'MRS-0001') returning id into r;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received) values (r, p, 100) returning id into l;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, condition) values (r, p, 5, 'damaged');
  perform set_config('t.uid', s::text, true);
  perform fails(format('select mtl_mrs_sign(%L, ''storekeeper'')', r), 'mrs_not_inspected');
  perform set_config('t.uid', c::text, true);
  perform fails(format('select mtl_inspect_part(%L, 60)', l), 'not_allowed');
  perform set_config('t.uid', i::text, true);
  perform fails(format('select mtl_inspect_part(%L, 100)', l), 'part_qty_invalid');
  perform mtl_inspect_part(l, 60);
  assert (select array_agg(quantity_received || inspection_status order by quantity_received) from mtl_warehouse_lines where receipt_id = r and condition = 'ok') = array['40rejected', '60accepted'];
  perform fails(format('select mtl_mrs_sign(%L, ''storekeeper'')', r), 'not_allowed');
  perform set_config('t.uid', a::text, true);
  perform fails(format('select mtl_mrs_sign(%L, ''supervisor'')', r), 'not_allowed');
  perform set_config('t.uid', s::text, true);
  assert mtl_mrs_sign(r, 'storekeeper') = 'signed';
  perform fails(format('select mtl_mrs_sign(%L, ''storekeeper'')', r), 'mrs_already_signed');
  perform fails(format('select mtl_mrs_sign(%L, ''supervisor'')', r), 'not_allowed');
  assert mtl_mrs_sign(r, 'site_head') = 'signed', 'one person may sign for two positions they hold';
  perform fails(format('update mtl_warehouse_lines set quantity_received = 90 where id = %L', l), 'mrs_locked');
  perform fails(format('insert into mtl_warehouse_lines (receipt_id, quantity_received) values (%L, 1)', r), 'mrs_locked');
  perform fails(format('delete from mtl_warehouse_lines where id = %L', l), 'mrs_locked');
  perform fails(format('delete from mtl_warehouse_receipts where id = %L', r), 'mrs_locked');
  perform fails(format('update mtl_warehouse_receipts set mrs_date = current_date where id = %L', r), 'use_rpc');
  perform fails('insert into mtl_warehouse_receipts (mrs_date) values (current_date)', 'use_rpc');
  perform set_config('t.uid', i::text, true); assert mtl_mrs_sign(r, 'supervisor') = 'signed';
  assert (select mrs_date from mtl_warehouse_receipts where id = r) is null, 'three signatures are not enough';
  perform set_config('t.uid', c::text, true); assert mtl_mrs_sign(r, 'supervision_head') = 'completed';
  assert (select array_agg(role order by role) from mtl_mrs_signers(p)) = array['site_head','storekeeper','supervision_head','supervisor'];
  perform set_config('t.uid', h::text, true);
  perform fails(format('select mtl_mrs_sign(%L, ''storekeeper'')', r), 'not_allowed'); -- role switched off, position in another project
  perform set_config('t.uid', c::text, true);
  assert (select mrs_date from mtl_warehouse_receipts where id = r) = (now() at time zone 'Asia/Tehran')::date;
  perform fails(format('select mtl_mrs_reopen(%L, ''x'')', r), 'not_allowed');
  perform set_config('t.uid', a::text, true);
  perform fails(format('select mtl_mrs_reopen(%L, '' '')', r), 'reason_required');
  perform mtl_mrs_reopen(r, 'wrong quantity');
  assert (select mrs_date from mtl_warehouse_receipts where id = r) is null and not exists (select 1 from mtl_mrs_signatures);
  assert (select count(*) from mtl_audit where action = 'MRS_REOPEN' and new_row ->> 'reason' = 'wrong quantity') = 1;
  update mtl_warehouse_lines set quantity_received = 90 where id = l;
  perform set_config('t.uid', s::text, true); perform mtl_mrs_sign(r, 'storekeeper');
  delete from master_projects where id = p; -- removing the project still works
  assert not exists (select 1 from mtl_warehouse_receipts);
  raise notice 'MRS signature: ok';
end $t$;
