-- execution/084: the base design is reviewed by the operator, frozen, and changed afterwards only through change management.
--   ex_bd_packs / _items   an official request for the operator's comments: letter, documents with their revision, 15 working days;
--                          each document gets its own answer. Silence is never taken for consent by itself: a person applies the
--                          project's rule, which is written down with its contractual ground when the package is sent
--   ex_bd_points           a comment or a reservation (تحفظ) of the operator or of a design review: owner, answer, settlement
--   ex_bd_reviews          design review meetings: only a link to the meeting and the signed minutes of the office module
--   ex_bd_freezes / _docs  «Base Design Approval & Freeze Certificate»: documents, revisions, SHA-256 of every file (read by the
--                          server, functions/esign «bd_hash»), signed in turn in the trust center. Rev 0, 1, …; earlier ones stay
--   ex_bd_changes          what a change request of the change module (chg_change_requests) opens again after the freeze
-- From the last signature on, the database itself refuses a new revision, a withdrawn approval or an edited entry of a frozen
-- document, unless an approved change request covers it. A project without a certificate works as before.
-- Needs 082, 083, change_mgmt/001-003, office/008, esign/001-008. Idempotent. Rollback: rollback/execution_084_rollback.sql
insert into um_positions (key, title, side, tier, sort, description, sign_level, active, is_system) values
  ('operator_rep', 'نمایندهٔ بهره‌بردار', 'employer', 'senior', 36, 'اعلام نظر بهره‌بردار دربارهٔ مدارک طراحی پایه و امضای گواهی تثبیت؛ به قرارداد و صورت‌وضعیت مشاور دسترسی ندارد', 2, true, true) on conflict (key) do nothing;
insert into um_position_module_roles (position_key, module, module_role) values ('operator_rep', 'execution', 'viewer') on conflict do nothing;
insert into um_position_access (position_key, module_key, level)
  select 'operator_rep', m.key, case when m.key = 'basicdesign' then 'submit' else 'none' end from rasta_modules m on conflict do nothing;

create table if not exists ex_bd_packs (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade, no int not null, code text not null, subject text not null, body text not null default '', recipient text not null,
  letter_no text not null, letter_date date not null, file_path text, file_name text, days int not null, due_on date not null, rule jsonb not null, reminded_on date, remind_no text not null default '', due2 date,
  status text not null default 'sent' check (status in ('sent', 'void')), sent_by uuid default auth.uid(), sent_name text not null default '', sent_at timestamptz not null default now(), log jsonb not null default '[]', unique (project_id, no)
);
create table if not exists ex_bd_pack_items (
  id uuid primary key default gen_random_uuid(), pack_id uuid not null references ex_bd_packs(id) on delete cascade, project_id uuid not null references master_projects(id) on delete cascade, doc_id uuid not null references ex_eng_docs(id) on delete cascade, cycle_id uuid not null references ex_eng_doc_cycles(id) on delete cascade, rev text not null,
  answer text not null default 'none' check (answer in ('none', 'no_objection', 'comment', 'reservation', 'lapsed')), answer_on date, answer_name text not null default '', source text check (source in ('account', 'letter')), ref_no text not null default '', ref_date date, file_path text, file_name text, note text not null default '', recorded_by text not null default '', at timestamptz, unique (pack_id, doc_id)
);
create index if not exists ex_bd_pack_items_doc on ex_bd_pack_items (doc_id);
create table if not exists ex_bd_reviews (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade, title text not null, meeting_id uuid references ofc_meetings(id) on delete set null, minutes_id uuid references ofc_minutes(id) on delete set null, by_name text not null default '', at timestamptz not null default now()
);
create table if not exists ex_bd_points (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade, no int not null, doc_id uuid references ex_eng_docs(id) on delete cascade, cycle_id uuid references ex_eng_doc_cycles(id) on delete set null, rev text not null default '', item_id uuid references ex_bd_pack_items(id) on delete cascade,
  origin text not null check (origin in ('operator', 'meeting', 'stakeholder')), kind text not null check (kind in ('comment', 'reservation')), body text not null, by_name text not null default '', owner_id uuid references profiles(id) on delete set null, owner_name text not null default '', due_on date,
  status text not null default 'open' check (status in ('open', 'answered', 'settled')), answer text not null default '', answer_name text not null default '', answered_at timestamptz,
  outcome text check (outcome in ('clarified', 'rejected', 'apply', 'reserved')), decision text not null default '', decided_name text not null default '', decided_at timestamptz, review_id uuid references ex_bd_reviews(id) on delete set null, created_at timestamptz not null default now(), log jsonb not null default '[]', unique (project_id, no)
);
create index if not exists ex_bd_points_doc on ex_bd_points (doc_id);
create table if not exists ex_bd_freezes (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade, no int not null, code text not null, note text not null default '', waived jsonb not null default '{}', signers jsonb not null, external jsonb not null default '[]',
  status text not null default 'preparing' check (status in ('preparing', 'signing', 'frozen', 'superseded', 'rejected')), prev_id uuid references ex_bd_freezes(id), reason text not null default '', frozen_on date, created_name text not null default '', created_at timestamptz not null default now(), sent_at timestamptz,
  checked_at timestamptz, checked_bad jsonb, log jsonb not null default '[]'
);
create unique index if not exists ex_bd_freezes_live on ex_bd_freezes (project_id) where status in ('preparing', 'signing');
create unique index if not exists ex_bd_freezes_now on ex_bd_freezes (project_id) where status = 'frozen';
create table if not exists ex_bd_freeze_docs (
  freeze_id uuid not null references ex_bd_freezes(id) on delete cascade, doc_id uuid not null references ex_eng_docs(id) on delete cascade, cycle_id uuid not null references ex_eng_doc_cycles(id) on delete cascade, pos int not null, doc_no text not null, title text not null, discipline text not null default '', rev text not null, approved_on date,
  file_path text, file_sha256 text, afd_path text, afd_rev text, afd_sha256 text, change text not null default 'new' check (change in ('new', 'same', 'revised')), prev_rev text, change_note text not null default '', cr text, primary key (freeze_id, doc_id)
);
create index if not exists ex_bd_freeze_docs_doc on ex_bd_freeze_docs (doc_id);
create index if not exists ex_bd_freeze_docs_cycle on ex_bd_freeze_docs (cycle_id);
create table if not exists ex_bd_changes (
  cr_id uuid primary key references chg_change_requests(id) on delete cascade, project_id uuid not null references master_projects(id) on delete cascade, freeze_id uuid not null references ex_bd_freezes(id) on delete cascade, docs uuid[] not null, scope uuid[] not null, impact jsonb not null default '[]',
  by_name text not null default '', at timestamptz not null default now(), released_at timestamptz, released_name text not null default '', closed_by uuid references ex_bd_freezes(id) on delete set null
);
create index if not exists ex_bd_changes_project on ex_bd_changes (project_id);
do $$ declare t text; begin
  foreach t in array array['ex_bd_packs', 'ex_bd_pack_items', 'ex_bd_points', 'ex_bd_reviews', 'ex_bd_freezes', 'ex_bd_freeze_docs', 'ex_bd_changes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t); -- through the functions below only
  end loop;
end $$;
alter table ex_bd_signs drop constraint if exists ex_bd_signs_kind_check;
alter table ex_bd_signs add constraint ex_bd_signs_kind_check check (kind in ('tr_issue', 'tr_receive', 'letter', 'pack'));

-- ── the operator's own person: sees the documents, never the consultant's contract and money
create or replace function public.ex_bd_is_operator(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from master_project_team t where t.project_id = p and t.user_id = auth.uid() and t.position_key = 'operator_rep') $f$;
create or replace function public.ex_bd_operator_only(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select ex_bd_is_operator(p) and not (ex_bd_can_write(p) or ex_bd_can_approve(p)) $f$;
drop policy if exists ex_bd_contracts_not_operator on ex_bd_contracts;
create policy ex_bd_contracts_not_operator on ex_bd_contracts as restrictive for select to authenticated using (not ex_bd_operator_only(project_id));
drop policy if exists ex_bd_statements_not_operator on ex_bd_statements;
create policy ex_bd_statements_not_operator on ex_bd_statements as restrictive for select to authenticated using (not ex_bd_operator_only(project_id));
do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.ex_bd_preview(uuid,date)'::regprocedure);
  if position('ex_bd_operator_only' in d) = 0 then
    a := 'and app_module_open(''basicdesign''), false)'; if position(a in d) = 0 then raise exception 'ex_bd_preview is not the expected version'; end if;
    execute replace(d, a, 'and app_module_open(''basicdesign'') and not ex_bd_operator_only(p_project), false)');
  end if;
end $$;
drop policy if exists bd_files_write_operator on storage.objects;
create policy bd_files_write_operator on storage.objects for insert to authenticated with check (bucket_id = 'bd-files' and ex_bd_is_operator(ex_afd_path_project(name)));
-- the head of engineering calls the design review meetings and writes their minutes
create or replace function public.ex_bd_is_head() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from master_project_team t where t.user_id = auth.uid() and t.position_key = 'engineering_head') $f$;
do $$ declare d text; begin
  d := pg_get_functiondef('public.ofc_can_own_meetings()'::regprocedure);
  if position('ex_bd_is_head' in d) = 0 then
    if position('ofc_is_unit_head(auth.uid())' in d) = 0 then raise exception 'ofc_can_own_meetings is not the expected version'; end if;
    execute replace(d, 'ofc_is_unit_head(auth.uid())', 'ofc_is_unit_head(auth.uid()) or ex_bd_is_head()');
  end if;
  d := pg_get_functiondef('public.ofc_mn_can_create()'::regprocedure);
  if position('ex_bd_is_head' in d) = 0 then
    if position('ofc_is_unit_head(auth.uid())' in d) = 0 then raise exception 'ofc_mn_can_create is not the expected version'; end if;
    execute replace(d, 'ofc_is_unit_head(auth.uid())', 'ofc_is_unit_head(auth.uid()) or ex_bd_is_head()');
  end if;
end $$;

-- ── small parts
create or replace function public.ex_bd_today() returns date language sql stable as $f$ select (now() at time zone 'Asia/Tehran')::date $f$;
/* working days whatever the project counts its other deadlines in: the operator's term is in working days */
create or replace function public.ex_bd_add_workdays(p_project uuid, p_from date, p_days int) returns date language plpgsql stable security definer set search_path to 'public' as $f$
declare s jsonb := coalesce((select values_json from ex_settings where project_id = p_project), '{}') - 'bdDayMode'; d date := p_from; n int := 0;
begin while n < least(greatest(p_days, 0), 250) loop d := d + 1; if ex_bd_workday(d, s) then n := n + 1; end if; end loop; return d; end $f$;
create or replace function public.ex_bd_op_rule(p_project uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('days', coalesce(nullif(s->>'bdOpDays', '')::int, 15), 'silence', coalesce(nullif(s->>'bdOpSilence', ''), 'meeting'), 'basis', coalesce(btrim(s->>'bdOpBasis'), ''), 'remind', coalesce(nullif(s->>'bdOpRemind', '')::int, 5))
    from (select coalesce((select values_json from ex_settings where project_id = p_project), '{}') s) x $f$;
create or replace function public.ex_bd_need_head(p_project uuid) returns void language plpgsql stable security definer set search_path to 'public' as $f$
begin if not coalesce(ex_bd_may_receive(p_project), false) then raise exception 'این کار با رئیس مهندسی و طراحی پروژه است.' using errcode = '42501'; end if; end $f$;
/* the certificate that holds a document now: under signature or in force */
create or replace function public.ex_bd_frozen_in(p_doc uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select f.id from ex_bd_freeze_docs x join ex_bd_freezes f on f.id = x.freeze_id where x.doc_id = p_doc and f.status in ('signing', 'frozen') order by f.status = 'signing' desc limit 1 $f$;
create or replace function public.ex_bd_change_of(p_doc uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select c.cr_id from ex_bd_changes c where p_doc = any (c.scope) and c.released_at is not null and c.closed_by is null order by p_doc = any (c.docs) desc, c.released_at desc limit 1 $f$;
create or replace function public.ex_bd_minutes_of(p_review uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select m.id from ofc_minutes m where m.id = r.minutes_id and m.deleted_at is null), (select m.id from ofc_minutes m where m.office_meeting_id = r.meeting_id and m.deleted_at is null and m.status <> 'cancelled' order by m.status = 'final' desc, m.created_at desc limit 1)) from ex_bd_reviews r where r.id = p_review $f$;
create or replace function public.ex_bd_review_final(p_review uuid, p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from ex_bd_reviews r join ofc_minutes m on m.id = ex_bd_minutes_of(r.id) where r.id = p_review and r.project_id = p_project and m.status = 'final') $f$;
/* an approved document is opened for its next revision (the road of 083), with the reason as its source */
create or replace function public.ex_bd_reopen(p_project uuid, p_doc uuid, p_source text, p_reason text, p_cause text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare s uuid;
begin
  if ex_bd_last_result(p_doc) is distinct from 'approved' or ex_bd_reopened(p_doc) then return; end if;
  select id into s from ex_bd_sources where project_id = p_project and title = p_source limit 1;
  if s is null then insert into ex_bd_sources (project_id, title, kind, rev, by_name) values (p_project, p_source, 'letter', '', ex_bd_me()) returning id into s; end if;
  insert into ex_bd_revals (project_id, doc_id, source_id, to_seq, changed, status, outcome, reason, cause, assessed_by, assessed_name, assessed_at, confirmed_by, confirmed_name, confirmed_at, log)
    values (p_project, p_doc, s, 1, left(p_reason, 1000), 'revise', 'revise', p_reason, p_cause, auth.uid(), ex_bd_me(), now(), auth.uid(), ex_bd_me(), now(), ex_bd_log('confirm', p_source));
end $f$;

-- ── 1. the operator's comments
create or replace function public.ex_bd_pack_send(p_project uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare r jsonb := ex_bd_op_rule(p_project); v uuid; n int; d uuid; c ex_eng_doc_cycles; dn text; ld date := nullif(p->>'letter_date', '')::date; days int := coalesce(nullif(p->>'days', '')::int, (r->>'days')::int);
begin
  perform ex_bd_begin(p_project); perform ex_bd_need_head(p_project);
  if coalesce(btrim(p->>'subject'), '') = '' or coalesce(btrim(p->>'recipient'), '') = '' then raise exception 'موضوع و گیرندهٔ نامه را بنویسید.'; end if;
  if coalesce(btrim(p->>'letter_no'), '') = '' or ld is null then raise exception 'شماره و تاریخ نامهٔ رسمی لازم است؛ مهلت از همین تاریخ شمرده می‌شود.'; end if;
  if ld > ex_bd_today() then raise exception 'تاریخ نامه نمی‌تواند پس از امروز باشد.'; end if;
  if days not between 1 and 120 then raise exception 'مهلت پاسخ بین ۱ تا ۱۲۰ روز کاری است.'; end if;
  if r->>'silence' <> 'meeting' and r->>'basis' = '' then raise exception 'برای آنکه سکوت بهره‌بردار اثر داشته باشد، بند قرارداد یا دستورالعمل آن را در «قاعدهٔ عدم پاسخ» بنویسید.'; end if;
  if nullif(p->>'file_path', '') is not null and not ex_bd_file_ok(p_project, p->>'file_path') then raise exception 'فایل نامه بارگذاری نشده است.'; end if;
  if coalesce(jsonb_array_length(p->'docs'), 0) = 0 then raise exception 'دست‌کم یک مدرک را انتخاب کنید.'; end if;
  select coalesce(max(no), 0) + 1 into n from ex_bd_packs where project_id = p_project;
  insert into ex_bd_packs (project_id, no, code, subject, body, recipient, letter_no, letter_date, file_path, file_name, days, due_on, rule, sent_name, log)
    values (p_project, n, (select upper(coalesce(nullif(btrim(project_code), ''), 'PRJ')) from master_projects where id = p_project) || '-BD-OR-' || lpad(n::text, 2, '0'), btrim(p->>'subject'), coalesce(btrim(p->>'body'), ''), btrim(p->>'recipient'), btrim(p->>'letter_no'), ld, nullif(p->>'file_path', ''), nullif(p->>'file_name', ''),
      days, ex_bd_add_workdays(p_project, ld, days), r, ex_bd_me(), ex_bd_log('send', p->>'letter_no')) returning id into v;
  for d in select distinct x::uuid from jsonb_array_elements_text(p->'docs') x loop
    select doc_no into dn from ex_eng_docs where id = d and project_id = p_project and stream = 'basic' and status <> 'superseded';
    if dn is null then raise exception 'یکی از مدارک در فهرست طراحی پایهٔ این پروژه نیست.'; end if;
    select * into c from ex_eng_doc_cycles where doc_id = d and result <> 'withdrawn' order by seq desc limit 1;
    if c.id is null then raise exception 'از مدرک % هنوز ویرایشی ارسال نشده است.', dn; end if;
    if exists (select 1 from ex_bd_pack_items i join ex_bd_packs k on k.id = i.pack_id where i.doc_id = d and i.answer = 'none' and k.status = 'sent') then raise exception 'مدرک % در بستهٔ دیگری منتظر نظر بهره‌بردار است.', dn; end if;
    if ex_bd_frozen_in(d) is not null then raise exception 'مدرک % تثبیت شده است؛ تغییر آن از مسیر درخواست تغییر است.', dn; end if;
    insert into ex_bd_pack_items (pack_id, project_id, doc_id, cycle_id, rev) values (v, p_project, d, c.id, c.rev);
  end loop;
  perform ex_bd_put_sign('pack', v, p_project);
  return v;
end $f$;
create or replace function public.ex_bd_pack_act(p_id uuid, p_act text, p jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare k ex_bd_packs; txt text := btrim(coalesce(p->>'reason', '')); today date := ex_bd_today(); n int; how text; rv uuid := nullif(p->>'review_id', '')::uuid;
begin
  select * into k from ex_bd_packs where id = p_id; if k.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(k.project_id); perform ex_bd_need_head(k.project_id);
  select * into k from ex_bd_packs where id = p_id;
  if k.status <> 'sent' then raise exception 'این بسته باطل شده است.'; end if;
  how := k.rule->>'silence';
  if p_act = 'void' then
    if txt = '' then raise exception 'دلیل ابطال را بنویسید.'; end if;
    if exists (select 1 from ex_bd_pack_items where pack_id = p_id and answer <> 'none') then raise exception 'برای این بسته پاسخ ثبت شده است و باطل نمی‌شود.'; end if;
    update ex_bd_packs set status = 'void', log = log || ex_bd_log('void', txt) where id = p_id; return;
  end if;
  select count(*) into n from ex_bd_pack_items where pack_id = p_id and answer = 'none';
  if n = 0 then raise exception 'همهٔ مدارک این بسته پاسخ گرفته‌اند.'; end if;
  if p_act = 'extend' then
    if txt = '' or coalesce((p->>'days')::int, 0) not between 1 and 60 then raise exception 'تعداد روز کاری (۱ تا ۶۰) و دلیل تمدید را بنویسید.'; end if;
    if k.due2 is not null then update ex_bd_packs set due2 = ex_bd_add_workdays(project_id, due2, (p->>'days')::int), log = log || ex_bd_log('extend', (p->>'days') || ' — ' || txt) where id = p_id;
    else update ex_bd_packs set due_on = ex_bd_add_workdays(project_id, due_on, (p->>'days')::int), log = log || ex_bd_log('extend', (p->>'days') || ' — ' || txt) where id = p_id; end if;
  elsif p_act = 'remind' then
    if coalesce(btrim(p->>'letter_no'), '') = '' then raise exception 'شمارهٔ نامهٔ یادآوری را بنویسید.'; end if;
    if today <= k.due_on then raise exception 'مهلت نخست هنوز تمام نشده است.'; end if;
    update ex_bd_packs set reminded_on = today, remind_no = btrim(p->>'letter_no'), due2 = ex_bd_add_workdays(project_id, today, greatest((rule->>'remind')::int, 1)), log = log || ex_bd_log('remind', p->>'letter_no') where id = p_id;
  elsif p_act = 'lapse' then
    if today <= coalesce(k.due2, k.due_on) then raise exception 'مهلت پاسخ هنوز تمام نشده است.'; end if;
    if how = 'remind' and k.due2 is null then raise exception 'طبق قاعدهٔ این بسته، ابتدا باید نامهٔ یادآوری ارسال شود.'; end if;
    if how = 'meeting' and not coalesce(ex_bd_review_final(rv, k.project_id), false) then raise exception 'طبق قاعدهٔ این بسته، تکلیف مدارک بی‌پاسخ در جلسهٔ بازبینی طراحی تعیین می‌شود؛ جلسه‌ای با صورت‌جلسهٔ نهایی را انتخاب کنید.'; end if;
    if length(txt) < 10 then raise exception 'دلیل و مبنای تصمیم را کامل بنویسید؛ این متن در گواهی تثبیت می‌آید.'; end if;
    update ex_bd_pack_items set answer = 'lapsed', answer_on = today, recorded_by = ex_bd_me(), at = now(), note = concat_ws(' — ', txt, nullif(k.rule->>'basis', ''), case when how = 'meeting' then (select m.code from ofc_minutes m where m.id = ex_bd_minutes_of(rv)) end) where pack_id = p_id and answer = 'none';
    update ex_bd_packs set log = log || ex_bd_log('lapse', n || ' — ' || txt) where id = p_id;
  else raise exception 'bad_act'; end if;
end $f$;
/* p_points empty: no objection, for any number of documents; otherwise the comments and reservations on one document */
create or replace function public.ex_bd_pack_answer(p_items uuid[], p_points jsonb, p jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare i ex_bd_pack_items; k ex_bd_packs; x record; prj uuid; own boolean; n int; dn text; on_ date := coalesce(nullif(p->>'on', '')::date, ex_bd_today()); who text; res boolean := false;
begin
  select project_id into prj from ex_bd_pack_items where id = p_items[1]; if prj is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(prj);
  own := ex_bd_is_operator(prj);
  if not own then
    perform ex_bd_need_head(prj);
    if coalesce(btrim(p->>'ref_no'), '') = '' or nullif(p->>'ref_date', '') is null then raise exception 'برای ثبت پاسخ از طرف بهره‌بردار، شماره و تاریخ نامهٔ پاسخ لازم است.'; end if;
  end if;
  if nullif(p->>'file_path', '') is not null and not ex_bd_file_ok(prj, p->>'file_path') then raise exception 'فایل پاسخ بارگذاری نشده است.'; end if;
  if own then on_ := ex_bd_today(); else on_ := (p->>'ref_date')::date; end if;
  if on_ > ex_bd_today() then raise exception 'تاریخ پاسخ نمی‌تواند پس از امروز باشد.'; end if;
  if coalesce(jsonb_array_length(p_points), 0) > 0 and cardinality(p_items) <> 1 then raise exception 'نظرها را برای هر مدرک جداگانه ثبت کنید.'; end if;
  select coalesce(max(no), 0) into n from ex_bd_points where project_id = prj;
  for i in select * from ex_bd_pack_items where id = any (p_items) loop
    if i.project_id <> prj then raise exception 'not_found'; end if;
    select * into k from ex_bd_packs where id = i.pack_id; select doc_no into dn from ex_eng_docs where id = i.doc_id;
    who := case when own then ex_bd_me() else coalesce(nullif(btrim(p->>'by_name'), ''), k.recipient) end;
    if k.status <> 'sent' then raise exception 'این بسته باطل شده است.'; end if;
    if on_ < k.letter_date then raise exception 'تاریخ پاسخ پیش از تاریخ نامهٔ ارسال است.'; end if;
    if ex_bd_frozen_in(i.doc_id) is not null then raise exception 'مدرک % تثبیت شده است؛ نظر تازه از مسیر درخواست تغییر بررسی می‌شود.', dn; end if;
    if i.answer not in ('none', 'lapsed') and coalesce(jsonb_array_length(p_points), 0) = 0 then raise exception 'برای مدرک % پیش‌تر پاسخ ثبت شده است.', dn; end if;
    for x in select * from jsonb_to_recordset(coalesce(p_points, '[]')) z(body text, kind text) loop
      if length(btrim(coalesce(x.body, ''))) < 3 or x.kind not in ('comment', 'reservation') then raise exception 'متن هر نظر را بنویسید.'; end if;
      n := n + 1; res := res or x.kind = 'reservation';
      insert into ex_bd_points (project_id, no, doc_id, cycle_id, rev, item_id, origin, kind, body, by_name, log) values (prj, n, i.doc_id, i.cycle_id, i.rev, i.id, 'operator', x.kind, btrim(x.body), who, ex_bd_log('open', ''));
    end loop;
    update ex_bd_pack_items set answer = case when coalesce(jsonb_array_length(p_points), 0) = 0 then 'no_objection' when res or i.answer = 'reservation' then 'reservation' else 'comment' end, answer_on = on_, answer_name = who, source = case when own then 'account' else 'letter' end,
      ref_no = coalesce(btrim(p->>'ref_no'), ''), ref_date = nullif(p->>'ref_date', '')::date, file_path = coalesce(nullif(p->>'file_path', ''), file_path), file_name = coalesce(nullif(p->>'file_name', ''), file_name), recorded_by = ex_bd_me(), at = now() where id = i.id;
    update ex_bd_packs set log = log || ex_bd_log('answer', dn) where id = i.pack_id;
  end loop;
end $f$;

-- ── 2. design review meetings and the settlement of every point
create or replace function public.ex_bd_review_plan(p_project uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare m uuid; v uuid;
begin
  perform ex_bd_begin(p_project); perform ex_bd_need_head(p_project);
  if length(btrim(coalesce(p->>'title', ''))) < 3 then raise exception 'عنوان جلسه را بنویسید.'; end if;
  if nullif(p->>'starts_at', '') is null or nullif(p->>'ends_at', '') is null or (p->>'ends_at')::timestamptz <= (p->>'starts_at')::timestamptz then raise exception 'زمان آغاز و پایان جلسه درست نیست.'; end if;
  insert into ofc_meetings (title, kind, location, starts_at, ends_at, status, agenda, project_id, scope, created_by, chair_id, chair, priority_class)
    values (btrim(p->>'title'), 'external', nullif(btrim(p->>'location'), ''), (p->>'starts_at')::timestamptz, (p->>'ends_at')::timestamptz, 'confirmed', nullif(btrim(p->>'agenda'), ''),
      (select x.source_project_id from rasta_project_mappings x where x.source_module = 'issues' and x.master_project_id = p_project and x.status = 'confirmed' limit 1), 'personal', auth.uid(), auth.uid(), ex_bd_me(), 'project_review') returning id into m;
  if coalesce(jsonb_array_length(p->'invitees'), 0) > 0 then perform ofc_invites_set(array[m], p->'invitees'); end if;
  insert into ex_bd_reviews (project_id, title, meeting_id, by_name) values (p_project, btrim(p->>'title'), m, ex_bd_me()) returning id into v;
  return v;
end $f$;
/* minutes already written in the office module; p_minutes null removes a link nothing leans on */
create or replace function public.ex_bd_review_link(p_project uuid, p_minutes uuid, p_review uuid default null) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v uuid; m ofc_minutes;
begin
  perform ex_bd_begin(p_project); perform ex_bd_need_head(p_project);
  if p_minutes is null then
    if exists (select 1 from ex_bd_points where review_id = p_review) then raise exception 'تصمیم نظرها به این جلسه مستند شده است؛ پیوند آن حذف نمی‌شود.'; end if;
    delete from ex_bd_reviews where id = p_review and project_id = p_project; return null;
  end if;
  select * into m from ofc_minutes where id = p_minutes and deleted_at is null;
  if m.id is null or not ofc_mn_can_see(p_minutes) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if exists (select 1 from ex_bd_reviews r where r.project_id = p_project and ex_bd_minutes_of(r.id) = p_minutes) then raise exception 'این صورت‌جلسه پیش‌تر پیوند شده است.'; end if;
  if p_review is not null then update ex_bd_reviews set minutes_id = p_minutes where id = p_review and project_id = p_project returning id into v; return v; end if;
  insert into ex_bd_reviews (project_id, title, meeting_id, minutes_id, by_name) values (p_project, m.title, m.office_meeting_id, m.id, ex_bd_me()) returning id into v;
  return v;
end $f$;
create or replace function public.ex_bd_review_choices(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not coalesce(ex_bd_may_receive(p_project) and app_module_open('basicdesign'), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object('minutes', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'code', m.code, 'title', m.title, 'held_on', m.held_on, 'status', m.status) order by m.held_on desc), '[]') from (select * from ofc_minutes x where x.deleted_at is null and x.status <> 'cancelled' and ofc_mn_can_see(x.id)
      and (x.created_by = auth.uid() or exists (select 1 from ofc_minutes_projects z join rasta_project_mappings y on y.source_module = 'issues' and y.source_project_id = z.project_id where z.minutes_id = x.id and y.master_project_id = p_project))
      and not exists (select 1 from ex_bd_reviews r where r.project_id = p_project and ex_bd_minutes_of(r.id) = x.id) order by x.held_on desc limit 60) m),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('user_id', q.id, 'name', q.name, 'position', q.pos) order by q.name), '[]') from (select p.id, coalesce(nullif(p.full_name, ''), 'کاربر') name, max(coalesce(nullif(btrim(t.position_title), ''), u.title, '')) pos from master_project_team t join profiles p on p.id = t.user_id left join um_positions u on u.key = t.position_key where t.project_id = p_project group by 1, 2) q));
end $f$;
create or replace function public.ex_bd_point_save(p_project uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v uuid; c ex_eng_doc_cycles; d uuid := nullif(p->>'doc_id', '')::uuid;
begin
  perform ex_bd_begin(p_project); perform ex_bd_need_head(p_project);
  if length(btrim(coalesce(p->>'body', ''))) < 3 then raise exception 'متن نظر را بنویسید.'; end if;
  if coalesce(btrim(p->>'by_name'), '') = '' then raise exception 'نام اعلام‌کنندهٔ نظر را بنویسید.'; end if;
  if d is not null then
    if not exists (select 1 from ex_eng_docs where id = d and project_id = p_project and stream = 'basic') then raise exception 'not_found'; end if;
    select * into c from ex_eng_doc_cycles where doc_id = d and result <> 'withdrawn' order by seq desc limit 1;
  end if;
  if nullif(p->>'review_id', '') is not null and not exists (select 1 from ex_bd_reviews where id = (p->>'review_id')::uuid and project_id = p_project) then raise exception 'not_found'; end if;
  insert into ex_bd_points (project_id, no, doc_id, cycle_id, rev, origin, kind, body, by_name, review_id, log)
    values (p_project, (select coalesce(max(no), 0) + 1 from ex_bd_points where project_id = p_project), d, c.id, coalesce(c.rev, ''), case when nullif(p->>'review_id', '') is not null then 'meeting' else 'stakeholder' end, coalesce(nullif(p->>'kind', ''), 'comment'), btrim(p->>'body'), btrim(p->>'by_name'), nullif(p->>'review_id', '')::uuid, ex_bd_log('open', '')) returning id into v;
  return v;
end $f$;
create or replace function public.ex_bd_point_act(p_id uuid, p_act text, p jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare k ex_bd_points; txt text := btrim(coalesce(p->>'text', '')); o text := p->>'outcome'; rv uuid := nullif(p->>'review_id', '')::uuid; nm text;
begin
  select * into k from ex_bd_points where id = p_id; if k.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(k.project_id); select * into k from ex_bd_points where id = p_id;
  if p_act = 'owner' then
    perform ex_bd_need_head(k.project_id);
    if k.status = 'settled' then raise exception 'این نظر تعیین تکلیف شده است.'; end if;
    select coalesce(nullif(full_name, ''), email) into nm from profiles where id = nullif(p->>'user_id', '')::uuid;
    update ex_bd_points set owner_id = nullif(p->>'user_id', '')::uuid, owner_name = coalesce(nm, ''), due_on = nullif(p->>'due_on', '')::date, log = log || ex_bd_log('owner', concat_ws(' — ', nm, p->>'due_on')) where id = p_id;
  elsif p_act = 'answer' then
    if not coalesce(ex_bd_can_write(k.project_id) or ex_bd_can_approve(k.project_id) or k.owner_id = auth.uid(), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if k.status = 'settled' then raise exception 'این نظر تعیین تکلیف شده است.'; end if;
    if length(txt) < 3 then raise exception 'پاسخ را بنویسید.'; end if;
    update ex_bd_points set status = 'answered', answer = txt, answer_name = ex_bd_me(), answered_at = now(), log = log || ex_bd_log('answer', txt) where id = p_id;
  elsif p_act = 'settle' then
    perform ex_bd_need_head(k.project_id);
    if k.status = 'settled' then raise exception 'این نظر تعیین تکلیف شده است.'; end if;
    if o is null or o not in ('clarified', 'rejected', 'apply', 'reserved') then raise exception 'نتیجه را انتخاب کنید.'; end if;
    if length(txt) < 10 then raise exception 'متن تصمیم را کامل بنویسید.'; end if;
    if rv is not null and not exists (select 1 from ex_bd_reviews where id = rv and project_id = k.project_id) then raise exception 'not_found'; end if;
    -- what the operator asked for is not turned down at a desk
    if o = 'rejected' and k.origin = 'operator' and not coalesce(ex_bd_review_final(coalesce(rv, k.review_id), k.project_id), false) then raise exception 'نپذیرفتن نظر بهره‌بردار باید به صورت‌جلسهٔ نهایی بازبینی طراحی مستند باشد.'; end if;
    if o = 'apply' and k.doc_id is null then raise exception 'این نظر به مدرکی وصل نیست؛ برای اعمال، آن را برای مدرک مربوط ثبت کنید.'; end if;
    if o = 'apply' then perform ex_bd_reopen(k.project_id, k.doc_id, coalesce((select 'نظر بهره‌بردار — ' || b.code from ex_bd_pack_items i join ex_bd_packs b on b.id = i.pack_id where i.id = k.item_id), 'بازبینی طراحی — نظر شمارهٔ ' || k.no), k.body || ' — ' || txt, 'employer'); end if;
    update ex_bd_points set status = 'settled', outcome = o, decision = txt, decided_name = ex_bd_me(), decided_at = now(), review_id = coalesce(rv, review_id), log = log || ex_bd_log('settle-' || o, txt) where id = p_id;
  elsif p_act = 'reopen' then
    perform ex_bd_need_head(k.project_id);
    if k.status <> 'settled' or txt = '' then raise exception 'دلیل بازگشایی را بنویسید.'; end if;
    if k.doc_id is not null and ex_bd_frozen_in(k.doc_id) is not null then raise exception 'مدرک این نظر تثبیت شده است؛ از مسیر درخواست تغییر اقدام کنید.'; end if;
    update ex_bd_points set status = 'open', outcome = null, log = log || ex_bd_log('reopen', txt) where id = p_id;
  else raise exception 'bad_act'; end if;
end $f$;

-- ── 3. the freeze
/* every gate with the documents that stand in its way; a «hard» one cannot be passed over, the others only with a written reason */
create or replace function public.ex_bd_freeze_gates(p_project uuid, p_docs uuid[]) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  with prev as (select id from ex_bd_freezes where project_id = p_project and status = 'frozen'),
    d as (select x.id, x.doc_no, c.id cycle, c.rev, c.file_path, c.seq, z.cycle_id = c.id same from ex_eng_docs x left join lateral (select * from ex_eng_doc_cycles y where y.doc_id = x.id and y.result = 'approved' order by y.seq desc limit 1) c on true
      left join ex_bd_freeze_docs z on z.doc_id = x.id and z.freeze_id = (select id from prev) where x.id = any (p_docs) and x.project_id = p_project),
    g(key, hard, doc_no, note) as (
      select 'approved', true, doc_no, '' from d where ex_bd_last_result(id) is distinct from 'approved'
      union all select 'cases', true, d.doc_no, r.status from d join ex_bd_revals r on r.doc_id = d.id and r.status in ('open', 'assessed', 'revise')
      union all select 'stopped', true, d.doc_no, s.reason from d join ex_bd_stops s on s.doc_id = d.id
      union all select 'points', true, coalesce(d.doc_no, '—'), '#' || k.no from ex_bd_points k left join d on d.id = k.doc_id where k.project_id = p_project and k.status <> 'settled' and (k.doc_id is null or d.id is not null)
      union all select 'applied', true, d.doc_no, '#' || k.no from ex_bd_points k join d on d.id = k.doc_id join ex_eng_doc_cycles c on c.id = k.cycle_id where k.outcome = 'apply' and k.status = 'settled' and coalesce(d.seq, 0) <= c.seq
      union all select 'operator', false, d.doc_no, coalesce((select 'none' from ex_bd_pack_items i join ex_bd_packs b on b.id = i.pack_id and b.status = 'sent' where i.doc_id = d.id limit 1), 'unsent') from d where not coalesce(d.same, false) and not exists (select 1 from ex_bd_pack_items i join ex_bd_packs b on b.id = i.pack_id and b.status = 'sent' where i.doc_id = d.id and i.answer <> 'none')
      union all select 'meeting', false, '—', '' where not exists (select 1 from prev) and not exists (select 1 from ex_bd_reviews r where r.project_id = p_project and ex_bd_review_final(r.id, p_project))
      union all select 'basis', false, d.doc_no, '' from d where not exists (select 1 from ex_bd_basis b where b.doc_id = d.id)
      union all select 'file', false, d.doc_no, '' from d where d.cycle is not null and d.file_path is null
      union all select 'afd', false, d.doc_no, '' from d where not exists (select 1 from ex_eng_afd a where a.doc_id = d.id and a.voided_at is null))
  select coalesce(jsonb_agg(jsonb_build_object('key', k.key, 'hard', k.hard, 'n', (select count(*) from g where g.key = k.key), 'bad', (select coalesce(jsonb_agg(jsonb_build_object('no', q.doc_no, 'note', q.note)), '[]') from (select * from g where g.key = k.key order by doc_no limit 60) q)) order by k.o), '[]')
    from (values (1, 'approved', true), (2, 'cases', true), (3, 'stopped', true), (4, 'points', true), (5, 'applied', true), (6, 'operator', false), (7, 'meeting', false), (8, 'basis', false), (9, 'file', false), (10, 'afd', false)) k(o, key, hard) $f$;
create or replace function public.ex_bd_freeze_check(p_project uuid, p_docs uuid[]) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not coalesce(ex_can_view(p_project) and app_module_open('basicdesign'), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return ex_bd_freeze_gates(p_project, p_docs);
end $f$;
create or replace function public.ex_bd_gates_pass(p_project uuid, p_docs uuid[], p_waived jsonb) returns void language plpgsql stable security definer set search_path to 'public' as $f$
declare x jsonb;
begin
  for x in select * from jsonb_array_elements(ex_bd_freeze_gates(p_project, p_docs)) loop
    if (x->>'n')::int = 0 then continue; end if;
    if (x->>'hard')::boolean then raise exception 'تثبیت ممکن نیست؛ شرط الزامی «%» برقرار نیست: %', case x->>'key' when 'approved' then 'تأیید نهایی مدارک' when 'cases' then 'پایان ارزیابی اعتبار فنی' when 'stopped' then 'مجاز بودن کاربرد مدرک' when 'points' then 'تعیین تکلیف نظرها' else 'اعمال نظرهای پذیرفته‌شده در ویرایش تازه' end,
      (select string_agg(b->>'no' || case when b->>'note' like '#%' then ' (نظر ' || substr(b->>'note', 2) || ')' else '' end, '، ') from (select b from jsonb_array_elements(x->'bad') b limit 8) q); end if;
    if length(btrim(coalesce(p_waived->>(x->>'key'), ''))) < 10 then raise exception 'برای عبور از شرطی که کامل نیست، دلیل را کامل بنویسید.'; end if;
  end loop;
end $f$;
create or replace function public.ex_bd_freeze_open(p_project uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare pv ex_bd_freezes; ids uuid[]; v uuid; n int; x record; k int := 0;
begin
  perform ex_bd_begin(p_project); perform ex_bd_need_head(p_project);
  if exists (select 1 from ex_bd_freezes where project_id = p_project and status in ('preparing', 'signing')) then raise exception 'یک گواهی در حال آماده‌سازی یا امضاست.'; end if;
  select * into pv from ex_bd_freezes where project_id = p_project and status = 'frozen';
  -- a revised certificate holds everything the one before it held
  select array_agg(distinct q) into ids from (select z::uuid q from jsonb_array_elements_text(coalesce(p->'docs', '[]')) z union select doc_id from ex_bd_freeze_docs where freeze_id = pv.id) y;
  if coalesce(cardinality(ids), 0) = 0 then raise exception 'دست‌کم یک مدرک را انتخاب کنید.'; end if;
  if (select count(*) from ex_eng_docs where id = any (ids) and project_id = p_project and stream = 'basic') <> cardinality(ids) then raise exception 'not_found'; end if;
  perform ex_bd_gates_pass(p_project, ids, p->'waived');
  if coalesce(jsonb_array_length(p->'signers'), 0) not between 2 and 8 then raise exception 'گواهی بین ۲ تا ۸ امضاکننده دارد.'; end if;
  for x in select * from jsonb_to_recordset(p->'signers') s(user_id uuid, title text) loop
    if x.user_id is null or coalesce(btrim(x.title), '') = '' or not exists (select 1 from profiles where id = x.user_id) then raise exception 'سمت و شخص هر امضاکننده را مشخص کنید.'; end if;
  end loop;
  if (select count(distinct s->>'user_id') from jsonb_array_elements(p->'signers') s) <> jsonb_array_length(p->'signers') then raise exception 'یک نفر نمی‌تواند در دو نوبت امضا کند.'; end if;
  for x in select * from jsonb_to_recordset(coalesce(p->'external', '[]')) e(name text, org text, letter_no text, letter_date date) loop
    if coalesce(btrim(x.name), '') = '' or coalesce(btrim(x.letter_no), '') = '' or x.letter_date is null then raise exception 'برای هر تأیید مکتوب، نام، شماره و تاریخ نامه لازم است.'; end if;
  end loop;
  n := coalesce(pv.no + 1, 0);
  if pv.id is not null and not exists (select 1 from unnest(ids) i left join ex_bd_freeze_docs z on z.freeze_id = pv.id and z.doc_id = i where z.cycle_id is distinct from (select c.id from ex_eng_doc_cycles c where c.doc_id = i and c.result = 'approved' order by c.seq desc limit 1)) then raise exception 'از گواهی جاری تا امروز مدرکی اضافه یا بازنگری نشده است.'; end if;
  insert into ex_bd_freezes (project_id, no, code, note, waived, signers, external, prev_id, created_name, log) values (p_project, n, (select upper(coalesce(nullif(btrim(project_code), ''), 'PRJ')) from master_projects where id = p_project) || '-BD-FRZ-' || lpad(n::text, 2, '0'), coalesce(btrim(p->>'note'), ''),
    (select coalesce(jsonb_object_agg(w.key, btrim(w.value)), '{}') from jsonb_each_text(coalesce(p->'waived', '{}')) w where exists (select 1 from jsonb_array_elements(ex_bd_freeze_gates(p_project, ids)) g where g->>'key' = w.key and (g->>'n')::int > 0)), p->'signers', coalesce(p->'external', '[]'), pv.id, ex_bd_me(), ex_bd_log('open', '')) returning id into v;
  for x in select d.*, c.id cycle, c.rev crev, c.result_on, c.file_path cfile, c.change_note cnote, a.file_path apath, a.rev arev, z.rev zrev, z.cycle_id zcycle, z.cr zcr from ex_eng_docs d join lateral (select * from ex_eng_doc_cycles y where y.doc_id = d.id and y.result = 'approved' order by y.seq desc limit 1) c on true
      left join lateral (select * from ex_eng_afd y where y.doc_id = d.id and y.voided_at is null order by y.uploaded_at desc limit 1) a on true left join ex_bd_freeze_docs z on z.freeze_id = pv.id and z.doc_id = d.id where d.id = any (ids) order by d.discipline, d.doc_no loop
    k := k + 1;
    insert into ex_bd_freeze_docs (freeze_id, doc_id, cycle_id, pos, doc_no, title, discipline, rev, approved_on, file_path, afd_path, afd_rev, change, prev_rev, change_note, cr)
      values (v, x.id, x.cycle, k, x.doc_no, x.title, coalesce(x.discipline, ''), x.crev, x.result_on, x.cfile, x.apath, x.arev, case when x.zcycle is null then 'new' when x.zcycle = x.cycle then 'same' else 'revised' end, x.zrev, case when x.zcycle is not null and x.zcycle <> x.cycle then x.cnote else '' end,
        case when x.zcycle is not null and x.zcycle <> x.cycle then (select r.cr_number from chg_change_requests r where r.id = ex_bd_change_of(x.id)) end);
  end loop;
  return v;
end $f$;
/* the files whose fingerprint is still missing, and where the answer is put: for the server's own function only */
create or replace function public.ex_bd_hash_todo(p_freeze uuid, p_all boolean default false) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  perform esg_service_only();
  return (select coalesce(jsonb_agg(jsonb_build_object('doc', q.doc_id, 'kind', q.kind, 'path', q.path, 'sha', q.sha, 'no', q.doc_no) order by q.pos, q.kind), '[]') from (select doc_id, doc_no, pos, 'file' kind, file_path path, file_sha256 sha from ex_bd_freeze_docs where freeze_id = p_freeze and file_path is not null union all select doc_id, doc_no, pos, 'afd', afd_path, afd_sha256 from ex_bd_freeze_docs where freeze_id = p_freeze and afd_path is not null) q where p_all or q.sha is null);
end $f$;
create or replace function public.ex_bd_hash_put(p_freeze uuid, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare x record; f ex_bd_freezes; svc boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
begin
  select * into f from ex_bd_freezes where id = p_freeze and status = 'preparing' for update; if f.id is null then raise exception 'not_found'; end if;
  if not svc then perform ex_bd_begin(f.project_id); perform ex_bd_need_head(f.project_id); end if;
  for x in select * from jsonb_to_recordset(p) z(doc uuid, kind text, sha text) loop
    if x.sha !~ '^[0-9a-f]{64}$' then raise exception 'bad_file'; end if;
    -- the sample files of the demo project live with the application, not in the storage: only those may come from a browser
    update ex_bd_freeze_docs set file_sha256 = x.sha where freeze_id = p_freeze and doc_id = x.doc and x.kind = 'file' and file_sha256 is null and (svc or file_path like 'demo/%');
    update ex_bd_freeze_docs set afd_sha256 = x.sha where freeze_id = p_freeze and doc_id = x.doc and x.kind = 'afd' and afd_sha256 is null and (svc or afd_path like 'demo/%');
  end loop;
end $f$;
create or replace function public.ex_bd_hash_checked(p_freeze uuid, p_bad jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  perform esg_service_only();
  update ex_bd_freezes set checked_at = now(), checked_bad = p_bad where id = p_freeze and status in ('frozen', 'superseded', 'signing');
end $f$;
/* what is signed */
create or replace function public.ex_bd_freeze_content(p_id uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('kind', 'design_freeze', 'project', (select jsonb_build_object('id', p.id, 'code', p.project_code, 'name', p.official_name) from master_projects p where p.id = f.project_id), 'code', f.code, 'rev', f.no, 'prev', (select z.code from ex_bd_freezes z where z.id = f.prev_id), 'note', f.note, 'waived', f.waived, 'external', f.external,
    'gates', (select jsonb_object_agg(g->>'key', (g->>'n')::int) from jsonb_array_elements(ex_bd_freeze_gates(f.project_id, (select array_agg(doc_id) from ex_bd_freeze_docs where freeze_id = f.id))) g),
    'docs', (select jsonb_agg(jsonb_build_object('no', d.doc_no, 'title', d.title, 'discipline', d.discipline, 'rev', d.rev, 'approved_on', d.approved_on, 'sha256', d.file_sha256, 'afd_rev', d.afd_rev, 'afd_sha256', d.afd_sha256, 'change', d.change, 'prev_rev', d.prev_rev, 'change_note', d.change_note, 'cr', d.cr) order by d.pos) from ex_bd_freeze_docs d where d.freeze_id = f.id),
    'packs', (select coalesce(jsonb_agg(jsonb_build_object('code', k.code, 'letter_no', k.letter_no, 'letter_date', k.letter_date, 'recipient', k.recipient, 'days', k.days, 'due_on', coalesce(k.due2, k.due_on), 'rule', k.rule->>'silence', 'basis', k.rule->>'basis', 'docs', n.docs, 'no_objection', n.a, 'comment', n.b, 'reservation', n.c, 'lapsed', n.l, 'lapse_note', n.note) order by k.no), '[]')
      from ex_bd_packs k join lateral (select count(*) docs, count(*) filter (where answer = 'no_objection') a, count(*) filter (where answer = 'comment') b, count(*) filter (where answer = 'reservation') c, count(*) filter (where answer = 'lapsed') l, max(note) filter (where answer = 'lapsed') note from ex_bd_pack_items i where i.pack_id = k.id) n on true where k.project_id = f.project_id and k.status = 'sent'),
    'points', (select coalesce(jsonb_agg(jsonb_build_object('no', k.no, 'doc', (select doc_no from ex_eng_docs where id = k.doc_id), 'rev', k.rev, 'kind', k.kind, 'by', k.by_name, 'body', k.body, 'outcome', k.outcome, 'decision', k.decision, 'decided', k.decided_name, 'at', k.decided_at) order by k.no), '[]') from ex_bd_points k where k.project_id = f.project_id and k.status = 'settled' and (k.doc_id is null or exists (select 1 from ex_bd_freeze_docs d where d.freeze_id = f.id and d.doc_id = k.doc_id))),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('code', m.code, 'title', m.title, 'held_on', m.held_on, 'esg', esg_code_of('ofc_minutes', m.id)) order by m.held_on), '[]') from ex_bd_reviews r join ofc_minutes m on m.id = ex_bd_minutes_of(r.id) and m.status = 'final' where r.project_id = f.project_id))
  from ex_bd_freezes f where f.id = p_id $f$;
create or replace function public.ex_bd_freeze_version(p_id uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select v.id from esg_documents d join esg_versions v on v.document_id = d.id where d.source_table = 'ex_bd_freezes' and d.source_id = p_id and v.status = 'signing' order by v.version desc limit 1 $f$;
create or replace function public.ex_bd_freeze_turn(p_id uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select g.user_id from esg_signers g where g.version_id = ex_bd_freeze_version(p_id) and g.state = 'pending' order by g.seq limit 1 $f$;
create or replace function public.ex_bd_freeze_send(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare f ex_bd_freezes; bad text; sg jsonb;
begin
  select * into f from ex_bd_freezes where id = p_id; if f.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(f.project_id); perform ex_bd_need_head(f.project_id);
  select * into f from ex_bd_freezes where id = p_id for update;
  if f.status <> 'preparing' then raise exception 'این گواهی در مرحلهٔ آماده‌سازی نیست؛ صفحه را تازه کنید.'; end if;
  perform ex_bd_gates_pass(f.project_id, (select array_agg(doc_id) from ex_bd_freeze_docs where freeze_id = p_id), f.waived);
  select string_agg(x.doc_no, '، ') into bad from ex_bd_freeze_docs x where x.freeze_id = p_id and (x.cycle_id is distinct from (select c.id from ex_eng_doc_cycles c where c.doc_id = x.doc_id and c.result = 'approved' order by c.seq desc limit 1)
    or x.afd_path is distinct from (select a.file_path from ex_eng_afd a where a.doc_id = x.doc_id and a.voided_at is null order by a.uploaded_at desc limit 1));
  if bad is not null then raise exception 'از زمان آماده‌سازی، این مدارک تغییر کرده‌اند: %. گواهی را حذف و دوباره آماده کنید.', bad; end if;
  select string_agg(doc_no, '، ') into bad from (select doc_no from ex_bd_freeze_docs where freeze_id = p_id and ((file_path is not null and file_sha256 is null) or (afd_path is not null and afd_sha256 is null)) limit 8) q;
  if bad is not null then raise exception 'اثر انگشت فایل این مدارک هنوز گرفته نشده است: %', bad; end if;
  select jsonb_agg(jsonb_build_object('user_id', s->>'user_id', 'seq', o, 'role_title', btrim(s->>'title'), 'required', true) order by o) into sg from jsonb_array_elements(f.signers) with ordinality z(s, o);
  update ex_bd_freezes set status = 'signing', sent_at = now(), log = log || ex_bd_log('send', '') where id = p_id;
  perform esg_open('design_freeze', 'managerial', 'ex_bd_freezes', p_id, f.code, 'گواهی تأیید و تثبیت طراحی پایه — ' || f.code, 1, ex_bd_freeze_content(p_id), sg, true);
end $f$;
/* the last signature freezes: from then on the triggers below hold the documents */
create or replace function public.ex_bd_freeze_sign(p_id uuid, p_note text default '') returns text language plpgsql security definer set search_path to 'public' as $f$
declare f ex_bd_freezes; v esg_versions; turn uuid; other boolean;
begin
  select * into f from ex_bd_freezes where id = p_id; if f.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(f.project_id);
  select * into f from ex_bd_freezes where id = p_id for update;
  select * into v from esg_versions where id = ex_bd_freeze_version(p_id);
  if f.status <> 'signing' or v.id is null then raise exception 'این گواهی در گردش امضا نیست؛ صفحه را تازه کنید.'; end if;
  turn := ex_bd_freeze_turn(p_id); other := turn is distinct from auth.uid();
  if other and not coalesce(esg_proxy_me(), false) then raise exception 'اکنون نوبت امضای شما نیست.'; end if;
  if esg_step_up() is null then raise exception 'step_up_required'; end if; -- always a one-time code, whatever the general setting
  if not esg_version_intact(v.id) or (select jsonb_agg(jsonb_build_object('no', d.doc_no, 'rev', d.rev, 'sha256', d.file_sha256, 'afd_sha256', d.afd_sha256) order by d.pos) from ex_bd_freeze_docs d where d.freeze_id = p_id)
      is distinct from (select jsonb_agg(jsonb_build_object('no', x->>'no', 'rev', x->>'rev', 'sha256', x->>'sha256', 'afd_sha256', x->>'afd_sha256') order by o) from jsonb_array_elements(v.content->'docs') with ordinality z(x, o)) then raise exception 'محتوای گواهی با نسخهٔ ارسال‌شده یکی نیست؛ امضا انجام نشد.'; end if;
  perform esg_act_for(turn);
  if other then perform esg_log(v.document_id, v.id, 'consent', jsonb_build_object('content_sha256', v.content_sha256, 'proxy', true)); end if;
  perform esg_attest(v.id, 'approve', p_note, false);
  if exists (select 1 from esg_signers where version_id = v.id and required and state <> 'signed') then return 'signed'; end if;
  perform esg_close(v.id, 'signed', null);
  update ex_bd_freezes set status = 'superseded', log = log || ex_bd_log('superseded', f.code) where project_id = f.project_id and status = 'frozen';
  if f.prev_id is not null then
    perform set_config('esg.rpc', 'on', true);
    update esg_documents set status = 'superseded' where source_table = 'ex_bd_freezes' and source_id = f.prev_id and status = 'signed';
    perform esg_log(d.id, null, 'superseded', jsonb_build_object('by', f.code)) from esg_documents d where d.source_table = 'ex_bd_freezes' and d.source_id = f.prev_id;
    perform set_config('esg.rpc', 'off', true);
  end if;
  update ex_bd_freezes set status = 'frozen', frozen_on = ex_bd_today(), log = log || ex_bd_log('frozen', '') where id = p_id;
  -- a change request is answered once every document it opened stands in the new certificate in a new revision
  update ex_bd_changes c set closed_by = p_id where c.project_id = f.project_id and c.released_at is not null and c.closed_by is null and not exists (select 1 from unnest(c.docs) i where not exists (select 1 from ex_bd_freeze_docs x where x.freeze_id = p_id and x.doc_id = i and x.change = 'revised'));
  -- a file in somebody's hand can be compared with the certificate on the public verification page
  insert into esg_files (sha256, document_id, version_id, kind, name) select distinct on (q.sha) q.sha, v.document_id, v.id, 'original', q.name from (select file_sha256 sha, doc_no || ' Rev ' || rev name from ex_bd_freeze_docs where freeze_id = p_id union all select afd_sha256, doc_no || ' AFD ' || coalesce(afd_rev, '') from ex_bd_freeze_docs where freeze_id = p_id) q where q.sha is not null order by q.sha on conflict do nothing;
  return 'frozen';
end $f$;
create or replace function public.ex_bd_freeze_act(p_id uuid, p_act text, p_reason text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare f ex_bd_freezes; v uuid;
begin
  select * into f from ex_bd_freezes where id = p_id; if f.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(f.project_id); select * into f from ex_bd_freezes where id = p_id;
  if p_act = 'delete' and f.status = 'preparing' then perform ex_bd_need_head(f.project_id); delete from ex_bd_freezes where id = p_id; return; end if;
  if p_act = 'return' and f.status = 'signing' then
    if ex_bd_freeze_turn(p_id) is distinct from auth.uid() then perform ex_bd_need_head(f.project_id); end if;
    if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'دلیل برگشت را بنویسید.'; end if;
    v := ex_bd_freeze_version(p_id);
    update ex_bd_freezes set status = 'rejected', reason = btrim(p_reason), log = log || ex_bd_log('return', p_reason) where id = p_id;
    if v is not null then perform esg_close(v, 'rejected', btrim(p_reason)); end if; return;
  end if;
  raise exception 'این کار در وضعیت فعلی گواهی ممکن نیست.';
end $f$;

-- ── what a certificate holds does not move
create or replace function public.ex_bd_freeze_hold() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare f uuid; st text; dn text;
begin
  if tg_table_name = 'ex_bd_revals' then
    if new.status <> 'revise' or (tg_op = 'UPDATE' and old.status = 'revise') then return new; end if;
    f := ex_bd_frozen_in(new.doc_id); if f is null then return new; end if;
    select status into st from ex_bd_freezes where id = f; select doc_no into dn from ex_eng_docs where id = new.doc_id;
    if st = 'signing' then raise exception 'گواهی تثبیتِ در برگیرندهٔ مدرک % در گردش امضاست؛ ابتدا آن را برگردانید.', dn; end if;
    if ex_bd_change_of(new.doc_id) is null then raise exception 'مدرک % تثبیت شده است و فقط با درخواست تغییرِ مصوب بازنگری می‌شود («تثبیت طراحی ← تغییرات پس از تثبیت»).', dn; end if;
    return new;
  end if;
  if tg_table_name = 'ex_eng_doc_cycles' then
    if not exists (select 1 from ex_bd_freeze_docs x join ex_bd_freezes z on z.id = x.freeze_id and z.status in ('signing', 'frozen') where x.cycle_id = old.id) or not exists (select 1 from master_projects where id = old.project_id) then return case when tg_op = 'DELETE' then old else new end; end if;
    if tg_op = 'UPDATE' then if (new.result, new.rev, new.file_path, new.doc_id, new.result_on) is not distinct from (old.result, old.rev, old.file_path, old.doc_id, old.result_on) then return new; end if; end if;
    raise exception 'این ویرایش در گواهی تثبیت طراحی ثبت شده است و تغییر نمی‌کند.';
  end if;
  if tg_table_name = 'ex_eng_afd' then
    if new.voided_at is not null and old.voided_at is null and exists (select 1 from ex_bd_freeze_docs x join ex_bd_freezes z on z.id = x.freeze_id and z.status in ('signing', 'frozen') where x.doc_id = old.doc_id and x.afd_path = old.file_path) then raise exception 'این نسخهٔ AFD در گواهی تثبیت طراحی ثبت شده است و باطل نمی‌شود.'; end if;
    return new;
  end if;
  -- ex_eng_docs
  if ex_bd_frozen_in(old.id) is null or not exists (select 1 from master_projects where id = old.project_id) then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'UPDATE' then if (new.doc_no, new.title, new.discipline, new.project_id, new.stream, new.status = 'superseded') is not distinct from (old.doc_no, old.title, old.discipline, old.project_id, old.stream, old.status = 'superseded') then return new; end if; end if;
  raise exception 'مدرک % در گواهی تثبیت طراحی است؛ شماره، عنوان و وجود آن در فهرست تغییر نمی‌کند.', old.doc_no;
end $f$;
drop trigger if exists ex_bd_hold on ex_bd_revals; create trigger ex_bd_hold before insert or update of status on ex_bd_revals for each row execute function ex_bd_freeze_hold();
drop trigger if exists ex_bd_hold on ex_eng_doc_cycles; create trigger ex_bd_hold before update or delete on ex_eng_doc_cycles for each row execute function ex_bd_freeze_hold();
drop trigger if exists ex_bd_hold on ex_eng_docs; create trigger ex_bd_hold before update or delete on ex_eng_docs for each row execute function ex_bd_freeze_hold();
drop trigger if exists ex_bd_hold on ex_eng_afd; create trigger ex_bd_hold before update on ex_eng_afd for each row execute function ex_bd_freeze_hold();

-- ── 4. after the freeze: a change request of the change module, with what it touches
/* everything made, directly or not, from the given documents */
create or replace function public.ex_bd_impact(p_project uuid, p_docs uuid[]) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  with recursive t(id, depth, via) as (select x, 0, ''::text from unnest(p_docs) x union select l.doc_id, t.depth + 1, (select doc_no from ex_eng_docs where id = l.source_doc) from t join ex_bd_links l on l.source_doc = t.id where t.depth < 12),
    b as (select distinct on (id) * from t order by id, depth), cr as (select coalesce((select credits from ex_bd_contracts where project_id = p_project), '{"first":60,"later":70,"noted":80,"approved":100}') c)
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'no', d.doc_no, 'title', d.title, 'depth', b.depth, 'via', b.via, 'rev', c.rev, 'approved_on', c.result_on, 'rounds', (select count(*) from ex_eng_doc_cycles y where y.doc_id = d.id and y.result <> 'withdrawn'), 'critical', d.critical,
      'afd', exists (select 1 from ex_eng_afd a where a.doc_id = d.id and a.voided_at is null), 'frozen', ex_bd_frozen_in(d.id) is not null, 'earned', (select k.pct from ex_bd_credit(d, ex_bd_today(), cr.c) k)) order by b.depth, d.doc_no), '[]')
    from b join ex_eng_docs d on d.id = b.id and d.project_id = p_project cross join cr left join lateral (select * from ex_eng_doc_cycles y where y.doc_id = d.id and y.result = 'approved' order by y.seq desc limit 1) c on true $f$;
create or replace function public.ex_bd_change_impact(p_project uuid, p_docs uuid[]) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not coalesce((ex_bd_can_write(p_project) or ex_bd_can_approve(p_project)) and app_module_open('basicdesign'), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return ex_bd_impact(p_project, p_docs);
end $f$;
/* a draft in the change module (or one already there), tied to the documents and to what depends on them */
create or replace function public.ex_bd_change_open(p_project uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare f ex_bd_freezes; ids uuid[]; im jsonb; v uuid := nullif(p->>'cr_id', '')::uuid; txt text; r chg_change_requests;
begin
  perform ex_bd_begin(p_project);
  if not coalesce(ex_bd_can_write(p_project) or ex_bd_can_approve(p_project), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into f from ex_bd_freezes where project_id = p_project and status = 'frozen'; if f.id is null then raise exception 'هنوز گواهی تثبیتی در این پروژه صادر نشده است.'; end if;
  select array_agg(distinct x::uuid) into ids from jsonb_array_elements_text(coalesce(p->'docs', '[]')) x;
  if ids is null or exists (select 1 from unnest(ids) i where not exists (select 1 from ex_bd_freeze_docs d where d.freeze_id = f.id and d.doc_id = i)) then raise exception 'مدرک تثبیت‌شده‌ای را که باید تغییر کند انتخاب کنید.'; end if;
  if exists (select 1 from ex_bd_changes c join chg_change_requests q on q.id = c.cr_id where c.project_id = p_project and c.closed_by is null and q.status not in ('rejected', 'cancelled') and c.docs && ids and c.cr_id is distinct from v) then raise exception 'برای یکی از این مدارک درخواست تغییر بازی وجود دارد.'; end if;
  im := ex_bd_impact(p_project, ids);
  select string_agg((x->>'no') || ' Rev ' || coalesce(x->>'rev', '—') || case when (x->>'depth')::int > 0 then ' ← ' || (x->>'via') else ' (مدرک تغییرکننده)' end, E'\n') into txt from jsonb_array_elements(im) x;
  if v is null then
    if length(btrim(coalesce(p->>'title', ''))) < 3 or length(btrim(coalesce(p->>'description', ''))) < 10 or length(btrim(coalesce(p->>'reason', ''))) < 10 then raise exception 'عنوان، شرح تغییر و دلیل آن را کامل بنویسید.'; end if;
    insert into chg_change_requests (master_project_id, title, description, reason_for_change, change_type, priority, project_phase, requester_name, requester_organization, proposed_change_amount, proposed_schedule_impact_days, affected_documents, created_by)
      values (p_project, btrim(p->>'title'), btrim(p->>'description') || E'\n\nطراحی پایهٔ تثبیت‌شده: ' || f.code || E'\nمدارک در بر گرفته:\n' || txt, btrim(p->>'reason'), 'technical', 'high', 'engineering', ex_bd_me(), case when ex_bd_can_approve(p_project) then 'employer' else 'consultant' end,
        coalesce(nullif(p->>'cost', '')::numeric, 0), coalesce(nullif(p->>'days', '')::int, 0), (select jsonb_agg(jsonb_build_object('docNumber', x->>'no', 'title', x->>'title', 'revision', x->>'rev')) from jsonb_array_elements(im) x), auth.uid()) returning id into v;
    perform cm_log(v, 'created', 'از تثبیت طراحی پایه — ' || f.code);
  else
    select * into r from chg_change_requests where id = v and master_project_id = p_project;
    if r.id is null or not cm_can_view(p_project) or r.status in ('rejected', 'cancelled', 'closed') then raise exception 'این درخواست تغییر قابل پیوند نیست.'; end if;
  end if;
  insert into ex_bd_changes (cr_id, project_id, freeze_id, docs, scope, impact, by_name) values (v, p_project, f.id, ids, (select array_agg((x->>'id')::uuid) from jsonb_array_elements(im) x), im, ex_bd_me())
    on conflict (cr_id) do update set docs = excluded.docs, scope = excluded.scope, impact = excluded.impact where ex_bd_changes.released_at is null;
  return v;
end $f$;
/* the change module has decided; the head opens the documents (those that depend on them are judged by 083 and covered by the same request) */
create or replace function public.ex_bd_change_release(p_cr uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare c ex_bd_changes; r chg_change_requests; i uuid;
begin
  select * into c from ex_bd_changes where cr_id = p_cr; if c.cr_id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id); perform ex_bd_need_head(c.project_id);
  select * into r from chg_change_requests where id = p_cr;
  if c.released_at is not null then raise exception 'مدارک این درخواست پیش‌تر باز شده‌اند.'; end if;
  if r.approved_at is null or r.status not in ('approved', 'implementing', 'implemented', 'closed') then raise exception 'درخواست % هنوز در «مدیریت تغییر» تصویب نشده است.', r.cr_number; end if;
  update ex_bd_changes set released_at = now(), released_name = ex_bd_me() where cr_id = p_cr;
  foreach i in array c.docs loop perform ex_bd_reopen(c.project_id, i, 'درخواست تغییر ' || r.cr_number, r.title || ' — ' || r.reason_for_change, case when r.requester_organization = 'consultant' then 'consultant' else 'employer' end); end loop;
  perform cm_log(p_cr, 'design_released', 'مدارک برای بازنگری باز شدند');
end $f$;
create or replace function public.ex_bd_change_unlink(p_cr uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare c ex_bd_changes;
begin
  select * into c from ex_bd_changes where cr_id = p_cr; if c.cr_id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id); perform ex_bd_need_head(c.project_id);
  if c.released_at is not null then raise exception 'مدارک این درخواست باز شده‌اند؛ پیوند آن حذف نمی‌شود.'; end if;
  delete from ex_bd_changes where cr_id = p_cr;
end $f$;

-- ── reading it
create or replace function public.ex_bd_freeze_data(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare me uuid := auth.uid();
begin
  if not coalesce(ex_can_view(p_project) and app_module_open('basicdesign'), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object('rule', ex_bd_op_rule(p_project), 'head', coalesce(ex_bd_may_receive(p_project), false), 'operator', ex_bd_is_operator(p_project), 'operator_only', ex_bd_operator_only(p_project), 'write', ex_bd_can_write(p_project), 'approve', ex_bd_can_approve(p_project),
    'packs', (select coalesce(jsonb_agg((to_jsonb(k) - 'project_id' - 'sent_by') || jsonb_build_object('items', (select coalesce(jsonb_agg((to_jsonb(i) - 'project_id' - 'pack_id') order by d.doc_no), '[]') from ex_bd_pack_items i join ex_eng_docs d on d.id = i.doc_id where i.pack_id = k.id)) order by k.no desc), '[]') from ex_bd_packs k where k.project_id = p_project),
    'points', (select coalesce(jsonb_agg(to_jsonb(k) - 'project_id' order by k.no desc), '[]') from ex_bd_points k where k.project_id = p_project),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', coalesce(m.title, g.title, r.title), 'meeting_id', r.meeting_id, 'starts_at', g.starts_at, 'location', g.location, 'meeting_status', g.status, 'minutes_id', m.id, 'code', m.code, 'held_on', m.held_on, 'status', m.status, 'can_see', coalesce(ofc_mn_can_see(m.id), false),
        'resolutions', case when ofc_mn_can_see(m.id) then (select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'owner', s.owner_name, 'due', s.due_date, 'status', s.status) order by s.sort, s.seq), '[]') from ofc_minutes_resolutions s where s.minutes_id = m.id) end) order by coalesce(m.held_on::timestamptz, g.starts_at, r.at) desc), '[]')
      from ex_bd_reviews r left join ofc_meetings g on g.id = r.meeting_id left join ofc_minutes m on m.id = ex_bd_minutes_of(r.id) where r.project_id = p_project),
    'freezes', (select coalesce(jsonb_agg((to_jsonb(f) - 'project_id') || jsonb_build_object('turn', ex_bd_freeze_turn(f.id), 'my_turn', f.status = 'signing' and ex_bd_freeze_turn(f.id) = me, 'proxy', f.status = 'signing' and ex_bd_freeze_turn(f.id) is distinct from me and esg_proxy_me(), 'esg', e.code, 'version_id', e.vid, 'sha256', e.sha, 'version', e.version, 'check', e.chk,
        'people', (select coalesce(jsonb_agg(jsonb_build_object('user_id', s->>'user_id', 'title', s->>'title', 'name', coalesce(k.signer_name, nullif(p.full_name, ''), p.email, ''), 'state', coalesce(g.state, 'pending'), 'at', k.signed_at, 'auth', k.auth_method, 'note', k.note, 'level', esg_level((s->>'user_id')::uuid)) order by o), '[]')
          from jsonb_array_elements(f.signers) with ordinality z(s, o) left join profiles p on p.id = (s->>'user_id')::uuid left join esg_signers g on g.version_id = e.vid and g.user_id = p.id left join esg_signatures k on k.version_id = e.vid and coalesce(k.on_behalf_of, k.user_id) = p.id),
        'docs', (select coalesce(jsonb_agg(to_jsonb(x) - 'freeze_id' - 'file_path' - 'afd_path' || jsonb_build_object('has_file', x.file_path is not null, 'has_afd', x.afd_path is not null, 'demo', x.file_path like 'demo/%' or x.afd_path like 'demo/%', 'file', case when f.status = 'preparing' and x.file_path like 'demo/%' then x.file_path end, 'afd', case when f.status = 'preparing' and x.afd_path like 'demo/%' then x.afd_path end) order by x.pos), '[]') from ex_bd_freeze_docs x where x.freeze_id = f.id)) order by f.created_at desc), '[]')
      from ex_bd_freezes f left join lateral (select d.code, v.id vid, v.content_sha256 sha, v.version, v.check_code chk from esg_documents d join esg_versions v on v.document_id = d.id and v.version = d.current_version where d.source_table = 'ex_bd_freezes' and d.source_id = f.id) e on true where f.project_id = p_project),
    'changes', (select coalesce(jsonb_agg((to_jsonb(c) - 'project_id') || jsonb_build_object('number', r.cr_number, 'title', r.title, 'status', r.status, 'reason', r.reason_for_change, 'proposed_cost', r.proposed_change_amount, 'proposed_days', r.proposed_schedule_impact_days, 'approved_cost', r.approved_change_amount, 'approved_days', r.approved_schedule_impact_days, 'approved_at', r.approved_at) order by c.at desc), '[]') from ex_bd_changes c join chg_change_requests r on r.id = c.cr_id where c.project_id = p_project),
    'signers', case when ex_bd_may_receive(p_project) then (select coalesce(jsonb_agg(jsonb_build_object('user_id', q.id, 'name', q.name, 'key', q.key, 'title', q.title, 'level', esg_level(q.id)) order by q.sort, q.name), '[]') from (select distinct on (p.id) p.id, coalesce(nullif(p.full_name, ''), p.email) name, t.position_key key, coalesce(nullif(btrim(t.position_title), ''), u.title, '') title, coalesce(u.sort, 999) sort
      from master_project_team t join profiles p on p.id = t.user_id left join um_positions u on u.key = t.position_key where t.project_id = p_project order by p.id, u.sort nulls last) q) end);
end $f$;
/* today's lock on the documents, for the other pages of the module */
create or replace function public.ex_bd_frozen_docs(p_project uuid) returns table (doc_id uuid, code text, status text, cr text) language sql stable security definer set search_path to 'public' as $f$
  select x.doc_id, f.code, f.status, (select r.cr_number from chg_change_requests r where r.id = ex_bd_change_of(x.doc_id)) from ex_bd_freezes f join ex_bd_freeze_docs x on x.freeze_id = f.id where f.project_id = p_project and f.status in ('signing', 'frozen') and ex_can_view(p_project) and app_module_open('basicdesign') order by f.status = 'signing' $f$;
create or replace function public.ex_bd_freeze_notices() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v jsonb := '[]'; r record; u uuid := auth.uid(); dg constant text := '۰۱۲۳۴۵۶۷۸۹'; today date := ex_bd_today();
begin
  if u is null or not app_module_open('basicdesign') then return v; end if;
  for r in select k.id, k.code, k.project_id, k.sent_at, coalesce(k.due2, k.due_on) due, count(*) n, ex_bd_is_operator(k.project_id) op from ex_bd_packs k join ex_bd_pack_items i on i.pack_id = k.id and i.answer = 'none' where k.status = 'sent' group by k.id limit 50 loop
    if r.op then
      v := v || jsonb_build_object('id', 'bd-op-' || r.id || '-' || r.n || '-' || (r.due < today), 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.due < today then 'warn' else 'action' end, 'title', 'نظر بهره‌بردار — ' || r.code, 'body', translate(r.n::text, '0123456789', dg) || ' مدرک منتظر نظر شماست', 'at', r.sent_at);
    elsif r.due < ex_bd_add_workdays(r.project_id, today, 3) and ex_bd_may_receive(r.project_id) then
      v := v || jsonb_build_object('id', 'bd-od-' || r.id || '-' || r.due || '-' || (r.due < today), 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.due < today then 'warn' else 'info' end, 'title', 'نظر بهره‌بردار — ' || r.code, 'body', translate(r.n::text, '0123456789', dg) || case when r.due < today then ' مدرک بی‌پاسخ مانده و مهلت گذشته است؛ طبق قاعدهٔ بسته تعیین تکلیف کنید' else ' مدرک بی‌پاسخ است و مهلت رو به پایان است' end, 'at', r.sent_at);
    end if;
  end loop;
  for r in select f.id, f.code, f.sent_at from ex_bd_freezes f where f.status = 'signing' and ex_bd_freeze_turn(f.id) = u limit 20 loop
    v := v || jsonb_build_object('id', 'bd-fz-' || r.id, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'action', 'title', 'گواهی تثبیت طراحی — ' || r.code, 'body', 'نوبت بررسی و امضای شماست', 'at', r.sent_at);
  end loop;
  for r in select c.cr_id, q.cr_number, q.title, q.approved_at from ex_bd_changes c join chg_change_requests q on q.id = c.cr_id where c.released_at is null and q.approved_at is not null and q.status in ('approved', 'implementing', 'implemented') and ex_bd_may_receive(c.project_id) limit 20 loop
    v := v || jsonb_build_object('id', 'bd-cr-' || r.cr_id, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'action', 'title', 'بازگشایی مدارک تثبیت‌شده — ' || r.cr_number, 'body', 'درخواست تغییر تصویب شد: ' || r.title, 'at', r.approved_at);
  end loop;
  for r in select k.id, k.no, k.body, k.created_at, k.due_on from ex_bd_points k where k.owner_id = u and k.status = 'open' limit 25 loop
    v := v || jsonb_build_object('id', 'bd-pt-' || r.id, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.due_on < today then 'warn' else 'action' end, 'title', 'پاسخ به نظر شمارهٔ ' || translate(r.no::text, '0123456789', dg) || ' طراحی پایه', 'body', left(r.body, 140), 'at', r.created_at);
  end loop;
  return v;
end $f$;

-- ── the trust center and the bell learn the new paper
create or replace function public.esg_is_strict(p_type text) returns boolean language sql immutable as $f$ select p_type in ('payment_statement', 'change_request', 'minutes', 'work_quantity', 'authenticity_sheet', 'design_freeze') $f$;
do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.esg_facts(uuid)'::regprocedure);
  if position('ex_bd_freezes' in d) = 0 then
    a := 'when ''esg_sheets'' then'; if position(a in d) = 0 then raise exception 'esg_facts is not the expected version'; end if;
    execute replace(d, a, 'when ''ex_bd_freezes'' then jsonb_build_array(jsonb_build_object(''k'', ''no'', ''v'', v.content->>''code''), jsonb_build_object(''k'', ''rev'', ''v'', v.content->>''rev''), jsonb_build_object(''k'', ''docs'', ''v'', jsonb_array_length(v.content->''docs'')::text), jsonb_build_object(''k'', ''date'', ''v'', (v.closed_at at time zone ''Asia/Tehran'')::date::text))' || chr(10) || '      ' || a);
  end if;
  d := pg_get_functiondef('public.esg_can_see(uuid)'::regprocedure);
  if position('ex_bd_freezes' in d) = 0 then
    a := 'if d.source_table = ''ex_bd_statements'' then return coalesce((select ex_can_view(s.project_id) from'; if position(a in d) = 0 then raise exception 'esg_can_see is not the expected version'; end if;
    execute replace(d, a, 'if d.source_table = ''ex_bd_freezes'' then return coalesce((select ex_can_view(s.project_id) from ex_bd_freezes s where s.id = d.source_id), false); end if;' || chr(10) || '  if d.source_table = ''ex_bd_statements'' then return coalesce((select ex_can_view(s.project_id) and not ex_bd_operator_only(s.project_id) from');
  end if;
  d := pg_get_functiondef('public.my_engineering_notifications()'::regprocedure);
  if position('ex_bd_freeze_notices' in d) = 0 then
    a := '|| ex_bd_validity_notices();'; if position(a in d) = 0 then raise exception 'my_engineering_notifications is not the expected version'; end if;
    execute replace(d, a, '|| ex_bd_validity_notices() || ex_bd_freeze_notices();');
  end if;
end $$;
do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ex_bd_is_operator', 'ex_bd_operator_only', 'ex_bd_is_head', 'ex_bd_add_workdays', 'ex_bd_op_rule', 'ex_bd_need_head', 'ex_bd_frozen_in', 'ex_bd_change_of', 'ex_bd_minutes_of', 'ex_bd_review_final', 'ex_bd_reopen', 'ex_bd_pack_send', 'ex_bd_pack_act', 'ex_bd_pack_answer', 'ex_bd_review_plan', 'ex_bd_review_link', 'ex_bd_review_choices', 'ex_bd_point_save', 'ex_bd_point_act',
      'ex_bd_freeze_gates', 'ex_bd_freeze_check', 'ex_bd_gates_pass', 'ex_bd_freeze_open', 'ex_bd_hash_todo', 'ex_bd_hash_put', 'ex_bd_hash_checked', 'ex_bd_freeze_content', 'ex_bd_freeze_version', 'ex_bd_freeze_turn', 'ex_bd_freeze_send', 'ex_bd_freeze_sign', 'ex_bd_freeze_act', 'ex_bd_freeze_hold', 'ex_bd_impact', 'ex_bd_change_impact', 'ex_bd_change_open', 'ex_bd_change_release', 'ex_bd_change_unlink', 'ex_bd_freeze_data', 'ex_bd_frozen_docs', 'ex_bd_freeze_notices') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    -- the first two are named in policies; the rest are the pages' own calls
    if f.n in ('ex_bd_is_operator', 'ex_bd_operator_only', 'ex_bd_pack_send', 'ex_bd_pack_act', 'ex_bd_pack_answer', 'ex_bd_review_plan', 'ex_bd_review_link', 'ex_bd_review_choices', 'ex_bd_point_save', 'ex_bd_point_act', 'ex_bd_freeze_check', 'ex_bd_freeze_open', 'ex_bd_hash_put', 'ex_bd_freeze_send', 'ex_bd_freeze_sign', 'ex_bd_freeze_act', 'ex_bd_change_impact', 'ex_bd_change_open', 'ex_bd_change_release', 'ex_bd_change_unlink', 'ex_bd_freeze_data', 'ex_bd_frozen_docs', 'ex_bd_freeze_notices') then execute format('grant execute on function %s to authenticated', f.p); end if;
    if f.n in ('ex_bd_hash_todo', 'ex_bd_hash_put', 'ex_bd_hash_checked') then execute format('grant execute on function %s to service_role', f.p); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
