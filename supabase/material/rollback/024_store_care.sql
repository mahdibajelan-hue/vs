-- Undo of 024: the functions as they were before it. Shelf addresses, counts, the receiver and the heat number of vouchers are lost; what counts posted to the ledger stays.
do $$ declare d text := pg_get_functiondef('public.esg_light_now(text,uuid)'::regprocedure); begin
  d := replace(d, $x$  elsif p_table = 'mtl_warehouse_receipts' then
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
$x$, '');
  d := replace(d, $x$(to_jsonb(r) - case when r.receiver = '' then 'receiver' else '' end)::text || coalesce(string_agg((to_jsonb(l) - case when l.heat_no = '' then 'heat_no' else '' end)::text, '|' order by l.id), '')$x$, $x$to_jsonb(r)::text || coalesce(string_agg(to_jsonb(l)::text, '|' order by l.id), '')$x$);
  if position('mtl_counts' in d) > 0 or position('receiver' in d) > 0 then raise exception 'esg_light_now is not the expected version'; end if;
  execute d;
end $$;
do $$ declare d text := pg_get_functiondef('public.mtl_lookup_rename(uuid,text,text,text)'::regprocedure); begin
  d := replace(d, $x$
    if p_new <> p_old then
      if exists (select 1 from mtl_counts where master_project_id = p_project and store = p_old and status in ('counting','signing')) then raise exception 'count_already_open'; end if;
      delete from mtl_bins b where b.master_project_id = p_project and b.store = p_old and exists (select 1 from mtl_bins x where x.material_id = b.material_id and x.store = p_new);
      update mtl_bins set store = p_new where master_project_id = p_project and store = p_old;
      update mtl_requisitions set from_loc = p_new where master_project_id = p_project and from_loc = p_old and status = 'awaiting_signatures';
      update mtl_requisitions set to_loc = p_new where master_project_id = p_project and to_loc = p_old and status = 'awaiting_signatures';
    end if;$x$, '');
  if position('mtl_bins' in d) > 0 then raise exception 'mtl_lookup_rename is not the expected version'; end if;
  execute d;
end $$;
drop function if exists mtl_count_cancel(uuid, text);
drop function if exists mtl_count_sign(uuid, boolean, text);
drop function if exists mtl_count_submit(uuid);
drop function if exists mtl_count_put(uuid, uuid, numeric, text);
drop function if exists mtl_count_open(uuid, text, text, text, text, uuid[]);
drop function if exists mtl_bin_set(uuid, text, text);
drop table if exists mtl_count_lines, mtl_counts, mtl_bins;
drop function if exists mtl_count_roles(text);
drop function if exists mtl_has_role(uuid, text[]);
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
create or replace function mtl_req_signer_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_proj uuid; v_other uuid;
begin
  if new.role = 'requester' or new.user_id is null then return new; end if;
  select master_project_id into v_proj from mtl_requisitions where id = new.requisition_id;
  if not exists (select 1 from mtl_project_roles r where r.project_id = v_proj and r.user_id = new.user_id and r.active
    and r.role = any (case new.role when 'site_supervisor' then array['contractor','controller','manager'] when 'supervision_supervisor' then array['consultant','inspector','employer','manager'] else array['storekeeper','controller','manager'] end)) then
    raise exception 'signer_role_missing';
  end if;
  if new.role in ('site_supervisor','supervision_supervisor') then
    select user_id into v_other from mtl_requisition_signers where requisition_id = new.requisition_id and role in ('site_supervisor','supervision_supervisor') and role <> new.role;
    if v_other = new.user_id then raise exception 'signers_must_differ'; end if;
  end if;
  return new;
end $f$;
do $$ declare o oid; begin
  select oid into o from pg_proc where proname = 'mtl_req_create' and pronamespace = 'public'::regnamespace and pronargs = 17;
  execute replace(pg_get_functiondef(o), E'\n  perform mtl_sign_code();', '');
end $$;
drop function if exists mtl_req_sign(uuid, text, text, jsonb, text);
create or replace function mtl_req_sign(p_req uuid, p_decision text, p_note text default '', p_issue jsonb default null) returns text language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_requisitions; sg mtl_requisition_signers; v_img text; it jsonb; ln mtl_requisition_lines; v_qty numeric; v_kind text; v_tx uuid;
begin
  perform sec_require_step_up();
  select * into r from mtl_requisitions where id = p_req;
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
    if p_issue is null then raise exception 'no_sources'; end if;
    v_kind := case r.operation when 'consume' then 'issue' else r.operation end;
    for it in select * from jsonb_array_elements(p_issue) loop
      select * into ln from mtl_requisition_lines where id = (it ->> 'line_id')::uuid and requisition_id = p_req;
      if ln.id is null then raise exception 'not_found'; end if;
      v_qty := coalesce((it ->> 'qty')::numeric, 0);
      if v_qty > ln.qty_requested and r.operation <> 'adjust' then raise exception 'qty_exceeds_item'; end if;
      if v_qty > 0 then
        if r.operation = 'transfer' and v_qty > mtl_onhand(ln.material_id) then raise exception 'insufficient_stock'; end if;
        v_tx := mtl_post_txn(ln.material_id, v_kind, v_qty, current_date, r.from_loc, r.to_loc, r.facility, r.front, null, r.work_op, r.activity_qty, r.activity_unit, r.contractor_org_id, r.number,
          case r.operation when 'scrap' then 'ضایعات: ' || r.reason when 'adjust' then 'تعدیل: ' || r.reason else 'حواله انبار ' || r.number end, case when r.operation = 'adjust' then r.adjust_sign else null end);
        -- the four signatures are the approval that scrap and adjustment would otherwise wait for
        if r.operation in ('scrap','adjust') then update mtl_txns set status = 'posted', approved_by = auth.uid(), approved_at = now() where id = v_tx; end if;
        update mtl_requisition_lines set qty_issued = v_qty where id = ln.id;
      end if;
    end loop;
    update mtl_requisition_signers set decision = 'approved', signed_at = now(), note = coalesce(p_note, ''), signature_image = v_img where id = sg.id;
    update mtl_requisitions set status = 'issued', issued_at = now() where id = p_req;
    return 'issued';
  end if;
  update mtl_requisition_signers set decision = 'approved', signed_at = now(), note = coalesce(p_note, ''), signature_image = v_img where id = sg.id;
  return 'signed';
end $f$;
do $$ declare o oid; begin
  for o in select oid from pg_proc where proname in ('mtl_post_txn', 'mtl_void_txn') and pronamespace = 'public'::regnamespace loop
    execute format('grant execute on function %s to authenticated', o::regprocedure);
  end loop;
end $$;
revoke all on function mtl_req_sign(uuid, text, text, jsonb) from public, anon;
grant execute on function mtl_req_sign(uuid, text, text, jsonb) to authenticated;
drop function if exists mtl_sign_code();
alter table mtl_requisition_lines drop column if exists heat_no;
alter table mtl_requisitions drop column if exists receiver;
