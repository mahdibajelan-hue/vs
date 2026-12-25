-- Letters and prices for goods outside the contract (material/019) on an EMPTY local database: stand-ins, 019 twice, the checks, the rollback. Never on the real database.
--   createdb letters_test && psql -d letters_test -v ON_ERROR_STOP=1 -f supabase/tests/letters_flow.sql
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
create table master_projects (id uuid primary key);
create table mtl_materials (id uuid primary key default gen_random_uuid(), master_project_id uuid, contract_qty numeric, detail_qty numeric, unit_price numeric, currency text, fx_rate numeric, spec text, size text, unit text, material_code text, usage_location text, need_date date);
create table mtl_changes (id uuid primary key default gen_random_uuid(), master_project_id uuid not null, material_id uuid not null, field text not null, old_value text not null default '', new_value text not null default '', reason text not null default '', doc_ref text not null default '',
  status text not null default 'requested', requested_by uuid default auth.uid(), requested_at timestamptz default now(), decided_by uuid, decided_at timestamptz, decision_note text not null default '');
create table mtl_discrepancies (id uuid primary key default gen_random_uuid(), master_project_id uuid not null, material_id uuid, kind text not null, fingerprint text, diff_qty numeric, impact text not null default '', responsible uuid, due_date date,
  status text not null default 'open', resolution text not null default '', decided_by uuid, decided_at timestamptz, decided_diff numeric);
-- as in material/004
create function mtl_decide_change(p_id uuid, p_approve boolean, p_note text default '') returns void language plpgsql security definer as $f$
declare c mtl_changes;
begin
  select * into c from mtl_changes where id = p_id;
  if c.status <> 'requested' then raise exception 'not_pending'; end if;
  if c.requested_by = auth.uid() then raise exception 'separation_of_duties'; end if;
  if p_approve then update mtl_materials set contract_qty = c.new_value::numeric where id = c.material_id; end if;
  update mtl_changes set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid() where id = p_id;
end $f$;
\ir ../material/018_discrepancy_decisions.sql
\ir ../material/019_letters_and_quotes.sql
\ir ../material/019_letters_and_quotes.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function st(d uuid) returns text language sql as $$ select status || '/' || coalesce(decision, '-') || '/' || coalesce((select c.status from mtl_changes c where c.id = change_id), '-') from mtl_discrepancies where id = d $$;
do $t$
declare p uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); adv uuid := gen_random_uuid(); con uuid := gen_random_uuid(); m uuid; o uuid; d uuid; e uuid; c uuid; l uuid; r uuid; q uuid; f text; it jsonb; full_letter jsonb;
begin
  f := p || '/letter.pdf';
  insert into master_projects values (p);
  insert into t_can values (boss, 'decide_discrepancy'), (boss, 'approve_change'), (adv, 'decide_discrepancy'), (con, 'edit_items');
  insert into mtl_materials (master_project_id, contract_qty, detail_qty, unit_price) values (p, 100, 80, 5) returning id into m;
  insert into mtl_materials (master_project_id, contract_qty, detail_qty, unit_price) values (p, null, 6, 0) returning id into o;
  insert into mtl_discrepancies (master_project_id, material_id, kind, diff_qty) values (p, m, 'qty_diff', -20) returning id into d;
  insert into mtl_discrepancies (master_project_id, material_id, kind, diff_qty) values (p, o, 'not_in_contract', 6) returning id into e;

  -- a deduction is announced only after its change is approved, with the quantities of that change
  perform set_config('t.uid', adv::text, true);
  perform fails(format('select mtl_settle_discrepancy(%L, ''quote'', ''x'')', d), 'decision_invalid');
  c := mtl_settle_discrepancy(d, 'deduct', 'not needed');
  it := jsonb_build_array(jsonb_build_object('ref', 'c:' || c, 'from', 100, 'to', 80));
  full_letter := jsonb_build_object('kind', 'notice', 'letter_no', 'L-1', 'letter_date', '2026-12-01', 'recipient', 'r', 'subject', 's', 'body', 'b', 'signer_name', 'n', 'items', it);
  l := mtl_letter_save(p, null, full_letter - 'letter_no');
  perform fails(format('select mtl_letter_issue(%L, %L)', l, f), 'not_allowed');
  perform set_config('t.uid', boss::text, true);
  perform fails(format('select mtl_letter_issue(%L, %L)', l, f), 'letter_incomplete');
  perform mtl_letter_save(p, l, full_letter);
  perform fails(format('select mtl_letter_issue(%L, %L)', l, gen_random_uuid() || '/x.pdf'), 'letter_incomplete');
  perform fails(format('select mtl_letter_issue(%L, %L)', l, f), 'letter_item_changed');
  perform mtl_decide_change(c, true);
  perform mtl_letter_save(p, l, jsonb_set(full_letter, '{items,0,to}', '70'));
  perform fails(format('select mtl_letter_issue(%L, %L)', l, f), 'letter_item_changed');
  perform mtl_letter_save(p, l, full_letter);
  perform mtl_letter_issue(l, f);
  assert (select status || file_path from mtl_letters where id = l) = 'issued' || f;
  perform fails(format('select mtl_letter_save(%L, %L, ''{}'')', p, l), 'letter_issued');
  perform fails(format('select mtl_letter_remove(%L)', l), 'letter_issued');
  r := mtl_letter_save(p, null, full_letter);
  perform fails(format('select mtl_letter_issue(%L, %L)', r, f), 'letter_no_used');
  perform mtl_letter_remove(r);

  -- the contractor keeps records but writes no employer letters
  perform set_config('t.uid', con::text, true);
  perform fails(format('select mtl_letter_save(%L, null, %L)', p, full_letter), 'not_allowed');
  perform fails(format('select mtl_letter_save(%L, null, ''{"kind":"record","subject":"x"}'')', p), 'letter_incomplete');
  r := mtl_letter_save(p, null, '{"kind":"record","letter_no":"C-9","subject":"x"}'); assert (select status from mtl_letters where id = r) = 'issued';
  perform mtl_letter_remove(r);

  -- outside the contract: letter, price, answer of the employer
  perform fails(format('select mtl_quote_submit(%L, ''{"unit_price":9}'')', e), 'not_pending');
  perform set_config('t.uid', adv::text, true);
  perform mtl_settle_discrepancy(e, 'quote', 'needed'); assert st(e) = 'in_review/quote/-';
  l := mtl_letter_save(p, null, full_letter || jsonb_build_object('kind', 'price_request', 'letter_no', 'L-2', 'items', jsonb_build_array(jsonb_build_object('ref', 'd:' || e))));
  perform set_config('t.uid', boss::text, true);
  perform mtl_letter_issue(l, f);
  perform set_config('t.uid', con::text, true);
  perform fails(format('select mtl_settle_discrepancy(%L, ''review'')', e), 'not_allowed');
  perform fails(format('select mtl_quote_submit(%L, ''{"unit_price":0}'')', e), 'qty_must_be_positive');
  perform mtl_quote_submit(e, '{"unit_price":12}');
  q := mtl_quote_submit(e, '{"unit_price":9,"letter_no":"C-10"}');
  assert (select count(*) from mtl_quotes where status = 'submitted') = 1;
  perform fails(format('select mtl_quote_decide(%L, true)', q), 'not_allowed');
  perform set_config('t.uid', boss::text, true);
  perform fails(format('select mtl_quote_submit(%L, ''{"unit_price":8}'')', e), 'quote_pending');
  perform fails(format('select mtl_quote_decide(%L, false)', q), 'reason_required');
  perform mtl_quote_decide(q, false, 'too high'); assert st(e) = 'in_review/quote/-';
  perform fails(format('select mtl_quote_decide(%L, true)', q), 'not_pending');
  perform set_config('t.uid', con::text, true);
  q := mtl_quote_submit(e, '{"unit_price":8}');
  perform set_config('t.uid', boss::text, true);
  update mtl_materials set detail_qty = 7 where id = o;
  perform fails(format('select mtl_quote_decide(%L, true)', q), 'quote_qty_changed');
  update mtl_materials set detail_qty = 6 where id = o;
  perform mtl_quote_decide(q, true);
  assert st(e) = 'accepted/extra/approved' and (select contract_qty = 6 and unit_price = 8 from mtl_materials where id = o);
end $t$;
\ir ../material/rollback/019_letters_and_quotes.sql
do $$ begin assert to_regclass('mtl_letters') is null; end $$;
select 'letters and prices ok';
