-- Trust center 005 «نظام اصالت اسناد»: the authenticity of documents that carry money or change a contract is made on the
-- server and can be checked without Farin; everyday papers get a light mark that costs a few hundred bytes.
--   strict (payment statements, change requests): the final PDF is written, marked and signed by the server only
--     (functions/esign), once per signed version → esg_seals; the file lives in the private bucket «esg-pdf»
--   light (daily reports and site forms, warehouse papers): esg_light, one small row with the hash of the paper's data
--   esg_verify has three levels: the code alone → kind, state, version · the paper's holder (check code, or the hash of the
--     very file) → dates, roles, figures · who may see the document → names, titles, the file
--   checks from outside are counted per address and kept in esg_checks, no longer in the chain of events
--   every evening the head of the chain goes to the people named in esg_settings.anchor_to
--   the app's other signatures ask for the second step on the server too (sec_require_step_up: when the admin has set it)
-- Needs esign/001-004, execution/080, statements/008, change_mgmt. Idempotent. Rollback: supabase/execution/rollback/esign_005_rollback.sql

create or replace function public.esg_new_check() returns text language plpgsql volatile set search_path to 'public', 'extensions' as $f$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := gen_random_bytes(6); s text := '';
begin for i in 0..5 loop s := s || substr(a, 1 + get_byte(b, i) % 32, 1); end loop; return s; end $f$;
-- the code printed on the paper beside the document's own code: who has it holds the paper
alter table esg_versions add column if not exists check_code text not null default esg_new_check();
create or replace function public.esg_new_code() returns text language plpgsql volatile set search_path to 'public' as $f$
declare s text;
begin loop s := 'FD-' || esg_new_check() || substr(esg_new_check(), 1, 4); exit when not exists (select 1 from esg_documents where code = s); end loop; return s; end $f$;

-- ── the sealed file of a signed version (written once, by the server)
create table if not exists esg_seals (
  version_id uuid primary key references esg_versions(id), document_id uuid not null references esg_documents(id), at timestamptz not null default now(),
  key_id int not null default 1, qr text not null, facts jsonb not null default '[]', pages int not null, page_seals text[] not null, page_facts jsonb not null default '[]',
  signed_pdf boolean not null default false, tsa boolean not null default false
);
alter table esg_seals enable row level security;
drop policy if exists esg_seals_admin_read on esg_seals;
create policy esg_seals_admin_read on esg_seals for select to authenticated using (is_admin_user());
revoke all on esg_seals from anon, authenticated;
grant select on esg_seals to authenticated;
drop trigger if exists trg_esg_seals_lock on esg_seals;
create trigger trg_esg_seals_lock before update or delete on esg_seals for each row execute function esg_block_change();
drop trigger if exists trg_esg_seals_trunc on esg_seals;
create trigger trg_esg_seals_trunc before truncate on esg_seals for each statement execute function esg_block_change();
insert into storage.buckets (id, name, public) values ('esg-pdf', 'esg-pdf', false) on conflict (id) do nothing;
create or replace function public.esg_path_doc(p text) returns uuid language plpgsql immutable as $f$ begin return split_part(p, '/', 1)::uuid; exception when others then return null; end $f$;
drop policy if exists esg_pdf_read on storage.objects;
create policy esg_pdf_read on storage.objects for select to authenticated using (bucket_id = 'esg-pdf' and esg_can_see(esg_path_doc(name)));

create or replace function public.esg_is_strict(p_type text) returns boolean language sql immutable as $f$ select p_type in ('payment_statement', 'change_request') $f$;
create or replace function public.esg_service_only() returns void language plpgsql as $f$ begin if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'not_allowed' using errcode = '42501'; end if; end $f$;
-- everything the server writes on the paper: the frozen content and the signatures — nothing comes from a browser
create or replace function public.esg_seal_input(p_document uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  perform esg_service_only();
  return (select jsonb_build_object('document_id', d.id, 'version_id', v.id, 'code', d.code, 'version', v.version, 'check', v.check_code, 'type', d.doc_type, 'title', d.title, 'status', v.status, 'closed_at', v.closed_at,
      'content', v.content, 'sha256', v.content_sha256, 'intact', esg_version_intact(v.id), 'strict', esg_is_strict(d.doc_type), 'path', case when s.version_id is not null then v.pdf_path end,
      'signatures', (select coalesce(jsonb_agg(jsonb_build_object('role', g.signer_role, 'name', g.signer_name, 'position', g.signer_position, 'at', g.signed_at, 'auth', g.auth_method, 'seal', g.seal, 'note', g.note, 'image', u.image) order by k.seq, g.signed_at), '[]')
        from esg_signatures g left join esg_signers k on k.version_id = g.version_id and k.user_id = g.user_id left join user_signatures u on u.user_id = g.user_id where g.version_id = v.id and g.decision = 'approve'))
    from esg_documents d join esg_versions v on v.document_id = d.id and v.version = d.current_version left join esg_seals s on s.version_id = v.id where d.id = p_document);
end $f$;
create or replace function public.esg_seal_store(p_version uuid, p_path text, p_sha256 text, p jsonb) returns boolean language plpgsql security definer set search_path to 'public' as $f$
declare v esg_versions;
begin
  perform esg_service_only();
  select * into v from esg_versions where id = p_version for update;
  if v.id is null or v.status <> 'signed' then raise exception 'not_signed'; end if;
  if exists (select 1 from esg_seals where version_id = v.id) then return false; end if;
  if not esg_register_pdf(v.id, p_path, p_sha256) then return false; end if;
  insert into esg_seals (version_id, document_id, key_id, qr, facts, pages, page_seals, page_facts, signed_pdf, tsa) values (v.id, v.document_id, coalesce((p->>'key_id')::int, 1), p->>'qr', coalesce(p->'facts', '[]'), (p->>'pages')::int,
    array(select jsonb_array_elements_text(p->'page_seals')), coalesce(p->'page_facts', '[]'), coalesce((p->>'signed_pdf')::boolean, false), coalesce((p->>'tsa')::boolean, false));
  perform esg_log(v.document_id, v.id, 'sealed', jsonb_build_object('pages', p->'pages', 'pdf_sha256', p_sha256, 'signed_pdf', p->'signed_pdf', 'tsa', p->'tsa'));
  return true;
end $f$;
-- the document of a module's record, for its page: code, version and the paper's check code, to whoever may see it
create or replace function public.esg_mark_of(p_source_table text, p_source_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare d esg_documents;
begin
  select * into d from esg_documents where source_table = p_source_table and source_id = p_source_id;
  if d.id is null or not esg_can_see(d.id) then return null; end if;
  return (select jsonb_build_object('document_id', d.id, 'code', d.code, 'version', v.version, 'check', v.check_code, 'status', v.status, 'sealed', exists (select 1 from esg_seals s where s.version_id = v.id)) from esg_versions v where v.document_id = d.id and v.version = d.current_version);
end $f$;

-- ── the light mark: made the first time an approved paper is printed; a corrected paper gets a new one
create table if not exists esg_light (
  id uuid primary key default gen_random_uuid(), code text not null unique, check_code text not null default esg_new_check(), kind text not null, source_table text not null, source_id uuid not null,
  title text not null, signed jsonb not null default '[]', sha256 text not null, at timestamptz not null default now(), unique (source_table, source_id, sha256)
);
alter table esg_light enable row level security;
revoke all on esg_light from anon, authenticated;
drop trigger if exists trg_esg_light_lock on esg_light;
create trigger trg_esg_light_lock before update or delete on esg_light for each row execute function esg_block_change();
-- what the light mark of a paper covers now: {title, signed, sha256, view}; null = not final or unknown
create or replace function public.esg_light_now(p_table text, p_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare o jsonb;
begin
  if p_table = 'ex_reports' then
    select jsonb_build_object('title', 'گزارش ' || r.report_no, 'view', ex_can_view(r.project_id),
        'signed', coalesce((select jsonb_agg(jsonb_build_object('role', g.label, 'name', g.user_name, 'at', g.signed_at) order by g.signed_at) from ex_report_signatures g where g.report_id = r.id), '[]'),
        'sha256', esg_sha256(concat_ws('|', r.id, r.form_key, r.report_no, r.report_date, r.data::text, r.notes, (select string_agg(g.slot_key || g.user_id || g.signed_at, ',' order by g.slot_key) from ex_report_signatures g where g.report_id = r.id))))
      into o from ex_reports r where r.id = p_id and r.status = 'approved';
  elsif p_table = 'mtl_requisitions' then
    select jsonb_build_object('title', 'سند انبار ' || r.number, 'view', rasta_user_can_access_master_project(r.master_project_id),
        'signed', coalesce((select jsonb_agg(jsonb_build_object('role', g.role, 'name', p.full_name, 'at', g.signed_at) order by g.sort) from mtl_requisition_signers g left join profiles p on p.id = g.user_id where g.requisition_id = r.id and g.signed_at is not null), '[]'),
        'sha256', esg_sha256((select to_jsonb(r)::text || coalesce(string_agg(to_jsonb(l)::text, '|' order by l.id), '') from mtl_requisition_lines l where l.requisition_id = r.id)))
      into o from mtl_requisitions r where r.id = p_id and r.status not in ('draft', 'awaiting_signatures', 'rejected', 'cancelled');
  end if;
  return o;
end $f$;
create or replace function public.esg_light_mark(p_table text, p_id uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare o jsonb := esg_light_now(p_table, p_id); l esg_light; c text;
begin
  if o is null or not coalesce((o->>'view')::boolean, false) then return null; end if;
  select * into l from esg_light where source_table = p_table and source_id = p_id and sha256 = o->>'sha256';
  if l.id is null then
    loop c := 'FL-' || esg_new_check() || substr(esg_new_check(), 1, 2); exit when not exists (select 1 from esg_light where code = c); end loop;
    insert into esg_light (code, kind, source_table, source_id, title, signed, sha256) values (c, p_table, p_table, p_id, o->>'title', o->'signed', o->>'sha256')
      on conflict (source_table, source_id, sha256) do nothing;
    select * into l from esg_light where source_table = p_table and source_id = p_id and sha256 = o->>'sha256';
  end if;
  return jsonb_build_object('code', l.code, 'version', 1, 'check', l.check_code, 'status', 'signed', 'light', true);
end $f$;

-- ── checks from outside: counted, not chained
create table if not exists esg_checks (id bigint generated always as identity primary key, at timestamptz not null default now(), who text not null, kind text not null, code text not null default '', ok boolean not null);
create index if not exists esg_checks_who on esg_checks (who, at);
create index if not exists esg_checks_at on esg_checks (at desc);
alter table esg_checks enable row level security;
revoke all on esg_checks from anon, authenticated;
create or replace function public.esg_check_note(p_kind text, p_code text, p_ok boolean) returns void language plpgsql security definer set search_path to 'public' as $f$
declare w text := coalesce(auth.uid()::text, substr(esg_sha256('farin' || coalesce(nullif(esg_ctx()->>'ip', ''), '?')), 1, 16)); n int; bad int;
begin
  select count(*), count(*) filter (where not ok) into n, bad from esg_checks where who = w and at > now() - interval '1 hour';
  if n >= 400 or bad >= 40 then raise exception 'too_many_checks'; end if;
  insert into esg_checks (who, kind, code, ok) values (w, p_kind, left(coalesce(p_code, ''), 40), p_ok);
end $f$;
-- the trust center's list of doubtful checks: codes with repeated mismatches in the last 30 days
create or replace function public.esg_doubts() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.last desc), '[]') from (select c.code, count(*) n, count(distinct c.who) people, max(c.at) last, (select d.title from esg_documents d where d.code = c.code) title from esg_checks c where not c.ok and c.at > now() - interval '30 days' and c.code <> '' group by c.code order by max(c.at) desc limit 100) x);
end $f$;

create or replace function public.esg_facts(p_doc uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case d.source_table
      when 'ex_bd_statements' then jsonb_build_array(jsonb_build_object('k', 'no', 'v', v.content->>'no'), jsonb_build_object('k', 'contract', 'v', coalesce(v.content->'contract'->>'contract_no', '')), jsonb_build_object('k', 'cutoff', 'v', v.content->>'cutoff'),
        jsonb_build_object('k', 'this', 'v', v.content->'totals'->>'this'), jsonb_build_object('k', 'payable', 'v', v.content->'totals'->>'payable'))
      when 'pst_statements' then jsonb_build_array(jsonb_build_object('k', 'no', 'v', (v.content->>'part') || '-' || (v.content->>'no')), jsonb_build_object('k', 'contract', 'v', coalesce(v.content->'contract'->>'contract_no', '')), jsonb_build_object('k', 'cutoff', 'v', v.content->>'period_to'),
        jsonb_build_object('k', 'this', 'v', v.content->'totals'->>'this'), jsonb_build_object('k', 'payable', 'v', v.content->'totals'->>'payable'))
      when 'chg_change_requests' then jsonb_build_array(jsonb_build_object('k', 'no', 'v', v.content->>'no'), jsonb_build_object('k', 'contract', 'v', coalesce(v.content->'contract'->>'contract_no', '')), jsonb_build_object('k', 'amount', 'v', v.content->'approved'->>'amount'), jsonb_build_object('k', 'days', 'v', v.content->'approved'->>'days')) end
    from esg_documents d join esg_versions v on v.document_id = d.id and v.version = d.current_version where d.id = p_doc
$f$;
revoke all on function public.esg_facts(uuid) from public, anon, authenticated;

-- ── the public check. level 1: the code alone · 2: the holder of the paper or of the very file · 3: who may see the document
drop function if exists public.esg_verify(text);
create or replace function public.esg_verify(p_code text, p_check text default null) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare c text := upper(btrim(coalesce(p_code, ''))); k text := upper(regexp_replace(coalesce(p_check, ''), '[^A-Za-z0-9]', '', 'g')); d esg_documents; l esg_light; o jsonb; lv int := 1; hv int; o2 jsonb;
begin
  if c like 'FL-%' then
    select * into l from esg_light where code = c;
    if l.id is null then perform esg_check_note('code', c, false); return jsonb_build_object('found', false); end if;
    o := esg_light_now(l.source_table, l.source_id);
    if coalesce((o->>'view')::boolean, false) then lv := 3; elsif k = l.check_code then lv := 2; end if;
    perform esg_check_note('code', c, k = '' or lv > 1);
    return jsonb_build_object('found', true, 'light', true, 'code', l.code, 'type', l.kind, 'class', 'technical', 'level', lv, 'wrong_check', k <> '' and k <> l.check_code, 'can_see', lv = 3, 'current_version', 1, 'created_at', l.at,
      'status', case when o is null then 'revoked' when o->>'sha256' <> l.sha256 then 'superseded' else 'signed' end, 'title', case when lv > 1 then l.title end,
      'signed', case when lv > 1 then (select coalesce(jsonb_agg(case when lv = 3 then x else x - 'name' end), '[]') from jsonb_array_elements(l.signed) x) end, 'versions', '[]'::jsonb);
  end if;
  select * into d from esg_documents where code = c;
  if d.id is null then perform esg_check_note('code', c, false); return jsonb_build_object('found', false); end if;
  if k <> '' then select version into hv from esg_versions where document_id = d.id and (check_code = k or pdf_sha256 = lower(k)) order by version desc limit 1; end if;
  if esg_can_see(d.id) then lv := 3; elsif hv is not null then lv := 2; end if;
  perform esg_check_note('code', c, k = '' or hv is not null);
  return jsonb_build_object('found', true, 'code', d.code, 'type', d.doc_type, 'class', d.doc_class, 'status', d.status, 'level', lv, 'held_version', hv, 'wrong_check', k <> '' and hv is null, 'strict', esg_is_strict(d.doc_type),
    'can_see', lv = 3, 'document_id', case when lv = 3 then d.id end, 'title', case when lv = 3 or not d.confidential then d.title end, 'source_code', case when lv = 3 or not d.confidential then d.source_code end,
    'created_at', case when lv > 1 then d.created_at end, 'revoked_at', d.revoked_at, 'revoke_reason', case when lv = 3 then d.revoke_reason end, 'current_version', d.current_version,
    'seal_public_key', (select seal_public_key from esg_settings where id = 1), 'facts', case when lv > 1 then esg_facts(d.id) end,
    'versions', (select coalesce(jsonb_agg(jsonb_build_object('version', v.version, 'status', v.status, 'closed_at', v.closed_at, 'intact', esg_version_intact(v.id)) || case when lv = 1 then '{}'::jsonb else jsonb_build_object(
        'content_sha256', v.content_sha256, 'pdf_sha256', v.pdf_sha256, 'opened_at', v.opened_at, 'has_file', lv = 3 and s.version_id is not null, 'pages', s.pages, 'signed_pdf', coalesce(s.signed_pdf, false), 'tsa', coalesce(s.tsa, false),
        'page_seals', case when lv = 3 or hv = v.version then to_jsonb(s.page_seals) end, 'page_facts', case when lv = 3 or hv = v.version then s.page_facts end,
        'signers', (select coalesce(jsonb_agg(jsonb_build_object('seq', g.seq, 'role', g.role_title, 'state', g.state, 'name', case when lv = 3 then coalesce(nullif(p.full_name, ''), '—') end) order by g.seq, p.full_name), '[]') from esg_signers g left join profiles p on p.id = g.user_id where g.version_id = v.id),
        'signatures', (select coalesce(jsonb_agg(jsonb_build_object('name', case when lv = 3 then g.signer_name end, 'role', g.signer_role, 'position', case when lv = 3 then g.signer_position else '' end, 'decision', g.decision, 'signed_at', g.signed_at, 'auth', g.auth_method, 'legacy', g.legacy,
            'hash_ok', g.content_sha256 = v.content_sha256, 'seal', g.seal) order by g.signed_at), '[]') from esg_signatures g where g.version_id = v.id)) end order by v.version desc), '[]')
      from esg_versions v left join esg_seals s on s.version_id = v.id where v.document_id = d.id));
end $f$;
create or replace function public.esg_check_file(p_code text, p_sha256 text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare d esg_documents; v esg_versions; h text := lower(coalesce(p_sha256, ''));
begin
  -- without a code the file itself says which document it is
  select * into v from esg_versions where pdf_sha256 = h and h ~ '^[0-9a-f]{64}$' and (coalesce(p_code, '') = '' or document_id = (select id from esg_documents where code = upper(btrim(p_code)))) order by version desc limit 1;
  select * into d from esg_documents where id = v.document_id or (v.id is null and code = upper(btrim(coalesce(p_code, ''))));
  perform esg_check_note('file', coalesce(d.code, p_code), v.id is not null);
  if d.id is null then return jsonb_build_object('found', false); end if;
  if v.id is null then return jsonb_build_object('found', true, 'match', false, 'code', d.code); end if;
  return jsonb_build_object('found', true, 'match', true, 'version', v.version, 'status', v.status, 'what', 'pdf', 'code', d.code);
end $f$;

-- ── strict documents of the other modules, recorded at the moment of their final approval
create or replace function public.esg_record(p_type text, p_class text, p_table text, p_id uuid, p_code text, p_title text, p_version int, p_content jsonb, p_role text) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v uuid;
begin
  v := esg_open(p_type, p_class, p_table, p_id, p_code, p_title, p_version, p_content, jsonb_build_array(jsonb_build_object('user_id', auth.uid(), 'seq', 1, 'role_title', p_role, 'required', true)), true);
  perform esg_attest(v, 'approve', null, true); -- the approval itself is the consent
  perform esg_close(v, 'signed', null);
  return v;
end $f$;
create or replace function public.esg_pst_record() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare c jsonb; k fin_contracts;
begin
  if auth.uid() is null then return null; end if; -- imported rows
  select * into k from fin_contracts where id = new.contract_id;
  c := jsonb_build_object('kind', 'payment_statement', 'project', (select jsonb_build_object('id', p.id, 'code', p.project_code, 'name', p.official_name) from master_projects p where p.id = new.master_project_id),
    'contract', jsonb_build_object('contract_no', k.contract_number, 'title', k.title, 'amount', k.contract_value, 'currency', k.currency), 'part', new.part, 'no', new.no, 'period', new.period_key, 'period_from', new.period_from, 'period_to', new.period_to, 'note', new.note,
    'totals', jsonb_build_object('cum', new.cum_amount, 'prev', new.prev_amount, 'this', new.this_amount, 'payable', new.payable) || coalesce(new.deductions, '{}'),
    'prepared', (select jsonb_build_object('name', coalesce(nullif(p.full_name, ''), p.email), 'at', new.submitted_at) from profiles p where p.id = new.submitted_by),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('group', l.group_label, 'code', l.code, 'title', l.title, 'unit', l.unit, 'qty', l.base_qty, 'price', l.unit_price, 'amount', l.base_amount, 'cum_qty', l.sys_cum_qty, 'cum', l.cum_amount, 'prev', l.prev_amount, 'edited', l.edited) order by l.group_label, l.code), '[]') from pst_lines l where l.statement_id = new.id and l.gen = new.gen));
  perform esg_record('payment_statement', 'financial', 'pst_statements', new.id, new.part || '-' || lpad(new.no::text, 2, '0'), 'صورت‌وضعیت ' || new.part || '-' || new.no || ' قرارداد ' || coalesce(k.contract_number, ''), new.gen, c, 'تأییدکنندهٔ نهایی (کارفرما)');
  return null;
end $f$;
drop trigger if exists trg_esg_pst on pst_statements;
create trigger trg_esg_pst after update on pst_statements for each row when (old.status = 'submitted' and new.status in ('approved', 'posted')) execute function esg_pst_record();
create or replace function public.esg_chg_record() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare c jsonb;
begin
  if auth.uid() is null then return null; end if;
  c := jsonb_build_object('kind', 'change_request', 'project', (select jsonb_build_object('id', p.id, 'code', p.project_code, 'name', p.official_name) from master_projects p where p.id = new.master_project_id), 'no', new.cr_number, 'title', new.title, 'description', new.description, 'reason', new.reason_for_change,
    'contract', jsonb_build_object('contract_no', new.contract_number, 'title', new.contract_name), 'requester', jsonb_build_object('name', new.requester_name, 'org', new.requester_organization), 'currency', new.currency,
    'proposed', jsonb_build_object('amount', new.proposed_change_amount, 'days', new.proposed_schedule_impact_days), 'approved', jsonb_build_object('amount', new.approved_change_amount, 'days', new.approved_schedule_impact_days), 'note', new.decision_note,
    'steps', (select coalesce(jsonb_agg(jsonb_build_object('seq', s.seq, 'label', s.label, 'status', s.status, 'by', s.decided_by_name, 'at', s.decided_at, 'opinion', s.opinion, 'ref', s.reference_no) order by s.seq), '[]') from cm_request_steps s where s.request_id = new.id and s.attempt = new.attempt and s.status <> 'skipped'));
  perform esg_record('change_request', 'managerial', 'chg_change_requests', new.id, new.cr_number, 'درخواست تغییر ' || coalesce(new.cr_number, '') || ' — ' || new.title, new.attempt, c, coalesce((select s.label from cm_request_steps s where s.request_id = new.id and s.decided_by = auth.uid() order by s.decided_at desc limit 1), 'تأییدکنندهٔ نهایی'));
  return null;
end $f$;
drop trigger if exists trg_esg_chg on chg_change_requests;
create trigger trg_esg_chg after update on chg_change_requests for each row when (old.approved_at is null and new.approved_at is not null) execute function esg_chg_record();
do $$ declare d text := pg_get_functiondef('public.esg_can_see(uuid)'::regprocedure); begin
  if position('pst_statements' in d) = 0 then
    d := replace(d, 'if d.source_table = ''ofc_minutes'' then', 'if d.source_table = ''pst_statements'' then return coalesce((select pst_can_view(s.master_project_id) from pst_statements s where s.id = d.source_id), false); end if;' || chr(10)
      || '  if d.source_table = ''chg_change_requests'' then return coalesce((select cm_can_view(s.master_project_id) from chg_change_requests s where s.id = d.source_id), false); end if;' || chr(10) || '  if d.source_table = ''ofc_minutes'' then');
    if position('pst_statements' in d) = 0 then raise exception 'esg_can_see is not the expected version'; end if;
    execute d;
  end if;
end $$;

-- ── the other signatures of the app: the second step is checked on the server too, when the admin asks for it
do $$ declare f text; o oid; d text; begin
  foreach f in array array['ex_report_sign', 'ex_doc_sign', 'ex_person_sign', 'ms_sign_form', 'ms_sign_step', 'mtl_req_sign', 'sv_sign', 'wq_sign', 'wq_passport_sign', 'wq_capa_sign'] loop
    for o in select oid from pg_proc where proname = f and pronamespace = 'public'::regnamespace loop
      d := pg_get_functiondef(o);
      if position('sec_require_step_up' in d) = 0 then
        d := regexp_replace(d, '\nbegin\n', E'\nbegin\n  perform sec_require_step_up();\n', 'i');
        if position('sec_require_step_up' in d) = 0 then raise exception '% is not the expected version', f; end if;
        execute d;
      end if;
    end loop;
  end loop;
end $$;

-- ── the final PDF of minutes: made and stored only by those who run the meeting, no longer by any viewer
do $$ declare d text := pg_get_functiondef('public.ofc_mn_set_final_pdf(uuid,text)'::regprocedure); begin
  if position('ofc_mn_may_file' in d) = 0 then
    d := replace(d, 'if not ofc_mn_can_see(p_minutes) then', 'if not ofc_mn_may_file(p_minutes) then');
    create or replace function public.ofc_mn_may_file(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
      select coalesce(is_admin_user() or ofc_mn_is_boss() or ofc_mn_can_edit(p) or exists (select 1 from ofc_minutes m where m.id = p and auth.uid() in (m.created_by, m.chair_id, m.secretary_id)), false) $f$;
    if position('ofc_mn_may_file' in d) = 0 then raise exception 'ofc_mn_set_final_pdf is not the expected version'; end if;
    execute d;
  end if;
end $$;
drop policy if exists office_minutes_final_pdf on storage.objects;
create policy office_minutes_final_pdf on storage.objects for insert to authenticated with check (
  bucket_id = 'office-minutes' and split_part(name, '/', 2) ~ '^final-[0-9]+\.pdf$'
  and exists (select 1 from ofc_minutes x where x.id = ofc_mn_path_minutes(name) and x.status = 'final' and x.final_pdf_path is null and x.deleted_at is null) and ofc_mn_may_file(ofc_mn_path_minutes(name)));

-- ── the evening anchor: the head of the chain goes out of the system
alter table esg_settings add column if not exists anchor_to uuid[] not null default '{}';
create or replace function public.esg_anchor_set(p_users uuid[]) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update esg_settings set anchor_to = coalesce(p_users, '{}'), updated_at = now(), updated_by = auth.uid() where id = 1;
  perform esg_log(null, null, 'anchor_people', jsonb_build_object('users', to_jsonb(p_users)));
end $f$;
create or replace function public.esg_daily_anchor() returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare e esg_events; n int; r jsonb; sent int := 0;
begin
  if auth.uid() is not null and not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into e from esg_events order by id desc limit 1;
  if e.id is null or exists (select 1 from esg_anchors where last_event_id = e.id) then return jsonb_build_object('new', false); end if;
  select count(*) into n from esg_events;
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload) select 'esg-anchor-' || e.id || '-' || l.chat_id, l.chat_id, 'esg_anchor', jsonb_build_object('head', e.hash, 'events', n, 'last', e.id, 'day', (now() at time zone 'Asia/Tehran')::date)
    from ms_bale_links l where l.user_id = any ((select anchor_to from esg_settings where id = 1)::uuid[]) on conflict do nothing;
  get diagnostics sent = row_count;
  insert into esg_anchors (last_event_id, head_hash, events, sent_to) values (e.id, e.hash, n, 'bale:' || sent);
  return jsonb_build_object('new', true, 'head', e.hash, 'events', n, 'sent', sent);
end $f$;
-- does a hash kept outside still stand in today's chain?
create or replace function public.esg_anchor_check(p_hash text) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare e esg_events;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into e from esg_events where hash = lower(regexp_replace(coalesce(p_hash, ''), '\s', '', 'g'));
  return jsonb_build_object('found', e.id is not null, 'event', e.id, 'at', e.at);
end $f$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'esg-daily-anchor';
    perform cron.schedule('esg-daily-anchor', '0 17 * * *', $c$select public.esg_daily_anchor()$c$); -- 20:30 in Tehran
  end if;
end $$;

do $$ declare s text; begin
  foreach s in array array['esg_new_check()', 'esg_check_note(text,text,boolean)', 'esg_record(text,text,text,uuid,text,text,int,jsonb,text)', 'esg_light_now(text,uuid)', 'esg_seal_input(uuid)', 'esg_seal_store(uuid,text,text,jsonb)', 'esg_daily_anchor()', 'esg_mark_of(text,uuid)', 'esg_light_mark(text,uuid)', 'esg_doubts()', 'esg_anchor_set(uuid[])', 'esg_anchor_check(text)', 'esg_verify(text,text)', 'esg_check_file(text,text)', 'ofc_mn_may_file(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', s);
  end loop;
  foreach s in array array['esg_daily_anchor()', 'esg_mark_of(text,uuid)', 'esg_light_mark(text,uuid)', 'esg_doubts()', 'esg_anchor_set(uuid[])', 'esg_anchor_check(text)', 'esg_verify(text,text)', 'esg_check_file(text,text)', 'ofc_mn_may_file(uuid)'] loop
    execute format('grant execute on function public.%s to authenticated', s);
  end loop;
  grant execute on function public.esg_verify(text, text), public.esg_check_file(text, text) to anon;
  grant execute on function public.esg_facts(uuid), public.esg_seal_input(uuid), public.esg_seal_store(uuid, text, text, jsonb), public.esg_verify(text, text) to service_role;
end $$;
notify pgrst, 'reload schema';
