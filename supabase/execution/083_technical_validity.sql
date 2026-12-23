-- execution/083: technical validity of basic-design documents, beside their approval.
--   An Approved document keeps its approval, date and signature for good. Whether it still agrees with what it was made from
--   is a second question: when a source it stands on is approved in a newer revision, a case is opened on it, a person says
--   with a reason whether the change touches it, and the employer confirms. Nothing becomes invalid, or stays valid, by itself.
--   ex_bd_links     what a document took from another document or an outside source: which revision, and on what subject (one way each)
--   ex_bd_basis     the document's sources have been declared («none» counts); without it the document is «not assessed»
--   ex_bd_sources   sources outside the register: employer's letter, vendor data, a standard
--   ex_bd_revals    the cases: open → assessed → closed (no effect) | carry (corrected with the next revision) | revise (reopened)
--   ex_bd_stops     use stopped, by the engineering head only
-- An alarm goes one step at a time: a document further down is touched only when the one between is itself revised and approved.
-- Needs 082. Idempotent. Rollback: rollback/execution_083_rollback.sql
create table if not exists ex_bd_sources (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade, title text not null check (btrim(title) <> ''),
  kind text not null default 'letter' check (kind in ('letter', 'vendor', 'standard', 'other')), rev text not null default '', ver int not null default 1, changed text not null default '', at timestamptz not null default now(), by_name text not null default ''
);
create table if not exists ex_bd_links (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade, doc_id uuid not null references ex_eng_docs(id) on delete cascade,
  source_doc uuid references ex_eng_docs(id) on delete cascade, source_id uuid references ex_bd_sources(id) on delete cascade, seq int not null, rev text not null default '', topic text not null default '',
  by uuid default auth.uid(), at timestamptz not null default now(), check ((source_doc is null) <> (source_id is null)), check (source_doc is distinct from doc_id)
);
create unique index if not exists ex_bd_links_doc on ex_bd_links (doc_id, source_doc) where source_doc is not null;
create unique index if not exists ex_bd_links_ext on ex_bd_links (doc_id, source_id) where source_id is not null;
create index if not exists ex_bd_links_source on ex_bd_links (source_doc);
create index if not exists ex_bd_links_project on ex_bd_links (project_id);
create table if not exists ex_bd_basis (doc_id uuid primary key references ex_eng_docs(id) on delete cascade, project_id uuid not null references master_projects(id) on delete cascade, by uuid default auth.uid(), by_name text not null default '', at timestamptz not null default now(), log jsonb not null default '[]');
create table if not exists ex_bd_revals (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade, doc_id uuid not null references ex_eng_docs(id) on delete cascade,
  source_doc uuid references ex_eng_docs(id) on delete cascade, source_id uuid references ex_bd_sources(id) on delete cascade, from_rev text not null default '', to_rev text not null default '', to_seq int not null, to_cycle uuid, changed text not null default '',
  status text not null default 'open' check (status in ('open', 'assessed', 'closed', 'carry', 'revise', 'void')), outcome text check (outcome in ('none', 'next_rev', 'revise')), reason text not null default '', cause text check (cause in ('employer', 'consultant', 'new_data')),
  assessed_by uuid, assessed_name text not null default '', assessed_at timestamptz, confirmed_by uuid, confirmed_name text not null default '', confirmed_at timestamptz, note text not null default '',
  due_on date, opened_at timestamptz not null default now(), closed_at timestamptz, log jsonb not null default '[]'
);
create unique index if not exists ex_bd_revals_live on ex_bd_revals (doc_id, coalesce(source_doc, source_id)) where status in ('open', 'assessed');
create index if not exists ex_bd_revals_project on ex_bd_revals (project_id, status);
create table if not exists ex_bd_stops (doc_id uuid primary key references ex_eng_docs(id) on delete cascade, project_id uuid not null references master_projects(id) on delete cascade, reason text not null, by uuid default auth.uid(), by_name text not null default '', at timestamptz not null default now());
alter table ex_eng_doc_cycles add column if not exists basis jsonb, add column if not exists change_note text not null default '';
do $$ declare t text; begin
  foreach t in array array['ex_bd_sources', 'ex_bd_links', 'ex_bd_basis', 'ex_bd_revals', 'ex_bd_stops'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t); -- through the functions below only
  end loop;
end $$;

-- ── facts
create or replace function public.ex_bd_last_result(p_doc uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select result from ex_eng_doc_cycles where doc_id = p_doc and result <> 'withdrawn' order by seq desc limit 1
$f$;
create or replace function public.ex_bd_was_approved(p_doc uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from ex_eng_doc_cycles where doc_id = p_doc and result = 'approved')
$f$;
/* an approved document whose revision has been decided may be sent again */
create or replace function public.ex_bd_reopened(p_doc uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from ex_bd_revals where doc_id = p_doc and status = 'revise')
$f$;
/* the links of a document with the approved state of each source today */
create or replace function public.ex_bd_link_state(p_doc uuid) returns table (link uuid, source_doc uuid, source_id uuid, name text, rev text, seq int, topic text, now_rev text, now_seq int, now_cycle uuid, changed text) language sql stable security definer set search_path to 'public' as $f$
  select l.id, l.source_doc, l.source_id, coalesce(d.doc_no, s.title), l.rev, l.seq, l.topic, coalesce(c.rev, s.rev), coalesce(c.seq, s.ver), c.id, coalesce(c.change_note, s.changed, '')
    from ex_bd_links l left join ex_eng_docs d on d.id = l.source_doc left join ex_bd_sources s on s.id = l.source_id
    left join lateral (select x.* from ex_eng_doc_cycles x where x.doc_id = l.source_doc and x.result = 'approved' order by x.seq desc limit 1) c on true where l.doc_id = p_doc
$f$;

-- ── a case for every source that has moved on under an approved document
create or replace function public.ex_bd_check_doc(p_doc uuid) returns int language plpgsql security definer set search_path to 'public' as $f$
declare x record; r ex_bd_revals; p uuid := (select project_id from ex_eng_docs where id = p_doc and status <> 'superseded'); n int := 0; due date;
begin
  if p is null or ex_bd_last_result(p_doc) is distinct from 'approved' then return 0; end if; -- in circulation: the next transmittal asks for the sources again
  due := ex_bd_add_days(p, (now() at time zone 'Asia/Tehran')::date, coalesce((select (values_json->>'bdExpertDays')::int from ex_settings where project_id = p), 10));
  for x in select * from ex_bd_link_state(p_doc) s where s.now_seq > s.seq loop
    select * into r from ex_bd_revals where doc_id = p_doc and coalesce(source_doc, source_id) = coalesce(x.source_doc, x.source_id) and status not in ('closed', 'void') order by to_seq desc limit 1;
    if r.id is not null and r.to_seq >= x.now_seq then continue; end if;
    if r.status in ('open', 'assessed') then -- it moved again before anyone decided: one case, asked anew
      update ex_bd_revals set to_rev = x.now_rev, to_seq = x.now_seq, to_cycle = x.now_cycle, changed = concat_ws(' | ', nullif(changed, ''), nullif(x.changed, '')), status = 'open', outcome = null, reason = '', cause = null, assessed_by = null, assessed_name = '', assessed_at = null, due_on = due,
        log = log || jsonb_build_object('at', now(), 'name', '', 'act', 'again', 'note', x.now_rev) where id = r.id;
    else
      insert into ex_bd_revals (project_id, doc_id, source_doc, source_id, from_rev, to_rev, to_seq, to_cycle, changed, due_on, log) values (p, p_doc, x.source_doc, x.source_id, x.rev, x.now_rev, x.now_seq, x.now_cycle, x.changed, due, jsonb_build_array(jsonb_build_object('at', now(), 'name', '', 'act', 'open', 'note', x.now_rev)));
    end if;
    n := n + 1;
  end loop;
  return n;
end $f$;
create or replace function public.ex_bd_cycle_validity() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare x record;
begin
  if new.result = old.result or not exists (select 1 from ex_eng_docs where id = new.doc_id and stream = 'basic') then return null; end if;
  if new.result = 'approved' then
    -- the new revision was made from the sources declared with it: what it answers is finished
    update ex_bd_revals r set status = 'closed', closed_at = now(), log = log || jsonb_build_object('at', now(), 'name', ex_bd_me(), 'act', 'reapproved', 'note', new.rev)
      where r.doc_id = new.doc_id and (r.status in ('revise', 'carry') or r.status in ('open', 'assessed') and exists (select 1 from ex_bd_links l where l.doc_id = r.doc_id and coalesce(l.source_doc, l.source_id) = coalesce(r.source_doc, r.source_id) and l.seq >= r.to_seq));
    perform ex_bd_check_doc(new.doc_id);
    for x in select distinct doc_id from ex_bd_links where source_doc = new.doc_id loop perform ex_bd_check_doc(x.doc_id); end loop;
  elsif old.result = 'approved' then -- the approval was taken back: what nobody has judged yet falls away
    update ex_bd_revals set status = 'void', closed_at = now(), log = log || jsonb_build_object('at', now(), 'name', ex_bd_me(), 'act', 'void', 'note', '') where to_cycle = new.id and status = 'open';
  end if;
  return null;
end $f$;
drop trigger if exists ex_bd_cycle_validity on ex_eng_doc_cycles;
create trigger ex_bd_cycle_validity after update of result on ex_eng_doc_cycles for each row execute function ex_bd_cycle_validity();

-- ── the declaration of sources
create or replace function public.ex_bd_basis_set(p_doc uuid, p_links jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare d ex_eng_docs; x record; c record; o ex_bd_links; fixed boolean; keep uuid[] := '{}'; k uuid; said text;
begin
  select * into d from ex_eng_docs where id = p_doc and stream = 'basic';
  if d.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(d.project_id);
  if not (ex_bd_can_write(d.project_id) or ex_bd_can_approve(d.project_id)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  -- under an approved document a source moves on only through a judged case, never by editing the number
  fixed := ex_bd_last_result(p_doc) = 'approved' and not ex_bd_reopened(p_doc);
  for x in select * from jsonb_to_recordset(coalesce(p_links, '[]')) i(source_doc uuid, source_id uuid, seq int, topic text) loop
    if (x.source_doc is null) = (x.source_id is null) or x.source_doc = p_doc then raise exception 'مرجع انتخاب‌شده درست نیست.'; end if;
    if x.source_doc is not null then
      select y.seq, y.rev into c from ex_eng_doc_cycles y join ex_eng_docs s on s.id = y.doc_id where y.doc_id = x.source_doc and s.project_id = d.project_id and s.stream = 'basic' and y.result <> 'withdrawn' and (x.seq is null or y.seq = x.seq) order by y.result = 'approved' desc, y.seq desc limit 1;
    else select ver as seq, rev into c from ex_bd_sources where id = x.source_id and project_id = d.project_id; end if;
    if c.seq is null then raise exception 'ویرایشی از مرجع انتخاب‌شده ثبت نشده است.'; end if;
    o := null; select * into o from ex_bd_links l where l.doc_id = p_doc and coalesce(l.source_doc, l.source_id) = coalesce(x.source_doc, x.source_id);
    if o.id is null then insert into ex_bd_links (project_id, doc_id, source_doc, source_id, seq, rev, topic) values (d.project_id, p_doc, x.source_doc, x.source_id, c.seq, c.rev, left(coalesce(btrim(x.topic), ''), 200)) returning id into k;
    else k := o.id; update ex_bd_links set topic = left(coalesce(btrim(x.topic), ''), 200), seq = case when fixed then seq else c.seq end, rev = case when fixed then rev else c.rev end where id = k; end if;
    keep := keep || k;
  end loop;
  if exists (select 1 from ex_bd_links l join ex_bd_revals r on r.doc_id = l.doc_id and coalesce(r.source_doc, r.source_id) = coalesce(l.source_doc, l.source_id) where l.doc_id = p_doc and not l.id = any (keep) and r.status in ('open', 'assessed')) then raise exception 'مرجعی که تغییر آن در حال ارزیابی است از فهرست حذف نمی‌شود؛ ابتدا ارزیابی را تمام کنید.'; end if;
  delete from ex_bd_links where doc_id = p_doc and not id = any (keep);
  select coalesce(string_agg(name || ' ' || rev, '، ' order by name), '—') into said from ex_bd_link_state(p_doc);
  insert into ex_bd_basis (doc_id, project_id, by_name, log) values (p_doc, d.project_id, ex_bd_me(), ex_bd_log('basis', said))
    on conflict (doc_id) do update set by = auth.uid(), by_name = excluded.by_name, at = now(), log = ex_bd_basis.log || excluded.log;
  perform ex_bd_check_doc(p_doc);
end $f$;
create or replace function public.ex_bd_source_save(p_project uuid, p_id uuid, p_title text, p_kind text, p_rev text, p_changed text) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare s ex_bd_sources; v uuid := p_id; x record;
begin
  perform ex_bd_begin(p_project);
  if not (ex_bd_can_write(p_project) or ex_bd_can_approve(p_project)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'عنوان مرجع را بنویسید.'; end if;
  if p_id is null then insert into ex_bd_sources (project_id, title, kind, rev, by_name) values (p_project, btrim(p_title), p_kind, coalesce(btrim(p_rev), ''), ex_bd_me()) returning id into v; return v; end if;
  select * into s from ex_bd_sources where id = p_id and project_id = p_project;
  if s.id is null then raise exception 'not_found'; end if;
  if coalesce(btrim(p_rev), '') = s.rev then update ex_bd_sources set title = btrim(p_title), kind = p_kind where id = p_id; return v; end if;
  if coalesce(btrim(p_changed), '') = '' then raise exception 'بنویسید چه چیزی در این مرجع تغییر کرده است.'; end if;
  update ex_bd_sources set title = btrim(p_title), kind = p_kind, rev = btrim(p_rev), ver = ver + 1, changed = btrim(p_changed), at = now(), by_name = ex_bd_me() where id = p_id;
  for x in select doc_id from ex_bd_links where source_id = p_id loop perform ex_bd_check_doc(x.doc_id); end loop;
  return v;
end $f$;

-- ── sending: the sources are declared and current, and a document approved before says what has changed in it
create or replace function public.ex_bd_cycle_basis() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_no text := (select doc_no from ex_eng_docs where id = new.doc_id); old_ones text;
begin
  if new.transmittal_id is null or auth.uid() is null then return new; end if;
  if not exists (select 1 from ex_bd_basis where doc_id = new.doc_id) then raise exception 'مراجع مدرک % اعلام نشده است؛ مشخص کنید از کدام مدارک گرفته شده یا «مرجع ندارد» را ثبت کنید.', v_no; end if;
  select string_agg(name || ' (Rev ' || now_rev || ')', '، ') into old_ones from ex_bd_link_state(new.doc_id) where now_seq > seq;
  if old_ones is not null then raise exception 'مبنای مدرک % قدیمی است؛ ویرایش تازه‌تری از این مراجع تأیید شده است: %', v_no, old_ones; end if;
  if ex_bd_was_approved(new.doc_id) and btrim(new.change_note) = '' then raise exception 'مدرک % پیش‌تر تأیید شده است؛ بنویسید در ویرایش تازه چه چیزی تغییر کرده است.', v_no; end if;
  new.basis := (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'rev', rev, 'topic', topic) order by name), '[]') from ex_bd_link_state(new.doc_id));
  return new;
end $f$;
drop trigger if exists ex_bd_cycle_basis on ex_eng_doc_cycles;
create trigger ex_bd_cycle_basis before insert on ex_eng_doc_cycles for each row execute function ex_bd_cycle_basis();

-- ── judging a case
create or replace function public.ex_bd_may_confirm(p_doc uuid, p_outcome text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  /* reopening an approved document, and anything on a critical one, is the engineering head's; the rest also the discipline lead's */
  select coalesce((select ex_bd_may_receive(d.project_id) or (p_outcome <> 'revise' and not d.critical and exists (select 1 from ex_bd_experts e where e.project_id = d.project_id and e.side = 'employer' and e.lead and e.user_id = auth.uid() and e.discipline = ex_bd_disc(d.discipline, d.doc_no))) from ex_eng_docs d where d.id = p_doc), false)
$f$;
create or replace function public.ex_bd_reval_act(p_ids uuid[], p_act text, p jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare r ex_bd_revals; i uuid; prj uuid; txt text := btrim(coalesce(p->>'reason', '')); v_no text;
begin
  select project_id into prj from ex_bd_revals where id = p_ids[1];
  if prj is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(prj);
  foreach i in array p_ids loop
    select * into r from ex_bd_revals where id = i and project_id = prj;
    if r.id is null then raise exception 'not_found'; end if;
    select doc_no into v_no from ex_eng_docs where id = r.doc_id;
    if p_act = 'assess' then
      if not (ex_bd_can_write(prj) or ex_bd_can_approve(prj)) then raise exception 'not_allowed' using errcode = '42501'; end if;
      if r.status not in ('open', 'assessed') then raise exception 'مورد مدرک % پیش‌تر تعیین تکلیف شده است؛ صفحه را تازه کنید.', v_no; end if;
      if coalesce(p->>'outcome', '') not in ('none', 'next_rev', 'revise') then raise exception 'نتیجهٔ ارزیابی را انتخاب کنید.'; end if;
      if length(txt) < 10 then raise exception 'دلیل فنی نتیجه را کامل بنویسید؛ هیچ مدرکی بدون دلیل معتبر یا نیازمند ویرایش ثبت نمی‌شود.'; end if;
      if p->>'outcome' <> 'none' and coalesce(p->>'cause', '') not in ('employer', 'consultant', 'new_data') then raise exception 'منشأ تغییر را انتخاب کنید.'; end if;
      update ex_bd_revals set status = 'assessed', outcome = p->>'outcome', reason = txt, cause = case when p->>'outcome' <> 'none' then p->>'cause' end, assessed_by = auth.uid(), assessed_name = ex_bd_me(), assessed_at = now(), log = log || ex_bd_log('assess-' || (p->>'outcome'), txt) where id = i;
    elsif p_act in ('confirm', 'return') then
      if r.status <> 'assessed' then raise exception 'مورد مدرک % هنوز ارزیابی نشده یا تعیین تکلیف شده است؛ صفحه را تازه کنید.', v_no; end if;
      if not ex_bd_may_confirm(r.doc_id, r.outcome) then raise exception 'تأیید این مورد با رئیس مهندسی و طراحی است (مدرک %).', v_no; end if;
      if p_act = 'return' then
        if txt = '' then raise exception 'دلیل برگشت را بنویسید.'; end if;
        update ex_bd_revals set status = 'open', note = txt, log = log || ex_bd_log('return', txt) where id = i;
      else
        if r.assessed_by = auth.uid() and not is_admin_user() then raise exception 'ارزیابی‌کننده نمی‌تواند خودش نتیجه را تأیید کند (مدرک %).', v_no; end if;
        update ex_bd_revals set status = case outcome when 'none' then 'closed' when 'next_rev' then 'carry' else 'revise' end, cause = case when outcome <> 'none' then coalesce(nullif(p->>'cause', ''), cause) end, note = txt, confirmed_by = auth.uid(), confirmed_name = ex_bd_me(), confirmed_at = now(),
          closed_at = case when outcome = 'none' then now() end, log = log || ex_bd_log('confirm', txt) where id = i;
        -- judged against the new revision: from here on that is what the document stands on
        if r.outcome <> 'revise' then update ex_bd_links set seq = r.to_seq, rev = r.to_rev where doc_id = r.doc_id and coalesce(source_doc, source_id) = coalesce(r.source_doc, r.source_id) and seq < r.to_seq; end if;
      end if;
    else raise exception 'bad_act'; end if;
  end loop;
end $f$;
create or replace function public.ex_bd_stop_set(p_doc uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare p uuid := (select project_id from ex_eng_docs where id = p_doc and stream = 'basic');
begin
  if p is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(p);
  if not ex_bd_may_receive(p) then raise exception 'توقف یا آزادسازی کاربرد مدرک با رئیس مهندسی و طراحی است.'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'دلیل را کامل بنویسید.'; end if;
  if exists (select 1 from ex_bd_stops where doc_id = p_doc) then delete from ex_bd_stops where doc_id = p_doc;
  elsif not ex_bd_was_approved(p_doc) then raise exception 'این مدرک هنوز تأیید نهایی نشده است.';
  else insert into ex_bd_stops (doc_id, project_id, reason, by_name) values (p_doc, p, btrim(p_reason), ex_bd_me()); end if;
  insert into ex_bd_basis_log (doc_id, project_id, entry) values (p_doc, p, ex_bd_log(case when exists (select 1 from ex_bd_stops where doc_id = p_doc) then 'stop' else 'release' end, btrim(p_reason))->0);
end $f$;
create table if not exists ex_bd_basis_log (id bigint generated always as identity primary key, doc_id uuid not null references ex_eng_docs(id) on delete cascade, project_id uuid not null references master_projects(id) on delete cascade, entry jsonb not null);
alter table ex_bd_basis_log enable row level security; revoke all on ex_bd_basis_log from anon, authenticated;

-- ── reading it
create or replace function public.ex_bd_validity(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not coalesce(ex_can_view(p_project) and app_module_open('basicdesign'), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'sources', (select coalesce(jsonb_agg(to_jsonb(s) - 'project_id' order by s.title), '[]') from ex_bd_sources s where s.project_id = p_project),
    'links', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'doc_id', l.doc_id, 'source_doc', l.source_doc, 'source_id', l.source_id, 'seq', l.seq, 'rev', l.rev, 'topic', l.topic)), '[]') from ex_bd_links l where l.project_id = p_project),
    'basis', (select coalesce(jsonb_agg(jsonb_build_object('doc_id', b.doc_id, 'name', b.by_name, 'at', b.at, 'log', b.log)), '[]') from ex_bd_basis b where b.project_id = p_project),
    'revals', (select coalesce(jsonb_agg((to_jsonb(r) - 'project_id') || jsonb_build_object('may_confirm', r.status = 'assessed' and ex_bd_may_confirm(r.doc_id, r.outcome) and (r.assessed_by <> auth.uid() or is_admin_user())) order by r.opened_at desc), '[]') from ex_bd_revals r where r.project_id = p_project and r.status <> 'void'),
    'stops', (select coalesce(jsonb_agg(to_jsonb(s) - 'project_id'), '[]') from ex_bd_stops s where s.project_id = p_project),
    'stop_log', (select coalesce(jsonb_agg(jsonb_build_object('doc_id', g.doc_id) || g.entry order by g.id), '[]') from ex_bd_basis_log g where g.project_id = p_project));
end $f$;
/* for whoever opens an AFD copy outside this module: the ones that carry a warning today */
create or replace function public.ex_bd_afd_alerts(p_project uuid) returns table (doc_id uuid, state text, note text) language sql stable security definer set search_path to 'public' as $f$
  select s.doc_id, 'stopped', s.reason from ex_bd_stops s where s.project_id = p_project and ex_can_view(p_project)
  union all select r.doc_id, case when bool_or(r.status = 'revise') then 'revise' else 'review' end, string_agg(distinct coalesce(d.doc_no, x.title) || ' Rev ' || r.to_rev, '، ') from ex_bd_revals r left join ex_eng_docs d on d.id = r.source_doc left join ex_bd_sources x on x.id = r.source_id
    where r.project_id = p_project and r.status in ('open', 'assessed', 'revise') and ex_can_view(p_project) and not exists (select 1 from ex_bd_stops s where s.doc_id = r.doc_id) group by r.doc_id
$f$;
create or replace function public.ex_bd_validity_notices() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v jsonb := '[]'; r record; u uuid := auth.uid(); dg constant text := '۰۱۲۳۴۵۶۷۸۹'; today date := (now() at time zone 'Asia/Tehran')::date;
begin
  if u is null or not app_module_open('basicdesign') then return v; end if;
  for r in select k.project_id, coalesce(k.source_doc, k.source_id) src, coalesce(d.doc_no, s.title) name, k.to_rev, count(*) n, min(k.due_on) due, max(k.opened_at) at from ex_bd_revals k left join ex_eng_docs d on d.id = k.source_doc left join ex_bd_sources s on s.id = k.source_id
    where k.status = 'open' and ex_bd_can_write(k.project_id) and (ex_bd_owner(k.doc_id) = u or (ex_bd_owner(k.doc_id) is null and ex_bd_may_issue(k.project_id))) group by 1, 2, 3, 4 order by 6 limit 25 loop
    v := v || jsonb_build_object('id', 'bd-va-' || r.src || '-' || r.to_rev || '-' || r.n, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.due < today then 'warn' else 'action' end, 'title', 'تغییر مرجع — ' || r.name || ' Rev ' || r.to_rev, 'body', translate(r.n::text, '0123456789', dg) || ' مدرک تأییدشده منتظر ارزیابی اثر این تغییر است', 'at', r.at);
  end loop;
  for r in select k.project_id, coalesce(p.short_name, p.official_name, '') pname, count(*) n, max(k.assessed_at) at from ex_bd_revals k left join master_projects p on p.id = k.project_id
    where k.status = 'assessed' and ex_bd_can_view_reval(k.project_id) and ex_bd_may_confirm(k.doc_id, k.outcome) and k.assessed_by <> u group by 1, 2 limit 25 loop
    v := v || jsonb_build_object('id', 'bd-vc-' || r.project_id || '-' || r.n || '-' || extract(epoch from r.at)::bigint, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'action', 'title', 'تأیید ارزیابی اعتبار فنی — ' || r.pname, 'body', translate(r.n::text, '0123456789', dg) || ' ارزیابی اثر تغییر منتظر تأیید شماست', 'at', r.at);
  end loop;
  for r in select k.doc_id, d.doc_no, d.title, max(k.confirmed_at) at from ex_bd_revals k join ex_eng_docs d on d.id = k.doc_id where k.status = 'revise' and ex_bd_last_result(k.doc_id) = 'approved' and ex_bd_can_write(k.project_id) and coalesce(ex_bd_owner(k.doc_id), u) = u
      and not exists (select 1 from ex_bd_ready y where y.doc_id = k.doc_id) group by 1, 2, 3 limit 25 loop
    v := v || jsonb_build_object('id', 'bd-vr-' || r.doc_id || '-' || extract(epoch from r.at)::bigint, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'action', 'title', 'ویرایش مدرک تأییدشده — ' || r.doc_no, 'body', r.title || '؛ بر اثر تغییر مرجع باید ویرایش تازه تهیه شود', 'at', r.at);
  end loop;
  return v;
end $f$;
/* a cheap first question, so that the notices of a person outside the project ask nothing more */
create or replace function public.ex_bd_can_view_reval(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select ex_bd_can_approve(p) or exists (select 1 from ex_bd_experts where project_id = p and side = 'employer' and user_id = auth.uid())
$f$;

-- ── the flow of 074–082 learns that an approved document can be opened again
do $$ declare d text; begin
  d := pg_get_functiondef('public.ex_bd_transmittal_issue(uuid,text,text,date,jsonb)'::regprocedure);
  if position('ex_bd_reopened' in d) = 0 then
    d := replace(d, 'if v_last.result = ''approved'' then', 'if v_last.result = ''approved'' and not ex_bd_reopened(d.id) then');
    d := replace(d, 'native_path text, native_name text) loop', 'native_path text, native_name text, change text) loop');
    d := replace(d, 'native_path, native_name)', 'native_path, native_name, change_note)');
    d := replace(d, 'x.native_path, x.native_name)', 'x.native_path, x.native_name, left(coalesce(btrim(x.change), ''''), 1000))');
    if position('ex_bd_reopened' in d) = 0 or position('x.change' in d) = 0 or position('change_note' in d) = 0 or position('change text' in d) = 0 then raise exception 'ex_bd_transmittal_issue is not the expected version'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_ready_set(uuid,jsonb)'::regprocedure);
  if position('ex_bd_reopened' in d) = 0 then
    d := replace(d, 'if l in (''pending'', ''approved'') then', 'if l = ''pending'' or (l = ''approved'' and not ex_bd_reopened(p_doc)) then');
    if position('ex_bd_reopened' in d) = 0 then raise exception 'ex_bd_ready_set is not the expected version'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_comment_act(uuid,text,text,jsonb)'::regprocedure);
  if position('ex_bd_last_result' in d) = 0 then
    d := replace(d, 'if exists (select 1 from ex_eng_doc_cycles where doc_id = k.doc_id and result = ''approved'') then', 'if ex_bd_last_result(k.doc_id) = ''approved'' then');
    if position('ex_bd_last_result' in d) = 0 then raise exception 'ex_bd_comment_act is not the expected version'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_review_undo(uuid)'::regprocedure);
  if position('uploaded_at' in d) = 0 then -- the AFD copy of an earlier approval does not hold the round of a later one
    d := replace(d, 'if exists (select 1 from ex_eng_afd where doc_id = c.doc_id and voided_at is null) then', 'if c.result = ''approved'' and exists (select 1 from ex_eng_afd where doc_id = c.doc_id and voided_at is null and (uploaded_at at time zone ''Asia/Tehran'')::date >= c.result_on) then');
    if position('uploaded_at' in d) = 0 then raise exception 'ex_bd_review_undo is not the expected version'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_eng_cycle_sync()'::regprocedure);
  if position('stream = ''basic''' in d) = 0 then -- an approval, once given in basic design, stays with the document while its next revision goes round
    d := replace(d, E'  return null;\nend', E'  update ex_eng_docs set status = ''approved'', actual_approved = (select max(result_on) from ex_eng_doc_cycles where doc_id = v_doc and result = ''approved'') where id = v_doc and stream = ''basic'' and last.result <> ''approved'' and status <> ''superseded'' and exists (select 1 from ex_eng_doc_cycles where doc_id = v_doc and result = ''approved'');\n  return null;\nend');
    if position('stream = ''basic''' in d) = 0 then raise exception 'ex_eng_cycle_sync is not the expected version'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.my_engineering_notifications()'::regprocedure);
  if position('ex_bd_validity_notices' in d) = 0 then
    d := replace(d, 'return v || ex_bd_review_notices();', 'return v || ex_bd_review_notices() || ex_bd_validity_notices();');
    if position('ex_bd_validity_notices' in d) = 0 then raise exception 'my_engineering_notifications is not the expected version'; end if;
    execute d;
  end if;
end $$;
do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ex_bd_last_result', 'ex_bd_was_approved', 'ex_bd_reopened', 'ex_bd_link_state', 'ex_bd_check_doc', 'ex_bd_basis_set', 'ex_bd_source_save', 'ex_bd_may_confirm', 'ex_bd_reval_act', 'ex_bd_stop_set', 'ex_bd_validity', 'ex_bd_afd_alerts', 'ex_bd_validity_notices', 'ex_bd_can_view_reval') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n in ('ex_bd_basis_set', 'ex_bd_source_save', 'ex_bd_reval_act', 'ex_bd_stop_set', 'ex_bd_validity', 'ex_bd_afd_alerts', 'ex_bd_validity_notices') then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
