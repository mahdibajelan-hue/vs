-- Care of the goods in the stores: who signs what and in which order, the shelf address of the goods, and stocktaking.
-- 1. Vouchers and the MRS are signed with a one-time code, whatever the general setting. The one who asks for goods does not release them or approve
--    them for the supervision; the storekeeper cannot carry out more than was signed for; goods that leave name who took them and the heat number.
--    Nothing moves the ledger outside a signed voucher or a signed count any more.
-- 2. The MRS is signed in order: storekeeper, site head, specialist supervisor, head of supervision. Signatures already given stay.
-- 3. mtl_bins: where in a store an item lies (yard, rack, shelf).
-- 4. mtl_counts: a store counted by the contractor, the consultant or the employer. The book quantity is taken at the moment an item is counted; a
--    difference is counted again and explained; the store's side and the supervising side both sign; the last signature corrects the ledger.
-- Undo: rollback/024_store_care.sql

-- ───────────── 1. vouchers
alter table mtl_requisitions add column if not exists receiver text not null default '';
alter table mtl_requisition_lines add column if not exists heat_no text not null default '';

create or replace function mtl_sign_code() returns void language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if esg_step_up() is null then raise exception 'step_up_required'; end if;
end $f$;

create or replace function mtl_req_signer_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_proj uuid; v_asker uuid; v_other uuid;
begin
  if new.role = 'requester' or new.user_id is null then return new; end if;
  select master_project_id, requester_id into v_proj, v_asker from mtl_requisitions where id = new.requisition_id;
  if not exists (select 1 from mtl_project_roles r where r.project_id = v_proj and r.user_id = new.user_id and r.active
    and r.role = any (case new.role when 'site_supervisor' then array['contractor','controller','manager'] when 'supervision_supervisor' then array['consultant','inspector','employer','manager'] else array['storekeeper','controller','manager'] end)) then
    raise exception 'signer_role_missing';
  end if;
  if new.role in ('supervision_supervisor','storekeeper') and new.user_id = v_asker then raise exception 'requester_cannot_release'; end if;
  if new.role in ('site_supervisor','supervision_supervisor') then
    select user_id into v_other from mtl_requisition_signers where requisition_id = new.requisition_id and role in ('site_supervisor','supervision_supervisor') and role <> new.role;
    if v_other = new.user_id then raise exception 'signers_must_differ'; end if;
  end if;
  return new;
end $f$;

-- creating a voucher is its first signature; the first form of the function (008), which the app has not called since 012, would go around it
drop function if exists mtl_req_create(uuid, text, text, text, date, text, jsonb, jsonb);
do $$ declare d text; o oid; begin
  select oid into o from pg_proc where proname = 'mtl_req_create' and pronamespace = 'public'::regnamespace and pronargs = 17;
  if o is null then raise exception 'mtl_req_create is not the expected version'; end if;
  d := pg_get_functiondef(o);
  if position('mtl_sign_code' in d) = 0 then
    d := regexp_replace(d, '\nbegin\n', E'\nbegin\n  perform mtl_sign_code();\n', 'i');
    if position('mtl_sign_code' in d) = 0 then raise exception 'mtl_req_create is not the expected version'; end if;
    execute d;
  end if;
end $$;

drop function if exists mtl_req_sign(uuid, text, text, jsonb);
-- p_issue: [{"line_id": uuid, "qty": n, "heat": "…"}]; p_receiver: who took the goods
create or replace function mtl_req_sign(p_req uuid, p_decision text, p_note text default '', p_issue jsonb default null, p_receiver text default '') returns text language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_requisitions; sg mtl_requisition_signers; v_img text; it jsonb; ln mtl_requisition_lines; v_qty numeric; v_kind text; v_tx uuid; v_any boolean := false;
begin
  perform mtl_sign_code();
  select * into r from mtl_requisitions where id = p_req for update;
  if r.id is null then raise exception 'not_found'; end if;
  if r.status <> 'awaiting_signatures' then raise exception 'not_pending'; end if;
  select * into sg from mtl_requisition_signers where requisition_id = p_req and user_id = auth.uid() and decision = 'pending' order by sort limit 1;
  if sg.id is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if exists (select 1 from mtl_requisition_signers where requisition_id = p_req and sort < sg.sort and decision <> 'approved') then raise exception 'previous_signature_missing'; end if;
  select image into v_img from user_signatures where user_id = auth.uid();
  if p_decision = 'reject' then
    if coalesce(btrim(p_note), '') = '' then raise exception 'reason_required'; end if;
    update mtl_requisition_signers set decision = 'rejected', signed_at = now(), note = btrim(p_note), signature_image = v_img where id = sg.id;
    update mtl_requisitions set status = 'rejected', reject_reason = btrim(p_note) where id = p_req;
    return 'rejected';
  end if;
  if p_decision <> 'approve' then raise exception 'invalid_decision'; end if;
  if sg.role = 'storekeeper' then
    if p_issue is null then raise exception 'quantities_in_voucher'; end if;
    if r.operation in ('issue','consume') and btrim(coalesce(p_receiver, '')) = '' then raise exception 'receiver_required'; end if;
    v_kind := case r.operation when 'consume' then 'issue' else r.operation end;
    for it in select * from jsonb_array_elements(p_issue) loop
      select * into ln from mtl_requisition_lines where id = (it ->> 'line_id')::uuid and requisition_id = p_req;
      if ln.id is null then raise exception 'not_found'; end if;
      v_qty := coalesce((it ->> 'qty')::numeric, 0);
      -- what was signed for is the most that can be carried out, also in an adjustment; a line is carried out once
      if v_qty > ln.qty_requested or ln.qty_issued > 0 then raise exception 'qty_exceeds_item'; end if;
      if v_qty > 0 then
        v_any := true;
        if r.operation = 'transfer' and v_qty > mtl_onhand(ln.material_id) then raise exception 'insufficient_stock'; end if;
        v_tx := mtl_post_txn(ln.material_id, v_kind, v_qty, current_date, r.from_loc, r.to_loc, r.facility, r.front, null, r.work_op, r.activity_qty, r.activity_unit, r.contractor_org_id, r.number,
          case r.operation when 'scrap' then 'ضایعات: ' || r.reason when 'adjust' then 'تعدیل: ' || r.reason else 'حواله انبار ' || r.number end, case when r.operation = 'adjust' then r.adjust_sign else null end);
        -- the four signatures are the approval that scrap and adjustment would otherwise wait for
        if r.operation in ('scrap','adjust') then update mtl_txns set status = 'posted', approved_by = auth.uid(), approved_at = now() where id = v_tx; end if;
        update mtl_requisition_lines set qty_issued = v_qty, heat_no = btrim(coalesce(it ->> 'heat', '')) where id = ln.id;
      end if;
    end loop;
    if not v_any then raise exception 'nothing_carried_out'; end if;
    update mtl_requisition_signers set decision = 'approved', signed_at = now(), note = coalesce(p_note, ''), signature_image = v_img where id = sg.id;
    update mtl_requisitions set status = 'issued', issued_at = now(), receiver = btrim(coalesce(p_receiver, '')) where id = p_req;
    return 'issued';
  end if;
  update mtl_requisition_signers set decision = 'approved', signed_at = now(), note = coalesce(p_note, ''), signature_image = v_img where id = sg.id;
  return 'signed';
end $f$;
revoke all on function mtl_req_sign(uuid, text, text, jsonb, text) from public, anon;
grant execute on function mtl_req_sign(uuid, text, text, jsonb, text) to authenticated;

-- the ledger moves only through a signed voucher or count: these were open to one person alone
do $$ declare o oid; begin
  for o in select oid from pg_proc where proname in ('mtl_post_txn', 'mtl_void_txn') and pronamespace = 'public'::regnamespace loop
    execute format('revoke all on function %s from public, anon, authenticated', o::regprocedure);
  end loop;
end $$;

-- ───────────── 2. the MRS, in order
create or replace function mtl_mrs_sign(p_receipt uuid, p_role text) returns text language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_warehouse_receipts; v_order text[] := array['storekeeper','site_head','supervisor','supervision_head'];
begin
  perform mtl_sign_code();
  select * into r from mtl_warehouse_receipts where id = p_receipt for update;
  if r.id is null then raise exception 'not_found'; end if;
  if p_role is null or p_role <> all (v_order) then raise exception 'invalid_kind'; end if;
  -- the position itself is needed: being an administrator does not make someone the supervisor
  if not exists (select 1 from mtl_mrs_signers(r.master_project_id) x where x.user_id = auth.uid() and x.role = p_role) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if exists (select 1 from mtl_mrs_signatures where receipt_id = p_receipt and role = p_role) then raise exception 'mrs_already_signed'; end if;
  if exists (select 1 from mtl_warehouse_lines where receipt_id = p_receipt and condition = 'ok' and inspection_status in ('pending','quarantine')) then raise exception 'mrs_not_inspected'; end if;
  if not exists (select 1 from mtl_warehouse_lines where receipt_id = p_receipt and condition = 'ok' and inspection_status = 'accepted' and quantity_received > 0) then raise exception 'mrs_nothing_sound'; end if;
  if exists (select 1 from unnest(v_order[1:array_position(v_order, p_role) - 1]) x where not exists (select 1 from mtl_mrs_signatures s where s.receipt_id = p_receipt and s.role = x)) then raise exception 'previous_signature_missing'; end if;
  insert into mtl_mrs_signatures (receipt_id, role, user_id, user_name, signature_image)
  values (p_receipt, p_role, auth.uid(), coalesce((select full_name from profiles where id = auth.uid()), ''), (select image from user_signatures where user_id = auth.uid()));
  if (select count(*) from mtl_mrs_signatures where receipt_id = p_receipt) < 4 then return 'signed'; end if;
  perform set_config('mtl.mrs', '1', true);
  update mtl_warehouse_receipts set mrs_date = (now() at time zone 'Asia/Tehran')::date where id = p_receipt;
  perform set_config('mtl.mrs', '', true);
  return 'completed';
end $f$;

-- ───────────── 3. where in the store
create table if not exists mtl_bins (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects (id) on delete cascade,
  material_id uuid not null references mtl_materials (id) on delete cascade,
  store text not null,
  address text not null,
  updated_by uuid default auth.uid(), updated_at timestamptz not null default now(),
  unique (material_id, store)
);
create index if not exists idx_mtl_bins_project on mtl_bins (master_project_id);

create or replace function mtl_bin_set(p_material uuid, p_store text, p_address text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_proj uuid;
begin
  select master_project_id into v_proj from mtl_materials where id = p_material;
  if v_proj is null then raise exception 'not_found'; end if;
  if not mtl_allows(v_proj, 'post_txn') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if btrim(coalesce(p_store, '')) = '' then raise exception 'store_required'; end if;
  if btrim(coalesce(p_address, '')) = '' then delete from mtl_bins where material_id = p_material and store = btrim(p_store); return; end if;
  insert into mtl_bins (master_project_id, material_id, store, address) values (v_proj, p_material, btrim(p_store), btrim(p_address))
    on conflict (material_id, store) do update set address = excluded.address, updated_by = auth.uid(), updated_at = now();
end $f$;

-- ───────────── 4. stocktaking
create table if not exists mtl_counts (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects (id) on delete cascade,
  number text not null,
  party text not null check (party in ('contractor','consultant','employer')),
  store text not null,
  scope text not null default 'all' check (scope in ('all','value','sample')),
  status text not null default 'counting' check (status in ('counting','signing','closed','cancelled')),
  note text not null default '',
  return_note text not null default '',
  keeper_id uuid, keeper_name text not null default '', keeper_at timestamptz, keeper_image text,
  review_id uuid, review_name text not null default '', review_at timestamptz, review_image text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  submitted_at timestamptz, closed_at timestamptz,
  unique (master_project_id, number)
);
-- one open count per store
create unique index if not exists mtl_counts_open on mtl_counts (master_project_id, store) where status in ('counting','signing');
create table if not exists mtl_count_lines (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references mtl_counts (id) on delete cascade,
  material_id uuid not null references mtl_materials (id) on delete cascade,
  book_qty numeric, first_qty numeric, counted_qty numeric check (counted_qty >= 0),
  tries int not null default 0,
  reason text not null default '',
  counted_by uuid, counted_at timestamptz,
  unique (count_id, material_id)
);
do $$ declare t text; begin
  foreach t in array array['mtl_bins','mtl_counts','mtl_count_lines'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke insert, update, delete, truncate on %I from authenticated', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists %I on %I', t || '_sel', t);
    execute format('drop trigger if exists trg_mtl_audit on %I', t);
    execute format('create trigger trg_mtl_audit after insert or update or delete on %I for each row execute function mtl_audit_trg()', t);
  end loop;
end $$;
create policy mtl_bins_sel on mtl_bins for select to authenticated using (is_admin_user() or rasta_user_can_access_master_project(master_project_id));
create policy mtl_counts_sel on mtl_counts for select to authenticated using (is_admin_user() or rasta_user_can_access_master_project(master_project_id));
create policy mtl_count_lines_sel on mtl_count_lines for select to authenticated using (exists (select 1 from mtl_counts c where c.id = count_id and (is_admin_user() or rasta_user_can_access_master_project(c.master_project_id))));

create or replace function mtl_has_role(p_project uuid, p_roles text[]) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from mtl_project_roles r where r.project_id = p_project and r.user_id = auth.uid() and r.active and r.role = any (p_roles))
$f$;
-- the roles of each side (the same lists as COUNT_ROLES in the app)
create or replace function mtl_count_roles(p_side text) returns text[] language sql immutable as $f$
  select case p_side when 'contractor' then array['storekeeper','contractor','controller','manager'] when 'consultant' then array['consultant','inspector','manager'] when 'employer' then array['employer','manager'] end
$f$;

create or replace function mtl_count_open(p_project uuid, p_party text, p_store text, p_scope text, p_note text, p_materials uuid[]) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v_id uuid; v_no text;
begin
  if mtl_count_roles(p_party) is null then raise exception 'invalid_kind'; end if;
  if not mtl_has_role(p_project, mtl_count_roles(p_party)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if btrim(coalesce(p_store, '')) = '' then raise exception 'store_required'; end if;
  if exists (select 1 from mtl_counts where master_project_id = p_project and store = btrim(p_store) and status in ('counting','signing')) then raise exception 'count_already_open'; end if;
  if exists (select 1 from unnest(coalesce(p_materials, '{}')) x where not exists (select 1 from mtl_materials m where m.id = x and m.master_project_id = p_project)) then raise exception 'not_found'; end if;
  select 'CNT-' || lpad((coalesce(max(substring(number from '\d+$')::int), 0) + 1)::text, 3, '0') into v_no from mtl_counts where master_project_id = p_project;
  insert into mtl_counts (master_project_id, number, party, store, scope, note) values (p_project, v_no, p_party, btrim(p_store), coalesce(p_scope, 'all'), btrim(coalesce(p_note, ''))) returning id into v_id;
  insert into mtl_count_lines (count_id, material_id) select v_id, x from (select distinct unnest(coalesce(p_materials, '{}')) as x) y;
  return v_id;
end $f$;

-- One item counted. The answer says only whether it agrees with the book, not by how much: ok | again (count it once more) | differs (counted twice; a reason is needed).
create or replace function mtl_count_put(p_count uuid, p_material uuid, p_qty numeric, p_reason text default null) returns text language plpgsql security definer set search_path to 'public' as $f$
declare c mtl_counts; l mtl_count_lines; v_book numeric;
begin
  select * into c from mtl_counts where id = p_count for update;
  if c.id is null then raise exception 'not_found'; end if;
  if not mtl_has_role(c.master_project_id, mtl_count_roles(c.party)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.status <> 'counting' then raise exception 'not_pending'; end if;
  if not exists (select 1 from mtl_materials where id = p_material and master_project_id = c.master_project_id) then raise exception 'not_found'; end if;
  if p_qty is not null then
    if p_qty < 0 then raise exception 'qty_must_be_positive'; end if;
    perform 1 from mtl_materials where id = p_material for no key update; -- no voucher slips in between
    v_book := mtl_onhand_at(p_material, c.store);
    insert into mtl_count_lines (count_id, material_id) values (p_count, p_material) on conflict do nothing;
    update mtl_count_lines set book_qty = v_book, first_qty = coalesce(first_qty, p_qty), counted_qty = p_qty, tries = tries + 1, counted_by = auth.uid(), counted_at = now(), reason = case when abs(p_qty - v_book) < 0.000001 then '' else reason end
      where count_id = p_count and material_id = p_material;
  end if;
  if p_reason is not null then update mtl_count_lines set reason = btrim(p_reason) where count_id = p_count and material_id = p_material; end if;
  select * into l from mtl_count_lines where count_id = p_count and material_id = p_material;
  if l.id is null or l.counted_qty is null then raise exception 'count_incomplete'; end if;
  return case when abs(l.counted_qty - l.book_qty) < 0.000001 then 'ok' when l.tries < 2 then 'again' else 'differs' end;
end $f$;

create or replace function mtl_count_submit(p_count uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare c mtl_counts;
begin
  select * into c from mtl_counts where id = p_count for update;
  if c.id is null then raise exception 'not_found'; end if;
  if not mtl_has_role(c.master_project_id, mtl_count_roles(c.party)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.status <> 'counting' then raise exception 'not_pending'; end if;
  if not exists (select 1 from mtl_count_lines where count_id = p_count) or exists (select 1 from mtl_count_lines where count_id = p_count and counted_qty is null) then raise exception 'count_incomplete'; end if;
  if exists (select 1 from mtl_count_lines where count_id = p_count and abs(counted_qty - book_qty) >= 0.000001 and tries < 2) then raise exception 'count_again_needed'; end if;
  if exists (select 1 from mtl_count_lines where count_id = p_count and abs(counted_qty - book_qty) >= 0.000001 and reason = '') then raise exception 'count_reason_needed'; end if;
  update mtl_counts set status = 'signing', submitted_at = now(), return_note = '' where id = p_count;
end $f$;

-- First the side that keeps the goods, then the supervising side: the consultant or the employer. A count returned for correction loses its first signature.
create or replace function mtl_count_sign(p_count uuid, p_ok boolean, p_note text default '') returns text language plpgsql security definer set search_path to 'public' as $f$
declare c mtl_counts; l record; v_img text; v_name text; v_diff numeric; v_first boolean;
begin
  perform mtl_sign_code();
  select * into c from mtl_counts where id = p_count for update;
  if c.id is null then raise exception 'not_found'; end if;
  if c.status <> 'signing' then raise exception 'not_pending'; end if;
  v_first := c.keeper_id is null;
  if not mtl_has_role(c.master_project_id, case when v_first then mtl_count_roles('contractor') when c.party = 'contractor' then mtl_count_roles('consultant') || mtl_count_roles('employer') else mtl_count_roles(c.party) end) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.keeper_id = auth.uid() then raise exception 'signers_must_differ'; end if;
  if not coalesce(p_ok, false) then
    if btrim(coalesce(p_note, '')) = '' then raise exception 'reason_required'; end if;
    update mtl_counts set status = 'counting', submitted_at = null, return_note = btrim(p_note), keeper_id = null, keeper_name = '', keeper_at = null, keeper_image = null where id = p_count;
    return 'returned';
  end if;
  select image into v_img from user_signatures where user_id = auth.uid();
  select coalesce(full_name, '') into v_name from profiles where id = auth.uid();
  if v_first then
    update mtl_counts set keeper_id = auth.uid(), keeper_name = coalesce(v_name, ''), keeper_at = now(), keeper_image = v_img where id = p_count;
    return 'signed';
  end if;
  for l in select * from mtl_count_lines where count_id = p_count and abs(counted_qty - book_qty) >= 0.000001 order by material_id loop
    perform 1 from mtl_materials where id = l.material_id for no key update;
    v_diff := l.counted_qty - l.book_qty;
    if v_diff < 0 and (-v_diff > mtl_onhand_at(l.material_id, c.store) or -v_diff > mtl_onhand(l.material_id)) then raise exception 'insufficient_in_store'; end if;
    insert into mtl_txns (master_project_id, material_id, kind, qty, adjust_sign, txn_date, from_loc, doc_ref, notes, status, approved_by, approved_at)
    values (c.master_project_id, l.material_id, 'adjust', abs(v_diff), sign(v_diff)::smallint, (now() at time zone 'Asia/Tehran')::date, c.store, c.number, 'انبارگردانی ' || c.number || ': ' || l.reason, 'posted', auth.uid(), now());
  end loop;
  update mtl_counts set status = 'closed', closed_at = now(), review_id = auth.uid(), review_name = coalesce(v_name, ''), review_at = now(), review_image = v_img where id = p_count;
  return 'closed';
end $f$;

create or replace function mtl_count_cancel(p_count uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare c mtl_counts;
begin
  select * into c from mtl_counts where id = p_count for update;
  if c.id is null then raise exception 'not_found'; end if;
  if c.status not in ('counting','signing') then raise exception 'not_pending'; end if;
  if not (c.created_by = auth.uid() or mtl_allows(c.master_project_id, '*')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'reason_required'; end if;
  update mtl_counts set status = 'cancelled', return_note = btrim(p_reason) where id = p_count;
end $f$;

do $$ declare f text; begin
  foreach f in array array['mtl_sign_code()', 'mtl_req_signer_guard()', 'mtl_has_role(uuid,text[])', 'mtl_count_roles(text)'] loop execute 'revoke all on function ' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['mtl_mrs_sign(uuid,text)', 'mtl_bin_set(uuid,text,text)', 'mtl_count_open(uuid,text,text,text,text,uuid[])', 'mtl_count_put(uuid,uuid,numeric,text)', 'mtl_count_submit(uuid)', 'mtl_count_sign(uuid,boolean,text)', 'mtl_count_cancel(uuid,text)'] loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;

-- a store renamed in the project's lists keeps its addresses, counts and waiting vouchers
do $$ declare d text := pg_get_functiondef('public.mtl_lookup_rename(uuid,text,text,text)'::regprocedure); a text := 'update mtl_txns set to_loc = p_new where master_project_id = p_project and to_loc = p_old;'; begin
  if position('mtl_bins' in d) = 0 then
    if position(a in d) = 0 then raise exception 'mtl_lookup_rename is not the expected version'; end if;
    execute replace(d, a, a || $x$
    if p_new <> p_old then
      if exists (select 1 from mtl_counts where master_project_id = p_project and store = p_old and status in ('counting','signing')) then raise exception 'count_already_open'; end if;
      delete from mtl_bins b where b.master_project_id = p_project and b.store = p_old and exists (select 1 from mtl_bins x where x.material_id = b.material_id and x.store = p_new);
      update mtl_bins set store = p_new where master_project_id = p_project and store = p_old;
      update mtl_requisitions set from_loc = p_new where master_project_id = p_project and from_loc = p_old and status = 'awaiting_signatures';
      update mtl_requisitions set to_loc = p_new where master_project_id = p_project and to_loc = p_old and status = 'awaiting_signatures';
    end if;$x$);
  end if;
end $$;

-- ───────────── the light mark (QR code of authenticity) of the MRS and of a closed count; vouchers issued before keep the hash they had
do $$ declare d text := pg_get_functiondef('public.esg_light_now(text,uuid)'::regprocedure); a text := E'  end if;\n  return o;'; b text := 'to_jsonb(r)::text || coalesce(string_agg(to_jsonb(l)::text, ''|'' order by l.id), '''')'; begin
  if position('mtl_counts' in d) = 0 then
    if position(a in d) = 0 or position(b in d) = 0 then raise exception 'esg_light_now is not the expected version'; end if;
    d := replace(d, b, '(to_jsonb(r) - case when r.receiver = '''' then ''receiver'' else '''' end)::text || coalesce(string_agg((to_jsonb(l) - case when l.heat_no = '''' then ''heat_no'' else '''' end)::text, ''|'' order by l.id), '''')');
    d := replace(d, a, $x$  elsif p_table = 'mtl_warehouse_receipts' then
    select jsonb_build_object('title', 'رسید و تأیید ورود کالا (MRS) ' || r.receipt_number, 'view', rasta_user_can_access_master_project(r.master_project_id),
        'signed', (select coalesce(jsonb_agg(jsonb_build_object('role', case g.role when 'storekeeper' then 'انباردار' when 'site_head' then 'سرپرست کارگاه' when 'supervisor' then 'ناظر تخصصی' else 'سرپرست نظارت' end, 'name', g.user_name, 'at', g.signed_at) order by g.signed_at), '[]') from mtl_mrs_signatures g where g.receipt_id = r.id),
        'sha256', esg_sha256(concat_ws('|', r.id, r.receipt_number, r.receipt_date, r.mrs_date,
          (select string_agg(concat_ws(':', l.id, l.material_id, l.quantity_received, l.condition, l.inspection_status, l.heat_no, l.cert_no), ',' order by l.id) from mtl_warehouse_lines l where l.receipt_id = r.id),
          (select string_agg(concat_ws(':', g.role, g.user_id, g.signed_at), ',' order by g.role) from mtl_mrs_signatures g where g.receipt_id = r.id))))
      into o from mtl_warehouse_receipts r where r.id = p_id and r.mrs_date is not null;
  elsif p_table = 'mtl_counts' then
    select jsonb_build_object('title', 'صورت‌جلسهٔ انبارگردانی ' || c.number, 'view', rasta_user_can_access_master_project(c.master_project_id),
        'signed', jsonb_build_array(jsonb_build_object('role', 'انباردار / پیمانکار', 'name', c.keeper_name, 'at', c.keeper_at), jsonb_build_object('role', 'مشاور / کارفرما', 'name', c.review_name, 'at', c.review_at)),
        'sha256', esg_sha256(concat_ws('|', c.id, c.number, c.party, c.store, c.closed_at, c.keeper_id, c.keeper_at, c.review_id, c.review_at,
          (select string_agg(concat_ws(':', l.material_id, l.book_qty, l.first_qty, l.counted_qty, l.reason), ',' order by l.id) from mtl_count_lines l where l.count_id = c.id))))
      into o from mtl_counts c where c.id = p_id and c.status = 'closed';
$x$ || a);
    execute d;
  end if;
end $$;
