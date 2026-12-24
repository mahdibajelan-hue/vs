-- Material control: the inquiry to the employer's stores. Goods the design needs beyond the contract and the employer's list are asked from the employer's
-- goods department with one letter; what its answer shows as available and suitable joins the employer's list (goods outside the MTO, supplied by the
-- employer), and the rest is handed to the contractor (extra work, or a price first). Undo: rollback/022_store_inquiry.sql.

create table if not exists mtl_inquiries (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects (id) on delete cascade,
  status text not null default 'draft' check (status in ('draft','sent','answered','cancelled')),
  letter_no text not null default '', letter_date date, recipient text not null default '', cc text not null default '', subject text not null default '', body text not null default '', terms text not null default '',
  signer_name text not null default '', signer_title text not null default '', reply_by date, attachments jsonb not null default '[]'::jsonb,
  file_path text, -- the PDF as sent
  reply_no text not null default '', reply_date date, reply_note text not null default '', reply_files jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), issued_by uuid, issued_at timestamptz, answered_by uuid, answered_at timestamptz
);
create index if not exists mtl_inquiries_project on mtl_inquiries (master_project_id);
create unique index if not exists mtl_inquiries_no on mtl_inquiries (master_project_id, letter_no) where status in ('sent','answered');

create table if not exists mtl_inquiry_lines (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references mtl_inquiries (id) on delete cascade,
  material_id uuid not null references mtl_materials (id) on delete cascade,
  qty numeric not null check (qty > 0), -- asked
  available numeric check (available >= 0), suitable boolean, accepted numeric not null default 0 check (accepted >= 0 and accepted <= qty and accepted <= coalesce(available, 0)),
  place text not null default '', note text not null default '',
  employer_item_id uuid references mtl_employer_items (id) on delete set null, -- what the answer put on the employer's list
  unique (inquiry_id, material_id)
);
create index if not exists mtl_inquiry_lines_material on mtl_inquiry_lines (material_id);
create index if not exists mtl_inquiry_lines_item on mtl_inquiry_lines (employer_item_id) where employer_item_id is not null;

create or replace function mtl_inquiry_can(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select mtl_allows(p_project, 'decide_discrepancy') or mtl_allows(p_project, 'approve_change')
$f$;

-- reading: members of the project (a draft only by those who write it); writing: only the functions below
alter table mtl_inquiries enable row level security;
alter table mtl_inquiry_lines enable row level security;
revoke all on mtl_inquiries, mtl_inquiry_lines from anon;
revoke insert, update, delete, truncate on mtl_inquiries, mtl_inquiry_lines from authenticated;
grant select on mtl_inquiries, mtl_inquiry_lines to authenticated;
drop policy if exists mtl_inquiries_sel on mtl_inquiries;
create policy mtl_inquiries_sel on mtl_inquiries for select to authenticated using (((select is_admin_user()) or rasta_user_can_access_master_project(master_project_id)) and (status <> 'draft' or mtl_inquiry_can(master_project_id)));
drop policy if exists mtl_inquiry_lines_sel on mtl_inquiry_lines;
create policy mtl_inquiry_lines_sel on mtl_inquiry_lines for select to authenticated using (inquiry_id in (select id from mtl_inquiries));
drop trigger if exists trg_mtl_audit on mtl_inquiries;
create trigger trg_mtl_audit after insert or update or delete on mtl_inquiries for each row execute function mtl_audit_trg();

-- ───────────── the letter
create or replace function mtl_inquiry_save(p_project uuid, p_id uuid, p jsonb, p_lines jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_inquiries; v_id uuid := p_id; r jsonb;
begin
  if not mtl_inquiry_can(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' or jsonb_typeof(coalesce(p->'attachments', '[]')) <> 'array' then raise exception 'letter_incomplete'; end if;
  if p_id is not null then
    select * into i from mtl_inquiries where id = p_id for update;
    if i.id is null or i.master_project_id <> p_project then raise exception 'not_found'; end if;
    if i.status <> 'draft' then raise exception 'letter_issued'; end if;
  else
    insert into mtl_inquiries (master_project_id) values (p_project) returning id into v_id;
  end if;
  update mtl_inquiries set letter_no = btrim(coalesce(p->>'letter_no', '')), letter_date = nullif(p->>'letter_date', '')::date, recipient = coalesce(p->>'recipient', ''), cc = coalesce(p->>'cc', ''), subject = coalesce(p->>'subject', ''),
    body = coalesce(p->>'body', ''), terms = coalesce(p->>'terms', ''), signer_name = coalesce(p->>'signer_name', ''), signer_title = coalesce(p->>'signer_title', ''), reply_by = nullif(p->>'reply_by', '')::date, attachments = coalesce(p->'attachments', '[]')
  where id = v_id;
  delete from mtl_inquiry_lines where inquiry_id = v_id;
  for r in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    if not exists (select 1 from mtl_materials where id = (r->>'material_id')::uuid and master_project_id = p_project) then raise exception 'not_found'; end if;
    if coalesce((r->>'qty')::numeric, 0) <= 0 then raise exception 'qty_must_be_positive'; end if;
    insert into mtl_inquiry_lines (inquiry_id, material_id, qty) values (v_id, (r->>'material_id')::uuid, (r->>'qty')::numeric);
  end loop;
  return v_id;
end $f$;

create or replace function mtl_inquiry_issue(p_id uuid, p_file text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_inquiries;
begin
  select * into i from mtl_inquiries where id = p_id for update;
  if i.id is null then raise exception 'not_found'; end if;
  if not mtl_allows(i.master_project_id, 'approve_change') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status <> 'draft' then raise exception 'letter_issued'; end if;
  if i.letter_no = '' or i.letter_date is null or btrim(i.recipient) = '' or btrim(i.subject) = '' or btrim(i.body) = '' or btrim(i.signer_name) = '' or coalesce(p_file, '') = '' or mtl_file_project(p_file) is distinct from i.master_project_id
    or not exists (select 1 from mtl_inquiry_lines where inquiry_id = p_id) then raise exception 'letter_incomplete'; end if;
  if exists (select 1 from mtl_inquiries where master_project_id = i.master_project_id and letter_no = i.letter_no and status in ('sent','answered')) then raise exception 'letter_no_used'; end if;
  -- one question about the same goods at a time
  perform 1 from mtl_materials m join mtl_inquiry_lines l on l.material_id = m.id where l.inquiry_id = p_id order by m.id for update of m;
  if exists (select 1 from mtl_inquiry_lines a join mtl_inquiry_lines b on b.material_id = a.material_id join mtl_inquiries o on o.id = b.inquiry_id where a.inquiry_id = p_id and o.id <> p_id and o.status = 'sent') then raise exception 'inquiry_open'; end if;
  update mtl_inquiries set status = 'sent', file_path = p_file, issued_by = auth.uid(), issued_at = now() where id = p_id;
end $f$;

-- a draft goes away; a letter that will get no answer is set aside, and its goods can be asked again or handed to the contractor
create or replace function mtl_inquiry_close(p_id uuid, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_inquiries;
begin
  select * into i from mtl_inquiries where id = p_id for update;
  if i.id is null then raise exception 'not_found'; end if;
  if not mtl_inquiry_can(i.master_project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status = 'draft' then delete from mtl_inquiries where id = p_id; return; end if;
  if i.status <> 'sent' then raise exception 'not_pending'; end if;
  if btrim(coalesce(p_note, '')) = '' then raise exception 'reason_required'; end if;
  update mtl_inquiries set status = 'cancelled', reply_note = btrim(p_note), answered_by = auth.uid(), answered_at = now() where id = p_id;
end $f$;

-- ───────────── the answer: every line gets what is there and whether it fits. It can be corrected until something happened with the goods.
create or replace function mtl_inquiry_answer(p_id uuid, p jsonb, p_lines jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_inquiries; l mtl_inquiry_lines; m mtl_materials; r jsonb; v_av numeric; v_ok boolean; v_acc numeric; v_item uuid; v_need text;
begin
  select * into i from mtl_inquiries where id = p_id for update;
  if i.id is null then raise exception 'not_found'; end if;
  if not mtl_inquiry_can(i.master_project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status not in ('sent','answered') then raise exception 'not_pending'; end if;
  if nullif(p->>'reply_date', '') is null or jsonb_typeof(coalesce(p->'files', '[]')) <> 'array' or jsonb_typeof(coalesce(p_lines, 'null')) <> 'array' then raise exception 'inquiry_incomplete'; end if;
  for l in select * from mtl_inquiry_lines where inquiry_id = p_id order by material_id loop
    select x into r from jsonb_array_elements(p_lines) x where x->>'id' = l.id::text;
    v_av := (r->>'available')::numeric; v_ok := (r->>'suitable')::boolean; v_acc := coalesce((r->>'accepted')::numeric, 0);
    if v_av is null or v_av < 0 or (v_av > 0 and v_ok is null) then raise exception 'inquiry_incomplete'; end if;
    if v_acc < 0 or v_acc > v_av or v_acc > l.qty or (v_acc > 0 and v_ok is distinct from true) then raise exception 'inquiry_qty_invalid'; end if;
    if v_av > 0 and not v_ok and btrim(coalesce(r->>'note', '')) = '' then raise exception 'reason_required'; end if;
    select * into m from mtl_materials where id = l.material_id for update;
    v_item := l.employer_item_id;
    -- a correction that does not touch these goods leaves their row, and what already happened with it, alone
    if v_item is not null and v_acc = l.accepted and coalesce(r->>'place', '') = l.place then
      update mtl_inquiry_lines set available = v_av, suitable = v_ok, note = coalesce(r->>'note', '') where id = l.id; continue;
    end if;
    if v_item is not null then
      if exists (select 1 from mtl_shipment_lines where employer_item_id = v_item) or exists (select 1 from mtl_warehouse_lines where employer_item_id = v_item) or exists (select 1 from mtl_employer_test_lines where employer_item_id = v_item) then raise exception 'employer_item_used'; end if;
      delete from mtl_employer_items where id = v_item; v_item := null;
    end if;
    if v_acc > 0 then
      -- not more than the project still lacks, and not next to a change of the contract that is on its way for the same goods
      if v_acc > coalesce(m.detail_qty, 0) - coalesce(m.contract_qty, 0) - mtl_employer_qty(m.id) + 0.000001 then raise exception 'inquiry_qty_high'; end if;
      if exists (select 1 from mtl_changes where material_id = m.id and field = 'contract_qty' and status = 'requested') then raise exception 'change_pending'; end if;
      v_need := case when r->>'test_need' in ('none','required') then r->>'test_need' else 'unknown' end;
      insert into mtl_employer_items (master_project_id, material_id, line_no, qty, source, place, test_need, note)
      values (i.master_project_id, l.material_id, 'خارج از MTO', v_acc, 'store', coalesce(r->>'place', ''), v_need, 'استعلام ' || i.letter_no) returning id into v_item;
    end if;
    update mtl_inquiry_lines set available = v_av, suitable = case when v_av > 0 then v_ok end, accepted = v_acc, place = coalesce(r->>'place', ''), note = coalesce(r->>'note', ''), employer_item_id = v_item where id = l.id;
  end loop;
  update mtl_inquiries set status = 'answered', reply_no = btrim(coalesce(p->>'reply_no', '')), reply_date = (p->>'reply_date')::date, reply_note = coalesce(p->>'note', ''), reply_files = coalesce(p->'files', '[]'), answered_by = auth.uid(), answered_at = now() where id = p_id;
end $f$;

-- what the employer cannot give goes to the contractor: extra work where there is a price, otherwise a price is asked first. Returns how many items were handed over.
create or replace function mtl_inquiry_to_contractor(p_project uuid, p_materials uuid[], p_note text) returns int language plpgsql security definer set search_path to 'public' as $f$
declare v uuid; m mtl_materials; d mtl_discrepancies; v_rem numeric; v_emp numeric; v_kind text; v_n int := 0;
begin
  if not mtl_allows(p_project, 'decide_discrepancy') then raise exception 'not_allowed' using errcode = '42501'; end if;
  foreach v in array p_materials loop
    select * into m from mtl_materials where id = v and master_project_id = p_project for update;
    if m.id is null then raise exception 'not_found'; end if;
    if exists (select 1 from mtl_inquiry_lines l join mtl_inquiries i on i.id = l.inquiry_id where l.material_id = v and i.status = 'sent') then raise exception 'inquiry_open'; end if;
    v_emp := mtl_employer_qty(v); v_rem := coalesce(m.detail_qty, 0) - coalesce(m.contract_qty, 0) - v_emp;
    if v_rem <= 0 then continue; end if;
    v_kind := case when coalesce(m.contract_qty, 0) + v_emp > 0 then 'qty_diff' else 'not_in_contract' end;
    -- the same row the comparison makes (mtl_sync_discrepancies)
    insert into mtl_discrepancies as x (master_project_id, material_id, kind, fingerprint, diff_qty) values (p_project, v, v_kind, v_kind || ':' || v, v_rem)
    on conflict (master_project_id, fingerprint) do update set diff_qty = excluded.diff_qty, last_seen_at = now(), status = case when x.status = 'cleared' then 'open' else x.status end returning * into d;
    if d.status = 'in_review' and d.decision in ('quote','fix_design') then continue; end if;
    update mtl_discrepancies set status = 'cleared', last_seen_at = now() where master_project_id = p_project and material_id = v and source = 'auto' and kind in ('qty_diff','not_in_contract') and id <> d.id and status in ('open','in_review');
    perform mtl_settle_discrepancy(d.id, case when coalesce(m.contract_qty, 0) > 0 or coalesce(m.unit_price, 0) > 0 then 'extra' else 'quote' end, p_note, null, null, null, m.detail_qty - v_emp, '');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $f$;

-- ───────────── goods outside the contract of which the employer gives a part: the rest can be priced and bought too, and only the rest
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

  if p_decision = 'quote' and x.kind <> 'not_in_contract' and not (x.kind = 'qty_diff' and coalesce(x.diff_qty, 0) > 0 and coalesce((select contract_qty from mtl_materials where id = x.material_id), 0) <= 0) then raise exception 'decision_invalid'; end if;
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
declare d mtl_discrepancies; m mtl_materials; q mtl_quotes; v_id uuid; v_qty numeric; v_price numeric := (p->>'unit_price')::numeric;
begin
  select * into d from mtl_discrepancies where id = p_discrepancy for update;
  if d.id is null then raise exception 'not_found'; end if;
  if not (mtl_allows(d.master_project_id, 'edit_items') or mtl_allows(d.master_project_id, 'decide_discrepancy')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if d.decision is distinct from 'quote' or d.status <> 'in_review' then raise exception 'not_pending'; end if;
  select * into m from mtl_materials where id = d.material_id;
  v_qty := coalesce(m.detail_qty, 0) - mtl_employer_qty(m.id);
  if coalesce(v_price, 0) <= 0 or v_qty <= 0 then raise exception 'qty_must_be_positive'; end if;
  if nullif(p->>'file_path', '') is not null and mtl_file_project(p->>'file_path') is distinct from d.master_project_id then raise exception 'not_allowed' using errcode = '42501'; end if;
  -- a corrected price replaces the one still waiting, only by the same person
  select * into q from mtl_quotes where discrepancy_id = d.id and status = 'submitted' for update;
  if q.id is not null then
    if q.submitted_by is distinct from auth.uid() then raise exception 'quote_pending'; end if;
    update mtl_quotes set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = 'با قیمت تازه جایگزین شد' where id = q.id;
  end if;
  insert into mtl_quotes (master_project_id, discrepancy_id, material_id, qty, unit_price, supplier, letter_no, note, file_path, file_name)
  values (d.master_project_id, d.id, d.material_id, v_qty, v_price, coalesce(p->>'supplier', ''), coalesce(p->>'letter_no', ''), coalesce(p->>'note', ''), nullif(p->>'file_path', ''), nullif(p->>'file_name', '')) returning id into v_id;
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
    if coalesce(m.detail_qty, 0) - mtl_employer_qty(m.id) <> q.qty or coalesce(m.contract_qty, 0) > 0 then raise exception 'quote_qty_changed'; end if;
    if exists (select 1 from mtl_changes where material_id = m.id and field = 'contract_qty' and status = 'requested') then raise exception 'change_pending'; end if;
    insert into mtl_changes (master_project_id, material_id, field, old_value, new_value, reason, doc_ref, status, requested_by, decided_by, decided_at, decision_note)
    values (q.master_project_id, m.id, 'contract_qty', coalesce(m.contract_qty, 0)::text, q.qty::text, 'خرید جدید با قیمت تأییدشدهٔ کارفرما', q.letter_no, 'approved', q.submitted_by, auth.uid(), now(), coalesce(p_note, '')) returning id into v_change;
    update mtl_materials set contract_qty = q.qty, unit_price = q.unit_price, currency = 'IRR', fx_rate = 1 where id = m.id;
    update mtl_discrepancies set status = 'accepted', decision = 'extra', change_id = v_change, decided_diff = diff_qty, decided_by = auth.uid(), decided_at = now() where id = d.id;
  end if;
  update mtl_quotes set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(), decision_note = coalesce(p_note, '') where id = p_id;
end $f$;

revoke all on function mtl_inquiry_can(uuid), mtl_inquiry_save(uuid, uuid, jsonb, jsonb), mtl_inquiry_issue(uuid, text), mtl_inquiry_close(uuid, text), mtl_inquiry_answer(uuid, jsonb, jsonb), mtl_inquiry_to_contractor(uuid, uuid[], text) from public, anon;
grant execute on function mtl_inquiry_can(uuid), mtl_inquiry_save(uuid, uuid, jsonb, jsonb), mtl_inquiry_issue(uuid, text), mtl_inquiry_close(uuid, text), mtl_inquiry_answer(uuid, jsonb, jsonb), mtl_inquiry_to_contractor(uuid, uuid[], text) to authenticated;
