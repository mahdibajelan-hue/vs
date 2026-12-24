-- The places of design rows (material/017) on an EMPTY local database: stand-ins, 015 and 017 twice, the checks. Never on the real database.
--   createdb places_test && psql -d places_test -v ON_ERROR_STOP=1 -f supabase/tests/design_places_flow.sql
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
create function mtl_can_configure() returns boolean language sql stable as $$ select false $$;
create table mtl_audit (id bigserial primary key, table_name text, row_id uuid, master_project_id uuid, action text, old_row jsonb, new_row jsonb);
create function mtl_audit_trg() returns trigger language plpgsql as $$ begin return coalesce(new, old); end $$;
create table mtl_groups (id uuid primary key default gen_random_uuid(), code text, title text, sort int);
create table mtl_materials (id uuid primary key default gen_random_uuid(), master_project_id uuid references master_projects (id) on delete cascade, material_code text default '', description text default '', size text default '', rating text default '', spec text default '', unit text default 'EA', facility text default '', need_date date, group_id uuid,
  mto_quantity numeric not null default 0, contract_qty numeric, detail_qty numeric check (detail_qty >= 0), detail_status text not null default 'none');
create function mtl_materials_base_trg() returns trigger language plpgsql as $$ begin new.mto_quantity := coalesce(new.contract_qty, new.detail_qty, new.mto_quantity, 0); return new; end $$;
create trigger b before insert or update on mtl_materials for each row execute function mtl_materials_base_trg();
grant select on mtl_materials to authenticated;
\ir ../material/015_design_mto_matching.sql
\ir ../material/015_design_mto_matching.sql

\ir ../material/017_design_places.sql
\ir ../material/017_design_places.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function dq(m uuid) returns text language sql as $$ select coalesce(detail_qty::float::text, '-') || '/' || coalesce(contract_qty::float::text, '-') from mtl_materials where id = m $$;
create function ln(id uuid, sig text, q numeric, links jsonb default '[]') returns jsonb language sql as $$ select jsonb_build_object('id', id, 'sig', sig, 'qty', q, 'description', sig, 'unit', 'EA', 'how', 'auto', 'links', links) $$;
create function lk(m uuid, q numeric, f numeric default 1) returns jsonb language sql as $$ select jsonb_build_object('material_id', m, 'qty', q, 'factor', f) $$;
create function pl(q numeric, st text, line text default '', pid text default '') returns jsonb language sql as $$ select jsonb_build_object('qty', q, 'facility', st, 'pipeline_no', line, 'pid_number', pid) $$;
do $t$
declare p uuid := gen_random_uuid(); u uuid := gen_random_uuid(); w uuid := gen_random_uuid(); a uuid; b uuid; o uuid; r uuid; l uuid[] := array(select gen_random_uuid() from generate_series(1, 4)); it jsonb;
begin
  insert into master_projects values (p); insert into t_member values (p, u, true), (p, w, false);
  insert into mtl_materials (master_project_id, description, contract_qty) values (p, 'valve', 30) returning id into a;
  insert into mtl_materials (master_project_id, description, contract_qty) values (p, 'pipe', 100) returning id into b;
  perform set_config('t.uid', u::text, true);
  r := mtl_design_import(p, '', '0', '', true, jsonb_build_array(ln(l[1], 'v', 10, jsonb_build_array(lk(a, 7), lk(b, 3, 6))), ln(l[2], 'tee', 12)));
  perform mtl_design_decide(r, jsonb_build_array(jsonb_build_object('line_id', l[2], 'state', 'outside'))); perform mtl_design_activate(r);
  select id into o from mtl_materials where description = 'tee';
  update mtl_materials set detail_status = 'final' where id in (a, o);
  assert dq(a) = '7/30' and dq(b) = '18/100' and dq(o) = '12/-';
  -- one row that is really two places
  it := jsonb_build_array(jsonb_build_object('line_id', l[2], 'places', jsonb_build_array(pl(6, ' in ', '24-101', 'D-1'), pl(6, 'out', '24-201', 'D-2'))));
  perform set_config('t.uid', w::text, true); perform fails(format('select mtl_design_place(%L)', it), 'not_allowed');
  perform set_config('t.uid', u::text, true);
  assert mtl_design_place(it) = 2;
  assert (select string_agg(facility || ':' || qty::float || ':' || pid_number, ',' order by facility) from mtl_design_lines where revision_id = r and sig = 'tee') = 'in:6:D-1,out:6:D-2';
  assert (select count(*) from mtl_audit where row_id = o) = 1, 'seen in the history of the item';
  -- thirds of a row that is shared by two items: not a grain is lost, also after the sums are done again
  perform mtl_design_place(jsonb_build_array(jsonb_build_object('line_id', l[1], 'places', jsonb_build_array(pl(3, 'in'), pl(3, 'mid'), pl(4, 'out')))));
  assert (select sum(qty) from mtl_design_links where material_id = a) = 7 and (select sum(qty * factor) from mtl_design_links where material_id = b) = 18;
  assert not exists (select 1 from mtl_design_lines x where revision_id = r and abs(x.qty - (select sum(k.qty) from mtl_design_links k where k.line_id = x.id)) > 0.000001), 'links add up to the row';
  perform mtl_design_recalc(p);
  assert dq(a) = '7/30' and dq(b) = '18/100' and dq(o) = '12/-' and (select count(*) from mtl_materials where detail_status = 'final') = 2, 'a final item stays final';
  -- what is refused
  perform fails(format('select mtl_design_place(%L)', jsonb_build_array(jsonb_build_object('line_id', l[2], 'places', jsonb_build_array(pl(5, 'in'))))), 'design_place_sum');
  perform fails(format('select mtl_design_place(%L)', jsonb_build_array(jsonb_build_object('line_id', l[2], 'places', jsonb_build_array(pl(6, 'in'), pl(0, 'x'))))), 'design_place_sum');
  perform fails(format('select mtl_design_place(%L)', jsonb_build_array(jsonb_build_object('line_id', l[2], 'places', '[]'::jsonb))), 'design_place_sum');
  perform fails(format('select mtl_design_place(%L)', jsonb_build_array(jsonb_build_object('line_id', l[2]))), 'design_place_sum');
  perform fails(format('select mtl_design_place(%L)', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'places', '[]'::jsonb))), 'not_found');
  perform fails('select mtl_design_place(null)', 'no_sources');
  -- a renamed station
  assert mtl_design_rename_place(p, 'facility', 'in', 'inlet') = 2 and mtl_design_rename_place(p, 'warehouse', 'in', 'x') = 0;
  perform set_config('t.uid', w::text, true); perform fails(format('select mtl_design_rename_place(%L, ''facility'', ''inlet'', ''in'')', p), 'not_allowed'); perform set_config('t.uid', u::text, true);
  -- an old revision is history
  r := mtl_design_import(p, '', '1', '', true, jsonb_build_array(ln(l[3], 'v', 7, jsonb_build_array(lk(a, 7))))); perform mtl_design_activate(r);
  perform fails(format('select mtl_design_place(%L)', it), 'design_superseded');
end $t$;
do $$ begin if has_function_privilege('anon', 'mtl_design_place(jsonb)', 'execute') then raise exception 'anon can call it'; end if; end $$;
\ir ../material/rollback/017_design_places.sql
\echo design places ok
