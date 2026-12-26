-- run by hand: takes back 025
drop trigger if exists trg_mtl_keep on mtl_materials; drop trigger if exists trg_mtl_keep on mtl_purchase_orders; drop function if exists mtl_keep_guard();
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
