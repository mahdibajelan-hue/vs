-- execution/073: «مدیریت طراحی پایه» — the design consultant's contract and payment statements.
-- One contract per project: its amount is broken down over the basic-design documents by weight, and each document's
-- amount over the steps of its cycle (first submission, later one, Approved as Noted, Approved + AFD copy). A statement is
-- made for any cut-off date the consultant chooses; it is cumulative to the end of that day, minus the previous approved
-- one. All amounts are computed here from the register (never sent by the browser) and kept as a snapshot.
-- draft → submitted → approved | rejected ; approval is a financial signature (esign/002). Idempotent.
-- Rollback: rollback/execution_073_rollback.sql

create table if not exists ex_bd_contracts (
  project_id uuid primary key references master_projects(id) on delete cascade,
  contract_no text not null default '', title text not null default '', consultant text not null default '',
  signed_on date, start_on date, end_on date,
  amount numeric not null default 0 check (amount >= 0),
  credits jsonb not null default '{"first":60,"later":70,"noted":80,"approved":100}',
  advance_amount numeric not null default 0 check (advance_amount >= 0),
  adv_pct numeric not null default 0 check (adv_pct between 0 and 100),
  ret_pct numeric not null default 0 check (ret_pct between 0 and 100),
  ins_pct numeric not null default 0 check (ins_pct between 0 and 100),
  tax_pct numeric not null default 0 check (tax_pct between 0 and 100),
  vat_pct numeric not null default 0 check (vat_pct between 0 and 100),
  locked boolean not null default false,       -- the breakdown is agreed: only those who configure the project change weights
  note text not null default '',
  updated_by uuid default auth.uid(), updated_at timestamptz not null default now()
);

create table if not exists ex_bd_statements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references ex_bd_contracts(project_id) on delete restrict,
  no int not null, cutoff date not null, prev_cutoff date,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'rejected', 'void')),
  contract jsonb not null default '{}',        -- the contract's terms when the statement was computed
  totals jsonb not null default '{}',
  cum_amount numeric not null default 0, prev_amount numeric not null default 0, this_amount numeric not null default 0, payable numeric not null default 0,
  note text not null default '', reject_reason text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  submitted_by uuid, submitted_at timestamptz, approved_by uuid, approved_at timestamptz
);
create unique index if not exists ex_bd_statements_no on ex_bd_statements (project_id, no) where status <> 'void';
create index if not exists ex_bd_statements_project on ex_bd_statements (project_id, cutoff);
create table if not exists ex_bd_statement_lines (
  statement_id uuid not null references ex_bd_statements(id) on delete cascade,
  doc_id uuid not null, pos int not null,
  doc_no text not null default '', title text not null default '', discipline text not null default '', rev text not null default '',
  weight numeric not null default 0, share numeric not null default 0, amount numeric not null default 0,
  step text not null default 'none', pct numeric not null default 0, cum_amount numeric not null default 0, prev_amount numeric not null default 0,
  primary key (statement_id, doc_id)
);

-- ── access: everyone who sees the project reads; the register's editors make and send; the project's managers and the employer approve
create or replace function public.ex_bd_can_write(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_allows(p, 'edit_activities') or ex_can_configure(p), false)
$f$;
create or replace function public.ex_bd_can_approve(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_can_configure(p) or ex_has_role(p, array['employer']), false)
$f$;
alter table ex_bd_contracts enable row level security;
alter table ex_bd_statements enable row level security;
alter table ex_bd_statement_lines enable row level security;
do $$ declare t text; begin
  foreach t in array array['ex_bd_contracts', 'ex_bd_statements', 'ex_bd_statement_lines'] loop
    execute format('drop policy if exists app_module_gate on %I', t);
    execute format('create policy app_module_gate on %I as restrictive for all to authenticated using ((select public.app_module_open(''basicdesign''))) with check ((select public.app_module_open(''basicdesign'')))', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
end $$;
drop policy if exists ex_bd_contracts_read on ex_bd_contracts;
create policy ex_bd_contracts_read on ex_bd_contracts for select to authenticated using (ex_can_view(project_id));
drop policy if exists ex_bd_contracts_insert on ex_bd_contracts;
create policy ex_bd_contracts_insert on ex_bd_contracts for insert to authenticated with check (ex_can_configure(project_id));
drop policy if exists ex_bd_contracts_update on ex_bd_contracts;
create policy ex_bd_contracts_update on ex_bd_contracts for update to authenticated using (ex_can_configure(project_id)) with check (ex_can_configure(project_id));
grant insert, update on ex_bd_contracts to authenticated;
-- statements are written only by the functions below
drop policy if exists ex_bd_statements_read on ex_bd_statements;
create policy ex_bd_statements_read on ex_bd_statements for select to authenticated using (ex_can_view(project_id));
drop policy if exists ex_bd_statement_lines_read on ex_bd_statement_lines;
create policy ex_bd_statement_lines_read on ex_bd_statement_lines for select to authenticated
  using (exists (select 1 from ex_bd_statements s where s.id = statement_id and ex_can_view(s.project_id)));

create or replace function public.ex_bd_contract_guard() returns trigger language plpgsql set search_path to 'public' as $f$
declare a numeric[]; begin
  begin
    a := array[(new.credits->>'first')::numeric, (new.credits->>'later')::numeric, (new.credits->>'noted')::numeric, (new.credits->>'approved')::numeric];
  exception when others then raise exception 'درصد مراحل درست نیست.'; end;
  if array_position(a, null) is not null or a[1] < 0 or a[1] > a[2] or a[2] > a[3] or a[3] > a[4] or a[4] <> 100 then
    raise exception 'درصد مراحل باید صعودی باشد و با تأیید نهایی به ۱۰۰ برسد.';
  end if;
  new.updated_by := auth.uid(); new.updated_at := now();
  return new;
end $f$;
drop trigger if exists ex_bd_contract_guard on ex_bd_contracts;
create trigger ex_bd_contract_guard before insert or update on ex_bd_contracts for each row execute function ex_bd_contract_guard();

-- a locked breakdown: weights (and what is in the list) are money, so the consultant can no longer change them
create or replace function public.ex_bd_lock_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare p uuid := case when tg_op = 'DELETE' then old.project_id else new.project_id end; hit boolean;
begin
  hit := case tg_op
    when 'INSERT' then new.stream = 'basic' and new.weight > 0
    when 'DELETE' then old.stream = 'basic' and old.weight > 0
    else (old.stream = 'basic' or new.stream = 'basic') and (new.weight is distinct from old.weight or new.stream is distinct from old.stream
          or new.project_id is distinct from old.project_id or (new.status = 'superseded') is distinct from (old.status = 'superseded')) end;
  if hit and auth.uid() is not null and exists (select 1 from ex_bd_contracts c where c.project_id = p and c.locked) and not ex_can_configure(p) then
    raise exception 'ساختار شکست قرارداد طراحی پایه قفل است؛ تغییر وزن یا فهرست مدارک با مدیر پروژه است.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $f$;
drop trigger if exists ex_bd_lock_guard on ex_eng_docs;
create trigger ex_bd_lock_guard before insert or update or delete on ex_eng_docs for each row execute function ex_bd_lock_guard();

-- ── the percent a document has earned by the end of a day: the same rule as creditAt (execution/lib/engine/engineering.ts)
create or replace function public.ex_bd_credit(d ex_eng_docs, p_day date, c jsonb, out step text, out pct numeric) language plpgsql stable security definer set search_path to 'public' as $f$
declare x record; subs int := 0; ans boolean; n int := 0; s text;
begin
  step := 'none'; pct := 0;
  for x in select * from ex_eng_doc_cycles where doc_id = d.id order by seq loop
    n := n + 1;
    if x.result = 'withdrawn' or x.submitted_on > p_day then continue; end if;
    ans := x.result_on is not null and x.result_on <= p_day;
    if not (ans and x.result = 'rejected') then
      subs := subs + 1; s := case when subs = 1 then 'first' else 'later' end;
      if (c->>s)::numeric > pct then step := s; pct := (c->>s)::numeric; end if;
    end if;
    if ans and x.result in ('approved_as_noted', 'approved') then
      s := case when x.result = 'approved' then 'approved' else 'noted' end;
      if (c->>s)::numeric >= pct then step := s; pct := (c->>s)::numeric; end if;
    end if;
  end loop;
  if n = 0 then
    if d.status in ('approved', 'restricted') and (d.actual_approved is null or d.actual_approved <= p_day) then
      step := case when d.status = 'approved' then 'approved' else 'noted' end;
    elsif d.status in ('issued', 'pending_approval', 'approved', 'restricted') and (d.actual_prepared is null or d.actual_prepared <= p_day) then step := 'first';
    end if;
    pct := coalesce((c->>step)::numeric, 0);
  end if;
  -- the final approval is paid only with the AFD copy in the register
  if step = 'approved' and not exists (select 1 from ex_eng_afd a where a.doc_id = d.id and a.voided_at is null and (a.uploaded_at at time zone 'Asia/Tehran')::date <= p_day) then
    step := 'no_afd'; pct := (c->>'noted')::numeric;
  end if;
end $f$;

-- ── a statement computed for a cut-off day: lines and totals (nothing is saved)
create or replace function public.ex_bd_compute(p_project uuid, p_cutoff date) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare c ex_bd_contracts; prev ex_bd_statements; lines jsonb; cum numeric; this numeric; adv numeric; ret numeric; ins numeric; tax numeric; vat numeric; adv_left numeric;
begin
  select * into c from ex_bd_contracts where project_id = p_project;
  if c.project_id is null or c.amount <= 0 then raise exception 'ابتدا مبلغ قرارداد را در بخش «قرارداد» وارد کنید.'; end if;
  select * into prev from ex_bd_statements where project_id = p_project and status = 'approved' order by cutoff desc, no desc limit 1;
  with w as (
    select d as doc, d.id, sum(d.weight) over () tw, sum(d.weight) over (order by d.doc_no collate "C", d.id) cw, row_number() over (order by d.doc_no collate "C", d.id) pos
      from ex_eng_docs d where d.project_id = p_project and d.stream = 'basic' and d.status <> 'superseded' and d.weight > 0
  ), a as (
    -- cumulative rounding: the documents' amounts add up to the contract amount to the rial
    select w.*, round(c.amount * cw / tw) - round(c.amount * (cw - (doc).weight) / tw) amount, cr.step, cr.pct from w, lateral ex_bd_credit(w.doc, p_cutoff, c.credits) cr
  )
  select jsonb_agg(jsonb_build_object('doc_id', a.id, 'pos', a.pos, 'doc_no', (a.doc).doc_no, 'title', (a.doc).title, 'discipline', (a.doc).discipline, 'rev', (a.doc).rev,
           'weight', (a.doc).weight, 'share', round((a.doc).weight / a.tw * 100, 6), 'amount', a.amount, 'step', a.step, 'pct', a.pct,
           'cum_amount', round(a.amount * a.pct / 100), 'prev_amount', coalesce(l.cum_amount, 0)) order by a.pos),
         sum(round(a.amount * a.pct / 100))
    into lines, cum from a left join ex_bd_statement_lines l on l.statement_id = prev.id and l.doc_id = a.id;
  if lines is null then raise exception 'مدرک وزن‌داری در فهرست مدارک طراحی پایه نیست.'; end if;
  this := cum - coalesce(prev.cum_amount, 0);
  select c.advance_amount - coalesce(sum((totals->>'advance')::numeric), 0) into adv_left from ex_bd_statements where project_id = p_project and status = 'approved';
  adv := round(least(greatest(this, 0) * c.adv_pct / 100, greatest(adv_left, 0)));
  ret := round(this * c.ret_pct / 100); ins := round(this * c.ins_pct / 100); tax := round(this * c.tax_pct / 100); vat := round(this * c.vat_pct / 100);
  return jsonb_build_object('cutoff', p_cutoff, 'prev_cutoff', prev.cutoff, 'prev_no', prev.no, 'contract', to_jsonb(c) - 'updated_by' - 'updated_at' - 'note', 'lines', lines,
    'totals', jsonb_build_object('cum', cum, 'prev', coalesce(prev.cum_amount, 0), 'this', this, 'advance', adv, 'retention', ret, 'insurance', ins, 'tax', tax, 'vat', vat, 'payable', this - adv - ret - ins - tax + vat));
end $f$;

create or replace function public.ex_bd_preview(p_project uuid, p_cutoff date) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not coalesce(ex_can_view(p_project) and app_module_open('basicdesign'), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return ex_bd_compute(p_project, p_cutoff);
end $f$;

-- ── save a draft (new, or an open one computed again, possibly for another day)
create or replace function public.ex_bd_statement_save(p_project uuid, p_cutoff date, p_note text default '', p_id uuid default null) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare s ex_bd_statements; r jsonb; t jsonb; v uuid := p_id;
begin
  if not (ex_bd_can_write(p_project) and app_module_open('basicdesign')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform 1 from ex_bd_contracts where project_id = p_project for update; -- one at a time per contract
  if p_cutoff is null then raise exception 'تاریخ مبنا (Cut-off) را انتخاب کنید.'; end if;
  if p_cutoff > (now() at time zone 'Asia/Tehran')::date then raise exception 'تاریخ مبنا نمی‌تواند پس از امروز باشد.'; end if;
  if v is not null then
    select * into s from ex_bd_statements where id = v and project_id = p_project;
    if s.id is null then raise exception 'not_found'; end if;
    if s.status not in ('draft', 'rejected') then raise exception 'فقط پیش‌نویس یا صورت‌وضعیت برگشتی دوباره محاسبه می‌شود.'; end if;
  end if;
  if exists (select 1 from ex_bd_statements where project_id = p_project and status in ('draft', 'submitted', 'rejected') and id is distinct from v) then
    raise exception 'یک صورت‌وضعیت باز وجود دارد؛ ابتدا آن را به پایان برسانید یا باطل کنید.';
  end if;
  if exists (select 1 from ex_bd_statements where project_id = p_project and status = 'approved' and cutoff >= p_cutoff) then
    raise exception 'تاریخ مبنا باید پس از تاریخ آخرین صورت‌وضعیت تأییدشده باشد.';
  end if;
  r := ex_bd_compute(p_project, p_cutoff); t := r->'totals';
  if v is null then
    insert into ex_bd_statements (project_id, no, cutoff) values (p_project, (select coalesce(max(no), 0) + 1 from ex_bd_statements where project_id = p_project and status <> 'void'), p_cutoff) returning id into v;
  end if;
  update ex_bd_statements set cutoff = p_cutoff, prev_cutoff = (r->>'prev_cutoff')::date, status = 'draft', submitted_by = null, submitted_at = null, contract = r->'contract', totals = t, note = coalesce(p_note, ''),
    cum_amount = (t->>'cum')::numeric, prev_amount = (t->>'prev')::numeric, this_amount = (t->>'this')::numeric, payable = (t->>'payable')::numeric where id = v;
  delete from ex_bd_statement_lines where statement_id = v;
  insert into ex_bd_statement_lines (statement_id, doc_id, pos, doc_no, title, discipline, rev, weight, share, amount, step, pct, cum_amount, prev_amount)
    select v, x.doc_id, x.pos, x.doc_no, coalesce(x.title, ''), coalesce(x.discipline, ''), coalesce(x.rev, ''), x.weight, x.share, x.amount, x.step, x.pct, x.cum_amount, x.prev_amount
      from jsonb_to_recordset(r->'lines') x(doc_id uuid, pos int, doc_no text, title text, discipline text, rev text, weight numeric, share numeric, amount numeric, step text, pct numeric, cum_amount numeric, prev_amount numeric);
  return v;
end $f$;

-- ── send, approve, return, withdraw to draft, void
create or replace function public.ex_bd_statement_act(p_id uuid, p_status text, p_reason text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare s ex_bd_statements; r jsonb;
begin
  select * into s from ex_bd_statements where id = p_id for update;
  if s.id is null then raise exception 'not_found'; end if;
  if not coalesce(app_module_open('basicdesign') and case when p_status in ('approved', 'rejected') then ex_bd_can_approve(s.project_id) else ex_bd_can_write(s.project_id) end, false) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_status = 'submitted' and s.status = 'draft' then
    -- what is sent is what the register says now for that day
    r := ex_bd_compute(s.project_id, s.cutoff);
    if (r->'totals') is distinct from s.totals then raise exception 'از زمان ساخت پیش‌نویس، مدارک یا قرارداد تغییر کرده است؛ «محاسبهٔ دوباره» را بزنید و سپس ارسال کنید.'; end if;
    if s.this_amount = 0 then raise exception 'تا این تاریخ کارکرد تازه‌ای نسبت به صورت‌وضعیت قبل نیست.'; end if;
    update ex_bd_statements set status = 'submitted', submitted_by = auth.uid(), submitted_at = now(), reject_reason = '' where id = p_id;
  elsif p_status = 'approved' and s.status = 'submitted' then
    if s.submitted_by = auth.uid() and not is_admin_user() then raise exception 'فرستندهٔ صورت‌وضعیت نمی‌تواند خودش آن را تأیید کند.'; end if;
    if to_regprocedure('public.esg_require_financial(uuid)') is not null then perform esg_require_financial(s.project_id); end if;
    update ex_bd_statements set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_id;
  elsif p_status = 'rejected' and s.status = 'submitted' then
    if coalesce(btrim(p_reason), '') = '' then raise exception 'دلیل برگشت را بنویسید.'; end if;
    update ex_bd_statements set status = 'rejected', reject_reason = btrim(p_reason) where id = p_id;
  elsif p_status = 'draft' and s.status = 'submitted' then
    update ex_bd_statements set status = 'draft', submitted_by = null, submitted_at = null where id = p_id;
  elsif p_status = 'void' and s.status in ('draft', 'rejected') then
    update ex_bd_statements set status = 'void' where id = p_id;
  else raise exception 'این تغییر وضعیت ممکن نیست.';
  end if;
end $f$;

do $$ declare f text; begin
  foreach f in array array['ex_bd_can_write(uuid)', 'ex_bd_can_approve(uuid)', 'ex_bd_preview(uuid,date)', 'ex_bd_statement_save(uuid,date,text,uuid)', 'ex_bd_statement_act(uuid,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public.ex_bd_credit(ex_eng_docs, date, jsonb) from public, anon, authenticated;
  revoke all on function public.ex_bd_compute(uuid, date) from public, anon, authenticated;
end $$;

-- ── the bell: basic-design documents open their own module, and statements waiting for me
create or replace function public.my_engineering_notifications() returns jsonb language plpgsql stable set search_path to 'public' as $f$
declare v jsonb := '[]'::jsonb; r record; u uuid := auth.uid();
begin
  if u is null then return v; end if;
  for r in select d.id, d.doc_no, d.title, d.status, d.planned_prepared, d.critical, d.stream from ex_eng_docs d
    where d.status in ('required', 'in_preparation', 'restricted') and d.weight > 0
      and (d.status <> 'required' or (d.planned_prepared is not null and d.planned_prepared <= current_date + 7))
      and (ex_allows(d.project_id, 'edit_activities') or ex_can_configure(d.project_id)) order by d.planned_prepared nulls last limit 25 loop
    v := v || jsonb_build_object('id', 'en-pr-' || r.id, 'source', 'engineering', 'module', case when r.stream = 'basic' then 'basicdesign' else 'engineering' end,
      'severity', case when r.status <> 'required' or r.planned_prepared < current_date then 'warn' else 'action' end,
      'title', r.doc_no || ' — ' || r.title,
      'body', case when r.status = 'restricted' then 'تأیید با ملاحظات؛ ویرایش نهایی را برای تأیید ارسال کنید'
                   when r.status = 'in_preparation' then 'برگشت از مشاور یا در حال تهیه؛ ارسال برای مشاور'
                   when r.planned_prepared < current_date then (current_date - r.planned_prepared) || ' روز از موعد ارسال گذشته'
                   else 'موعد ارسال تا ' || (r.planned_prepared - current_date) || ' روز دیگر' end || case when r.critical then ' (بحرانی)' else '' end,
      'at', now());
  end loop;
  for r in select d.id, d.doc_no, d.title, d.planned_approved, d.stream, c.submitted_on, c.purpose from ex_eng_docs d join ex_eng_doc_cycles c on c.doc_id = d.id and c.result = 'pending'
    where ex_has_role(d.project_id, array['supervision', 'consultant']) order by c.submitted_on limit 25 loop
    v := v || jsonb_build_object('id', 'en-rv-' || r.id, 'source', 'engineering', 'module', case when r.stream = 'basic' then 'basicdesign' else 'engineering' end,
      'severity', case when r.submitted_on < current_date - 7 or (r.planned_approved is not null and r.planned_approved < current_date) then 'warn' else 'action' end,
      'title', r.doc_no || ' — ' || r.title, 'body', 'ارسال‌شده برای ' || r.purpose || '؛ منتظر نتیجهٔ بررسی مشاور', 'at', r.submitted_on);
  end loop;
  for r in select s.id, s.no, s.status, s.reject_reason, s.submitted_at, s.created_at, coalesce(p.short_name, p.official_name, '') pname from ex_bd_statements s join master_projects p on p.id = s.project_id
    where (s.status = 'submitted' and ex_bd_can_approve(s.project_id)) or (s.status = 'rejected' and ex_bd_can_write(s.project_id)) limit 25 loop
    v := v || jsonb_build_object('id', 'bd-st-' || r.id || '-' || r.status, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.status = 'rejected' then 'warn' else 'action' end,
      'title', 'صورت‌وضعیت شمارهٔ ' || translate(r.no::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹') || ' طراحی پایه — ' || r.pname,
      'body', case when r.status = 'rejected' then 'برگشت برای اصلاح: ' || r.reject_reason else 'منتظر بررسی و تأیید شماست' end, 'at', coalesce(r.submitted_at, r.created_at));
  end loop;
  return v;
end $f$;
grant execute on function public.my_engineering_notifications() to authenticated;
