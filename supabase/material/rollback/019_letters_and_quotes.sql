-- Undo of 019: the letters and prices are lost (the quantities they brought into the contract stay); the files and the bucket stay in the storage.
drop policy if exists mtl_docs_read on storage.objects;
drop policy if exists mtl_docs_insert on storage.objects;
drop function if exists mtl_letter_save(uuid, uuid, jsonb);
drop function if exists mtl_letter_issue(uuid, text);
drop function if exists mtl_letter_remove(uuid);
drop function if exists mtl_quote_submit(uuid, jsonb);
drop function if exists mtl_quote_decide(uuid, boolean, text);
drop table if exists mtl_quotes;
drop table if exists mtl_letters;
drop function if exists mtl_file_project(text);
update mtl_discrepancies set decision = null where decision = 'quote';
create or replace function mtl_settle_discrepancy(p_id uuid, p_decision text, p_note text default '', p_responsible uuid default null, p_due date default null, p_impact text default null, p_new_qty numeric default null, p_doc text default '')
returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare x mtl_discrepancies; m mtl_materials; c mtl_changes; v_status text; v_old numeric; v_new numeric; v_change uuid; v_closed boolean; v_note text := btrim(coalesce(p_note, ''));
begin
  select * into x from mtl_discrepancies where id = p_id for update;
  if x.id is null then raise exception 'not_found'; end if;
  if x.status = 'cleared' then raise exception 'not_pending'; end if;
  v_status := case when p_decision in ('review','order','fix_design') then 'in_review' when p_decision in ('deduct','extra','keep','employer_supply') then 'accepted'
    when p_decision = 'reject' then 'rejected' when p_decision = 'fixed' then 'resolved' end;
  if v_status is null then raise exception 'decision_invalid'; end if;
  v_closed := x.status in ('accepted','rejected','resolved','escalated');
  -- naming who follows it up is open to the people who edit items; everything else, and taking back a decision, is for those who decide
  if not (mtl_allows(x.master_project_id, 'decide_discrepancy') or (p_decision in ('review','order') and not v_closed and mtl_allows(x.master_project_id, 'edit_items'))) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_decision not in ('review','order') and v_note = '' then raise exception 'resolution_required'; end if;

  if x.change_id is not null then
    select * into c from mtl_changes where id = x.change_id for update;
    if c.status = 'approved' and v_closed then raise exception 'change_already_approved'; end if;
    update mtl_discrepancies set change_id = null where id = p_id;
    if c.status = 'requested' then update mtl_changes set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = 'تصمیم مغایرت عوض شد' where id = c.id; end if;
  end if;

  if p_decision in ('deduct','extra') then
    if x.kind not in ('not_in_contract','qty_diff','no_order','under_ordered') then raise exception 'decision_invalid'; end if;
    select * into m from mtl_materials where id = x.material_id for update;
    if m.id is null then raise exception 'not_found'; end if;
    v_old := coalesce(m.contract_qty, 0); v_new := coalesce(p_new_qty, m.detail_qty, 0);
    if v_new < 0 or (p_decision = 'deduct' and v_new >= v_old) or (p_decision = 'extra' and v_new <= v_old) then raise exception 'settle_qty_invalid'; end if;
    if exists (select 1 from mtl_changes where material_id = m.id and field = 'contract_qty' and status = 'requested') then raise exception 'change_pending'; end if;
    insert into mtl_changes (master_project_id, material_id, field, old_value, new_value, reason, doc_ref)
    values (x.master_project_id, m.id, 'contract_qty', v_old::text, v_new::text, case p_decision when 'deduct' then 'کسر کار — ' else 'اضافه کار — ' end || v_note, coalesce(p_doc, '')) returning id into v_change;
  end if;

  update mtl_discrepancies set status = v_status, decision = nullif(p_decision, 'review'), change_id = v_change, resolution = case when v_note = '' then resolution else v_note end,
    responsible = coalesce(p_responsible, responsible), due_date = coalesce(p_due, due_date), impact = coalesce(p_impact, impact),
    decided_diff = case when v_status = 'in_review' then null else diff_qty end,
    decided_by = case when p_decision = 'review' then decided_by else auth.uid() end, decided_at = case when p_decision = 'review' then decided_at else now() end
  where id = p_id;
  return v_change;
end $f$;
