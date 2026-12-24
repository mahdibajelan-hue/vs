-- Undo of 022: the inquiries and their answers are lost; what they put on the employer's list stays there. The three functions go back to 020 and 019.
drop function if exists mtl_inquiry_to_contractor(uuid, uuid[], text), mtl_inquiry_answer(uuid, jsonb, jsonb), mtl_inquiry_close(uuid, text), mtl_inquiry_issue(uuid, text), mtl_inquiry_save(uuid, uuid, jsonb, jsonb);
drop table if exists mtl_inquiry_lines;
drop table if exists mtl_inquiries;
drop function if exists mtl_inquiry_can(uuid);
create or replace function mtl_settle_discrepancy(p_id uuid, p_decision text, p_note text default '', p_responsible uuid default null, p_due date default null, p_impact text default null, p_new_qty numeric default null, p_doc text default '')
returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare x mtl_discrepancies; m mtl_materials; c mtl_changes; v_status text; v_old numeric; v_new numeric; v_change uuid; v_closed boolean; v_note text := btrim(coalesce(p_note, '')); v_item uuid; v_listed boolean := false;
begin
  select * into x from mtl_discrepancies where id = p_id for update;
  if x.id is null then raise exception 'not_found'; end if;
  if x.status = 'cleared' then raise exception 'not_pending'; end if;
  v_status := case when p_decision in ('review','order','fix_design','quote') then 'in_review' when p_decision in ('deduct','extra','keep','employer_supply') then 'accepted'
    when p_decision = 'reject' then 'rejected' when p_decision = 'fixed' then 'resolved' end;
  if v_status is null then raise exception 'decision_invalid'; end if;
  v_closed := x.status in ('accepted','rejected','resolved','escalated');
  -- naming who follows it up is open to the people who edit items; everything else, and taking back a decision, is for those who decide
  if not (mtl_allows(x.master_project_id, 'decide_discrepancy') or (p_decision in ('review','order') and not v_closed and x.decision is distinct from 'quote' and mtl_allows(x.master_project_id, 'edit_items'))) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_decision not in ('review','order') and v_note = '' then raise exception 'resolution_required'; end if;

  if p_decision = 'quote' and x.kind <> 'not_in_contract' then raise exception 'decision_invalid'; end if;
  if p_decision = 'employer_supply' and (x.kind not in ('not_in_contract','qty_diff') or coalesce(x.diff_qty, 0) <= 0) then raise exception 'decision_invalid'; end if;

  if x.change_id is not null then
    select * into c from mtl_changes where id = x.change_id for update;
    if c.status = 'approved' and v_closed then raise exception 'change_already_approved'; end if;
    update mtl_discrepancies set change_id = null where id = p_id;
    if c.status = 'requested' then update mtl_changes set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = 'تصمیم مغایرت عوض شد' where id = c.id; end if;
  end if;

  -- another decision instead of «the employer supplies it»: what it put on the list goes, unless something already happened with it
  if v_closed and x.decision = 'employer_supply' then
    select id into v_item from mtl_employer_items where discrepancy_id = p_id order by created_at desc limit 1;
    if v_item is not null then
      if exists (select 1 from mtl_shipment_lines where employer_item_id = v_item) or exists (select 1 from mtl_warehouse_lines where employer_item_id = v_item) or exists (select 1 from mtl_employer_test_lines where employer_item_id = v_item) then raise exception 'employer_item_used'; end if;
      delete from mtl_employer_items where id = v_item;
    end if;
  end if;
  if p_decision = 'employer_supply' then
    insert into mtl_employer_items (master_project_id, material_id, qty, source, note, discrepancy_id) values (x.master_project_id, x.material_id, x.diff_qty, 'purchase', v_note, p_id);
    v_listed := true;
  end if;

  if p_decision in ('deduct','extra') then
    if x.kind not in ('not_in_contract','qty_diff','no_order','under_ordered') then raise exception 'decision_invalid'; end if;
    select * into m from mtl_materials where id = x.material_id for update;
    if m.id is null then raise exception 'not_found'; end if;
    v_old := coalesce(m.contract_qty, 0); v_new := coalesce(p_new_qty, greatest(0, coalesce(m.detail_qty, 0) - mtl_employer_qty(m.id)));
    if v_new < 0 or (p_decision = 'deduct' and v_new >= v_old) or (p_decision = 'extra' and v_new <= v_old) then raise exception 'settle_qty_invalid'; end if;
    if exists (select 1 from mtl_changes where material_id = m.id and field = 'contract_qty' and status = 'requested') then raise exception 'change_pending'; end if;
    insert into mtl_changes (master_project_id, material_id, field, old_value, new_value, reason, doc_ref)
    values (x.master_project_id, m.id, 'contract_qty', v_old::text, v_new::text, case p_decision when 'deduct' then 'کسر کار — ' else 'اضافه کار — ' end || v_note, coalesce(p_doc, '')) returning id into v_change;
  end if;

  update mtl_discrepancies set status = v_status, decision = nullif(p_decision, 'review'), change_id = v_change, resolution = case when v_note = '' then resolution else v_note end,
    responsible = coalesce(p_responsible, responsible), due_date = coalesce(p_due, due_date), impact = coalesce(p_impact, impact),
    -- goods on the employer's list close the difference: any later one is a new question
    decided_diff = case when v_status = 'in_review' then null when v_listed then 0 else diff_qty end,
    decided_by = case when p_decision = 'review' then decided_by else auth.uid() end, decided_at = case when p_decision = 'review' then decided_at else now() end
  where id = p_id;
  return v_change;
end $f$;

create or replace function mtl_quote_submit(p_discrepancy uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_discrepancies; m mtl_materials; q mtl_quotes; v_id uuid; v_price numeric := (p->>'unit_price')::numeric;
begin
  select * into d from mtl_discrepancies where id = p_discrepancy for update;
  if d.id is null then raise exception 'not_found'; end if;
  if not (mtl_allows(d.master_project_id, 'edit_items') or mtl_allows(d.master_project_id, 'decide_discrepancy')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if d.decision is distinct from 'quote' or d.status <> 'in_review' then raise exception 'not_pending'; end if;
  select * into m from mtl_materials where id = d.material_id;
  if coalesce(v_price, 0) <= 0 or coalesce(m.detail_qty, 0) <= 0 then raise exception 'qty_must_be_positive'; end if;
  if nullif(p->>'file_path', '') is not null and mtl_file_project(p->>'file_path') is distinct from d.master_project_id then raise exception 'not_allowed' using errcode = '42501'; end if;
  -- a corrected price replaces the one still waiting, only by the same person
  select * into q from mtl_quotes where discrepancy_id = d.id and status = 'submitted' for update;
  if q.id is not null then
    if q.submitted_by is distinct from auth.uid() then raise exception 'quote_pending'; end if;
    update mtl_quotes set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = 'با قیمت تازه جایگزین شد' where id = q.id;
  end if;
  insert into mtl_quotes (master_project_id, discrepancy_id, material_id, qty, unit_price, supplier, letter_no, note, file_path, file_name)
  values (d.master_project_id, d.id, d.material_id, m.detail_qty, v_price, coalesce(p->>'supplier', ''), coalesce(p->>'letter_no', ''), coalesce(p->>'note', ''), nullif(p->>'file_path', ''), nullif(p->>'file_name', '')) returning id into v_id;
  return v_id;
end $f$;

create or replace function mtl_quote_decide(p_id uuid, p_approve boolean, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare q mtl_quotes; d mtl_discrepancies; m mtl_materials; v_change uuid;
begin
  select * into q from mtl_quotes where id = p_id;
  if q.id is null then raise exception 'not_found'; end if;
  if not mtl_allows(q.master_project_id, 'approve_change') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if q.submitted_by = auth.uid() and not is_admin_user() then raise exception 'separation_of_duties'; end if;
  if not p_approve and btrim(coalesce(p_note, '')) = '' then raise exception 'reason_required'; end if;
  select * into d from mtl_discrepancies where id = q.discrepancy_id for update;
  select * into q from mtl_quotes where id = p_id for update;
  if q.status <> 'submitted' or d.decision is distinct from 'quote' or d.status <> 'in_review' then raise exception 'not_pending'; end if;
  if p_approve then
    select * into m from mtl_materials where id = q.material_id for update;
    -- the price was given for this quantity
    if m.detail_qty is distinct from q.qty or coalesce(m.contract_qty, 0) > 0 then raise exception 'quote_qty_changed'; end if;
    if exists (select 1 from mtl_changes where material_id = m.id and field = 'contract_qty' and status = 'requested') then raise exception 'change_pending'; end if;
    insert into mtl_changes (master_project_id, material_id, field, old_value, new_value, reason, doc_ref, status, requested_by, decided_by, decided_at, decision_note)
    values (q.master_project_id, m.id, 'contract_qty', coalesce(m.contract_qty, 0)::text, q.qty::text, 'خرید جدید با قیمت تأییدشدهٔ کارفرما', q.letter_no, 'approved', q.submitted_by, auth.uid(), now(), coalesce(p_note, '')) returning id into v_change;
    update mtl_materials set contract_qty = q.qty, unit_price = q.unit_price, currency = 'IRR', fx_rate = 1 where id = m.id;
    update mtl_discrepancies set status = 'accepted', decision = 'extra', change_id = v_change, decided_diff = diff_qty, decided_by = auth.uid(), decided_at = now() where id = d.id;
  end if;
  update mtl_quotes set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(), decision_note = coalesce(p_note, '') where id = p_id;
end $f$;
