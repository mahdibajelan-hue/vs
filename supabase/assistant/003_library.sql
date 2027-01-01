-- The assistant's library: the words of the modules' records and of the files attached to them, kept side by side so that a question about anything is
-- answered in a moment. It is a copy for searching only. Each row is read by exactly whoever may read the record it was taken from: the policy asks the
-- source table itself, with that person's own rights. Secret letters, confidential minutes and confidential findings are never copied.
-- Filled by the server's night function (farin-night); needs assistant/001. Safe to run again.

-- letters written in two ways are one letter, one character for one character, so a place found here is the same place in the text
create or replace function asst_plain(t text) returns text language sql immutable parallel safe set search_path to 'public' as $f$
  select translate(lower(t), 'يىئكأإآٱةۀؤ۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩' || chr(8204) || chr(8205) || chr(8203) || chr(160) || '-–—/\_.,،؛:؟!()[]«»"''', 'ییی' || 'کاااا' || 'ههو' || '01234567890123456789' || repeat(' ', 31)) $f$;
-- marks above and below the letters go, and every gap is one space
create or replace function asst_clean(t text) returns text language sql immutable parallel safe set search_path to 'public' as $f$
  select trim(regexp_replace(regexp_replace(coalesce(t, ''), '[' || chr(1611) || '-' || chr(1618) || chr(1620) || chr(1621) || chr(1648) || chr(1600) || chr(173) || ']', '', 'g'), '\s+', ' ', 'g')) $f$;

create table if not exists asst_library (
  kind text not null, ref uuid not null, path text not null default '', page int not null default 0,
  project_id uuid, title text not null, body text not null default '', day date, place jsonb not null default '{}',
  tplain text generated always as (asst_plain(title)) stored, plain text generated always as (asst_plain(body)) stored,
  made_at timestamptz not null default now(), primary key (kind, ref, path, page)
);
create index if not exists asst_library_project on asst_library (project_id, kind);
-- the files that were met: whether their words could be taken, and why not
create table if not exists asst_files (
  kind text not null, ref uuid not null, bucket text not null, path text not null, project_id uuid, title text not null, day date, place jsonb not null default '{}',
  state text not null default 'new' check (state in ('new', 'text', 'none', 'big', 'locked', 'failed')), pages int, tries int not null default 0, at timestamptz not null default now(), primary key (kind, ref, path)
);
create index if not exists asst_files_new on asst_files (at) where state = 'new';
create table if not exists asst_library_runs (id boolean primary key default true check (id), at timestamptz not null, note text not null default '');
alter table asst_library enable row level security; alter table asst_files enable row level security; alter table asst_library_runs enable row level security;
revoke all on asst_library, asst_files, asst_library_runs from public, anon, authenticated;
grant select on asst_library to authenticated; grant all on asst_library, asst_files, asst_library_runs to service_role;

-- what is copied: kind, the table whose rights decide, the member's domains that open it, and how its words are read (empty for the files' kinds)
create or replace function asst_library_kinds() returns table (kind text, src text, domains text[], q text) language sql immutable set search_path to 'public' as $f$ values
  ('issue', 'im_issues', '{risk}'::text[], $q$select i.id, p.master_ref_id, concat_ws(': ', i.code, i.title), concat_ws(' ', i.description, i.root_cause_summary, i.resolution_summary), i.created_at::date, '{"module":"issues","deep":"issues"}' from im_issues i left join im_projects p on p.id = i.project_id$q$),
  ('lesson', 'im_lessons', '{risk}', $q$select i.id, p.master_ref_id, i.title, concat_ws(' ', i.context, i.root_cause, i.solution, i.prevention), i.created_at::date, '{"module":"issues"}' from im_lessons i left join im_projects p on p.id = i.project_id where i.status = 'published'$q$),
  ('risk', 'rm_risks', '{risk}', $q$select r.id, p.master_ref_id, concat_ws(': ', r.code, r.title), concat_ws(' ', r.description, r.cause, r.consequence, r.strategy_details), r.created_at::date, '{"module":"risk","deep":"risk"}' from rm_risks r left join rm_projects p on p.id = r.project_id$q$),
  ('change', 'chg_change_requests', '{finance}', $q$select id, master_project_id, concat_ws(': ', cr_number, title), concat_ws(' ', description, reason_for_change, scope_effect_description), created_at::date, '{"module":"change","deep":"change"}' from chg_change_requests$q$),
  ('clause', 'fin_contract_chunks', '{finance}', $q$select c.id, d.master_project_id, concat_ws('، ', coalesce(nullif(c.path, ''), nullif(c.heading, '')), d.title), c.body, d.created_at::date, '{"module":"finance","tab":"contracts","sub":"docs"}' from fin_contract_chunks c join fin_contract_docs d on d.id = c.doc_id$q$),
  ('letter', 'cor_letters', '{office}', $q$select id, project_id, concat_ws(' ', case dir when 'in' then 'نامهٔ رسیده' else 'نامهٔ صادره' end, coalesce(nullif(their_no, ''), no), subject), concat_ws(' ', nullif(from_name, ''), nullif(from_org, ''), nullif(to_name, ''), nullif(to_org, ''), regexp_replace(body, '<[^>]+>', ' ', 'g')), letter_date, '{"module":"correspondence","deep":"correspondence"}' from cor_letters where not secret and status in ('issued', 'registered')$q$),
  ('resolution', 'ofc_minutes_resolutions', '{office}', $q$select r.id, p.master_ref_id, r.title, concat_ws(' ', r.body, r.owner_name, r.notes, m.title), m.held_on, jsonb_build_object('module', 'office', 'deep', 'office', 'record', r.minutes_id) from ofc_minutes_resolutions r join ofc_minutes m on m.id = r.minutes_id left join im_projects p on p.id = r.project_id where m.deleted_at is null and not exists (select 1 from ofc_meetings x where x.id = m.office_meeting_id and x.confidential)$q$),
  ('topic', 'ofc_minutes_topics', '{office}', $q$select r.id, p.master_ref_id, r.title, concat_ws(' ', r.discussion, r.notes, m.title), m.held_on, jsonb_build_object('module', 'office', 'deep', 'office', 'record', r.minutes_id) from ofc_minutes_topics r join ofc_minutes m on m.id = r.minutes_id left join im_projects p on p.id = r.project_id where m.deleted_at is null and not exists (select 1 from ofc_meetings x where x.id = m.office_meeting_id and x.confidential)$q$),
  ('report', 'ex_reports', '{project}', $q$select r.id, r.project_id, concat_ws(' ', 'گزارش', r.report_no, nullif(r.front, '')), concat_ws(' ', r.notes, (select string_agg(s.description, ' ') from ex_report_stoppages s where s.report_id = r.id)), r.report_date, '{"module":"execution"}' from ex_reports r where r.status <> 'draft' and (r.notes <> '' or exists (select 1 from ex_report_stoppages s where s.report_id = r.id and s.description <> ''))$q$),
  ('doc', 'ex_eng_docs', '{documents,project}', $q$select id, project_id, concat_ws(': ', doc_no, title), concat_ws(' ', discipline, note, restriction_note, preparer), coalesce(issued_date, created_at::date), '{"module":"engineering"}' from ex_eng_docs where status <> 'superseded'$q$),
  ('ncr', 'ex_ncr', '{project}', $q$select id, project_id, concat_ws(' ', 'عدم انطباق', code, weld_ref), concat_ws(' ', description, disposition), created_at::date, '{"module":"weldqc"}' from ex_ncr$q$),
  ('capa', 'wq_capa', '{project}', $q$select id, project_id, concat_ws(': ', code, title), concat_ws(' ', problem, evidence, containment, root_cause), opened_at::date, '{"module":"weldqc","tab":"capa"}' from wq_capa where status <> 'void'$q$),
  ('parcel', 'la_parcels', '{project}', $q$select id, master_project_id, concat_ws(': ', code, title), concat_ws(' ', custodian, notes, approval_note, next_deadline_label), created_at::date, '{"module":"landacq"}' from la_parcels$q$),
  ('crossing', 'la_crossings', '{project}', $q$select id, master_project_id, concat_ws(': ', code, name), concat_ws(' ', custodian, permit_number, legal_notes, conditions, next_deadline_label), created_at::date, '{"module":"landacq"}' from la_crossings$q$),
  ('order', 'mtl_purchase_orders', '{project}', $q$select o.id, o.master_project_id, concat_ws(' ', 'سفارش خرید', o.po_number), concat_ws(' ', s.name, o.notes), o.po_date, '{"module":"material"}' from mtl_purchase_orders o left join organizations s on s.id = o.supplier_org_id$q$),
  ('shipment', 'mtl_shipments', '{project}', $q$select id, master_project_id, concat_ws(' ', 'محموله', shipment_number), concat_ws(' ', carrier, origin, destination, notes), shipment_date, '{"module":"material"}' from mtl_shipments$q$),
  ('concern', 'sh_concerns', '{project}', $q$select id, master_project_id, title, concat_ws(' ', description, resolution), raised_on, '{"module":"stakeholders"}' from sh_concerns$q$),
  ('talk', 'sh_engagements', '{project}', $q$select id, master_project_id, subject, concat_ws(' ', summary, next_action), happened_on, '{"module":"stakeholders"}' from sh_engagements$q$),
  ('finding', 'ms_findings', '{project}', $q$select f.id, m.master_project_id, f.title, concat_ws(' ', f.description, m.code, m.destination), f.created_at::date, jsonb_build_object('module', 'missions', 'deep', 'missions', 'record', f.mission_id) from ms_findings f join ms_missions m on m.id = f.mission_id where not f.confidential$q$),
  ('action', 'rasta_actions', '{project}', $q$select id, master_project_id, title, '', due_date, '{"module":"reporting"}' from rasta_actions$q$),
  ('decision', 'rasta_decisions', '{project}', $q$select id, master_project_id, title, concat_ws(' ', description, reason, impact, recommended_action, final_decision), created_at::date, '{"module":"reporting"}' from rasta_decisions$q$),
  ('punch', 'pssr_punches', '{project}', $q$select p.id, s.master_project_id, p.title, concat_ws(' ', p.discipline, p.owner, p.close_note), p.raised_at::date, '{"module":"pssr"}' from pssr_punches p join pssr_systems s on s.id = p.system_id$q$),
  ('file_letter', 'cor_letters', '{office}', ''), ('file_doc', 'ex_eng_docs', '{documents}', ''), ('file_issue', 'im_issues', '{risk}', '')
$f$;
-- where the files are: kind, the tables that must be there, and bucket, path, record, project, title, day, place
create or replace function asst_file_sources() returns table (kind text, src text[], q text) language sql immutable set search_path to 'public' as $f$ values
  ('file_letter', '{cor_letters}'::text[], $q$select l.file_bucket, l.file_path, l.id, l.project_id, concat_ws(' ', 'پروندهٔ نامهٔ', coalesce(nullif(l.their_no, ''), l.no), l.subject), l.letter_date, '{"module":"correspondence","deep":"correspondence"}' from cor_letters l where not l.secret and l.status in ('issued', 'registered') and l.dir = 'in' and l.file_path is not null
    union select 'cor-docs', a ->> 'path', l.id, l.project_id, concat_ws(' ', 'پیوست نامهٔ', coalesce(nullif(l.their_no, ''), l.no), coalesce(a ->> 'name', l.subject)), l.letter_date, '{"module":"correspondence","deep":"correspondence"}' from cor_letters l, jsonb_array_elements(l.attachments) a where not l.secret and l.status in ('issued', 'registered') and a ->> 'path' is not null$q$),
  ('file_doc', '{ex_eng_docs,ex_eng_afd}', $q$select 'eng-afd', f.file_path, d.id, d.project_id, concat_ws(' ', d.doc_no, d.title, 'ویرایش ' || nullif(f.rev, '')), f.uploaded_at::date, '{"module":"engineering"}' from ex_eng_afd f join ex_eng_docs d on d.id = f.doc_id where f.voided_at is null and f.file_path not like 'demo/%'$q$),
  ('file_doc', '{ex_eng_docs,ex_eng_doc_cycles}', $q$select distinct on (d.id) 'bd-files', f.file_path, d.id, d.project_id, concat_ws(' ', d.doc_no, d.title, 'ویرایش ' || nullif(f.rev, '')), f.submitted_on, '{"module":"engineering"}' from ex_eng_doc_cycles f join ex_eng_docs d on d.id = f.doc_id where f.file_path not like 'demo/%' order by d.id, f.seq desc$q$),
  ('file_issue', '{im_issues,im_attachments}', $q$select 'issue-evidence', f.storage_path, i.id, p.master_ref_id, concat_ws(' ', 'پیوست مسئلهٔ', i.code, f.file_name), f.uploaded_at::date, '{"module":"issues","deep":"issues"}' from im_attachments f join im_issues i on i.id = f.issue_id left join im_projects p on p.id = i.project_id where f.storage_path is not null$q$)
$f$;

-- the policy is written from the list above, for the tables this installation has
do $do$
declare k record; c text := '';
begin
  for k in select kind, src, domains from asst_library_kinds() loop
    if to_regclass('public.' || k.src) is null then continue; end if;
    c := c || format(' when %L then ((select asst_me()) -> ''domains'') ?| %L::text[] and ref in (select s.id from %I s)', k.kind, k.domains, k.src);
  end loop;
  drop policy if exists asst_library_read on asst_library;
  execute 'create policy asst_library_read on asst_library for select to authenticated using (coalesce(case kind' || c || ' else false end, false))';
end $do$;

-- one pass over every kind; what fails is told and the others go on. At most once in fifty minutes, unless p_now.
create or replace function asst_library_fill(p_now boolean default false) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare k record; n int; gone int; out jsonb := '{}'; bad text := '';
begin
  if not asst_server() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not pg_try_advisory_xact_lock(hashtext('asst_library')) then return '{"busy":true}'; end if;
  if not p_now and exists (select 1 from asst_library_runs where at > now() - interval '50 minutes') then return '{"fresh":true}'; end if;
  for k in select * from asst_library_kinds() where q <> '' and to_regclass('public.' || src) is not null loop
    begin
      execute format($x$with s as materialized (select distinct on (id) id, project_id, left(asst_clean(title), 300) title, left(asst_clean(body), 12000) body, day, place::jsonb place from (%s) r (id, project_id, title, body, day, place)),
        del as (delete from asst_library l where l.kind = %L and not exists (select 1 from s where s.id = l.ref) returning 1),
        put as (insert into asst_library as l (kind, ref, project_id, title, body, day, place) select %L, id, project_id, title, body, day, place from s where title <> ''
          on conflict (kind, ref, path, page) do update set project_id = excluded.project_id, title = excluded.title, body = excluded.body, day = excluded.day, place = excluded.place, made_at = now()
          where (l.project_id, l.title, l.body, l.day, l.place) is distinct from (excluded.project_id, excluded.title, excluded.body, excluded.day, excluded.place) returning 1)
        select (select count(*) from put), (select count(*) from del)$x$, k.q, k.kind, k.kind) into n, gone;
      if n + gone > 0 then out := out || jsonb_build_object(k.kind, n); end if;
    exception when others then bad := bad || k.kind || ': ' || sqlerrm || '; '; end;
  end loop;
  create temp table if not exists asst_met (kind text, bucket text, path text, ref uuid, project_id uuid, title text, day date, place jsonb) on commit drop;
  truncate asst_met;
  for k in select * from asst_file_sources() f where not exists (select 1 from unnest(f.src) t where to_regclass('public.' || t) is null) loop
    begin execute format('insert into asst_met select %L, b, p, r, j, left(asst_clean(t), 300), d, g::jsonb from (%s) x (b, p, r, j, t, d, g) where p <> ''''', k.kind, k.q);
    exception when others then bad := bad || k.kind || ': ' || sqlerrm || '; '; end;
  end loop;
  -- a file that is not there any more leaves with its words; only when every source could be read
  if bad = '' then
    delete from asst_files f where not exists (select 1 from asst_met m where m.kind = f.kind and m.ref = f.ref and m.path = f.path);
    delete from asst_library l where l.kind like 'file\_%' and not exists (select 1 from asst_met m where m.kind = l.kind and m.ref = l.ref and m.path = l.path);
  end if;
  insert into asst_files as f (kind, bucket, path, ref, project_id, title, day, place) select distinct on (kind, ref, path) kind, bucket, path, ref, project_id, title, day, place from asst_met
    on conflict (kind, ref, path) do update set project_id = excluded.project_id, title = excluded.title, day = excluded.day, place = excluded.place where (f.project_id, f.title, f.day, f.place) is distinct from (excluded.project_id, excluded.title, excluded.day, excluded.place);
  update asst_library l set project_id = f.project_id, title = f.title, day = f.day, place = f.place from asst_files f
    where l.kind = f.kind and l.ref = f.ref and l.path = f.path and (l.project_id, l.title, l.day, l.place) is distinct from (f.project_id, f.title, f.day, f.place);
  insert into asst_library_runs (at, note) values (now(), left(bad, 900)) on conflict (id) do update set at = excluded.at, note = excluded.note;
  return out || jsonb_build_object('files', (select count(*) from asst_files where state = 'new'), 'bad', bad);
end $f$;

-- the next file to read. Counted before it is opened: a file that breaks the reader is given up after the second time
create or replace function asst_file_next() returns table (kind text, ref uuid, bucket text, path text) language plpgsql security definer set search_path to 'public' as $f$
begin
  if not asst_server() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update asst_files f set state = 'failed' where f.state = 'new' and f.tries >= 2 and f.at < now() - interval '10 minutes';
  return query update asst_files f set tries = f.tries + 1, at = now() where (f.kind, f.ref, f.path) in (
    select x.kind, x.ref, x.path from asst_files x where x.state = 'new' and (x.tries = 0 or (x.tries < 2 and x.at < now() - interval '10 minutes')) order by x.tries, x.day desc nulls last limit 1 for update skip locked) returning f.kind, f.ref, f.bucket, f.path;
end $f$;
create or replace function asst_file_put(p_kind text, p_ref uuid, p_path text, p_state text, p_pages text[] default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not asst_server() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update asst_files set state = p_state, pages = cardinality(p_pages), at = now() where kind = p_kind and ref = p_ref and path = p_path;
  if not found then return; end if;
  delete from asst_library where kind = p_kind and ref = p_ref and path = p_path;
  insert into asst_library (kind, ref, path, page, project_id, title, body, day, place)
    select f.kind, f.ref, f.path, t.n, f.project_id, f.title, left(asst_clean(t.x), 12000), f.day, f.place from asst_files f, unnest(p_pages) with ordinality t(x, n)
     where f.kind = p_kind and f.ref = p_ref and f.path = p_path and length(asst_clean(t.x)) > 15;
end $f$;

-- searching, with the rights of whoever asks (not a definer's function: the policy above decides row by row)
create or replace function asst_search(p_words text[], p_projects uuid[] default null, p_kinds text[] default null, p_limit int default 12)
returns table (kind text, ref uuid, page int, project_id uuid, title text, piece text, day date, place jsonb, score real, share real) language sql stable set search_path to 'public' as $f$
  with w as (select distinct trim(asst_plain(x)) w from unnest(p_words[1:12]) x where length(trim(x)) > 1),
  seen as materialized (select l.* from asst_library l where (p_kinds is null or l.kind = any (p_kinds)) and (p_projects is null or l.project_id = any (p_projects))),
  hit as materialized (select s.kind, s.ref, s.path, s.page, w.w, strpos(' ' || s.tplain, ' ' || w.w) > 0 t, strpos(' ' || s.plain, ' ' || w.w) at from seen s, w where strpos(' ' || s.tplain, ' ' || w.w) > 0 or strpos(' ' || s.plain, ' ' || w.w) > 0),
  weight as (select w.w, ln(1 + (select count(*) from seen)::numeric / greatest(1, (select count(*) from hit h where h.w = w.w))) k from w),
  best as (select h.kind, h.ref, h.path, h.page, sum(g.k * case when h.t then 2.2 else 1 end) s, sum(g.k) / (select sum(k) from weight) share, min(nullif(h.at, 0)) at, (array_agg(h.at order by g.k desc) filter (where h.at > 0))[1] rare
    from hit h join weight g using (w) group by 1, 2, 3, 4),
  one as (select *, row_number() over (partition by b.kind, b.ref order by b.s desc, b.page) r from best b)
  select s.kind, s.ref, s.page, s.project_id, s.title, case when s.body = '' then '' else substr(s.body, greatest(1, coalesce(o.rare, 1) - 90), 320) end, s.day, s.place, o.s::real, o.share::real
    from one o join seen s on s.kind = o.kind and s.ref = o.ref and s.path = o.path and s.page = o.page where o.r = 1 order by o.share > .99 desc, o.s desc, s.day desc nulls last limit least(greatest(p_limit, 1), 40) $f$;
-- how far a search can reach: counts of files, no name and no title
create or replace function asst_library_look() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when (select asst_me()) is null then null else jsonb_build_object('at', (select at from asst_library_runs), 'files', (select count(*) from asst_files), 'text', (select count(*) from asst_files where state = 'text'), 'waiting', (select count(*) from asst_files where state = 'new')) end $f$;

-- ── «دیده‌بان»: what a member asked to be watched. Looked at only when he asks; nothing is sent.
create table if not exists asst_watches (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references profiles (id) on delete cascade, project_id uuid references master_projects (id) on delete cascade,
  metric text not null check (metric ~ '^[a-z_0-9]{2,40}$'), op text not null check (op in ('below', 'above', 'silent')), value numeric not null, said text not null default '' check (length(said) < 300),
  useful int not null default 0, useless int not null default 0, created_at timestamptz not null default now()
);
create index if not exists asst_watches_mine on asst_watches (user_id);
alter table asst_watches enable row level security; revoke all on asst_watches from public, anon; grant select, insert, update, delete on asst_watches to authenticated;
drop policy if exists asst_watches_own on asst_watches;
create policy asst_watches_own on asst_watches for all to authenticated using (user_id = (select auth.uid()) and not (select asst_viewing()))
  with check (user_id = (select auth.uid()) and (select asst_me()) is not null and (project_id is null or project_id in (select my_projects())));

revoke all on function asst_plain(text), asst_clean(text), asst_library_kinds(), asst_file_sources(), asst_library_fill(boolean), asst_file_next(), asst_file_put(text, uuid, text, text, text[]), asst_search(text[], uuid[], text[], int), asst_library_look() from public, anon;
grant execute on function asst_plain(text) to authenticated, service_role; grant execute on function asst_search(text[], uuid[], text[], int), asst_library_look() to authenticated;
grant execute on function asst_clean(text), asst_library_fill(boolean), asst_file_next(), asst_file_put(text, uuid, text, text, text[]) to service_role;
notify pgrst, 'reload schema';
