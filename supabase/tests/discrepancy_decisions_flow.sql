-- Decisions about discrepancies (material/018) on an EMPTY local database: stand-ins, 018 twice, the checks, the rollback. Never on the real database.
--   createdb disc_test && psql -d disc_test -v ON_ERROR_STOP=1 -f supabase/tests/discrepancy_decisions_flow.sql
create schema auth;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table t_can (user_id uuid, action text);
create function mtl_allows(p uuid, a text) returns boolean language sql stable security definer as $$ select exists (select 1 from t_can where user_id = auth.uid() and action = a) $$;
create function is_admin_user() returns boolean language sql stable as $$ select false $$;
create table mtl_materials (id uuid primary key default gen_random_uuid(), master_project_id uuid, contract_qty numeric, detail_qty numeric, unit_price numeric, spec text, size text, unit text, material_code text, usage_location text, need_date date);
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
\ir ../material/018_discrepancy_decisions.sql

create function fails(q text, want text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm ~ want then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm; end;
  raise exception 'should have failed (%): %', want, q; end $$;
create function st(d uuid) returns text language sql as $$ select status || '/' || coalesce(decision, '-') || '/' || coalesce((select c.status from mtl_changes c where c.id = change_id), '-') from mtl_discrepancies where id = d $$;
do $t$
declare p uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); adv uuid := gen_random_uuid(); con uuid := gen_random_uuid(); m uuid; o uuid; v uuid; d uuid; e uuid; n uuid; s uuid; c uuid; c2 uuid;
begin
  insert into t_can values (boss, 'decide_discrepancy'), (adv, 'decide_discrepancy'), (con, 'edit_items');
  insert into mtl_materials (master_project_id, contract_qty, detail_qty) values (p, 100, 80) returning id into m;
  insert into mtl_materials (master_project_id, contract_qty, detail_qty) values (p, null, 6) returning id into o;
  insert into mtl_materials (master_project_id, contract_qty) values (p, 18) returning id into v;
  insert into mtl_discrepancies (master_project_id, material_id, kind, diff_qty) values (p, m, 'qty_diff', -20) returning id into d;
  insert into mtl_discrepancies (master_project_id, material_id, kind, diff_qty) values (p, o, 'not_in_contract', 6) returning id into e;
  insert into mtl_discrepancies (master_project_id, material_id, kind, diff_qty) values (p, v, 'no_order', 18) returning id into n;
  insert into mtl_discrepancies (master_project_id, material_id, kind) values (p, v, 'spec_mismatch') returning id into s;

  -- the contractor only names the follower
  perform set_config('t.uid', con::text, true);
  perform fails(format('select mtl_settle_discrepancy(%L, ''deduct'', ''x'')', d), 'not_allowed');
  perform mtl_settle_discrepancy(d, 'review', '', con); assert st(d) = 'in_review/-/-';
  perform mtl_settle_discrepancy(n, 'order'); assert st(n) = 'in_review/order/-';

  perform set_config('t.uid', adv::text, true);
  perform fails(format('select mtl_settle_discrepancy(%L, ''deduct'')', d), 'resolution_required');
  perform fails(format('select mtl_settle_discrepancy(%L, ''what'', ''x'')', d), 'decision_invalid');
  perform fails(format('select mtl_settle_discrepancy(%L, ''deduct'', ''x'')', s), 'decision_invalid');
  perform fails(format('select mtl_settle_discrepancy(%L, ''deduct'', ''x'', null, null, null, 100)', d), 'settle_qty_invalid');
  perform fails(format('select mtl_settle_discrepancy(%L, ''extra'', ''x'')', d), 'settle_qty_invalid');
  c := mtl_settle_discrepancy(d, 'deduct', 'not needed', null, null, null, null, 'L-1');
  assert st(d) = 'accepted/deduct/requested' and (select old_value || '>' || new_value || doc_ref from mtl_changes where id = c) = '100>80L-1';
  assert (select contract_qty from mtl_materials where id = m) = 100, 'nothing changes before the approval';
  perform fails(format('select mtl_decide_change(%L, true)', c), 'separation_of_duties');
  perform fails(format('select mtl_decide_discrepancy(%L, ''resolved'', ''x'')', d), 'change_pending');
  -- another decision takes the waiting change back
  c2 := mtl_settle_discrepancy(d, 'deduct', 'partly', null, null, null, 90);
  assert (select status from mtl_changes where id = c) = 'rejected' and st(d) = 'accepted/deduct/requested';

  perform set_config('t.uid', con::text, true);
  perform fails(format('select mtl_settle_discrepancy(%L, ''review'')', d), 'not_allowed');
  perform set_config('t.uid', boss::text, true);
  perform mtl_decide_change(c2, false); assert st(d) = 'open/deduct/rejected', 'a refused change opens it again';
  c2 := mtl_settle_discrepancy(d, 'deduct', 'again');
  perform set_config('t.uid', adv::text, true);
  perform mtl_decide_change(c2, true);
  assert (select contract_qty from mtl_materials where id = m) = 80 and st(d) = 'accepted/deduct/approved';
  perform fails(format('select mtl_settle_discrepancy(%L, ''keep'', ''x'')', d), 'change_already_approved');

  -- outside the contract: bought as extra work; not used anywhere: taken out of the contract
  c := mtl_settle_discrepancy(e, 'extra', 'letter'); assert (select old_value || '>' || new_value from mtl_changes where id = c) = '0>6';
  c := mtl_settle_discrepancy(n, 'deduct', 'no place for it'); assert (select old_value || '>' || new_value from mtl_changes where id = c) = '18>0';
  perform mtl_settle_discrepancy(s, 'keep', 'fits'); assert st(s) = 'accepted/keep/-';
  perform mtl_decide_discrepancy(s, 'resolved', 'corrected'); assert st(s) = 'resolved/-/-';
end $t$;
\ir ../material/rollback/018_discrepancy_decisions.sql
select 'discrepancy decisions ok';
