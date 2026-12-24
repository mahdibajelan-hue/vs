-- Material control: the letters that announce deductions, extra work and new purchases to the contractor (copy to the consultant), other
-- letters and records about them, and the contractor's price for goods outside the contract. Undo: rollback/019_letters_and_quotes.sql.
--  goods outside the contract: decision «quote» → a letter asks for a price → the contractor enters it → the employer approves it → the
--  item enters the contract quantity with that price. The app decides nothing: it only fills the letter (lib/control/register.ts, letterText.ts).

create table if not exists mtl_letters (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects (id) on delete cascade,
  kind text not null check (kind in ('notice','price_request','record')), -- record: a letter or document written elsewhere
  status text not null default 'draft' check (status in ('draft','issued')),
  letter_no text not null default '', letter_date date,
  recipient text not null default '', cc text not null default '', subject text not null default '',
  body text not null default '', terms text not null default '', signer_name text not null default '', signer_title text not null default '',
  reply_by date, with_prices boolean not null default true,
  items jsonb not null default '[]'::jsonb,       -- the goods as written in the letter; ref = c:<change> or d:<discrepancy>
  attachments jsonb not null default '[]'::jsonb, -- [{path, name}]
  file_path text,                                 -- the PDF as issued
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), issued_by uuid, issued_at timestamptz
);
create index if not exists mtl_letters_project on mtl_letters (master_project_id);
create unique index if not exists mtl_letters_no on mtl_letters (master_project_id, letter_no) where status = 'issued' and kind <> 'record';

create table if not exists mtl_quotes (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects (id) on delete cascade,
  discrepancy_id uuid not null references mtl_discrepancies (id) on delete cascade,
  material_id uuid not null references mtl_materials (id) on delete cascade,
  qty numeric not null check (qty > 0), unit_price numeric not null check (unit_price > 0), -- rial
  supplier text not null default '', letter_no text not null default '', note text not null default '', file_path text, file_name text,
  status text not null default 'submitted' check (status in ('submitted','approved','rejected')),
  submitted_by uuid default auth.uid(), submitted_at timestamptz not null default now(),
  decided_by uuid, decided_at timestamptz, decision_note text not null default ''
);
create index if not exists mtl_quotes_project on mtl_quotes (master_project_id);
create unique index if not exists mtl_quotes_waiting on mtl_quotes (discrepancy_id) where status = 'submitted';

-- reading: members of the project (a draft letter only by those who write letters); writing: only the functions below
alter table mtl_letters enable row level security;
alter table mtl_quotes enable row level security;
revoke all on mtl_letters, mtl_quotes from anon;
revoke insert, update, delete, truncate on mtl_letters, mtl_quotes from authenticated;
grant select on mtl_letters, mtl_quotes to authenticated;
drop policy if exists mtl_letters_sel on mtl_letters;
create policy mtl_letters_sel on mtl_letters for select to authenticated using (((select is_admin_user()) or rasta_user_can_access_master_project(master_project_id))
  and (status = 'issued' or mtl_allows(master_project_id, 'decide_discrepancy') or mtl_allows(master_project_id, 'approve_change')));
drop policy if exists mtl_quotes_sel on mtl_quotes;
create policy mtl_quotes_sel on mtl_quotes for select to authenticated using ((select is_admin_user()) or rasta_user_can_access_master_project(master_project_id));
drop trigger if exists trg_mtl_audit on mtl_letters;
create trigger trg_mtl_audit after insert or update or delete on mtl_letters for each row execute function mtl_audit_trg();
drop trigger if exists trg_mtl_audit on mtl_quotes;
create trigger trg_mtl_audit after insert or update or delete on mtl_quotes for each row execute function mtl_audit_trg();

-- ───────────── files of the letters and prices: a private bucket, the first path segment is the project
insert into storage.buckets (id, name, public, file_size_limit) values ('mtl-docs', 'mtl-docs', false, 26214400) on conflict (id) do nothing;
create or replace function mtl_file_project(p_name text) returns uuid language sql immutable as $f$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then split_part(p_name, '/', 1)::uuid end
$f$;
drop policy if exists mtl_docs_read on storage.objects;
create policy mtl_docs_read on storage.objects for select to authenticated using (bucket_id = 'mtl-docs' and (is_admin_user() or rasta_user_can_access_master_project(mtl_file_project(name))));
drop policy if exists mtl_docs_insert on storage.objects;
create policy mtl_docs_insert on storage.objects for insert to authenticated with check (bucket_id = 'mtl-docs' and (mtl_allows(mtl_file_project(name), 'edit_items') or mtl_allows(mtl_file_project(name), 'decide_discrepancy') or mtl_allows(mtl_file_project(name), 'approve_change')));

-- ───────────── letters
create or replace function mtl_letter_save(p_project uuid, p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare l mtl_letters; v_kind text := p->>'kind'; v_id uuid;
begin
  if p_id is not null then
    select * into l from mtl_letters where id = p_id for update;
    if l.id is null or l.master_project_id <> p_project then raise exception 'not_found'; end if;
    if l.status <> 'draft' then raise exception 'letter_issued'; end if;
    v_kind := l.kind;
  end if;
  if not (mtl_allows(p_project, 'decide_discrepancy') or mtl_allows(p_project, 'approve_change') or (v_kind = 'record' and mtl_allows(p_project, 'edit_items'))) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_kind = 'record' and (btrim(coalesce(p->>'letter_no', '')) = '' or btrim(coalesce(p->>'subject', '')) = '') then raise exception 'letter_incomplete'; end if;
  if jsonb_typeof(coalesce(p->'items', '[]')) <> 'array' or jsonb_typeof(coalesce(p->'attachments', '[]')) <> 'array' then raise exception 'letter_incomplete'; end if;
  if p_id is null then
    insert into mtl_letters (master_project_id, kind) values (p_project, v_kind) returning id into v_id;
  else v_id := p_id; end if;
  update mtl_letters set letter_no = btrim(coalesce(p->>'letter_no', '')), letter_date = nullif(p->>'letter_date', '')::date, recipient = coalesce(p->>'recipient', ''), cc = coalesce(p->>'cc', ''), subject = coalesce(p->>'subject', ''),
    body = coalesce(p->>'body', ''), terms = coalesce(p->>'terms', ''), signer_name = coalesce(p->>'signer_name', ''), signer_title = coalesce(p->>'signer_title', ''), reply_by = nullif(p->>'reply_by', '')::date,
    with_prices = coalesce((p->>'with_prices')::boolean, true), items = coalesce(p->'items', '[]'), attachments = coalesce(p->'attachments', '[]'),
    status = case when v_kind = 'record' then 'issued' else 'draft' end, issued_by = case when v_kind = 'record' then auth.uid() end, issued_at = case when v_kind = 'record' then now() end
  where id = v_id;
  return v_id;
end $f$;

-- the employer's letter: from here on it does not change. Every item must still be what the letter says it is.
create or replace function mtl_letter_issue(p_id uuid, p_file text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l mtl_letters; it jsonb; v_ref uuid; v_ok boolean;
begin
  select * into l from mtl_letters where id = p_id for update;
  if l.id is null then raise exception 'not_found'; end if;
  if not mtl_allows(l.master_project_id, 'approve_change') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if l.status <> 'draft' then raise exception 'letter_issued'; end if;
  if l.letter_no = '' or l.letter_date is null or btrim(l.recipient) = '' or btrim(l.subject) = '' or btrim(l.body) = '' or btrim(l.signer_name) = '' or jsonb_array_length(l.items) = 0 or coalesce(p_file, '') = '' or mtl_file_project(p_file) is distinct from l.master_project_id then raise exception 'letter_incomplete'; end if;
  if exists (select 1 from mtl_letters where master_project_id = l.master_project_id and letter_no = l.letter_no and status = 'issued' and kind <> 'record') then raise exception 'letter_no_used'; end if;
  for it in select * from jsonb_array_elements(l.items) loop
    v_ref := substr(it->>'ref', 3)::uuid;
    if it->>'ref' like 'c:%' then
      select l.kind = 'notice' and c.status = 'approved' and c.field = 'contract_qty' and coalesce(nullif(c.old_value, ''), '0')::numeric = (it->>'from')::numeric and coalesce(nullif(c.new_value, ''), '0')::numeric = (it->>'to')::numeric
        into v_ok from mtl_changes c where c.id = v_ref and c.master_project_id = l.master_project_id;
    else
      select case l.kind when 'notice' then d.decision = 'employer_supply' and d.status = 'accepted' else d.decision = 'quote' and d.status = 'in_review' end
        into v_ok from mtl_discrepancies d where d.id = v_ref and d.master_project_id = l.master_project_id;
    end if;
    if v_ok is distinct from true then raise exception 'letter_item_changed'; end if;
  end loop;
  update mtl_letters set status = 'issued', file_path = p_file, issued_by = auth.uid(), issued_at = now() where id = p_id;
end $f$;

create or replace function mtl_letter_remove(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l mtl_letters;
begin
  select * into l from mtl_letters where id = p_id for update;
  if l.id is null then raise exception 'not_found'; end if;
  if l.kind <> 'record' and l.status = 'issued' then raise exception 'letter_issued'; end if;
  if not (mtl_allows(l.master_project_id, 'decide_discrepancy') or mtl_allows(l.master_project_id, 'approve_change') or (l.kind = 'record' and l.created_by = auth.uid())) then raise exception 'not_allowed' using errcode = '42501'; end if;
  delete from mtl_letters where id = p_id;
end $f$;

-- ───────────── the contractor's price for goods outside the contract, and the employer's answer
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

-- ───────────── the decisions of 018 plus «quote»: only for goods outside the contract; nothing enters the contract until a price is approved
create or replace function mtl_settle_discrepancy(p_id uuid, p_decision text, p_note text default '', p_responsible uuid default null, p_due date default null, p_impact text default null, p_new_qty numeric default null, p_doc text default '')
returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare x mtl_discrepancies; m mtl_materials; c mtl_changes; v_status text; v_old numeric; v_new numeric; v_change uuid; v_closed boolean; v_note text := btrim(coalesce(p_note, ''));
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

revoke all on function mtl_letter_save(uuid, uuid, jsonb), mtl_letter_issue(uuid, text), mtl_letter_remove(uuid), mtl_quote_submit(uuid, jsonb), mtl_quote_decide(uuid, boolean, text) from public, anon;
grant execute on function mtl_letter_save(uuid, uuid, jsonb), mtl_letter_issue(uuid, text), mtl_letter_remove(uuid), mtl_quote_submit(uuid, jsonb), mtl_quote_decide(uuid, boolean, text), mtl_file_project(text) to authenticated;
