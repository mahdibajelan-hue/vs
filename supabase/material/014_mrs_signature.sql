-- Material control: the MRS signature. Goods that reached the store are payable only after the entry inspection AND a signed MRS;
-- the P part of the monthly statement reads mrs_date (src/modules/statements/lib/materialSource.ts).
-- An MRS is a warehouse receipt (mtl_warehouse_receipts). Four signatures, in any order: the contractor's site head, the specialist
-- supervisor, the head of supervision (all by their position in the project team) and the storekeeper (by the material role). One person who holds
-- two of them may give both; the last signature sets mrs_date. From the first signature the receipt and its lines are locked.
-- Receipts that exist today stay unsigned: they become payable when they are signed. Undo: rollback/014_mrs_signature.sql.

alter table mtl_warehouse_receipts add column if not exists mrs_date date;

create table if not exists mtl_mrs_signatures (
  receipt_id uuid not null references mtl_warehouse_receipts (id) on delete cascade,
  role text not null check (role in ('site_head','supervisor','supervision_head','storekeeper')),
  user_id uuid not null,
  user_name text not null default '',
  signed_at timestamptz not null default now(),
  signature_image text,
  primary key (receipt_id, role)
);
alter table mtl_mrs_signatures enable row level security;
revoke insert, update, delete, truncate on mtl_mrs_signatures from anon, authenticated;
grant select on mtl_mrs_signatures to authenticated;
drop policy if exists mtl_mrs_signatures_sel on mtl_mrs_signatures;
create policy mtl_mrs_signatures_sel on mtl_mrs_signatures for select to authenticated
  using (exists (select 1 from mtl_warehouse_receipts r where r.id = receipt_id and (is_admin_user() or rasta_user_can_access_master_project(r.master_project_id))));

-- ───────────── locks: mrs_date only through the functions below; nothing under a signature changes
create or replace function mtl_mrs_receipt_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op = 'INSERT' then
    if new.mrs_date is not null then raise exception 'use_rpc' using errcode = '42501'; end if;
    return new;
  end if;
  if coalesce(current_setting('mtl.mrs', true), '') = '1' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    -- a cascade (the whole project is removed) passes; a receipt with a signature is not deleted on its own
    if pg_trigger_depth() = 1 and exists (select 1 from mtl_mrs_signatures where receipt_id = old.id) then raise exception 'mrs_locked' using errcode = '42501'; end if;
    return old;
  end if;
  if new.mrs_date is distinct from old.mrs_date then raise exception 'use_rpc' using errcode = '42501'; end if;
  if exists (select 1 from mtl_mrs_signatures where receipt_id = old.id) then raise exception 'mrs_locked' using errcode = '42501'; end if;
  return new;
end $f$;
drop trigger if exists trg_mtl_mrs_receipt_guard on mtl_warehouse_receipts;
create trigger trg_mtl_mrs_receipt_guard before insert or update or delete on mtl_warehouse_receipts for each row execute function mtl_mrs_receipt_guard();

create or replace function mtl_mrs_line_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  -- the receipt row is locked for the moment, so a line cannot slip in while someone is signing
  if tg_op <> 'INSERT' then
    perform 1 from mtl_warehouse_receipts where id = old.receipt_id for share;
    if exists (select 1 from mtl_mrs_signatures where receipt_id = old.receipt_id) then raise exception 'mrs_locked' using errcode = '42501'; end if;
  end if;
  if tg_op <> 'DELETE' then
    perform 1 from mtl_warehouse_receipts where id = new.receipt_id for share;
    if exists (select 1 from mtl_mrs_signatures where receipt_id = new.receipt_id) then raise exception 'mrs_locked' using errcode = '42501'; end if;
  end if;
  return coalesce(new, old);
end $f$;
drop trigger if exists trg_mtl_mrs_line_guard on mtl_warehouse_lines;
create trigger trg_mtl_mrs_line_guard before insert or update or delete on mtl_warehouse_lines for each row execute function mtl_mrs_line_guard();

-- ───────────── part of a line is sound: the line is split into an accepted and a rejected one
create or replace function mtl_inspect_part(p_line uuid, p_accepted numeric) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l mtl_warehouse_lines;
begin
  select * into l from mtl_warehouse_lines where id = p_line for update;
  if l.id is null then raise exception 'not_found'; end if;
  if not mtl_allows((select master_project_id from mtl_warehouse_receipts where id = l.receipt_id), 'inspect') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if l.condition <> 'ok' or l.inspection_status not in ('pending','quarantine') then raise exception 'not_pending'; end if;
  if p_accepted is null or p_accepted <= 0 or p_accepted >= l.quantity_received then raise exception 'part_qty_invalid'; end if;
  update mtl_warehouse_lines set quantity_received = p_accepted, inspection_status = 'accepted', inspected_by = auth.uid(), inspected_at = now() where id = p_line;
  insert into mtl_warehouse_lines (receipt_id, material_id, quantity_received, condition, inspection_status, inspected_by, inspected_at)
  values (l.receipt_id, l.material_id, l.quantity_received - p_accepted, l.condition, 'rejected', auth.uid(), now());
end $f$;

-- ───────────── who may sign what in a project: the one place that says it (the app shows the same list)
create or replace function mtl_mrs_signers(p_project uuid) returns table (role text, user_id uuid, user_name text) language sql stable security definer set search_path to 'public' as $f$
  select distinct x.role, x.user_id, coalesce(p.full_name, '') from (
    select case t.position_key when 'site_supervisor' then 'supervisor' when 'supervision_head' then 'supervision_head' else 'site_head' end as role, t.user_id
      from master_project_team t where t.project_id = p_project and t.user_id is not null and t.position_key in ('contractor_rep','site_manager','site_supervisor','supervision_head')
    union all
    select 'storekeeper', r.user_id from mtl_project_roles r where r.project_id = p_project and r.role = 'storekeeper' and r.active
  ) x left join profiles p on p.id = x.user_id
  where is_admin_user() or rasta_user_can_access_master_project(p_project)
$f$;

-- ───────────── sign / reopen
create or replace function mtl_mrs_sign(p_receipt uuid, p_role text) returns text language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_warehouse_receipts;
begin
  perform sec_require_step_up();
  select * into r from mtl_warehouse_receipts where id = p_receipt for update;
  if r.id is null then raise exception 'not_found'; end if;
  if p_role is null or p_role not in ('site_head','supervisor','supervision_head','storekeeper') then raise exception 'invalid_kind'; end if;
  -- the position itself is needed: being an administrator does not make someone the supervisor
  if not exists (select 1 from mtl_mrs_signers(r.master_project_id) x where x.user_id = auth.uid() and x.role = p_role) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if exists (select 1 from mtl_mrs_signatures where receipt_id = p_receipt and role = p_role) then raise exception 'mrs_already_signed'; end if;
  if exists (select 1 from mtl_warehouse_lines where receipt_id = p_receipt and condition = 'ok' and inspection_status in ('pending','quarantine')) then raise exception 'mrs_not_inspected'; end if;
  if not exists (select 1 from mtl_warehouse_lines where receipt_id = p_receipt and condition = 'ok' and inspection_status = 'accepted' and quantity_received > 0) then raise exception 'mrs_nothing_sound'; end if;
  insert into mtl_mrs_signatures (receipt_id, role, user_id, user_name, signature_image)
  values (p_receipt, p_role, auth.uid(), coalesce((select full_name from profiles where id = auth.uid()), ''), (select image from user_signatures where user_id = auth.uid()));
  if (select count(*) from mtl_mrs_signatures where receipt_id = p_receipt) < 4 then return 'signed'; end if;
  perform set_config('mtl.mrs', '1', true);
  update mtl_warehouse_receipts set mrs_date = (now() at time zone 'Asia/Tehran')::date where id = p_receipt;
  perform set_config('mtl.mrs', '', true);
  return 'completed';
end $f$;

-- a wrong MRS: the signatures are taken back with a reason (kept in the audit log), the receipt opens for correction and must be signed again
create or replace function mtl_mrs_reopen(p_receipt uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_warehouse_receipts;
begin
  select * into r from mtl_warehouse_receipts where id = p_receipt for update;
  if r.id is null then raise exception 'not_found'; end if;
  if not mtl_allows(r.master_project_id, '*') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'reason_required'; end if;
  if not exists (select 1 from mtl_mrs_signatures where receipt_id = p_receipt) then raise exception 'not_pending'; end if;
  insert into mtl_audit (table_name, row_id, master_project_id, action, old_row, new_row)
  values ('mtl_warehouse_receipts', p_receipt, r.master_project_id, 'MRS_REOPEN',
    jsonb_build_object('mrs_date', r.mrs_date, 'signatures', (select jsonb_agg(jsonb_build_object('role', role, 'user_id', user_id, 'signed_at', signed_at)) from mtl_mrs_signatures where receipt_id = p_receipt)),
    jsonb_build_object('reason', btrim(p_reason)));
  delete from mtl_mrs_signatures where receipt_id = p_receipt;
  perform set_config('mtl.mrs', '1', true);
  update mtl_warehouse_receipts set mrs_date = null where id = p_receipt;
  perform set_config('mtl.mrs', '', true);
end $f$;

revoke all on function mtl_mrs_signers(uuid), mtl_inspect_part(uuid, numeric), mtl_mrs_sign(uuid, text), mtl_mrs_reopen(uuid, text) from public, anon;
grant execute on function mtl_mrs_signers(uuid), mtl_inspect_part(uuid, numeric), mtl_mrs_sign(uuid, text), mtl_mrs_reopen(uuid, text) to authenticated;
