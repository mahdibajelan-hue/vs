-- «مکاتبات» (correspondence/001 and 002) on an EMPTY local database: stand-ins, the files twice, the checks, the rollback. Never on the real database.
--   createdb cor_test && psql -d cor_test -v ON_ERROR_STOP=1 -f supabase/tests/correspondence_flow.sql
create schema auth;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table t_can (user_id uuid, action text);
create function mtl_allows(p uuid, a text) returns boolean language sql stable security definer as $$ select exists (select 1 from t_can where user_id = auth.uid() and action = a) $$;
create table profiles (id uuid primary key, full_name text, is_admin boolean not null default false);
create function is_admin_user() returns boolean language sql stable security definer as $$ select coalesce((select is_admin from profiles where id = auth.uid()), false) $$;
create table t_scope (user_id uuid, project_id uuid);
create function rasta_project_scope_ok(u uuid, p uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from t_scope where user_id = u and project_id = p) $$;
create table mtl_project_roles (project_id uuid, user_id uuid, role text, active boolean default true);
create function rasta_user_can_access_master_project(uuid) returns boolean language sql stable as $$ select true $$;
create function mtl_audit_trg() returns trigger language plpgsql as $$ begin return coalesce(new, old); end $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
create table storage.objects (bucket_id text, name text);
alter table storage.objects enable row level security;
create table master_projects (id uuid primary key, official_name text);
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


insert into master_projects values ('00000000-0000-0000-0000-0000000000a1', 'پروژهٔ نمونه');
insert into mtl_letters (master_project_id, kind, status, letter_no, letter_date, recipient, subject, body, file_path) values ('00000000-0000-0000-0000-0000000000a1', 'notice', 'issued', 'OLD-7', '2026-01-01', E'شرکت محترم نمونه\nخط دوم', 'old', 'b', '00000000-0000-0000-0000-0000000000a1/old.pdf');
\ir ../correspondence/001_core.sql
\ir ../correspondence/001_core.sql
\ir ../correspondence/002_material_letters.sql
\ir ../correspondence/002_material_letters.sql
grant usage on schema auth, storage, public to authenticated, anon; grant select on storage.objects to authenticated;

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function be(u uuid) returns void language sql as $$ select set_config('t.uid', u::text, false) $$;
create function seen(u uuid) returns text language plpgsql as $$ declare r text; begin perform be(u); set local role authenticated; select coalesce(string_agg(subject, ',' order by subject), '') into r from cor_letters; reset role; return r; end $$;
create function files(u uuid) returns int language plpgsql as $$ declare r int; begin perform be(u); set local role authenticated; select count(*) into r from storage.objects; reset role; return r; end $$;
do $t$
declare p uuid := '00000000-0000-0000-0000-0000000000a1'; p2 uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); wri uuid := gen_random_uuid(); rea uuid := gen_random_uuid(); weld uuid := gen_random_uuid(); con uuid := gen_random_uuid(); mgr uuid := gen_random_uuid();
  a uuid; b uuid; c uuid; d uuid; r uuid; j jsonb; j2 jsonb; sha text := repeat('a', 64); x jsonb; n int;
begin
  insert into master_projects values (p2, 'دیگر');
  insert into profiles select v.uu, v.nn from (values (adm, 'adm'), (boss, 'boss'), (wri, 'wri'), (rea, 'rea'), (weld, 'weld'), (con, 'con'), (mgr, 'mgr')) v(uu, nn);
  update profiles set is_admin = true where id = adm;
  insert into t_scope select u, p from unnest(array[boss, wri, rea, weld, con, mgr]) u;
  insert into mtl_project_roles values (p, boss, 'employer'), (p, con, 'contractor');
  insert into t_can values (boss, 'approve_change'), (boss, 'decide_discrepancy');
  -- the jalali year of the numbers
  if cor_jalali_year('2026-03-20') <> 1404 or cor_jalali_year('2026-03-21') <> 1405 or cor_jalali_year('2025-03-20') <> 1403 or cor_jalali_year('2025-03-21') <> 1404 or cor_jalali_year('2026-12-25') <> 1405 or cor_jalali_year('2024-03-20') <> 1403 then raise exception 'year'; end if;

  -- people: the administrator names signers and managers; a manager only readers and writers
  perform be(wri); perform fails(format('select cor_person_save(%L, %L, %L)', p, wri, '{"can_write":true}'), 'admin_only');
  perform be(adm); perform cor_person_save(p, boss, '{"can_sign":true,"sign_title":"مجری طرح"}'); perform cor_person_save(p, mgr, '{"can_manage":true}');
  perform fails(format('select cor_person_save(%L, %L, %L)', p2, boss, '{}'), 'person_not_in_project');
  perform be(mgr); perform cor_person_save(p, wri, '{"can_write":true}'); perform cor_person_save(p, rea, '{}');
  perform fails(format('select cor_person_save(%L, %L, %L)', p, wri, '{"can_sign":true}'), 'admin_only');
  perform fails(format('select cor_person_save(%L, %L, %L)', p, boss, '{}'), 'admin_only');

  -- a written letter
  perform be(rea); perform fails(format('select cor_save(null, %L)', jsonb_build_object('project_id', p, 'dir', 'out')), 'not_allowed');
  perform be(wri); x := jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'A', 'body', 'b', 'to_org', 'o', 'reply_by', cor_today() - 1);
  perform fails(format('select cor_save(null, %L)', x || jsonb_build_object('signer_id', wri)), 'signer_not_allowed');
  a := cor_save(null, x); perform fails(format('select cor_step(%L, %L)', a, 'send'), 'letter_incomplete');
  a := cor_save(a, x || jsonb_build_object('signer_id', boss)); perform cor_step(a, 'send');
  perform fails(format('select cor_save(%L, %L)', a, x), 'not_allowed');
  perform fails(format('select cor_sign_begin(%L)', a), 'signer_only');
  if seen(rea) <> 'old' then raise exception 'reader sees a draft: %', seen(rea); end if;
  perform be(boss); perform cor_step(a, 'return', 'fix'); perform be(wri); if cor_my_work()->'items'->0->>'kind' <> 'returned' then raise exception 'returned'; end if; perform cor_step(a, 'send');
  perform be(boss); if cor_my_work()->'items'->0->>'kind' <> 'sign' then raise exception 'work'; end if;
  j := cor_sign_begin(a); j2 := cor_sign_begin(a);
  if j <> j2 or j->>'no' <> '1405/خ/0001' and extract(year from now()) = 2026 or j->>'from_title' <> 'مجری طرح' then raise exception 'number % %', j, j2; end if;
  perform fails(format('select cor_step(%L, %L)', a, 'delete'), 'letter_locked');
  perform fails(format('select cor_sign_finish(%L, %L, %L, %L)', a, p2 || '/x.pdf', sha, '{}'), 'letter_incomplete');
  perform cor_sign_finish(a, p || '/' || boss || '/a.pdf', sha, '{}');
  perform fails(format('select cor_save(%L, %L)', a, x), 'letter_locked'); perform fails(format('select cor_step(%L, %L)', a, 'delete'), 'letter_locked');
  if seen(rea) <> 'A,old' or seen(weld) <> '' or seen(con) <> '' then raise exception 'readers: % | % | %', seen(rea), seen(weld), seen(con); end if;
  insert into storage.objects values ('cor-docs', p || '/' || boss || '/a.pdf'), ('mtl-docs', p || '/old.pdf'), ('mtl-docs', p || '/plain.pdf');
  if files(rea) <> 3 or files(weld) <> 1 or files(con) <> 2 then raise exception 'files % % %', files(rea), files(weld), files(con); end if;
  -- the covering letter, the public look
  perform be(wri); perform cor_cover(a, 'PG-9', '2026-12-01');
  if cor_my_work()->'items'->0->>'kind' <> 'overdue' then raise exception 'overdue'; end if;
  j2 := cor_look(j->>'code'); if j2 ? 'subject' or j2->>'status' <> 'issued' then raise exception 'look %', j2; end if;
  if cor_look(lower(j->>'code'), j->>'check')->>'subject' <> 'A' or (cor_look('LT-NONE')->>'found')::boolean then raise exception 'look2'; end if;

  -- a received answer
  x := jsonb_build_object('project_id', p, 'dir', 'in', 'subject', 'B', 'from_org', 'peer', 'their_no', '77', 'reply_to', a);
  b := cor_save(null, x); perform fails(format('select cor_step(%L, %L)', b, 'register'), 'letter_incomplete');
  b := cor_save(b, x || jsonb_build_object('file_path', p || '/' || wri || '/b.pdf')); perform cor_step(b, 'register');
  if (select no from cor_letters where id = b) !~ '/و/0001$' then raise exception 'in no'; end if;
  if jsonb_array_length(cor_my_work()->'items') <> 0 then raise exception 'answered letter still waits'; end if;
  perform fails(format('select cor_save(null, %L)', x || jsonb_build_object('attachments', jsonb_build_array(jsonb_build_object('path', p || '/' || boss || '/a.pdf')))), 'file_invalid');
  c := cor_save(null, x || jsonb_build_object('file_path', p || '/' || wri || '/f')); perform fails(format('select cor_step(%L, %L)', c, 'register'), 'already_registered'); perform cor_step(c, 'delete');

  -- referral opens one letter to one person
  perform fails(format('select cor_refer(%L, %L, %L, %L, null)', b, array[gen_random_uuid()], 'action', ''), 'person_not_in_project');
  if cor_refer(b, array[weld, weld], 'action', 'look', cor_today()) <> 1 or cor_refer(b, array[weld], 'action', '', null) <> 0 then raise exception 'refer'; end if;
  if seen(weld) <> 'B' then raise exception 'referred: %', seen(weld); end if;
  perform be(weld); r := (cor_my_work()->'items'->0->>'ref_id')::uuid; if r is null or not (cor_my_work()->>'member')::boolean then raise exception 'weld work'; end if;
  perform be(wri); perform fails(format('select cor_refer_step(%L, %L, %L)', r, 'done', 'x'), 'not_allowed');
  perform be(weld); perform fails(format('select cor_refer_step(%L, %L)', r, 'done'), 'reason_required'); perform cor_refer_step(r, 'done', 'ok');
  if jsonb_array_length(cor_my_work()->'items') <> 0 then raise exception 'done stays'; end if;
  perform cor_refer(b, array[con], 'info', '', null); perform be(con); perform cor_refer_step((cor_my_work()->'items'->0->>'ref_id')::uuid, 'seen'); if jsonb_array_length(cor_my_work()->'items') <> 0 then raise exception 'info'; end if;

  -- a secret letter
  perform be(wri); c := cor_save(null, jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'S', 'body', 'b', 'to_org', 'o', 'signer_id', boss, 'secret', true)); perform cor_step(c, 'send');
  if seen(mgr) ~ 'S' or seen(adm) ~ 'S' or seen(rea) ~ 'S' or seen(boss) !~ 'S' then raise exception 'secret'; end if;
  perform be(boss); j := cor_sign_begin(c); perform cor_sign_finish(c, p || '/' || boss || '/c.pdf', sha, '{}'); if cor_look(j->>'code', j->>'check') ? 'subject' then raise exception 'secret look'; end if;
  perform fails(format('select cor_step(%L, %L, %L)', c, 'void', ''), 'reason_required'); perform cor_step(c, 'void', 'wrong'); if cor_look(j->>'code')->>'status' <> 'void' then raise exception 'void'; end if;

  -- looks and numbers
  perform be(wri); perform fails($q$select cor_template_save(null, '{"name":"x"}')$q$, 'not_allowed');
  perform be(mgr); d := cor_template_save(null, '{"name":"x","is_default":true}'); perform cor_template_save(null, '{"name":"y","is_default":true}'); if (select count(*) from cor_templates where is_default) <> 1 then raise exception 'default'; end if; perform cor_template_remove(d);
  perform fails($q$select cor_settings_save('{}')$q$, 'admin_only'); perform be(adm); perform fails($q$select cor_settings_save('{"pattern":"{seq}","digits":3,"out_mark":"a","in_mark":"b"}')$q$, 'pattern_invalid');
  perform cor_settings_save('{"pattern":"F-{dir}-{year}-{seq}","digits":3,"out_mark":"a","in_mark":"b"}');

  -- letters of material control
  if (select (no, to_name, to_title, file_bucket)::text from cor_letters where subject = 'old') <> '(OLD-7,"شرکت محترم نمونه","خط دوم",mtl-docs)' then raise exception 'old letter: %', (select (no, to_name, to_title)::text from cor_letters where subject = 'old'); end if;
  insert into mtl_materials (master_project_id, detail_qty) values (p, 5) returning id into d;
  perform be(boss); c := mtl_inquiry_save(p, null, '{"recipient":"r","subject":"I","body":"b","signer_name":"n","letter_no":"typed","letter_date":"2026-12-01"}', jsonb_build_array(jsonb_build_object('material_id', d, 'qty', 5)));
  perform fails(format('select mtl_inquiry_issue(%L, %L)', c, p || '/i.pdf'), 'number_first');
  j := cor_source_number('mtl_inquiry', c); if j->>'no' <> 'F-a-1405-003' and extract(year from now()) = 2026 or cor_source_number('mtl_inquiry', c) <> j then raise exception 'source no %', j; end if;
  perform mtl_inquiry_issue(c, p || '/i.pdf'); if (select status || no from cor_letters where source_id = c) <> 'issued' || (j->>'no') then raise exception 'filed'; end if;
  insert into storage.objects values ('mtl-docs', p || '/i.pdf'); if files(con) <> 2 or files(rea) <> 4 then raise exception 'inquiry file % %', files(con), files(rea); end if;
  perform fails(format('select cor_save(%L, %L)', (select id from cor_letters where source_id = c), '{}'), 'not_found|letter_locked');
  insert into t_can values (wri, 'approve_change'); perform be(wri); c := mtl_inquiry_save(p, null, '{"recipient":"r","subject":"I2","body":"b","signer_name":"n"}', jsonb_build_array(jsonb_build_object('material_id', d, 'qty', 5)));
  perform fails(format('select cor_source_number(%L, %L)', 'mtl_inquiry', c), 'signer_only');
  perform be(boss); perform cor_source_number('mtl_inquiry', c); perform mtl_inquiry_close(c, ''); if (select count(*) from cor_letters where status = 'void' and void_reason ~ 'پیش') <> 1 then raise exception 'number of a dropped draft'; end if;
  set local role anon; perform cor_look('LT-X'); reset role;
  raise notice 'correspondence ok';
end $t$;
\ir ../correspondence/rollback/002_material_letters.sql
\ir ../correspondence/rollback/001_core.sql
do $$ begin if exists (select 1 from pg_proc where proname like 'cor\_%') or exists (select 1 from pg_class where relname like 'cor\_%') then raise exception 'rollback leaves something'; end if; end $$;
