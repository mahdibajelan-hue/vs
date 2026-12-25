-- «مکاتبات» (correspondence/001 to 006, without the drawn letterheads) on an EMPTY local database: stand-ins, the files twice, the checks, the rollback. Never on the real database.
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

-- design and the office, as far as 003 touches them; «boss» decides on the documents of both, «con» makes them
create table t_design (user_id uuid, what text);
create function ex_can_view(p uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from t_scope where user_id = auth.uid() and project_id = p) $$;
create function ex_afd_path_project(p text) returns uuid language sql immutable as $$ select case when split_part(p, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(p, '/', 1)::uuid end $$;
create function ex_bd_file_ok(p uuid, f text) returns boolean language sql stable as $$ select ex_afd_path_project(f) = p $$;
create function ex_bd_add_workdays(p uuid, d date, n int) returns date language sql stable as $$ select d + n $$;
create table ex_eng_docs (id uuid primary key, doc_no text, title text); create table ex_bd_pack_items (pack_id uuid, doc_id uuid, rev text, answer text default 'none'); create table ex_dd_pack_items (like ex_bd_pack_items including defaults);
create table fin_contracts (id uuid primary key, master_project_id uuid); create table fin_claims (contract_id uuid, claim_number text, title text, submitted_date date, correspondence_ref text);
create table ex_reports (id uuid primary key, project_id uuid, report_no text); create table ex_report_stoppages (report_id uuid, description text, notice_ref text, notice_date date);
create table chg_change_requests (id uuid primary key, master_project_id uuid, cr_number text, title text); create table cm_request_steps (request_id uuid, reference_no text, reference_date date); create table cm_exceptions (request_id uuid, evidence_ref text);
create table ofc_meetings (id uuid primary key default gen_random_uuid(), scope text default 'office', confidential boolean default false, created_by uuid, chair_id uuid, secretary_id uuid, status text default 'scheduled');
create function ofc_role() returns text language sql stable security definer as $$ select 'manager' where exists (select 1 from t_design where user_id = auth.uid() and what = 'office') $$;
do $$ declare s text; begin
  foreach s in array array['bd', 'dd'] loop
    execute format('create function ex_%1$s_can_approve(p uuid) returns boolean language sql stable security definer as $q$ select exists (select 1 from t_design where user_id = auth.uid() and what = ''approve'') $q$', s);
    execute format('create function ex_%1$s_can_write(p uuid) returns boolean language sql stable security definer as $q$ select exists (select 1 from t_design where user_id = auth.uid() and what = ''write'') $q$', s);
    execute format('create function ex_%1$s_is_reviewer(p uuid) returns boolean language sql stable security definer as $q$ select false $q$', s);
    execute format('create table ex_%1$s_letters (id uuid primary key default gen_random_uuid(), project_id uuid not null, cycle_id uuid, letter_no text not null default '''', letter_date date, recipient text not null default '''', subject text not null default '''', body text not null default '''', signer_name text not null default '''', signer_title text not null default '''', attachments jsonb not null default ''[]'',
      status text not null default ''draft'', file_path text, created_by uuid default auth.uid(), created_at timestamptz not null default now(), issued_by uuid, issued_at timestamptz, log jsonb not null default ''[]'')', s);
    execute format('alter table ex_%1$s_letters enable row level security; grant select on ex_%1$s_letters to authenticated; create unique index on ex_%1$s_letters (project_id, letter_no) where status = ''issued''', s);
    execute format('create table ex_%1$s_packs (id uuid primary key default gen_random_uuid(), project_id uuid not null, code text default ''OR-1'', subject text not null, body text not null default '''', recipient text not null, letter_no text not null, letter_date date not null, file_path text, file_name text, days int not null, due_on date not null, rule jsonb not null default ''{"remind":5}'', remind_no text not null default '''',
      status text not null default ''sent'', sent_by uuid default auth.uid(), sent_name text not null default '''', sent_at timestamptz not null default now(), log jsonb not null default ''[]'')', s);
    execute format('create table ex_%1$s_releases (id uuid primary key default gen_random_uuid(), project_id uuid not null, code text default ''REL-1'', recipient text not null, subject text not null default '''', letter_no text not null default '''', letter_date date, docs jsonb not null default ''[{"no":"D1","title":"t","rev":"0"},{"no":"D2","title":"t","rev":"1"}]'', replaces uuid, status text not null default ''issued'', reason text not null default '''',
      created_by uuid default auth.uid(), created_name text not null default '''', created_at timestamptz not null default now(), log jsonb not null default ''[]'')', s);
  end loop;
end $$;


insert into master_projects values ('00000000-0000-0000-0000-0000000000a1', 'پروژهٔ نمونه');
insert into mtl_letters (master_project_id, kind, status, letter_no, letter_date, recipient, subject, body, file_path) values ('00000000-0000-0000-0000-0000000000a1', 'notice', 'issued', 'OLD-7', '2026-01-01', E'شرکت محترم نمونه\nخط دوم', 'old', 'b', '00000000-0000-0000-0000-0000000000a1/old.pdf');
insert into master_projects values ('00000000-0000-0000-0000-0000000000a2', 'پیشین');
insert into ex_bd_letters (project_id, status, letter_no, letter_date, recipient, subject, body, file_path) values ('00000000-0000-0000-0000-0000000000a2', 'issued', 'D-1', '2026-01-01', 'مشاور', 'oldbd', 'b', '00000000-0000-0000-0000-0000000000a2/bd/old.pdf');
insert into ex_dd_packs (project_id, subject, recipient, letter_no, letter_date, days, due_on) values ('00000000-0000-0000-0000-0000000000a2', 'oldpack', 'op', 'D-2', '2026-01-01', 5, '2026-01-06');
insert into ex_bd_releases (project_id, recipient, letter_no, letter_date) values ('00000000-0000-0000-0000-0000000000a2', 'x', 'D-2', '2026-01-01');
\ir ../correspondence/001_core.sql
\ir ../correspondence/001_core.sql
\ir ../correspondence/002_material_letters.sql
\ir ../correspondence/002_material_letters.sql
\ir ../correspondence/003_all_letters.sql
\ir ../correspondence/003_all_letters.sql
-- 004: transmittals, and the light mark of the two requests
create table organizations (id uuid primary key default gen_random_uuid(), name text);
alter table master_projects add column consultant_org_id uuid, add column contractor_org_id uuid;
do $$ declare s text; begin foreach s in array array['bd', 'dd'] loop
  execute format('create table ex_%s_transmittals (id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects (id) on delete cascade, no int not null, code text not null, subject text not null default '''', note text not null default '''', status text not null default ''issued'', issued_on date not null default current_date, issued_by uuid default auth.uid(), issued_at timestamptz not null default now(), reason text not null default '''')', s);
end loop; end $$;
insert into ex_bd_transmittals (project_id, no, code) values ('00000000-0000-0000-0000-0000000000a2', 1, 'T-OLD');
insert into ex_bd_transmittals (project_id, no, code, status) values ('00000000-0000-0000-0000-0000000000a2', 2, 'T-GONE', 'withdrawn');
\ir ../material/021_third_party_inspection.sql
create function esg_sha256(t text) returns text language sql immutable as $$ select md5(t) $$;
create function esg_light_now(p_table text, p_id uuid) returns jsonb language plpgsql stable security definer as $f$
declare o jsonb;
begin
  if p_table = 'none' then
    return null;
  end if;
  return o;
end $f$;
\ir ../correspondence/004_transmittals.sql
\ir ../correspondence/004_transmittals.sql
create table ex_bd_signs (kind text, ref_id uuid, user_id uuid, name text, title text, image text, at timestamptz default now(), method text); create table ex_dd_signs (like ex_bd_signs including defaults);
\ir ../correspondence/006_reading.sql
\ir ../correspondence/006_reading.sql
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
  if (select no from cor_letters where id = b) !~ '/و/0002$' then raise exception 'in no'; end if;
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
do $t$
declare p uuid := '00000000-0000-0000-0000-0000000000a1'; adm uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); con uuid := gen_random_uuid(); weld uuid := gen_random_uuid(); sec uuid := gen_random_uuid(); wri uuid := gen_random_uuid(); s text; m text; a uuid; b uuid; c uuid; k uuid; j jsonb; j2 jsonb; r record; sha text := repeat('b', 64); zero text := '00000000-0000-0000-0000-000000000000';
begin
  if (select string_agg(source_module || ':' || no, ',' order by no) from cor_letters where source_module ~ '^(bd|dd)_' and source_module !~ 'transmittal') <> 'bd_letter:D-1,bd_release:D-2' then raise exception 'letters of before'; end if;
  insert into profiles values (adm, 'adm2', true), (boss, 'boss2', false), (con, 'con2', false), (weld, 'weld2', false), (sec, 'sec2', false), (wri, 'wri2', false);
  insert into t_scope select u, p from unnest(array[boss, con, weld, wri]) u;
  insert into t_design values (boss, 'approve'), (wri, 'approve'), (con, 'write'), (sec, 'office');
  perform be(adm); perform cor_person_save(p, wri, '{"can_write":true}');
  foreach s in array array['bd', 'dd'] loop
    m := s || '_letter'; perform be(adm); delete from cor_people where user_id = boss;
    -- the letter of a review round
    perform be(boss); execute format('insert into ex_%s_letters (project_id, recipient, subject, body) values ($1, ''r'', $2, ''b'') returning id', s) into a using p, 'L' || s;
    perform fails(format('select cor_source_number(%L, %L)', m, a), 'signer_only');
    perform be(adm); perform cor_person_save(p, boss, '{"can_sign":true,"sign_title":"مجری"}');
    perform be(con); perform fails(format('select cor_source_number(%L, %L)', m, a), 'not_allowed');
    perform be(boss); perform fails(format('update ex_%s_letters set status = ''issued'', letter_no = ''typed'' where id = %L', s, a), 'number_first');
    j := cor_source_number(m, a); if j <> cor_source_number(m, a) or j->>'from_title' <> 'مجری' then raise exception 'number %', j; end if;
    perform be(wri); perform fails(format('update ex_%s_letters set status = ''issued'' where id = %L', s, a), 'number_first');
    perform be(boss); execute format('update ex_%s_letters set status = ''issued'', file_path = $1, issued_by = auth.uid(), issued_at = now() where id = $2', s) using p || '/' || s || '/l.pdf', a;
    if (select status || no || file_bucket || (file_path is not null) from cor_letters where source_id = a) <> 'issued' || (j->>'no') || 'bd-filestrue' then raise exception 'not filed'; end if;
    insert into storage.objects values ('bd-files', p || '/' || s || '/l.pdf'), ('bd-files', p || '/' || s || '/drawing.pdf');
    perform be(weld); set local role authenticated; execute format('select count(*) n from ex_%s_letters', s) into r; if r.n <> 0 then raise exception 'a member without a part reads the letter'; end if;
    select count(*) n into r from storage.objects where name like p || '/' || s || '/%'; if r.n <> 1 then raise exception 'weld files %', r.n; end if; reset role;
    perform be(con); set local role authenticated; execute format('select count(*) n from ex_%s_letters where status = ''issued''', s) into r; reset role; if r.n < 1 then raise exception 'the consultant does not read the letter'; end if;
    perform be(boss); execute format('update ex_%s_letters set status = ''void'', log = ''[{"act":"void","note":"why"}]'' where id = $1', s) using a;
    if (select status || void_reason from cor_letters where source_id = a) <> 'voidwhy' then raise exception 'void'; end if;
    -- a package to the operator and its reminders
    perform be(wri); perform fails(format('insert into ex_%s_packs (project_id, subject, recipient, letter_no, letter_date, days, due_on) values (%L, ''P'', ''op'', ''auto'', ''2026-01-01'', 5, ''2026-01-06'')', s, p), 'signer_only');
    perform fails(format('insert into ex_%s_packs (project_id, subject, recipient, letter_no, letter_date, days, due_on) values (%L, ''P'', ''op'', ''none'', ''2026-01-01'', 5, ''2026-01-06'')', s, p), 'letter_unknown');
    perform be(boss); execute format('insert into ex_%s_packs (project_id, subject, body, recipient, letter_no, letter_date, days, due_on, log) values ($1, ''P'', ''body'', ''op'', ''auto'', ''2026-01-01'', 5, ''2026-01-06'', ''[{"act":"send","note":"auto"}]'') returning id', s) into k using p;
    execute format('select * from ex_%s_packs where id = $1', s) into r using k;
    if r.letter_date <> cor_today() or r.due_on <> cor_today() + 5 or r.letter_no = 'auto' or r.log->0->>'note' <> r.letter_no then raise exception 'pack %', r; end if;
    b := gen_random_uuid(); insert into ex_eng_docs values (b, 'DOC-1', 'one'); execute format('insert into ex_%s_pack_items values ($1, $2, ''A'')', s) using k, b;
    j := cor_source_paper(s || '_pack', k); if j->'docs' <> '[{"no":"DOC-1","title":"one","rev":"A"}]' or j->>'no' <> r.letter_no or j->>'body' <> 'body' then raise exception 'paper %', j; end if;
    perform fails(format('select cor_source_file(%L, %L, %L, %L)', s || '_pack', k, gen_random_uuid() || '/x.pdf', sha), 'file_invalid');
    perform fails(format('select cor_source_file(%L, %L, %L, %L)', s || '_pack', k, p || '/' || s || '/l.pdf', sha), 'file_invalid');
    perform be(wri); perform fails(format('select cor_source_file(%L, %L, %L, %L)', s || '_pack', k, p || '/x.pdf', sha), 'not_allowed');
    perform be(boss); perform cor_source_file(s || '_pack', k, p || '/' || s || '/p.pdf', sha); if cor_source_paper(s || '_pack', k) is not null then raise exception 'paper twice'; end if;
    execute format('select file_path from ex_%s_packs where id = $1', s) into r using k; if r.file_path is null then raise exception 'file of the pack'; end if;
    execute format('update ex_%s_packs set remind_no = ''auto'', log = log || ''[{"act":"remind","note":"auto"}]'' where id = $1', s) using k;
    j := cor_source_paper(s || '_remind', k); execute format('select * from ex_%s_packs where id = $1', s) into r using k; if j->>'no' <> r.remind_no or j->>'follow_no' <> r.letter_no then raise exception 'reminder % %', j, r; end if;
    execute format('update ex_%s_packs set remind_no = ''auto'' where id = $1', s) using k; if (select count(*) from cor_letters where subject = 'یادآوری: P' and status = 'issued' and to_name = 'op' and follows = (select id from cor_letters where source_module = s || '_pack' and source_id = k)) <> 2 then raise exception 'second reminder'; end if;
    execute format('update ex_%s_packs set status = ''void'', log = log || ''[{"act":"void","note":"gone"}]'' where id = $1', s) using k;
    if (select string_agg(status || void_reason, ',') from cor_letters where source_id = k) <> 'voidgone,voidgone' then raise exception 'void pack'; end if;
    -- a package of stamped documents: with its letter, with none, with one written before
    execute format('insert into ex_%s_releases (project_id, recipient, letter_no) values ($1, ''cn'', ''auto'') returning id, letter_no, letter_date', s) into r using p; if r.letter_no = 'auto' or r.letter_date is null or cor_source_paper(s || '_release', r.id)->>'body' !~ '۲ مدرک' then raise exception 'release %', r; end if;
    b := r.id; m := r.letter_no; execute format('insert into ex_%s_releases (project_id, recipient) values ($1, ''cn'') returning id, letter_no', s) into r using p; if r.letter_no <> '' then raise exception 'letter not asked'; end if;
    execute format('insert into ex_%s_releases (project_id, recipient, letter_no) values ($1, ''cn'', $2) returning id, letter_no', s) into r using p, m; if r.letter_no <> m or exists (select 1 from cor_letters where source_id = r.id) then raise exception 'letter of before'; end if;
    execute format('update ex_%s_releases set status = ''void'', reason = ''no more'' where id = $1', s) using b; if (select status from cor_letters where source_id = b) <> 'void' then raise exception 'void release'; end if;
    execute format('delete from ex_%s_letters where id = $1', s) using a;
  end loop;

  -- the invitation: written by the office, signed by a signer of every project
  insert into ofc_meetings (created_by) values (sec) returning id into k;
  perform be(weld); if cor_invite_look(k) is not null then raise exception 'look'; end if; perform fails(format('select cor_invite_save(%L, %L, %L)', k, boss, '{}'), 'not_allowed');
  perform be(sec); j := jsonb_build_object('to', 'مدعوین', 'subject', 'INV', 'body', 'b');
  perform fails(format('select cor_invite_save(%L, %L, %L)', k, boss, j), 'signer_not_allowed');
  perform be(adm); perform cor_person_save(null, boss, '{"can_sign":true,"sign_title":"مدیرعامل"}');
  perform be(sec); if not (cor_invite_look(k)->'signers') @> jsonb_build_array(jsonb_build_object('id', boss)) then raise exception 'signers'; end if;
  c := cor_invite_save(k, boss, j); if c <> cor_invite_save(k, boss, j) then raise exception 'two invitations'; end if;
  if seen(weld) ~ 'INV' or seen(wri) ~ 'INV' or seen(boss) !~ 'INV' then raise exception 'who sees the invitation'; end if;
  perform be(boss); if not (cor_my_work()->'items') @> jsonb_build_array(jsonb_build_object('letter_id', c, 'kind', 'sign')) then raise exception 'sign work'; end if;
  perform cor_step(c, 'return', 'fix'); perform be(sec); if cor_invite_look(k)->'letter'->>'note' <> 'fix' then raise exception 'returned'; end if; perform cor_invite_save(k, boss, j);
  perform be(boss); j := cor_sign_begin(c); perform fails(format('select cor_sign_finish(%L, %L, %L, %L)', c, p || '/' || boss || '/i.pdf', sha, '{}'), 'letter_incomplete'); perform cor_sign_finish(c, zero || '/' || boss || '/i.pdf', sha, '{}');
  perform be(sec); j2 := cor_invite_look(k)->'letter'; if j2->>'status' <> 'issued' or j2->>'no' <> j->>'no' then raise exception 'issued %', j2; end if;
  -- another letter of no project, and its people
  perform be(wri); perform fails(format('select cor_save(null, %L)', '{"dir":"out","subject":"G"}'), 'not_allowed');
  perform be(boss); c := cor_save(null, jsonb_build_object('dir', 'out', 'subject', 'G', 'body', 'b', 'to_org', 'o', 'signer_id', boss, 'attachments', jsonb_build_array(jsonb_build_object('path', zero || '/' || boss || '/f')))); perform cor_save(c, jsonb_build_object('subject', 'G2', 'body', 'b', 'to_org', 'o', 'signer_id', boss, 'reply_to', (select id from cor_letters where subject = 'INV')));
  perform cor_step(c, 'send'); perform cor_sign_begin(c); perform cor_sign_finish(c, zero || '/' || boss || '/g.pdf', sha, '{}'); perform cor_refer(c, array[weld], 'info', '', null);
  if seen(weld) !~ 'G2' or seen(wri) ~ 'G2' then raise exception 'general letter'; end if;

  -- where a number was written down
  perform be(boss); select id into a from cor_letters where subject = 'A'; insert into fin_contracts values (a, p); insert into fin_claims select a, 'C-1', 'claim', '2026-01-01', no from cor_letters where id = a; insert into fin_claims values (a, 'C-2', 'other', null, '');
  if (select string_agg(kind || title, ',') from cor_uses(a)) <> 'claimC-1 · claim' then raise exception 'uses'; end if;
  if (select count(*) from cor_uses(c)) <> 0 then raise exception 'uses of a general letter'; end if;
  raise notice 'all letters ok';
end $t$;
do $t$
declare p uuid := '00000000-0000-0000-0000-0000000000a1'; t uuid; l cor_letters; j jsonb; s text; con uuid := gen_random_uuid(); out_ uuid := gen_random_uuid(); i uuid;
begin
  if (select string_agg(their_no || status || (no is not null), ',') from cor_letters where source_module like '%\_transmittal') <> 'T-OLDregisteredtrue' then raise exception 'transmittals of before'; end if;
  insert into profiles (id, full_name) values (con, 'صادرکننده'), (out_, 'بیگانه'); insert into t_scope values (con, p);
  insert into organizations (name) values ('مشاور الف'); update master_projects set consultant_org_id = (select id from organizations) where id = p;
  foreach s in array array['bd', 'dd'] loop
    -- issued by somebody with no role in the correspondence
    perform be(con); execute format('insert into ex_%s_transmittals (project_id, no, code, subject) values ($1, 1, $2, ''S'') returning id', s) into t using p, s || '-TR-1';
    select * into l from cor_letters where source_id = t;
    if l.dir <> 'in' or l.status <> 'registered' or l.no is null or l.their_no <> s || '-TR-1' or l.from_org <> (case s when 'bd' then 'مشاور الف' else 'پیمانکار' end) or l.from_name <> 'صادرکننده' then raise exception 'transmittal %', to_jsonb(l); end if;
    execute format('update ex_%s_transmittals set status = ''received'' where id = $1', s) using t; if (select count(*) from cor_letters where source_id = t and status = 'registered') <> 1 then raise exception 'received'; end if;
    if cor_mark(s || '_transmittal', t)->>'no' <> l.no then raise exception 'mark'; end if;
    perform be(out_); if cor_mark(s || '_transmittal', t) is not null then raise exception 'mark for an outsider'; end if;
    j := cor_look(l.code); if not (j->>'found')::boolean or j->>'status' <> 'issued' or j ? 'subject' then raise exception 'look %', j; end if;
    if cor_look(l.code, l.check_code)->>'their_no' <> l.their_no then raise exception 'look with the paper'; end if;
    execute format('update ex_%s_transmittals set status = ''withdrawn'', reason = ''R'' where id = $1', s) using t;
    if (select status || void_reason from cor_letters where source_id = t) <> 'voidR' or cor_look(l.code)->>'status' <> 'void' then raise exception 'withdrawn'; end if;
  end loop;
  -- a received letter that has no number yet is nobody's business
  insert into cor_letters (project_id, dir) values (p, 'in') returning * into l; if (cor_look(l.code)->>'found')::boolean then raise exception 'draft shown'; end if; delete from cor_letters where id = l.id;
  insert into mtl_inspections (master_project_id, req_no, items, wanted_on, requested_by) values (p, 'TPI-1', '[]', current_date, con) returning id into i;
  j := esg_light_now('mtl_inspections', i); if j->>'title' !~ 'TPI-1' or j->'signed'->0->>'name' <> 'صادرکننده' then raise exception 'light %', j; end if;
  update mtl_inspections set status = 'assigned', agency = 'x' where id = i; if esg_light_now('mtl_inspections', i)->>'sha256' <> j->>'sha256' then raise exception 'mark changed with the next step'; end if;
  update mtl_inspections set status = 'cancelled' where id = i; if esg_light_now('mtl_inspections', i) is not null then raise exception 'cancelled request'; end if;
  insert into mtl_employer_tests (master_project_id, test_no) values (p, 'ET-1') returning id into i; if esg_light_now('mtl_employer_tests', i)->>'title' !~ 'ET-1' then raise exception 'test request'; end if;
  -- read and unread: each person's own; only a letter he may open; the signatures of a transmittal
  perform be((select id from profiles where full_name = 'rea')); select x.id into l from cor_letters x where subject = 'A';
  perform cor_read_set(array[l.id, (select id from cor_letters where subject = 'S')]); perform cor_read_set(array[l.id]);
  if (select count(*) from cor_reads where user_id = auth.uid()) <> 1 then raise exception 'read'; end if;
  perform be((select id from profiles where full_name = 'mgr')); set local role authenticated; select count(*) n into j from cor_reads; reset role; if j::text <> '0' then raise exception 'reads of another person'; end if;
  perform be((select id from profiles where full_name = 'rea')); perform cor_read_set(array[l.id], false); if exists (select 1 from cor_reads) then raise exception 'unread'; end if;
  select * into l from cor_letters where source_module = 'bd_transmittal' and their_no = 'bd-TR-1'; insert into ex_bd_signs (kind, ref_id, user_id, name, image, method) values ('tr_issue', l.source_id, con, 'صادرکننده', 'data:image/png;base64,x', 'totp');
  if cor_letter_signs(l.id)->0->>'name' <> 'صادرکننده' or cor_letter_signs(l.id)->0->>'method' <> 'totp' then raise exception 'signs'; end if;
  perform be(out_); if cor_letter_signs(l.id) <> '[]' then raise exception 'signs for an outsider'; end if;
  raise notice 'transmittals ok';
end $t$;
\ir ../correspondence/rollback/006_reading.sql
\ir ../correspondence/rollback/004_transmittals.sql
do $$ begin if pg_get_functiondef('public.esg_light_now(text,uuid)'::regprocedure) ~ 'mtl_' then raise exception 'light mark not undone'; end if; end $$;
\ir ../correspondence/rollback/003_all_letters.sql
\ir ../correspondence/rollback/002_material_letters.sql
\ir ../correspondence/rollback/001_core.sql
do $$ begin if exists (select 1 from pg_proc where proname like 'cor\_%') or exists (select 1 from pg_class where relname like 'cor\_%') then raise exception 'rollback leaves something'; end if; end $$;
