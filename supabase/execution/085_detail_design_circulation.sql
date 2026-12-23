-- execution/085: «مدیریت مهندسی و طراحی تفصیلی» gets the whole circulation of basic design (073–084), between its own parties:
-- the EPC contractor makes the documents, the supervision consultant (head office and site) receives, comments and approves.
-- The employer may give an opinion on any document; it never holds the circulation.
--   ex_bd_mirror()   makes the twin: every table ex_bd_* as ex_dd_*, with its keys, policies, triggers and functions, made from
--                    the basic-design ones with the other register (stream 'detail'), module, roles and words. The two never read
--                    each other's rows. A later migration that changes an ex_bd_* function ends with «select ex_bd_mirror();».
--   not mirrored     the consultant's contract and statements: the E, P and C statements of EPC are made together in the
--                    statements module
--   ex_dd_opinions   the employer's opinions: the consultant answers one, or takes it into his own comments
-- The register, cycles and AFD table stay shared (ex_eng_docs.stream tells them apart). Needs 073–084, esign/001–008.
-- Idempotent. Rollback: rollback/execution_085_rollback.sql

-- ── what the two registers share learns to tell them apart
do $$ declare d text; a text; f text; begin
  foreach f in array array['ex_bd_cycle_ready()', 'ex_bd_cycle_basis()'] loop
    d := pg_get_functiondef(('public.' || f)::regprocedure);
    if position('stream = ''basic''' in d) = 0 then
      a := 'if new.transmittal_id is null or auth.uid() is null then return new; end if;'; if position(a in d) = 0 then raise exception '% is not the expected version', f; end if;
      execute replace(d, a, a || chr(10) || '  if not exists (select 1 from ex_eng_docs where id = new.doc_id and stream = ''basic'') then return new; end if;');
    end if;
  end loop;
  d := pg_get_functiondef('public.ex_eng_cycle_sync()'::regprocedure);
  if position('last.transmittal_id is not null' in d) = 0 then
    a := 'where id = v_doc and stream = ''basic'' and'; if position(a in d) = 0 then raise exception 'ex_eng_cycle_sync is not the expected version'; end if;
    execute replace(d, a, 'where id = v_doc and (stream = ''basic'' or last.transmittal_id is not null) and');
  end if;
  -- a review recorded for a submission from before the transmittals
  d := pg_get_functiondef('public.ex_doc_review(uuid,text,date)'::regprocedure);
  if position('transmittal_id is null' in d) = 0 then
    a := 'where doc_id = p_doc and result = ''pending'' order by'; if position(a in d) = 0 then raise exception 'ex_doc_review is not the expected version'; end if;
    execute replace(d, a, 'where doc_id = p_doc and result = ''pending'' and transmittal_id is null order by');
  end if;
  d := pg_get_functiondef('public.ex_doc_submit(uuid,text,text,date)'::regprocedure);
  if position('ترانسمیتال' in d) = 0 then
    a := 'if p_purpose not in'; if position(a in d) = 0 then raise exception 'ex_doc_submit is not the expected version'; end if;
    execute replace(d, a, 'if auth.uid() is not null then raise exception ''ارسال مدرک با ترانسمیتال انجام می‌شود.''; end if;' || chr(10) || '  ' || a);
  end if;
end $$;
-- a cycle belongs to a transmittal of either register
alter table ex_eng_doc_cycles drop constraint if exists ex_eng_doc_cycles_transmittal_id_fkey;
create index if not exists ex_eng_doc_cycles_transmittal on ex_eng_doc_cycles (transmittal_id) where transmittal_id is not null;

-- ── the words of the other parties
create or replace function public.ex_bd_say(t text) returns text language plpgsql immutable set search_path to 'public' as $f$
begin
  t := replace(replace(t, 'مشاور طراح', '§C'), 'مشاور', '§C');
  t := regexp_replace(t, 'رئیس مهندسی( و طراحی( پروژه| طرح)?)?', 'مدیر §S', 'g');
  t := replace(replace(replace(t, 'کارفرماست', '§S است'), 'کارفرمای ', '§S '), 'کارفرما', '§S');
  t := replace(replace(t, 'طراحی پایه', 'طراحی تفصیلی'), 'AFD', 'AFC');
  return replace(replace(t, '§C', 'پیمانکار'), '§S', 'مشاور نظارت');
end $f$;
create or replace function public.ex_bd_twin(t text) returns text language plpgsql immutable set search_path to 'public' as $f$
begin
  t := replace(replace(replace(replace(t, 'ex_bd_', 'ex_dd_'), '''basic''', '''detail'''), '''basicdesign''', '''engineering'''), '-BD-', '-DD-');
  t := replace(replace(t, '''design_consultant_pm''', '''contractor_pm'''), '''engineering_head''', '''consultant_pm''');
  t := replace(replace(t, 'array[''designer'', ''contractor'']', 'array[''contractor'']'), 'array[''designer'']', 'array[''contractor'']');
  t := regexp_replace(replace(replace(t, '''bd-', '''dd-'), '''dd-files''', '''bd-files'''), '''bd([A-Z])', '''dd\1', 'g');
  t := replace(t, '''kind'', ''design_freeze''', '''kind'', ''design_freeze'', ''stage'', ''detail''');
  return ex_bd_say(t);
end $f$;

create or replace function public.ex_bd_mirror() returns void language plpgsql security definer set search_path to 'public' as $f$
declare x record; d text; n text; g text;
  money constant text := '^ex_bd_(contract|statement|sign_steps|sign_flow|signers|fin_|compute|preview|rules|open_version|my_sign_turn|may_sign_turn|pending_signer)';
  -- written by hand below, or of no use here
  own constant text[] := array['ex_bd_can_write', 'ex_bd_can_approve', 'ex_bd_can_waive', 'ex_bd_may_receive', 'ex_bd_side_people', 'ex_bd_people', 'ex_bd_need_head', 'ex_bd_is_head', 'ex_bd_credit', 'ex_bd_cycle_guard', 'ex_bd_say', 'ex_bd_twin', 'ex_bd_mirror'];
begin
  perform set_config('check_function_bodies', 'off', true);
  -- tables, with the columns added since
  for x in select c.oid, c.relname t from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'ex\_bd\_%' and c.relname !~ money order by c.relname loop
    n := replace(x.t, 'ex_bd_', 'ex_dd_');
    if to_regclass('public.' || n) is null then execute format('create table %I (like %I including all)', n, x.t); end if;
    for g in select format('alter table %I add column if not exists %I %s%s%s', n, a.attname, format_type(a.atttypid, a.atttypmod), coalesce(' default ' || ex_bd_twin(pg_get_expr(e.adbin, e.adrelid)), ''), case when a.attnotnull then ' not null' else '' end)
      from pg_attribute a left join pg_attrdef e on e.adrelid = a.attrelid and e.adnum = a.attnum where a.attrelid = x.oid and a.attnum > 0 and not a.attisdropped and not exists (select 1 from pg_attribute b where b.attrelid = to_regclass('public.' || n) and b.attname = a.attname and not b.attisdropped) loop execute g; end loop;
    execute format('alter table %I enable row level security', n);
    execute format('revoke all on %I from anon, authenticated', n);
    for g in select distinct privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = x.t and grantee = 'authenticated' loop execute format('grant %s on %I to authenticated', g, n); end loop;
  end loop;
  for x in select c.conrelid::regclass::text t, c.conname, pg_get_constraintdef(c.oid) def from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace and c.conrelid::regclass::text like 'ex\_bd\_%' and c.conrelid::regclass::text !~ money loop
    n := replace(x.t, 'ex_bd_', 'ex_dd_'); g := replace(x.conname, 'ex_bd_', 'ex_dd_');
    if not exists (select 1 from pg_constraint where conrelid = to_regclass('public.' || n) and conname = g) then execute format('alter table %I add constraint %I %s', n, g, replace(x.def, 'ex_bd_', 'ex_dd_')); end if;
  end loop;
  -- functions, with the same callers
  for x in select p.oid, p.proname, p.oid::regprocedure::text sig, has_function_privilege('authenticated', p.oid, 'execute') au, has_function_privilege('service_role', p.oid, 'execute') sv from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'ex\_bd\_%' and p.proname !~ money and not p.proname = any (own) loop
    d := ex_bd_twin(pg_get_functiondef(x.oid));
    -- the register of a running project is brought in with its statuses, so they may be written there
    if x.proname = 'ex_bd_lock_guard' then d := replace(d, 'if new.status in (''issued''', 'if false and new.status in (''issued'''); end if;
    if x.proname = 'ex_bd_impact' then d := replace(d, '(select credits from ex_dd_contracts where project_id = p_project)', '(select values_json->''engCredits'' from ex_settings where project_id = p_project)'); end if;
    if x.proname in ('ex_bd_freeze_data', 'ex_bd_freeze_notices', 'ex_bd_review_choices') then d := replace(d, 'ex_dd_may_receive(', 'ex_dd_may_lead('); end if;
    if x.proname = 'ex_bd_change_open' then d := replace(d, 'then ''employer'' else ''consultant'' end', 'then ''consultant'' else ''contractor'' end'); end if;
    if x.proname = 'ex_bd_change_release' then d := replace(d, 'requester_organization = ''consultant''', 'requester_organization = ''contractor'''); end if;
    if d ~ 'ex_dd_(contracts|statements)\M' then raise exception '% still reads the contract', x.proname; end if;
    execute d;
    n := ex_bd_twin(x.sig);
    execute format('revoke all on function public.%s from public, anon, authenticated', n);
    if x.au then execute format('grant execute on function public.%s to authenticated', n); end if;
    if x.sv then execute format('grant execute on function public.%s to service_role', n); end if;
  end loop;
  -- policies and triggers
  for x in select tablename t, policyname p, permissive, cmd, roles, qual, with_check from pg_policies where schemaname = 'public' and tablename like 'ex\_bd\_%' and tablename !~ money loop
    n := replace(x.t, 'ex_bd_', 'ex_dd_');
    execute format('drop policy if exists %I on %I', replace(x.p, 'ex_bd_', 'ex_dd_'), n);
    execute format('create policy %I on %I as %s for %s to %s%s%s', replace(x.p, 'ex_bd_', 'ex_dd_'), n, x.permissive, x.cmd, array_to_string(x.roles, ', '), coalesce(' using (' || ex_bd_twin(x.qual) || ')', ''), coalesce(' with check (' || ex_bd_twin(x.with_check) || ')', ''));
  end loop;
  for x in select t.tgname, t.tgrelid::regclass::text rel, pg_get_triggerdef(t.oid) def from pg_trigger t join pg_proc p on p.oid = t.tgfoid where not t.tgisinternal and p.pronamespace = 'public'::regnamespace and p.proname like 'ex\_bd\_%' and p.proname !~ money and p.proname <> 'ex_bd_cycle_guard' loop
    execute format('drop trigger if exists %I on %I', replace(x.tgname, 'ex_bd_', 'ex_dd_'), replace(x.rel, 'ex_bd_', 'ex_dd_'));
    execute replace(x.def, 'ex_bd_', 'ex_dd_');
  end loop;
end $f$;
revoke all on function public.ex_bd_mirror(), public.ex_bd_twin(text), public.ex_bd_say(text) from public, anon, authenticated;

-- ── who is who in detailed design
create or replace function public.ex_dd_can_write(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_can_configure(p) or ex_has_role(p, array['contractor']), false) $f$;
/* receives, opens the review and gives the status: the consultant's project manager or the head of supervision; until one is
   named, anyone of the supervision (head office and site). Their other engineers and inspectors hold the same project roles, so
   they work as the experts of their disciplines, never as the deciding person */
create or replace function public.ex_dd_can_approve(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_can_configure(p) or exists (select 1 from master_project_team t where t.project_id = p and t.user_id = auth.uid() and t.position_key in ('consultant_pm', 'senior_supervisor') and ex_has_role(p, array['consultant', 'supervision']))
    or (ex_has_role(p, array['consultant', 'supervision']) and not exists (select 1 from master_project_team t where t.project_id = p and t.user_id is not null and t.position_key in ('consultant_pm', 'senior_supervisor'))), false) $f$;
create or replace function public.ex_dd_may_receive(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$ select ex_dd_can_approve(p) $f$;
create or replace function public.ex_dd_can_waive(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$ select ex_dd_may_receive(p) $f$;
/* the freeze of detailed design: the consultant's side, or the employer's head of engineering */
create or replace function public.ex_dd_may_lead(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_dd_may_receive(p) or exists (select 1 from master_project_team t where t.project_id = p and t.user_id = auth.uid() and t.position_key = 'engineering_head'), false) $f$;
create or replace function public.ex_dd_need_head(p_project uuid) returns void language plpgsql stable security definer set search_path to 'public' as $f$
begin if not ex_dd_may_lead(p_project) then raise exception 'این کار با مدیر مشاور نظارت یا رئیس مهندسی کارفرماست.' using errcode = '42501'; end if; end $f$;
create or replace function public.ex_dd_is_head() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from master_project_team t where t.user_id = auth.uid() and t.position_key in ('consultant_pm', 'senior_supervisor')) $f$;
create or replace function public.ex_dd_side_people(p_project uuid, p_side text) returns table (id uuid, name text) language sql stable security definer set search_path to 'public' as $f$
  select p.id, coalesce(nullif(p.full_name, ''), 'کاربر') from ex_project_roles r join profiles p on p.id = r.user_id where r.project_id = p_project and r.active group by 1, 2
  having case p_side when 'designer' then bool_or(r.role = 'contractor') else bool_or(r.role in ('consultant', 'supervision', 'manager')) and not bool_or(r.role = 'contractor') end order by 2 $f$;
create or replace function public.ex_dd_people(p_project uuid) returns table (id uuid, name text, roles text[]) language sql stable security definer set search_path to 'public' as $f$
  select p.id, coalesce(nullif(p.full_name, ''), 'کاربر'), array_agg(distinct r.role::text) from ex_project_roles r join profiles p on p.id = r.user_id
  where r.project_id = p_project and r.active and ex_dd_can_approve(p_project) group by 1, 2 having bool_or(r.role in ('consultant', 'supervision', 'manager')) and not bool_or(r.role = 'contractor') order by 2 $f$;
/* in EPC the final approval has its full weight; the stamped copy is asked for, not paid for */
create or replace function public.ex_dd_credit(d ex_eng_docs, p_day date, c jsonb, out step text, out pct numeric) language plpgsql stable security definer set search_path to 'public' as $f$
begin select k.step, k.pct into step, pct from ex_bd_credit(d, p_day, c) k; if step = 'no_afd' then step := 'approved'; pct := (c->>'approved')::numeric; end if; end $f$;
select ex_bd_mirror();
insert into ex_dd_bank select * from ex_bd_bank b where b.project_id is null and not exists (select 1 from ex_dd_bank);
insert into ex_dd_checklists select * from ex_bd_checklists b where b.project_id is null and not exists (select 1 from ex_dd_checklists);

-- ── the employer's opinion: beside the circulation, never in its way
create table if not exists ex_dd_opinions (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade, doc_id uuid not null references ex_eng_docs(id) on delete cascade, cycle_id uuid not null references ex_eng_doc_cycles(id) on delete cascade, rev text not null default '',
  body text not null, page int, file_path text, file_name text, by uuid default auth.uid(), by_name text not null default '', at timestamptz not null default now(),
  state text not null default 'new' check (state in ('new', 'taken', 'answered')), reply text not null default '', reply_name text not null default '', reply_at timestamptz, comment_id uuid references ex_dd_comments(id) on delete set null
);
create index if not exists ex_dd_opinions_project on ex_dd_opinions (project_id, state);
create index if not exists ex_dd_opinions_doc on ex_dd_opinions (doc_id);
alter table ex_dd_opinions enable row level security; revoke all on ex_dd_opinions from anon, authenticated;
create or replace function public.ex_dd_may_opine(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_can_configure(p) or ex_has_role(p, array['employer', 'approver']) or exists (select 1 from master_project_team t where t.project_id = p and t.user_id = auth.uid() and t.position_key = 'engineering_head'), false) $f$;
create or replace function public.ex_dd_opinion_add(p_cycle uuid, p_body text, p_page int default null, p_file_path text default null, p_file_name text default null) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles; v uuid;
begin
  select y.* into c from ex_eng_doc_cycles y join ex_eng_docs d on d.id = y.doc_id and d.stream = 'detail' where y.id = p_cycle and y.result <> 'withdrawn';
  if c.id is null then raise exception 'not_found'; end if;
  perform ex_dd_begin(c.project_id);
  if not ex_dd_may_opine(c.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_body, ''))) < 3 then raise exception 'متن نظر را بنویسید.'; end if;
  if p_file_path is not null and not ex_dd_file_ok(c.project_id, p_file_path) then raise exception 'فایل پیوست بارگذاری نشده است.'; end if;
  insert into ex_dd_opinions (project_id, doc_id, cycle_id, rev, body, page, file_path, file_name, by_name) values (c.project_id, c.doc_id, c.id, c.rev, left(btrim(p_body), 6000), p_page, p_file_path, p_file_name, ex_dd_me()) returning id into v;
  return v;
end $f$;
/* take: it becomes a comment of the consultant, who answers for it from then on; answer: a reply is enough; delete: the author, while nobody has touched it */
create or replace function public.ex_dd_opinion_act(p_id uuid, p_act text, p_text text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare o ex_dd_opinions; k uuid; cyc uuid;
begin
  select * into o from ex_dd_opinions where id = p_id; if o.id is null then raise exception 'not_found'; end if;
  perform ex_dd_begin(o.project_id); select * into o from ex_dd_opinions where id = p_id;
  if o.state <> 'new' then raise exception 'این نظر پیش‌تر رسیدگی شده است؛ صفحه را تازه کنید.'; end if;
  if p_act = 'delete' then
    if o.by is distinct from auth.uid() then raise exception 'not_allowed' using errcode = '42501'; end if;
    delete from ex_dd_opinions where id = p_id; return;
  end if;
  if p_act = 'take' then
    select id into cyc from ex_eng_doc_cycles where doc_id = o.doc_id and result = 'pending' and transmittal_id is not null order by seq desc limit 1;
    if cyc is null then raise exception 'مدرک اکنون در بررسی نیست؛ به نظر پاسخ دهید یا آن را در ارسال بعدی اعمال کنید.'; end if;
    k := ex_dd_comment_save(cyc, null, jsonb_strip_nulls(jsonb_build_object('body', o.body || case when btrim(coalesce(p_text, '')) <> '' then E'\n' || btrim(p_text) else '' end, 'page', o.page, 'file_path', o.file_path, 'file_name', o.file_name)));
    update ex_dd_opinions set state = 'taken', comment_id = k, reply = btrim(coalesce(p_text, '')), reply_name = ex_dd_me(), reply_at = now() where id = p_id;
  elsif p_act = 'answer' then
    if not ex_dd_can_approve(o.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if length(btrim(coalesce(p_text, ''))) < 3 then raise exception 'پاسخ را بنویسید.'; end if;
    update ex_dd_opinions set state = 'answered', reply = btrim(p_text), reply_name = ex_dd_me(), reply_at = now() where id = p_id;
  else raise exception 'bad_act'; end if;
end $f$;
/* between the employer and the consultant: the contractor sees only what became a comment */
create or replace function public.ex_dd_opinion_list(p_project uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('may_add', ex_dd_may_opine(p_project), 'may_answer', ex_dd_can_approve(p_project), 'list', case when app_module_open('engineering') and (ex_dd_may_opine(p_project) or ex_dd_can_approve(p_project)) then
    (select coalesce(jsonb_agg((to_jsonb(o) - 'project_id' - 'by') || jsonb_build_object('mine', o.by = auth.uid()) order by o.at desc), '[]') from ex_dd_opinions o where o.project_id = p_project) else '[]'::jsonb end) $f$;

-- ── files: the contractor and the consultant write, everybody of the project reads (as before)
drop policy if exists dd_files_write on storage.objects;
create policy dd_files_write on storage.objects for insert to authenticated with check (bucket_id in ('bd-files', 'eng-afd') and (ex_dd_can_write(ex_afd_path_project(name)) or ex_dd_can_approve(ex_afd_path_project(name)) or ex_dd_may_lead(ex_afd_path_project(name)) or (bucket_id = 'bd-files' and (ex_has_role(ex_afd_path_project(name), array['consultant', 'supervision']) or ex_dd_is_operator(ex_afd_path_project(name)) or ex_dd_may_opine(ex_afd_path_project(name))))));
drop policy if exists ex_eng_afd_insert_detail on ex_eng_afd;
create policy ex_eng_afd_insert_detail on ex_eng_afd for insert to authenticated with check (exists (select 1 from ex_eng_docs d where d.id = ex_eng_afd.doc_id and d.stream = 'detail' and (ex_dd_can_write(d.project_id) or ex_dd_can_approve(d.project_id))));

-- ── the bell
create or replace function public.ex_dd_notices() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v jsonb := '[]'; r record; dg constant text := '۰۱۲۳۴۵۶۷۸۹';
begin
  if auth.uid() is null or not app_module_open('engineering') then return v; end if;
  for r in select l.id, l.rev, l.status, l.reason, coalesce(l.decided_at, l.submitted_at, l.created_at) at, coalesce(p.short_name, p.official_name, '') pname from ex_dd_lists l left join master_projects p on p.id = l.project_id
    where (l.status = 'submitted' and ex_dd_can_approve(l.project_id)) or (l.status = 'returned' and ex_dd_can_write(l.project_id)) limit 25 loop
    v := v || jsonb_build_object('id', 'dd-ls-' || r.id || '-' || r.status, 'source', 'engineering', 'module', 'engineering', 'severity', case when r.status = 'returned' then 'warn' else 'action' end, 'title', 'فهرست مدارک طراحی تفصیلی Rev ' || r.rev || ' — ' || r.pname, 'body', case when r.status = 'returned' then 'برگشت از مشاور نظارت: ' || r.reason else 'منتظر تأیید شماست' end, 'at', r.at);
  end loop;
  for r in select t.id, t.code, t.status, t.reason, t.issued_on, t.issued_at, coalesce(p.short_name, p.official_name, '') pname, (select count(*) from ex_eng_doc_cycles c where c.transmittal_id = t.id and c.result = 'pending') open from ex_dd_transmittals t left join master_projects p on p.id = t.project_id
    where (t.status in ('issued', 'received') and ex_dd_can_approve(t.project_id) and exists (select 1 from ex_eng_doc_cycles c where c.transmittal_id = t.id and c.result = 'pending')) or (t.status = 'refused' and t.issued_at > now() - interval '14 days' and ex_dd_can_write(t.project_id)) order by t.issued_on limit 25 loop
    v := v || jsonb_build_object('id', 'dd-tr-' || r.id || '-' || r.status, 'source', 'engineering', 'module', 'engineering', 'severity', case when r.status = 'refused' or r.issued_on < current_date - 7 then 'warn' else 'action' end, 'title', 'ترانسمیتال ' || r.code || ' — ' || r.pname,
      'body', case r.status when 'refused' then 'مشاور نظارت نپذیرفت: ' || r.reason when 'issued' then 'منتظر تأیید دریافت شماست' else translate(r.open::text, '0123456789', dg) || ' مدرک منتظر تعیین وضعیت شماست' end, 'at', r.issued_at);
  end loop;
  for r in select o.project_id, coalesce(p.short_name, p.official_name, '') pname, count(*) n, max(o.at) at from ex_dd_opinions o left join master_projects p on p.id = o.project_id where o.state = 'new' and ex_dd_may_receive(o.project_id) group by 1, 2 limit 25 loop
    v := v || jsonb_build_object('id', 'dd-op-' || r.project_id || '-' || extract(epoch from r.at)::bigint, 'source', 'engineering', 'module', 'engineering', 'severity', 'info', 'title', 'نظر کارفرما دربارهٔ مدارک — ' || r.pname, 'body', translate(r.n::text, '0123456789', dg) || ' نظر رسیدگی‌نشده؛ گردش مدرک منتظر آن نیست', 'at', r.at);
  end loop;
  return v || ex_dd_review_notices() || ex_dd_validity_notices() || ex_dd_freeze_notices();
end $f$;

do $$ declare d text; a text; f text; begin
  d := pg_get_functiondef('public.my_engineering_notifications()'::regprocedure);
  if position('ex_dd_notices' in d) = 0 then
    a := 'if not app_module_open(''basicdesign'') then return v; end if;'; if position(a in d) = 0 then raise exception 'my_engineering_notifications is not the expected version'; end if;
    d := replace(d, a, 'v := v || ex_dd_notices();' || chr(10) || '  ' || a);
    a := 'c.doc_id = d.id and c.result = ''pending'''; if position(a in d) = 0 then raise exception 'my_engineering_notifications is not the expected version (2)'; end if;
    execute replace(d, a, a || ' and c.transmittal_id is null');
  end if;
  foreach f in array array['ofc_can_own_meetings()', 'ofc_mn_can_create()'] loop
    d := pg_get_functiondef(('public.' || f)::regprocedure);
    if position('ex_dd_is_head' in d) = 0 then
      if position('ex_bd_is_head()' in d) = 0 then raise exception '% is not the expected version', f; end if;
      execute replace(d, 'ex_bd_is_head()', 'ex_bd_is_head() or ex_dd_is_head()');
    end if;
  end loop;
  -- the trust center: the certificate of detailed design
  d := pg_get_functiondef('public.esg_facts(uuid)'::regprocedure);
  if position('ex_dd_freezes' in d) = 0 then
    a := substring(d from 'when ''ex_bd_freezes'' then [^\n]*'); if a is null then raise exception 'esg_facts is not the expected version'; end if;
    execute replace(d, a, a || chr(10) || '      ' || replace(a, 'ex_bd_', 'ex_dd_'));
  end if;
  d := pg_get_functiondef('public.esg_can_see(uuid)'::regprocedure);
  if position('ex_dd_freezes' in d) = 0 then
    a := substring(d from 'if d\.source_table = ''ex_bd_freezes'' then [^\n]*'); if a is null then raise exception 'esg_can_see is not the expected version'; end if;
    execute replace(d, a, a || chr(10) || '  ' || replace(a, 'ex_bd_', 'ex_dd_'));
  end if;
end $$;
update rasta_modules set label_fa = 'مدیریت مهندسی و طراحی تفصیلی' where key = 'engineering';
insert into um_position_access (position_key, module_key, level) values ('operator_rep', 'engineering', 'submit') on conflict (position_key, module_key) do update set level = excluded.level where um_position_access.level = 'none' and um_position_access.updated_by is null;
update um_position_access set level = 'review' where position_key = 'engineering_head' and module_key = 'engineering' and level = 'view' and updated_by is null;
do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ex_dd_can_write', 'ex_dd_can_approve', 'ex_dd_can_waive', 'ex_dd_may_receive', 'ex_dd_may_lead', 'ex_dd_need_head', 'ex_dd_is_head', 'ex_dd_side_people', 'ex_dd_people', 'ex_dd_credit', 'ex_dd_may_opine', 'ex_dd_opinion_add', 'ex_dd_opinion_act', 'ex_dd_opinion_list', 'ex_dd_notices') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n not in ('ex_dd_need_head', 'ex_dd_side_people', 'ex_dd_credit') then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
