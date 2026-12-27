-- The file of the goods (material/026) on an EMPTY local database: small stand-ins, the real 021, 023 and 026 (twice), a valve from its ITP to its Final Book with
-- seven accounts, every way round a Hold that must be refused, and the rollback. Never on the real database.
--   createdb dossier_test && psql -d dossier_test -v ON_ERROR_STOP=1 -f supabase/tests/goods_dossier_flow.sql
\set QUIET on
set client_min_messages = warning;
create schema auth; create schema storage;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
grant usage on schema public, auth, storage to authenticated; grant execute on function auth.uid() to authenticated;
create table storage.buckets (id text); create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security; grant select, insert on storage.objects to authenticated;
create table profiles (id uuid primary key, full_name text, is_admin boolean default false);
alter table profiles enable row level security; create policy p on profiles for select to authenticated using (true); grant select on profiles to authenticated;
create table master_projects (id uuid primary key, official_name text);
create table master_project_team (project_id uuid, user_id uuid, position_key text);
create table mtl_project_roles (project_id uuid, user_id uuid, role text, active boolean default true);
create function is_admin_user() returns boolean language sql stable security definer as $$ select coalesce((select is_admin from profiles where id = auth.uid()), false) $$;
create function rasta_user_can_access_master_project(p uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from master_project_team where project_id = p and user_id = auth.uid()) or exists (select 1 from mtl_project_roles where project_id = p and user_id = auth.uid() and active) $$;
create table rasta_user_module_access (user_id uuid, module_key text, has_access boolean, updated_by uuid, expires_at timestamptz);
create table rasta_modules (key text, is_active boolean default true); insert into rasta_modules values ('material'), ('execution');
create function um_module_open_for(p_user uuid, p_module text, p_strict boolean default false) returns boolean language sql stable security definer as $$ select is_admin_user() or not exists (select 1 from rasta_user_module_access a where a.user_id = p_user and a.module_key = p_module and a.has_access = false) $$;
create function app_module_open(p_module text) returns boolean language sql stable security definer as $$
  select auth.uid() is null or um_module_open_for(auth.uid(), p_module, true)
$$;
create function rasta_my_accessible_modules() returns table (module_key text) language sql stable security definer as $$
  select m.key
  from rasta_modules m
  where m.is_active $$;
create function my_material_notifications() returns jsonb language plpgsql stable as $$
declare v jsonb := '[]'::jsonb;
begin
  return v;
end $$;
create function mtl_can_configure() returns boolean language sql stable security definer as $$ select auth.uid() is not null and (is_admin_user() or exists (select 1 from mtl_project_roles where user_id = auth.uid() and role = 'manager')) $$;
create function mtl_allows(p uuid, a text) returns boolean language sql stable security definer as $$ select is_admin_user() or exists (select 1 from mtl_project_roles r where r.project_id = p and r.user_id = auth.uid() and (r.role = 'manager' or r.role = 'contractor' and a in ('submit_stage','edit_packages') or r.role = 'consultant' and a = 'decide_discrepancy' or r.role = 'employer' and a in ('approve_stage','decide_discrepancy'))) $$;
create function esg_step_up() returns jsonb language sql stable as $$ select case when current_setting('t.code', true) = '1' then '{}'::jsonb end $$;
create function mtl_sign_code() returns void language plpgsql stable as $$ begin if esg_step_up() is null then raise exception 'step_up_required'; end if; end $$;
create function mtl_file_project(p_name text) returns uuid language sql immutable as $f$ select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then split_part(p_name, '/', 1)::uuid end $f$;
create function mtl_audit_trg() returns trigger language plpgsql as $$ begin return coalesce(new, old); end $$;
create function esg_sha256(t text) returns text language sql immutable as $$ select md5(t) $$;
create function esg_light_now(p_table text, p_id uuid) returns jsonb language plpgsql stable security definer as $f$
declare o jsonb;
begin
  if p_table = 'none' then
    return null;
  end if;
  return o;
end $f$;
create table ex_ncr (id uuid primary key default gen_random_uuid(), project_id uuid, seq int, code text, kind text, severity text, description text, disposition text, status text default 'open', rca_required boolean default false, created_by uuid default auth.uid(), created_at timestamptz default now(), closed_at timestamptz);
create table ex_ncr_events (ncr_id uuid, kind text, from_status text, to_status text, note text);
create function ex_ncr_log(uuid, text, text, text, text) returns void language sql as $$ insert into ex_ncr_events values ($1, $2, $3, $4, $5) $$;
create table mtl_materials (id uuid primary key default gen_random_uuid(), master_project_id uuid, description text, unit text default 'عدد');
create table mtl_purchase_orders (id uuid primary key default gen_random_uuid(), master_project_id uuid, po_number text, po_date date default current_date, status text default 'issued', package_id uuid, is_demo boolean default false, created_by uuid default auth.uid());
create table mtl_po_lines (id uuid primary key default gen_random_uuid(), po_id uuid references mtl_purchase_orders (id) on delete cascade, material_id uuid, quantity_ordered numeric);
create table mtl_manufacturing (id uuid primary key default gen_random_uuid(), po_line_id uuid references mtl_po_lines (id) on delete cascade, status text default 'not_started', actual_ready_date date, fat_date date, created_by uuid default auth.uid(), updated_by uuid, updated_at timestamptz default now());
create table mtl_release_notes (id uuid primary key default gen_random_uuid(), master_project_id uuid, release_number text, release_date date default current_date, po_id uuid references mtl_purchase_orders (id) on delete set null, notes text default '', created_by uuid default auth.uid());
create table mtl_release_lines (id uuid primary key default gen_random_uuid(), release_id uuid references mtl_release_notes (id) on delete cascade, material_id uuid, quantity_released numeric);
create table mtl_shipments (id uuid primary key default gen_random_uuid(), master_project_id uuid, shipment_number text, shipment_date date default current_date, status text default 'planned', created_by uuid default auth.uid());
create table mtl_shipment_lines (id uuid primary key default gen_random_uuid(), shipment_id uuid references mtl_shipments (id) on delete cascade, material_id uuid, quantity_shipped numeric, employer_item_id uuid);
create table mtl_warehouse_receipts (id uuid primary key default gen_random_uuid(), master_project_id uuid, receipt_number text, receipt_date date default current_date, po_id uuid, shipment_id uuid, created_by uuid default auth.uid());
create table mtl_warehouse_lines (id uuid primary key default gen_random_uuid(), receipt_id uuid references mtl_warehouse_receipts (id) on delete cascade, material_id uuid, quantity_received numeric, condition text default 'ok', inspection_status text default 'pending', inspected_at timestamptz, inspect_report text default '', employer_item_id uuid);
create table mtl_package_items (id uuid primary key default gen_random_uuid(), package_id uuid, material_id uuid, qty numeric, created_at timestamptz default clock_timestamp());
create table mtl_item_stages (id uuid primary key default gen_random_uuid(), item_id uuid references mtl_package_items (id) on delete cascade, stage_key text, applicable boolean default true, weight numeric default 10, status text default 'pending', actual_date date, done_qty numeric,
  approved_qty numeric not null default 0, evidence_url text default '', evidence_note text default '', submitted_by uuid, submitted_at timestamptz, reviewed_by uuid, reviewed_at timestamptz, reject_reason text default '');
\ir ../material/021_third_party_inspection.sql
\ir ../material/023_order_track.sql
\ir ../material/026_goods_dossier.sql
\ir ../material/026_goods_dossier.sql
\ir ../material/027_dossier_open_to_all_hands.sql
\ir ../material/027_dossier_open_to_all_hands.sql
\ir ../material/rollback/027_dossier_open_to_all_hands.sql
\ir ../material/027_dossier_open_to_all_hands.sql
\ir ../material/028_who_arranges_inspection.sql
\ir ../material/028_who_arranges_inspection.sql
\ir ../material/rollback/028_who_arranges_inspection.sql
\ir ../material/028_who_arranges_inspection.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function act(n int, code text default '') returns void language sql as $$ select set_config('t.uid', case when n = 0 then '' else u(n)::text end, false), set_config('t.code', code, false) $$;
create function f(name text, extra jsonb default '{}') returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('path', u(90) || '/' || name, 'name', name) || extra) $$;
create function pt(d uuid, no text) returns uuid language sql as $$ select p.id from mtl_itp_points p join mtl_itps i on i.id = p.itp_id where i.dossier_id = d and i.status = 'approved' and p.item_no = no $$;
create function res(p uuid, r text, n text default 'شرح') returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('point', p, 'result', r, 'note', n)) $$;
create function rep(r jsonb) returns jsonb language sql as $$ select jsonb_build_object('visited_on', current_date, 'report_no', 'R-1', 'note', 'خلاصهٔ گزارش', 'files', f('report.pdf'), 'results', r) $$;
create function req(d uuid, variadic p uuid[]) returns uuid language sql as $$ select mtl_dossier_request(d, null, jsonb_build_object('points', to_jsonb(p), 'wanted_on', current_date + 5, 'place', 'کارخانه', 'files', f('doc.pdf'))) $$;
-- 1 contractor, 2 consultant, 3 employer, 4 project manager, 5 inspector, 6 another inspector, 7 administrator, 8 stranger, 9 second consultant
insert into profiles select u(n), 'شخص ' || n, n = 7 from generate_series(1, 9) n;
insert into master_projects values (u(90), 'پروژه'), (u(91), 'پروژهٔ دیگر');
insert into mtl_project_roles values (u(90), u(1), 'contractor'), (u(90), u(2), 'consultant'), (u(90), u(9), 'consultant'), (u(90), u(3), 'employer');
insert into master_project_team values (u(90), u(4), 'project_manager');
insert into mtl_materials values (u(20), u(90), 'شیر توپی', 'عدد'), (u(21), u(90), 'فلنج', 'عدد');
insert into mtl_purchase_orders (id, master_project_id, po_number) values (u(30), u(90), 'PO-1');
insert into mtl_po_lines (id, po_id, material_id, quantity_ordered) values (u(40), u(30), u(20), 4), (u(41), u(30), u(21), 10);
create table k (n text primary key, id uuid);
create function id(x text) returns uuid language sql stable as $$ select id from k where n = x $$;
create function plan(crit text default 'c') returns jsonb language sql as $$ select jsonb_build_array(
  jsonb_build_object('stage','1','stageTitle','اسناد','no','1.1','title','WPS','m','H','c','R','t','A/R','papers',jsonb_build_array('WPS')),
  jsonb_build_object('stage','1','stageTitle','اسناد','no','1.2','title','پایش','m','H','c','M','t',''),
  jsonb_build_object('stage','2','stageTitle','مواد','no','2.1','title','ابعادی','m','H','c','R','t','W'),
  jsonb_build_object('stage','3','stageTitle','آزمون','no','3.1','title','فشار','criteria',crit,'m','H','c','R','t','H'),
  jsonb_build_object('stage','3','stageTitle','آزمون','no','3.2','title','عملکرد','m','H','c','W','t','H'),
  jsonb_build_object('stage','4','stageTitle','نهایی','no','4.1','title','Release Note','m','H','c','R','t','H','release',true),
  jsonb_build_object('stage','5','stageTitle','حمل','no','5.1','title','بسته‌بندی','m','H','c','R','t','R')) $$;

-- who hires the inspector: the contractor unless the project says otherwise; what follows is the way of the consultant
do $$ begin
  perform act(1); if mtl_tpi_rule(u(90))->>'arranger' <> 'contractor' or (mtl_tpi_rule(u(90))->>'can')::boolean then raise exception 'default rule'; end if;
  perform fails('select mtl_tpi_rule_save(u(90), ''contractor'')', 'not_allowed'); perform act(2); perform fails('select mtl_tpi_rule_save(u(90), ''consultant'')', 'not_allowed');
  perform act(4); perform mtl_tpi_rule_save(u(90), 'consultant', 'پیمان'); perform act(1); perform fails('select mtl_inspector_people(u(90), ''abc'')', 'not_allowed');
end $$;
do $$ declare d uuid; i uuid; v uuid; w uuid; r uuid; j jsonb; begin
  -- ── nobody reads or writes the tables themselves
  perform fails('set local role authenticated; update mtl_itp_points set status = ''passed''', 'permission denied');
  perform fails('set local role authenticated; select * from mtl_dossiers', 'permission denied');
  perform fails('set local role authenticated; select mtl_visit_close(null, ''release'', '''')', 'permission denied');
  -- ── the library
  perform act(1); v := mtl_itp_template_save(null, jsonb_build_object('title', 'BALL VALVE', 'code', 'T-01', 'points', plan())); insert into k values ('tpl', v);
  perform fails('select mtl_itp_template_save(null, jsonb_build_object(''title'', ''x'', ''points'', ''[]''::jsonb))', 'itp_empty');
  perform fails('select mtl_itp_template_save(null, jsonb_build_object(''title'', ''x'', ''points'', plan() || plan()))', 'itp_no_twice');
  perform fails('select mtl_itp_template_save(null, jsonb_build_object(''title'', ''x'', ''points'', jsonb_build_array(jsonb_build_object(''stage'', ''1'', ''no'', ''1'', ''title'', ''a'', ''t'', ''X''))))', 'itp_row_invalid');
  perform fails('select mtl_itp_template_step(id(''tpl''), ''approve'', ''{"ref": "x"}'')', 'not_allowed');
  perform fails('select mtl_dossier_open(u(90), jsonb_build_object(''po_id'', u(30), ''material_id'', u(20), ''qty'', 1, ''template_id'', id(''tpl'')))', 'template_not_approved');
  perform act(7); perform fails('select mtl_itp_template_step(id(''tpl''), ''approve'')', 'approval_ref_required'); perform mtl_itp_template_step(v, 'approve', '{"ref": "نامه ۱۲"}');
  perform act(1); perform fails('select mtl_itp_template_save(id(''tpl''), jsonb_build_object(''title'', ''x'', ''points'', plan()))', 'itp_locked');
  -- ── the dossier
  perform act(8); perform fails('select mtl_dossier_open(u(90), jsonb_build_object(''po_id'', u(30), ''material_id'', u(20)))', 'side_maker');
  -- the employer or the administrator may open the file and prepare its plan; approving stays with the parties
  foreach i in array array[u(3), u(7)] loop
    perform act(right(i::text, 2)::int); d := mtl_dossier_open(u(90), jsonb_build_object('po_id', u(30), 'material_id', u(20), 'qty', 1, 'template_id', v, 'points', (select points || jsonb_build_array(points->0 || '{"no": "B1.1", "stage": "B1"}') from mtl_itp_templates where id = v)));
    if (select count(*) from mtl_itp_points p join mtl_itps x on x.id = p.itp_id where x.dossier_id = d) <> 8 or not mtl_dossier_get(d)->'sides' ? 'maker' then raise exception 'maker'; end if;
    perform mtl_itp_step((select id from mtl_itps where dossier_id = d), 'submit');
    if (select prepared_by from mtl_itps where dossier_id = d) <> i then raise exception 'sender'; end if;
    perform act(7); perform fails(format('select mtl_itp_step(%L, ''review'')', (select id from mtl_itps where dossier_id = d)), 'side_consultant');
    perform act(2); perform mtl_itp_step((select id from mtl_itps where dossier_id = d), 'review');
    perform act(3, '1'); if i = u(3) then perform fails(format('select mtl_itp_approve(%L, ''{"authority": "x"}'')', (select id from mtl_itps where dossier_id = d)), 'separation_of_duties'); end if;
    perform act(0); perform act(2); perform mtl_dossier_cancel(d, 'آزمون');
  end loop;
  if (mtl_dossier_setup(u(90))->>'can_make')::boolean is not true or (mtl_dossier_setup(u(90))->>'orders')::int < 1 or jsonb_array_length(mtl_dossier_setup(u(90))->'manager') <> 1 then raise exception 'setup %', mtl_dossier_setup(u(90)); end if;
  perform act(1); perform fails('select mtl_dossier_open(u(90), jsonb_build_object(''po_id'', u(30), ''material_id'', u(20), ''qty'', 5))', 'dossier_qty');
  d := mtl_dossier_open(u(90), jsonb_build_object('po_id', u(30), 'material_id', u(20), 'serials', '["S1","S2"]'::jsonb, 'template_id', v, 'manufacturer', 'سازنده')); insert into k values ('d', d);
  if (select count(*) from mtl_dossiers where status = 'open') <> 2 or (select count(*) from mtl_itp_points p join mtl_itps x on x.id = p.itp_id join mtl_dossiers y on y.id = x.dossier_id where y.status = 'open') <> 14 then raise exception 'two serials, two dossiers'; end if;
  perform fails('select mtl_dossier_open(u(90), jsonb_build_object(''po_id'', u(30), ''material_id'', u(20), ''serials'', ''["S1"]''::jsonb))', 'serial_used');
  perform fails('delete from mtl_purchase_orders where id = u(30)', 'order_has_records'); perform fails('update mtl_po_lines set quantity_ordered = 1 where id = u(40)', 'dossier_qty');
  -- ── its ITP: prepared, reviewed, approved by three people
  select id into i from mtl_itps where dossier_id = d; insert into k values ('itp', i);
  perform fails('select req(id(''d''), (select id from mtl_itp_points where itp_id = id(''itp'') and item_no = ''1.1''))', 'itp_not_approved');
  perform mtl_itp_step(i, 'submit'); perform fails('select mtl_itp_save(id(''d''), id(''itp''), jsonb_build_object(''points'', plan()))', 'itp_locked');
  perform act(3, '1'); perform fails('select mtl_itp_approve(id(''itp''), ''{"authority": "x"}'')', 'not_pending'); perform fails('select mtl_itp_step(id(''itp''), ''review'')', 'side_consultant');
  perform act(2); perform mtl_itp_step(i, 'review'); perform fails('select mtl_itp_approve(id(''itp''), ''{"authority": "x"}'')', 'side_employer');
  perform act(3); perform fails('select mtl_itp_approve(id(''itp''), ''{"authority": "x"}'')', 'step_up_required');
  perform act(3, '1'); perform mtl_itp_approve(i, '{"authority": "امور فنی"}');
  -- ── goods under control: no free visit, no release note by hand, no shipment
  perform act(1); perform fails('select mtl_inspection_save(u(90), null, jsonb_build_object(''req_no'', ''F-1'', ''po_id'', u(30), ''items'', jsonb_build_array(jsonb_build_object(''material_id'', u(20), ''qty'', 1)), ''scope'', ''s'', ''manufacturer'', ''m'', ''place'', ''p'', ''wanted_on'', current_date))', 'use_dossier');
  insert into mtl_release_notes (id, master_project_id, po_id, release_number, skip_reason) values (u(50), u(90), u(30), 'RN-hand', 'با نوشتن علت');
  perform fails('insert into mtl_release_lines (release_id, material_id, quantity_released) values (u(50), u(20), 4)', 'dossier_release_only'); -- one valve is controlled, three are not
  insert into mtl_shipments (id, master_project_id, shipment_number, skip_reason, status) values (u(51), u(90), 'SH-1', 'با نوشتن علت', 'in_transit');
  perform fails('insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, po_id) values (u(51), u(20), 4, u(30))', 'dossier_not_released');
  perform fails('insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped) values (u(51), u(20), 1)', 'dossier_name_order');
  insert into mtl_shipment_lines (id, shipment_id, material_id, quantity_shipped, po_id) values (u(60), u(51), u(20), 3, u(30)); perform fails('update mtl_shipment_lines set quantity_shipped = 4 where id = u(60)', 'dossier_not_released');
  insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, po_id) values (u(51), u(21), 10, u(30)); -- goods without a dossier go on as before
  -- ── the order of the stations
  perform fails('select req(id(''d''), pt(id(''d''), ''3.1''))', 'station_locked:1.1'); perform fails('select req(id(''d''), pt(id(''d''), ''1.2''))', 'point_not_asked'); perform fails('select req(id(''d''), pt(id(''d''), ''1.1''))', 'paper_missing:1.1');
  perform fails('select mtl_waiver_request(pt(id(''d''), ''3.1''), jsonb_build_object(''reason'', ''دلیل کافی برای عبور از ایستگاه'', ''files'', f(''w.pdf'')))', 'station_locked');
  perform fails('select mtl_dossier_request(id(''d''), null, jsonb_build_object(''points'', jsonb_build_array(pt(id(''d''), ''1.1'')), ''files'', jsonb_build_array(jsonb_build_object(''path'', u(91) || ''/x'', ''name'', ''x''))))', 'file_invalid');
  v := mtl_dossier_request(d, null, jsonb_build_object('points', jsonb_build_array(pt(d, '1.1')), 'files', f('wps.pdf', '{"paper": "WPS"}'))); insert into k values ('v1', v);
  perform fails('select mtl_dossier_request(id(''d''), null, jsonb_build_object(''points'', jsonb_build_array(pt(id(''d''), ''1.1'')), ''files'', f(''wps.pdf'', ''{"paper": "WPS"}'')))', 'point_busy');
  perform fails('select mtl_visit_step(id(''v1''), ''review'', ''{}'')', 'side_consultant');
  -- papers only: the consultant settles them, a plain acceptance closes at once
  perform act(2); perform fails('select mtl_inspection_step(id(''v1''), ''assign'', ''{"agency": "x", "agreed_on": "2026-01-01"}'')', 'visit_of_dossier');
  perform mtl_visit_step(v, 'review', jsonb_build_object('note', 'بررسی شد', 'results', res(pt(d, '1.1'), 'accepted')));
  if (select status from mtl_inspections where id = v) <> 'closed' or (select status from mtl_itp_points where id = pt(d, '1.1')) <> 'passed' then raise exception 'papers accepted'; end if;
  -- ── a Witness the inspector did not come to
  perform act(1); v := req(d, pt(d, '2.1')); insert into k values ('v2', v);
  perform act(2); perform fails('select mtl_visit_step(id(''v2''), ''review'', jsonb_build_object(''note'', ''n'', ''files'', f(''m.pdf''), ''results'', res(pt(id(''d''), ''2.1''), ''accepted'')))', 'witness_not_due');
  perform act(0); update mtl_inspections set requested_at = now() - interval '9 days', wanted_on = current_date - 2 where id = v; perform act(2);
  perform mtl_visit_step(v, 'review', jsonb_build_object('note', 'با گزارش سازنده', 'files', f('m.pdf'), 'results', res(pt(d, '2.1'), 'accepted')));
  -- ── a Hold: only the inspector it was given to, only with the consultant's confirmation
  perform act(1); v := req(d, pt(d, '3.1'), pt(d, '3.2')); insert into k values ('v3', v);
  perform act(2); perform fails('select mtl_visit_step(id(''v3''), ''review'', jsonb_build_object(''note'', ''n'', ''files'', f(''m.pdf''), ''results'', ''[]''::jsonb))', 'hold_needs_visit');
  perform fails('select mtl_inspector_save(u(90), jsonb_build_object(''user_id'', u(1), ''agency'', ''شرکت''))', 'inspector_conflict');
  w := mtl_inspector_save(u(90), jsonb_build_object('user_id', u(5), 'agency', 'شرکت بازرسی')); insert into k values ('i5', w); insert into k values ('i6', mtl_inspector_save(u(90), jsonb_build_object('user_id', u(6), 'agency', 'شرکت دوم')));
  perform act(5); if jsonb_array_length(mtl_insp_desk()->'visits') <> 0 then raise exception 'nothing before the assignment'; end if;
  perform act(2); perform mtl_visit_step(v, 'assign', jsonb_build_object('inspector', w, 'agreed_on', current_date));
  perform act(6); perform fails('select mtl_insp_report(id(''v3''), rep(res(pt(id(''d''), ''3.1''), ''accepted'')))', 'not_your_visit'); if jsonb_array_length(mtl_insp_desk()->'goods') <> 0 then raise exception 'goods of another inspector'; end if;
  perform act(2); perform fails('select mtl_insp_report(id(''v3''), rep(res(pt(id(''d''), ''3.1''), ''accepted'')))', 'not_your_visit');
  perform act(5); perform fails('select mtl_insp_report(id(''v3''), rep(res(pt(id(''d''), ''3.1''), ''accepted'')))', 'inspection_incomplete'); -- 3.2 is missing
  perform mtl_insp_report(v, rep(res(pt(d, '3.1'), 'rejected', 'نشتی از سیت') || res(pt(d, '3.2'), 'comments', 'پلاک ناخوانا')));
  j := mtl_insp_desk(); if j::text ~ 'analysis|day_rate|payer|unit_price' or jsonb_array_length(j->'goods') <> 1 or j->'goods'->0->'itp'->'points' is null then raise exception 'what the inspector sees'; end if;
  perform fails('select mtl_dossier_get(id(''d''))', 'not_found'); if jsonb_array_length(mtl_dossier_list(u(90))) <> 0 or app_module_open('material') or exists (select 1 from rasta_my_accessible_modules()) then raise exception 'the inspector is closed out of the module'; end if;
  perform act(2); perform fails('select mtl_visit_step(id(''v3''), ''analyse'', ''{"analysis": {"summary": "s", "verdict": "release"}}'')', 'verdict_rejected');
  perform mtl_visit_step(v, 'analyse', '{"analysis": {"summary": "رد تأیید می‌شود", "verdict": "reinspect"}}');
  if (select count(*) from ex_ncr where dossier_id = d and status = 'open') <> 1 or (select count(*) from mtl_remarks where dossier_id = d) <> 2 then raise exception 'NCR and comment'; end if;
  perform fails('select mtl_visit_step(id(''v3''), ''decide'', ''{"decision": "release"}'')', 'side_employer');
  perform act(3); perform fails('select mtl_visit_step(id(''v3''), ''decide'', ''{"decision": "release"}'')', 'verdict_rejected'); perform mtl_visit_step(v, 'decide', '{"decision": "conditional", "note": "۳.۲ پذیرفته، ۳.۱ دوباره"}');
  if (select string_agg(status, ',' order by sort) from mtl_itp_points where itp_id = i) <> 'passed,open,passed,rejected,passed,open,open' then raise exception 'after the visit: %', (select string_agg(status, ',' order by sort) from mtl_itp_points where itp_id = i); end if;
  -- ── a rejected station: corrected, seen again
  perform act(1); perform fails('select req(id(''d''), pt(id(''d''), ''5.1''))', 'station_locked:3.1'); perform fails('select req(id(''d''), pt(id(''d''), ''3.1''))', 'ncr_not_answered');
  perform fails('update ex_ncr set status = ''closed'' where dossier_id = id(''d'')', 'ncr_goods');
  select id into r from mtl_remarks where dossier_id = d and kind = 'ncr'; insert into k values ('ncr', r);
  perform fails('select mtl_remark_step(id(''ncr''), ''answer'', ''{"note": "x"}'')', 'evidence_required'); perform mtl_remark_step(r, 'answer', jsonb_build_object('note', 'سیت تعویض شد', 'files', f('fix.pdf')));
  perform act(2); perform fails('select mtl_remark_step(id(''ncr''), ''close'', ''{"note": "x"}'')', 'ncr_needs_visit');
  perform act(1); v := req(d, pt(d, '3.1')); insert into k values ('v4', v); perform act(2); perform mtl_visit_step(v, 'assign', jsonb_build_object('inspector', w, 'agreed_on', current_date));
  perform act(5); perform mtl_insp_report(v, rep(res(pt(d, '3.1'), 'accepted'))); perform act(2); perform mtl_visit_step(v, 'analyse', '{"analysis": {"summary": "قبول", "verdict": "release"}}');
  if (select status from ex_ncr where dossier_id = d) <> 'closed' or (select status from mtl_itp_points where id = pt(d, '3.1')) <> 'passed' then raise exception 're-inspection'; end if;
  -- ── release: comments, papers and the last station first
  perform act(5, '1'); perform fails('select mtl_release_issue(id(''d''), ''{}'')', 'release_gap:5.1');
  perform act(1); v := mtl_dossier_request(d, null, jsonb_build_object('points', jsonb_build_array(pt(d, '5.1')), 'files', f('pack.pdf'))); perform act(2); perform mtl_visit_step(v, 'review', jsonb_build_object('note', 'ok', 'results', res(pt(d, '5.1'), 'accepted')));
  perform act(5, '1'); perform fails('select mtl_release_issue(id(''d''), ''{}'')', 'release_gap');
  select id into r from mtl_remarks where dossier_id = d and kind = 'comment'; perform act(1); perform mtl_remark_step(r, 'answer', '{"note": "پلاک عوض شد"}'); perform act(2); perform mtl_remark_step(r, 'close', '{"note": "دیده شد"}');
  for r in select x.id from mtl_dossier_docs x where dossier_id = d and before_ship loop perform act(1); perform mtl_book_doc(d, r, 'attach', jsonb_build_object('files', f('d.pdf'))); perform act(2); perform mtl_book_doc(d, r, 'approve'); end loop;
  perform act(6, '1'); perform fails('select mtl_release_issue(id(''d''), ''{}'')', 'not_your_goods'); perform act(5); perform fails('select mtl_release_issue(id(''d''), ''{}'')', 'step_up_required');
  perform act(5, '1'); r := mtl_release_issue(d, '{"note": "آمادهٔ حمل"}'); insert into k values ('rn', r); perform fails('select mtl_release_issue(id(''d''), ''{}'')', 'release_qty');
  perform act(1); perform fails('insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, po_id) values (u(51), u(20), 1, u(30))', 'dossier_not_released'); -- issued is not confirmed
  perform act(2, '1'); perform mtl_release_decide(r, '{"ok": true}');
  perform act(1); insert into mtl_shipment_lines (shipment_id, material_id, quantity_shipped, po_id) values (u(51), u(20), 1, u(30)); perform fails('delete from mtl_release_notes where release_number like ''QD-%''', 'dossier_release_only');
  if mtl_track_done(u(30), u(20), 'inspection') <> 1 or mtl_track_done(u(30), u(20), 'release') <> 1 or (select status from mtl_itp_points where id = pt(d, '4.1')) <> 'passed' then raise exception 'the order follows'; end if;
  -- ── Final Book
  perform act(3, '1'); perform fails('select mtl_book_close(id(''d''), '''')', 'book_not_complete');
  select id into r from mtl_dossier_docs where dossier_id = d and need = 'required' and status = 'missing' order by chapter limit 1; insert into k values ('doc', r);
  perform act(2); perform fails('select mtl_book_doc(id(''d''), id(''doc''), ''need'', ''{"need": "na"}'')', 'reason_required'); perform mtl_book_doc(d, r, 'need', '{"need": "na", "note": "نامربوط"}');
  for r in select x.id from mtl_dossier_docs x where dossier_id = d and need = 'required' and status = 'missing' loop perform act(9); perform mtl_book_doc(d, r, 'attach', jsonb_build_object('files', f('d.pdf'))); perform act(2); perform mtl_book_doc(d, r, 'approve'); end loop;
  if mtl_book_percent(d) <> 100 then raise exception 'percent %', (select jsonb_agg(b) from mtl_book_lines(d) b where need = 'required' and not done); end if;
  perform act(3, '1'); if mtl_book_close(d, 'تحویل') <> 1 then raise exception 'book'; end if;
  if esg_light_now('mtl_dossiers', d)->>'sha256' is null or esg_light_now('mtl_itps', i)->>'sha256' is null or esg_light_now('mtl_dossier_releases', id('rn'))->>'sha256' is null then raise exception 'light marks'; end if;
  perform act(1); perform fails('select mtl_book_doc(id(''d''), id(''doc''), ''attach'', jsonb_build_object(''files'', f(''z.pdf'')))', 'book_locked');
  perform act(3); perform mtl_book_reopen(d, 'مدرک تازه'); perform fails('delete from mtl_dossier_log', 'log_kept'); perform fails('update mtl_dossier_log set note = ''x''', 'log_kept');
  j := mtl_dossier_get(d); if jsonb_array_length(j->'visits') <> 5 or (j->>'percent')::int <> 100 or jsonb_array_length(j->'log') < 30 then raise exception 'the file: % %', jsonb_array_length(j->'visits'), jsonb_array_length(j->'log'); end if;
end $$;

-- ── the second valve: waiver, and a new revision of the plan
do $$ declare d uuid; i uuid; v uuid; w uuid; n uuid; begin
  perform act(1); select id into d from mtl_dossiers where serial = 'S2'; insert into k values ('d2', d); select id into i from mtl_itps where dossier_id = d;
  perform mtl_itp_step(i, 'submit'); perform act(2); perform mtl_itp_step(i, 'review'); perform act(3, '1'); perform mtl_itp_approve(i, '{"authority": "امور فنی"}');
  perform act(1); v := mtl_dossier_request(d, null, jsonb_build_object('points', jsonb_build_array(pt(d, '1.1'), pt(d, '2.1')), 'wanted_on', current_date + 1, 'place', 'ک', 'files', f('wps.pdf', '{"paper": "WPS"}')));
  perform act(2); perform mtl_visit_step(v, 'assign', jsonb_build_object('inspector', id('i6'), 'agreed_on', current_date)); perform act(6); perform mtl_insp_report(v, rep(res(pt(d, '1.1'), 'accepted') || res(pt(d, '2.1'), 'accepted')));
  perform act(2); perform mtl_visit_step(v, 'back', '{"note": "گزارش بی‌امضا"}'); perform act(6); if mtl_insp_desk()->'visits'->0->>'returned' <> 'گزارش بی‌امضا' then raise exception 'returned report'; end if;
  perform mtl_insp_report(v, rep(res(pt(d, '1.1'), 'accepted') || res(pt(d, '2.1'), 'accepted'))); perform act(2); perform mtl_visit_step(v, 'analyse', '{"analysis": {"summary": "قبول", "verdict": "release"}}');
  -- one approval is not enough, and one person does not give both
  perform act(1); perform fails('select mtl_waiver_request(pt(id(''d2''), ''3.1''), ''{"reason": "کوتاه"}'')', 'waiver_reason'); w := mtl_waiver_request(pt(d, '3.1'), jsonb_build_object('reason', 'دستگاه آزمون سازنده تا دو ماه در دسترس نیست', 'files', f('w.pdf'))); insert into k values ('w', w);
  perform act(4, '1'); perform fails('select mtl_waiver_sign(id(''w''), ''{"ok": true, "note": "x"}'')', 'side_consultant');
  perform act(7, '1'); perform fails('select mtl_waiver_sign(id(''w''), ''{"ok": true, "note": "x"}'')', 'side_consultant');
  perform act(2); perform fails('select mtl_waiver_sign(id(''w''), ''{"ok": true, "note": "x"}'')', 'step_up_required'); perform act(2, '1'); perform mtl_waiver_sign(w, '{"ok": true, "note": "با شرط آزمون در سایت"}');
  if (select status from mtl_itp_points where id = pt(d, '3.1')) <> 'open' then raise exception 'one approval passed a Hold'; end if;
  perform fails('select mtl_waiver_sign(id(''w''), ''{"ok": true, "note": "x"}'')', 'side_manager'); perform act(3, '1'); perform fails('select mtl_waiver_sign(id(''w''), ''{"ok": true, "note": "x"}'')', 'side_manager');
  perform act(4, '1'); perform mtl_waiver_sign(w, '{"ok": true, "note": "موافقم"}'); if (select status from mtl_itp_points where id = pt(d, '3.1')) <> 'waived' then raise exception 'waiver'; end if;
  -- a new revision: what did not change stays passed, the waiver ends
  perform act(1); perform fails('select mtl_itp_save(id(''d2''), null, jsonb_build_object(''points'', plan()))', 'reason_required'); n := mtl_itp_save(d, null, jsonb_build_object('points', plan(), 'change_note', 'اصلاح')); perform mtl_itp_step(n, 'submit');
  perform act(2); perform mtl_itp_step(n, 'review'); perform act(3, '1'); perform mtl_itp_approve(n, '{"authority": "امور فنی"}');
  if (select string_agg(status, ',' order by sort) from mtl_itp_points where itp_id = n) <> 'passed,open,passed,open,open,open,open' then raise exception 'carried over: %', (select string_agg(status, ',' order by sort) from mtl_itp_points where itp_id = n); end if;
  -- ── these goods the other way: the contractor calls and pays, the consultant gets a copy
  perform act(1); perform fails('select mtl_tpi_dossier(id(''d2''), ''contractor'')', 'side_consultant'); perform act(2); perform mtl_tpi_dossier(d, 'contractor');
  perform act(1); perform mtl_inspector_people(u(90), 'abc'); perform fails('select mtl_inspector_save(u(90), jsonb_build_object(''user_id'', u(5), ''agency'', ''دیگر''))', 'not_allowed'); -- named by the consultant
  v := mtl_dossier_request(d, null, jsonb_build_object('points', jsonb_build_array(pt(d, '3.1'), pt(d, '3.2')), 'wanted_on', current_date + 1, 'place', 'ک', 'files', '[]'::jsonb, 'inspector', id('i5'), 'payer', 'employer')); insert into k values ('vc', v);
  if (select status || payer || arranger from mtl_inspections where id = v) <> 'assignedcontractorcontractor' then raise exception 'called at once'; end if;
  perform fails('select mtl_visit_step(id(''vc''), ''attend'', ''{"attend": true}'')', 'side_consultant');
  perform act(2); if mtl_dossier_tasks()::text !~ '"copy"' or mtl_dossier_tasks()::text !~ '"info"' then raise exception 'copy: %', mtl_dossier_tasks(); end if;
  perform fails('select mtl_visit_step(id(''vc''), ''return'', ''{"note": "x"}'')', 'copy_only'); perform fails('select mtl_visit_step(id(''vc''), ''assign'', jsonb_build_object(''inspector'', id(''i6''), ''agreed_on'', current_date))', 'side_contractor');
  perform mtl_visit_step(v, 'attend', '{"attend": true, "note": "با دو نفر"}'); if mtl_dossier_tasks()::text ~ '"copy"' or (select attend from mtl_inspections where id = v) is not true then raise exception 'answered copy'; end if;
  perform act(1); perform mtl_visit_step(v, 'assign', jsonb_build_object('inspector', id('i5'), 'agreed_on', current_date)); if (select attend from mtl_inspections where id = v) is not null then raise exception 'a new date asks again'; end if;
  perform fails('select mtl_visit_step(id(''vc''), ''analyse'', ''{"analysis": {"summary": "x", "verdict": "release"}}'')', 'side_consultant'); perform act(5); perform mtl_insp_report(v, rep(res(pt(d, '3.1'), 'accepted') || res(pt(d, '3.2'), 'accepted')));
  perform act(2); perform mtl_visit_step(v, 'analyse', '{"analysis": {"summary": "قبول", "verdict": "release"}}'); if (select status from mtl_itp_points where id = pt(d, '3.1')) <> 'passed' then raise exception 'passed'; end if;
  -- goods without a file
  perform mtl_tpi_dossier(d, ''); perform act(4); perform mtl_tpi_rule_save(u(90), 'contractor'); perform act(1);
  v := mtl_inspection_save(u(90), null, jsonb_build_object('req_no', 'TPI-9', 'items', '[{"title": "x", "qty": 1}]'::jsonb, 'scope', 's', 'manufacturer', 'm', 'place', 'p', 'wanted_on', current_date)); insert into k values ('vf', v);
  perform act(2); perform fails('select mtl_inspection_step(id(''vf''), ''assign'', ''{"agency": "x", "agreed_on": "2026-01-01"}'')', 'not_allowed'); perform act(1); perform mtl_inspection_step(v, 'assign', '{"agency": "x", "agreed_on": "2026-01-01", "payer": "employer"}');
  perform act(2); perform mtl_inspection_step(v, 'attend', '{"attend": false}'); if (select payer from mtl_inspections where id = v) <> 'contractor' then raise exception 'payer'; end if; perform mtl_inspection_step(v, 'cancel', '{"note": "آزمون"}');
  perform act(4); perform mtl_tpi_rule_save(u(90), 'consultant');
  -- the inspector whose time is over sees nothing and issues nothing
  perform act(2); perform mtl_inspector_save(u(90), jsonb_build_object('user_id', u(6), 'agency', 'شرکت دوم', 'valid_until', current_date - 1)); perform act(6); if mtl_insp_desk()->>'me' is not null then raise exception 'expired inspector'; end if;
  perform act(2); if jsonb_array_length(mtl_dossier_tasks()) <> 0 or (select count(*) from jsonb_array_elements(mtl_dossier_list(u(90))) x where x->>'status' = 'open') <> 2 then raise exception 'tasks % ', mtl_dossier_tasks(); end if;
end $$;
-- files of the inspector: also the drawing of the engineering module that the consultant approved for these goods, and no other
do $$ declare r uuid; begin
  perform act(1); r := mtl_book_doc(id('d'), null, 'add', '{"chapter": 2, "title": "نقشهٔ GA"}'); insert into k values ('ga', r);
  perform fails('select mtl_book_doc(id(''d''), id(''ga''), ''attach'', jsonb_build_object(''link'', jsonb_build_object(''title'', ''x'', ''path'', u(91) || ''/a.pdf'')))', 'file_invalid');
  perform mtl_book_doc(id('d'), r, 'attach', jsonb_build_object('link', jsonb_build_object('kind', 'eng', 'title', 'GA', 'path', u(90) || '/ga.pdf'))); perform act(2); perform mtl_book_doc(id('d'), r, 'approve'); perform act(0);
end $$;
insert into storage.objects values ('eng-afd', u(90) || '/ga.pdf'), ('eng-afd', u(90) || '/secret.pdf');
insert into storage.objects select 'mtl-docs', u(90) || '/' || x from unnest(array['report.pdf','doc.pdf','price.pdf','w.pdf']) x;
select act(5); set role authenticated;
do $$ begin
  if (select string_agg(split_part(name, '/', 2), ',' order by name) from storage.objects) is distinct from 'doc.pdf,ga.pdf,report.pdf' then raise exception 'files: %', (select string_agg(name, ',') from storage.objects); end if;
  if (select count(*) from profiles) <> 1 then raise exception 'the inspector sees other people'; end if;
  insert into storage.objects values ('mtl-docs', u(90) || '/new.pdf');
  begin insert into storage.objects values ('mtl-docs', u(91) || '/new.pdf'); raise exception 'wrote to another project'; exception when insufficient_privilege then null; end;
end $$;
reset role; select act(0);
\ir ../material/rollback/028_who_arranges_inspection.sql
\ir ../material/rollback/027_dossier_open_to_all_hands.sql
\ir ../material/rollback/026_goods_dossier.sql
do $$ begin
  if exists (select 1 from pg_proc where proname like 'mtl_dossier%') or not exists (select 1 from mtl_dossiers) or position('mtl_' in pg_get_functiondef('app_module_open(text)'::regprocedure)) > 0 then raise exception 'rollback'; end if;
  perform act(1); insert into mtl_release_lines (release_id, material_id, quantity_released) values (u(50), u(20), 4); perform act(0);
end $$;
\ir ../material/026_goods_dossier.sql
\ir ../material/027_dossier_open_to_all_hands.sql
\ir ../material/028_who_arranges_inspection.sql
\echo goods dossier: all checks passed
