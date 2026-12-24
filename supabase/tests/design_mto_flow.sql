-- The design MTO matching (material/015) on an EMPTY local database: stand-ins, the migration twice, the checks. Never on the real database.
--   createdb design_test && psql -d design_test -v ON_ERROR_STOP=1 -f supabase/tests/design_mto_flow.sql
create schema auth;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table master_projects (id uuid primary key);
create table t_member (project_id uuid, user_id uuid, can_edit boolean);
create function is_admin_user() returns boolean language sql stable as $$ select false $$;
create function rasta_user_can_access_master_project(p uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from t_member where project_id = p and user_id = auth.uid()) $$;
create function mtl_allows(p uuid, a text) returns boolean language sql stable security definer as $$ select exists (select 1 from t_member where project_id = p and user_id = auth.uid() and can_edit and a = 'edit_items') $$;
create function mtl_audit_trg() returns trigger language plpgsql as $$ begin return coalesce(new, old); end $$;
create table mtl_groups (id uuid primary key default gen_random_uuid(), code text, title text, sort int);
create table mtl_materials (id uuid primary key default gen_random_uuid(), master_project_id uuid references master_projects (id) on delete cascade, material_code text default '', description text default '', size text default '', rating text default '', spec text default '', unit text default 'EA', facility text default '', need_date date, group_id uuid,
  mto_quantity numeric not null default 0, contract_qty numeric, detail_qty numeric check (detail_qty >= 0), detail_status text not null default 'none', detail_spec text, detail_unit text, detail_code text, detail_location text);
create function mtl_materials_base_trg() returns trigger language plpgsql as $$ begin new.mto_quantity := coalesce(new.contract_qty, new.detail_qty, new.mto_quantity, 0); return new; end $$;
create trigger b before insert or update on mtl_materials for each row execute function mtl_materials_base_trg();
grant select on mtl_materials to authenticated;
\ir ../material/015_design_mto_matching.sql
\ir ../material/015_design_mto_matching.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function dq(m uuid) returns text language sql as $$ select coalesce(detail_qty::float::text, '-') || '/' || coalesce(contract_qty::float::text, '-') from mtl_materials where id = m $$;
create function ln(id uuid, sig text, q numeric, links jsonb default '[]') returns jsonb language sql as $$ select jsonb_build_object('id', id, 'sig', sig, 'qty', q, 'description', sig, 'unit', 'EA', 'how', 'auto', 'links', links) $$;
create function lk(m uuid, q numeric, f numeric default 1) returns jsonb language sql as $$ select jsonb_build_object('material_id', m, 'qty', q, 'factor', f) $$;
do $t$
declare p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); u uuid := gen_random_uuid(); w uuid := gen_random_uuid(); a uuid; b uuid; c uuid; o uuid; x uuid; r uuid; r2 uuid; r3 uuid; l uuid[] := array(select gen_random_uuid() from generate_series(1, 9));
begin
  insert into master_projects values (p), (p2); insert into t_member values (p, u, true), (p, w, false), (p2, u, true);
  insert into mtl_materials (master_project_id, description, contract_qty) values (p, 'valve', 30) returning id into a;
  insert into mtl_materials (master_project_id, description, mto_quantity) values (p, 'old row', 20) returning id into b;
  insert into mtl_materials (master_project_id, description, contract_qty, unit) values (p, 'pipe', 100, 'm') returning id into c;
  insert into mtl_materials (master_project_id, description, contract_qty) values (p2, 'other project', 1) returning id into x;
  perform set_config('t.uid', w::text, true);
  perform fails(format('select mtl_design_import(%L, '''', ''0'', '''', true, ''[{}]'')', p), 'not_allowed');
  perform set_config('t.uid', u::text, true);
  perform fails(format('select mtl_design_import(%L, '''', '' '', '''', true, ''[{}]'')', p), 'design_rev_required');
  perform fails(format('select mtl_design_import(%L, '''', ''0'', '''', true, %L)', p, jsonb_build_array(ln(gen_random_uuid(), 's', 1, jsonb_build_array(lk(x, 1))))), 'not_found');
  -- three places of one valve, one unclear row, two rows of something the contract does not have
  r := mtl_design_import(p, '', '0', 'd.xlsx', true, jsonb_build_array(ln(l[1], 'v', 10, jsonb_build_array(lk(a, 10))), ln(l[2], 'v', 12, jsonb_build_array(lk(a, 12))), ln(l[3], 'v', 13, jsonb_build_array(lk(a, 13))), ln(l[4], 'pipe joint', 4), ln(l[5], 'tee', 2), ln(l[6], 'tee', 4)));
  assert dq(a) = '-/30', 'a draft changes nothing';
  perform fails(format('select mtl_design_import(%L, '''', ''0'', '''', true, %L)', p, jsonb_build_array(ln(gen_random_uuid(), 's', 1))), 'design_rev_exists');
  perform fails(format('select mtl_design_activate(%L)', r), 'design_open_lines');
  perform fails(format('select mtl_design_decide(%L, %L)', r, jsonb_build_array(jsonb_build_object('line_id', l[4], 'state', 'linked', 'links', jsonb_build_array(lk(c, 3, 12))))), 'design_split_wrong');
  perform mtl_design_decide(r, jsonb_build_array(jsonb_build_object('line_id', l[4], 'state', 'linked', 'links', jsonb_build_array(lk(c, 4, 12))), jsonb_build_object('line_id', l[5], 'state', 'outside'), jsonb_build_object('line_id', l[6], 'state', 'outside')));
  perform mtl_design_activate(r);
  assert dq(a) = '35/30', 'three places add up: ' || dq(a); assert dq(c) = '48/100', 'joints became metres'; assert dq(b) = '0/20', 'not in the whole design, the old contract quantity is kept: ' || dq(b);
  select id into o from mtl_materials where description = 'tee'; assert dq(o) = '6/-', 'one new item for both rows';
  perform fails(format('select mtl_design_activate(%L)', r), 'not_pending'); perform fails(format('select mtl_design_discard(%L)', r), 'not_pending');
  -- a correction on the current revision is counted at once
  perform mtl_design_decide(r, jsonb_build_array(jsonb_build_object('line_id', l[3], 'state', 'linked', 'links', jsonb_build_array(lk(a, 3), lk(b, 10)))));
  assert dq(a) = '25/30' and dq(b) = '10/20';
  perform fails(format('select mtl_design_decide(%L, %L)', r, jsonb_build_array(jsonb_build_object('line_id', l[3], 'state', 'open'))), 'design_open_lines');
  -- another part adds to the same items; the same outside goods do not become a second item
  r2 := mtl_design_import(p, 'ST2', '0', '', false, jsonb_build_array(ln(l[7], 'v', 5, jsonb_build_array(lk(a, 5))), ln(l[8], 'tee', 1)));
  perform mtl_design_decide(r2, jsonb_build_array(jsonb_build_object('line_id', l[8], 'state', 'outside'))); perform mtl_design_activate(r2);
  assert dq(a) = '30/30' and dq(o) = '7/-' and (select count(*) from mtl_materials where description = 'tee') = 1;
  update mtl_materials set detail_status = 'final' where id in (a, c);
  -- the next revision of the first part replaces it
  r3 := mtl_design_import(p, '', '1', '', true, jsonb_build_array(ln(l[9], 'v', 25, jsonb_build_array(lk(a, 25))))); perform mtl_design_activate(r3);
  assert dq(a) = '30/30' and dq(c) = '0/100' and dq(o) = '1/-', dq(a) || dq(c) || dq(o);
  assert (select detail_status from mtl_materials where id = a) = 'final' and (select detail_status from mtl_materials where id = c) = 'draft', 'only a changed quantity loses «final»';
  assert (select status from mtl_design_revisions where id = r) = 'superseded'; perform fails(format('select mtl_design_decide(%L, ''[]'')', r), 'design_superseded');
  -- reading: members only; writing directly: nobody
  set local role authenticated;
  assert (select count(*) from mtl_design_lines) = 9 and (select count(*) from mtl_design_links) = 10, (select count(*) from mtl_design_links)::text;
  perform fails(format('update mtl_design_links set qty = 0 where material_id = %L', a), 'permission denied'); perform fails(format('select mtl_design_recalc(%L)', p), 'permission denied');
  perform set_config('t.uid', gen_random_uuid()::text, true);
  assert (select count(*) from mtl_design_lines) = 0 and (select count(*) from mtl_design_links) = 0 and (select count(*) from mtl_design_revisions) = 0;
  reset role;
  delete from master_projects where id = p; assert not exists (select 1 from mtl_design_links);
  raise notice 'design MTO: ok';
end $t$;
