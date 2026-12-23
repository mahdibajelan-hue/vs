-- Trust center 007: what was left of the authenticity plan.
--   esg_signature_seals  every signature gets its own Ed25519 seal, made by the server's key (functions/esign), kept beside it
--   esg_copies           a numbered copy of a sealed paper for one named person; its number is inside the hidden layers
--   esg_holders          who opened the official file; both are told when the document is revoked or replaced
--   esg_files            other files the trust center vouches for: numbered copies, and the drawings / outside files of a sheet
--   esg_sheets           «شناسنامهٔ اصالت»: the hash, pages and size of drawings and outside files, on a sealed paper of its own
--   alerts               three failed checks of a code in a day, or one forged QR code, go to the people of esg_settings.alert_to
--   strict types         minutes, approved execution reports (quantities) and authenticity sheets join the statements
--   light marks          mission forms, supervision months, weld passports and corrective-action minutes
-- Needs esign/001-006. Idempotent. Rollback: supabase/execution/rollback/esign_007_rollback.sql

create or replace function public.esg_is_strict(p_type text) returns boolean language sql immutable as $f$ select p_type in ('payment_statement', 'change_request', 'minutes', 'work_quantity', 'authenticity_sheet') $f$;

-- ── a seal of its own for every signature
create table if not exists esg_signature_seals (signature_id uuid primary key references esg_signatures(id), key_id int not null, sig text not null, at timestamptz not null default now());
alter table esg_signature_seals enable row level security;
revoke all on esg_signature_seals from anon, authenticated;
drop trigger if exists trg_esg_signature_seals_lock on esg_signature_seals;
create trigger trg_esg_signature_seals_lock before update or delete on esg_signature_seals for each row execute function esg_block_change();
drop trigger if exists trg_esg_signature_seals_trunc on esg_signature_seals;
create trigger trg_esg_signature_seals_trunc before truncate on esg_signature_seals for each statement execute function esg_block_change();
-- the words the seal covers: who, what, which version, when and how
create or replace function public.esg_signature_text(p_id uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select concat_ws(E'\n', 'farin-signature/1', g.id, d.code, v.version, g.content_sha256, g.user_id, g.signer_name, g.signer_role, g.decision, to_char(g.signed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), g.auth_method, g.seal)
    from esg_signatures g join esg_versions v on v.id = g.version_id join esg_documents d on d.id = g.document_id where g.id = p_id $f$;
create or replace function public.esg_unsealed() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  perform esg_service_only();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', esg_signature_text(x.id))), '[]') from (select g.id from esg_signatures g left join esg_signature_seals s on s.signature_id = g.id where s.signature_id is null order by g.signed_at limit 100) x);
end $f$;
create or replace function public.esg_seal_signatures(p jsonb, p_key int) returns int language plpgsql security definer set search_path to 'public' as $f$
declare n int;
begin
  perform esg_service_only();
  insert into esg_signature_seals (signature_id, key_id, sig) select (x->>'id')::uuid, p_key, x->>'sig' from jsonb_array_elements(p) x on conflict do nothing;
  get diagnostics n = row_count; return n;
end $f$;

-- ── other files the trust center vouches for
create table if not exists esg_files (sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), document_id uuid not null references esg_documents(id), version_id uuid not null references esg_versions(id), kind text not null check (kind in ('copy', 'original')), name text not null default '', copy_no int, at timestamptz not null default now(), primary key (sha256, version_id));
alter table esg_files enable row level security;
revoke all on esg_files from anon, authenticated;
drop trigger if exists trg_esg_files_lock on esg_files;
create trigger trg_esg_files_lock before update or delete on esg_files for each row execute function esg_block_change();

-- ── numbered copies
create table if not exists esg_copies (
  id uuid primary key default gen_random_uuid(), document_id uuid not null references esg_documents(id), version_id uuid not null references esg_versions(id), no int not null, user_id uuid references profiles(id) on delete set null,
  name text not null, org text not null default '', contact text not null default '', purpose text not null default '', path text, pdf_sha256 text, created_by uuid references profiles(id) on delete set null, at timestamptz not null default now(),
  news text, news_at timestamptz, told_at timestamptz, told_by uuid, unique (document_id, no)
);
alter table esg_copies enable row level security;
revoke all on esg_copies from anon, authenticated;
create table if not exists esg_holders (document_id uuid not null references esg_documents(id), version int not null, user_id uuid not null references profiles(id) on delete cascade, first_at timestamptz not null default now(), last_at timestamptz not null default now(), times int not null default 1, primary key (document_id, version, user_id));
alter table esg_holders enable row level security;
revoke all on esg_holders from anon, authenticated;

create or replace function public.esg_copy_new(p_doc uuid, p_name text, p_org text, p_contact text, p_purpose text, p_user uuid default null) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare d esg_documents; v esg_versions; n int; c uuid; who text := btrim(coalesce(p_name, ''));
begin
  if not esg_can_see(p_doc) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into d from esg_documents where id = p_doc for update;
  select * into v from esg_versions where document_id = d.id and version = d.current_version;
  if v.status <> 'signed' or not esg_is_strict(d.doc_type) then raise exception 'not_signed'; end if;
  if p_user is not null then select coalesce(nullif(full_name, ''), email) into who from profiles where id = p_user; end if;
  if length(who) < 3 then raise exception 'نام گیرندهٔ رونوشت را بنویسید'; end if;
  select coalesce(max(no), 0) + 1 into n from esg_copies where document_id = d.id;
  if n > 1000 then raise exception 'too_many_copies'; end if;
  insert into esg_copies (document_id, version_id, no, user_id, name, org, contact, purpose, created_by) values (d.id, v.id, n, p_user, who, btrim(coalesce(p_org, '')), btrim(coalesce(p_contact, '')), btrim(coalesce(p_purpose, '')), auth.uid()) returning id into c;
  perform esg_log(d.id, v.id, 'copy_issued', jsonb_build_object('no', n, 'to', who, 'org', p_org, 'purpose', p_purpose));
  return jsonb_build_object('id', c, 'no', n, 'name', who);
end $f$;
create or replace function public.esg_copy_input(p_copy uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin perform esg_service_only(); return (select to_jsonb(c) from esg_copies c where c.id = p_copy); end $f$;
create or replace function public.esg_copy_store(p_copy uuid, p_path text, p_sha256 text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare c esg_copies;
begin
  perform esg_service_only();
  update esg_copies set path = p_path, pdf_sha256 = p_sha256 where id = p_copy and path is null returning * into c;
  if c.id is null then raise exception 'not_found'; end if;
  insert into esg_files (sha256, document_id, version_id, kind, name, copy_no) values (p_sha256, c.document_id, c.version_id, 'copy', c.name, c.no) on conflict do nothing;
end $f$;
create or replace function public.esg_opened(p_doc uuid, p_user uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  perform esg_service_only();
  insert into esg_holders (document_id, version, user_id) select d.id, d.current_version, p_user from esg_documents d where d.id = p_doc on conflict (document_id, version, user_id) do update set last_at = now(), times = esg_holders.times + 1;
end $f$;
/* who has the paper: for the document's page in the trust center */
create or replace function public.esg_doc_holders(p_doc uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not esg_can_see(p_doc) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'holders', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(nullif(p.full_name, ''), p.email), 'version', h.version, 'first_at', h.first_at, 'times', h.times) order by h.last_at desc), '[]') from esg_holders h join profiles p on p.id = h.user_id where h.document_id = p_doc),
    'copies', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'no', c.no, 'name', c.name, 'org', c.org, 'contact', c.contact, 'purpose', c.purpose, 'at', c.at, 'version', v.version, 'path', c.path, 'news', c.news, 'news_at', c.news_at, 'told_at', c.told_at) order by c.no desc), '[]') from esg_copies c join esg_versions v on v.id = c.version_id where c.document_id = p_doc));
end $f$;
create or replace function public.esg_copy_told(p_copy uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not exists (select 1 from esg_copies c where c.id = p_copy and esg_can_see(c.document_id)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update esg_copies set told_at = now(), told_by = auth.uid() where id = p_copy and news is not null;
end $f$;
-- revoked, or a newer version signed: users are told by Bale; people outside are listed for whoever gave them the copy
create or replace function public.esg_tell_holders(p_doc uuid, p_news text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare d esg_documents; pay jsonb;
begin
  select * into d from esg_documents where id = p_doc;
  update esg_copies c set news = p_news, news_at = now(), told_at = null, told_by = null from esg_versions v where c.document_id = d.id and v.id = c.version_id and (p_news = 'revoked' or v.version < d.current_version);
  pay := jsonb_build_object('news', p_news, 'code', d.code, 'title', d.title, 'version', d.current_version, 'reason', d.revoke_reason);
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    select 'esg-news-' || d.id || '-' || p_news || '-' || d.current_version || '-' || l.chat_id, l.chat_id, 'esg_news', pay || jsonb_build_object('outside', (select coalesce(jsonb_agg(c.name || coalesce(nullif(' (' || c.contact || ')', ' ()'), '')), '[]') from esg_copies c where c.document_id = d.id and c.user_id is null and c.news is not null and c.created_by = l.user_id))
      from ms_bale_links l where l.user_id in (
        select h.user_id from esg_holders h where h.document_id = d.id and (p_news = 'revoked' or h.version < d.current_version)
        union select c.user_id from esg_copies c join esg_versions v on v.id = c.version_id where c.document_id = d.id and (p_news = 'revoked' or v.version < d.current_version)
        union select c.created_by from esg_copies c where c.document_id = d.id and c.news is not null
        union select g.user_id from esg_signatures g where g.document_id = d.id and p_news = 'revoked')
    on conflict do nothing;
end $f$;
create or replace function public.esg_on_status() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.status = 'revoked' and old.status <> 'revoked' then perform esg_tell_holders(new.id, 'revoked');
  elsif new.status = 'superseded' and old.status <> 'superseded' or (new.status = 'signed' and old.status = 'signing' and new.current_version > 1) then perform esg_tell_holders(new.id, 'replaced'); end if;
  return null;
end $f$;
drop trigger if exists trg_esg_on_status on esg_documents;
create trigger trg_esg_on_status after update of status on esg_documents for each row execute function esg_on_status();

-- ── alerts of failed checks
alter table esg_settings add column if not exists alert_to uuid[] not null default '{}';
create or replace function public.esg_alert_set(p_users uuid[]) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update esg_settings set alert_to = coalesce(p_users, '{}'), updated_at = now(), updated_by = auth.uid() where id = 1;
  perform esg_log(null, null, 'alert_people', jsonb_build_object('users', to_jsonb(p_users)));
end $f$;
create or replace function public.esg_check_note(p_kind text, p_code text, p_ok boolean) returns void language plpgsql security definer set search_path to 'public' as $f$
declare w text := coalesce(auth.uid()::text, substr(esg_sha256('farin' || coalesce(nullif(esg_ctx()->>'ip', ''), '?')), 1, 16)); n int; bad int; c text := left(coalesce(p_code, ''), 40); d esg_documents; f int; ppl uuid[];
begin
  select count(*), count(*) filter (where not ok) into n, bad from esg_checks where who = w and at > now() - interval '1 hour';
  if n >= 400 or bad >= 40 then raise exception 'too_many_checks'; end if;
  insert into esg_checks (who, kind, code, ok) values (w, p_kind, c, p_ok);
  if p_ok or c = '' then return; end if;
  select * into d from esg_documents where code = c;
  if d.id is null then return; end if;
  select count(*) into f from esg_checks where code = c and not ok and at > now() - interval '24 hours';
  if f < 3 and p_kind <> 'qr' then return; end if;
  select case when cardinality(alert_to) > 0 then alert_to when cardinality(anchor_to) > 0 then anchor_to else array(select id from profiles where is_admin and account_status = 'active') end into ppl from esg_settings where id = 1;
  -- one message a day for a code and a person
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload) select 'esg-alert-' || c || '-' || (now() at time zone 'Asia/Tehran')::date || '-' || l.chat_id, l.chat_id, 'esg_alert', jsonb_build_object('code', c, 'title', d.title, 'n', f, 'forged', p_kind = 'qr', 'at', now())
    from ms_bale_links l where l.user_id = any (ppl) on conflict do nothing;
end $f$;
/* the verification page saw a QR code whose signature is not the system's */
create or replace function public.esg_note_forged(p_code text) returns void language plpgsql security definer set search_path to 'public' as $f$
begin perform esg_check_note('qr', upper(btrim(coalesce(p_code, ''))), false); end $f$;

-- ── authenticity sheets of drawings and outside files
create table if not exists esg_sheets (id uuid primary key default gen_random_uuid(), project_id uuid references master_projects(id), title text not null, doc_no text not null default '', revision text not null default '', source text not null default '', note text not null default '', files jsonb not null, created_by uuid not null default auth.uid(), at timestamptz not null default now());
alter table esg_sheets enable row level security;
revoke all on esg_sheets from anon, authenticated;
create or replace function public.esg_sheet_create(p_title text, p_no text, p_rev text, p_source text, p_note text, p_project uuid, p_files jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare s esg_sheets; v uuid; x jsonb; d esg_documents;
begin
  perform sec_require_step_up();
  if auth.uid() is null or (p_project is not null and not rasta_user_can_access_master_project(p_project)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_title, ''))) < 3 then raise exception 'عنوان سند را بنویسید'; end if;
  if jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) not between 1 and 50 then raise exception 'از ۱ تا ۵۰ فایل انتخاب کنید'; end if;
  for x in select * from jsonb_array_elements(p_files) loop if coalesce(x->>'sha256', '') !~ '^[0-9a-f]{64}$' or coalesce(x->>'name', '') = '' then raise exception 'bad_file'; end if; end loop;
  insert into esg_sheets (project_id, title, doc_no, revision, source, note, files) values (p_project, btrim(p_title), btrim(coalesce(p_no, '')), btrim(coalesce(p_rev, '')), btrim(coalesce(p_source, '')), btrim(coalesce(p_note, '')), p_files) returning * into s;
  v := esg_record('authenticity_sheet', 'technical', 'esg_sheets', s.id, nullif(s.doc_no, ''), 'شناسنامهٔ اصالت — ' || s.title, 1,
    jsonb_build_object('kind', 'authenticity_sheet', 'project', (select jsonb_build_object('id', p.id, 'code', p.project_code, 'name', p.official_name) from master_projects p where p.id = s.project_id), 'title', s.title, 'no', s.doc_no, 'revision', s.revision, 'source', s.source, 'note', s.note, 'files', s.files), 'ثبت‌کنندهٔ شناسنامه');
  insert into esg_files (sha256, document_id, version_id, kind, name) select distinct on (f->>'sha256') f->>'sha256', ver.document_id, ver.id, 'original', f->>'name' from jsonb_array_elements(p_files) f, esg_versions ver where ver.id = v;
  select * into d from esg_documents where source_table = 'esg_sheets' and source_id = s.id;
  return jsonb_build_object('id', s.id, 'document_id', d.id, 'code', d.code);
end $f$;
create or replace function public.esg_sheet_list() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'doc_no', s.doc_no, 'revision', s.revision, 'at', s.at, 'files', jsonb_array_length(s.files), 'project', p.official_name, 'by', coalesce(nullif(w.full_name, ''), w.email), 'code', d.code, 'document_id', d.id, 'status', d.status) order by s.at desc), '[]')
    from (select * from esg_sheets z where auth.uid() is not null and (is_admin_user() or z.created_by = auth.uid() or (z.project_id is not null and rasta_user_can_access_master_project(z.project_id))) order by at desc limit 200) s join esg_documents d on d.source_table = 'esg_sheets' and d.source_id = s.id left join master_projects p on p.id = s.project_id left join profiles w on w.id = s.created_by $f$;

-- ── approved execution reports (the quantities of work) enter the trust center at their approval
create or replace function public.esg_doc_record() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare who jsonb;
begin
  if new.status = 'superseded' then
    perform set_config('esg.rpc', 'on', true);
    update esg_documents set status = 'superseded' where source_table = 'ex_issued_docs' and source_id = new.id and status = 'signed';
    perform set_config('esg.rpc', 'off', true);
    return null;
  end if;
  if auth.uid() is null then return null; end if;
  select jsonb_object_agg(p.id, coalesce(nullif(p.full_name, ''), p.email)) into who from profiles p where p.id in (new.prepared_by, new.checked_by, new.approved_by);
  perform esg_record('work_quantity', 'technical', 'ex_issued_docs', new.id, new.doc_no, new.title, new.revision, jsonb_build_object('kind', 'work_quantity', 'project', (select jsonb_build_object('id', p.id, 'code', p.project_code, 'name', p.official_name) from master_projects p where p.id = new.project_id),
    'no', new.doc_no, 'revision', new.revision, 'title', new.title, 'reason', new.reason, 'period_from', new.period_from, 'period_to', new.period_to, 'distribution', new.distribution,
    'prepared', jsonb_build_object('name', who->>(new.prepared_by::text), 'at', new.prepared_at), 'checked', jsonb_build_object('name', who->>(new.checked_by::text), 'at', new.checked_at), 'report', new.content->'report'), 'تأییدکنندهٔ مقادیر کار');
  return null;
end $f$;
drop trigger if exists trg_esg_doc on ex_issued_docs;
create trigger trg_esg_doc after update of status on ex_issued_docs for each row when (new.status is distinct from old.status and new.status in ('approved', 'superseded')) execute function esg_doc_record();

do $$ declare d text := pg_get_functiondef('public.esg_can_see(uuid)'::regprocedure); begin
  if position('esg_sheets' in d) = 0 then
    d := replace(d, 'if d.source_table = ''ofc_minutes'' then', 'if d.source_table = ''ex_issued_docs'' then return coalesce((select ex_can_view(s.project_id) from ex_issued_docs s where s.id = d.source_id), false); end if;' || chr(10)
      || '  if d.source_table = ''esg_sheets'' then return coalesce((select s.created_by = auth.uid() or (s.project_id is not null and rasta_user_can_access_master_project(s.project_id)) from esg_sheets s where s.id = d.source_id), false); end if;' || chr(10) || '  if d.source_table = ''ofc_minutes'' then');
    if position('esg_sheets' in d) = 0 then raise exception 'esg_can_see is not the expected version'; end if;
    execute d;
  end if;
end $$;

create or replace function public.esg_facts(p_doc uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case d.source_table
      when 'ex_bd_statements' then jsonb_build_array(jsonb_build_object('k', 'no', 'v', v.content->>'no'), jsonb_build_object('k', 'contract', 'v', coalesce(v.content->'contract'->>'contract_no', '')), jsonb_build_object('k', 'cutoff', 'v', v.content->>'cutoff'),
        jsonb_build_object('k', 'this', 'v', v.content->'totals'->>'this'), jsonb_build_object('k', 'payable', 'v', v.content->'totals'->>'payable'))
      when 'pst_statements' then jsonb_build_array(jsonb_build_object('k', 'no', 'v', (v.content->>'part') || '-' || (v.content->>'no')), jsonb_build_object('k', 'contract', 'v', coalesce(v.content->'contract'->>'contract_no', '')), jsonb_build_object('k', 'cutoff', 'v', v.content->>'period_to'),
        jsonb_build_object('k', 'this', 'v', v.content->'totals'->>'this'), jsonb_build_object('k', 'payable', 'v', v.content->'totals'->>'payable'))
      when 'chg_change_requests' then jsonb_build_array(jsonb_build_object('k', 'no', 'v', v.content->>'no'), jsonb_build_object('k', 'contract', 'v', coalesce(v.content->'contract'->>'contract_no', '')), jsonb_build_object('k', 'amount', 'v', v.content->'approved'->>'amount'), jsonb_build_object('k', 'days', 'v', v.content->'approved'->>'days'))
      when 'ofc_minutes' then jsonb_build_array(jsonb_build_object('k', 'no', 'v', v.content->'minutes'->>'code'), jsonb_build_object('k', 'date', 'v', v.content->'minutes'->>'held_on'), jsonb_build_object('k', 'items', 'v', jsonb_array_length(v.content->'resolutions')::text), jsonb_build_object('k', 'people', 'v', (select count(*)::text from jsonb_array_elements(v.content->'people') x where x->>'attendance' in ('present', 'online'))))
      when 'ex_issued_docs' then jsonb_build_array(jsonb_build_object('k', 'no', 'v', v.content->>'no'), jsonb_build_object('k', 'rev', 'v', v.content->>'revision'), jsonb_build_object('k', 'date', 'v', v.content->>'period_to'), jsonb_build_object('k', 'rows', 'v', (select coalesce(sum(jsonb_array_length(t->'rows')), 0)::text from jsonb_array_elements(v.content->'report'->'tables') t)))
      when 'esg_sheets' then jsonb_build_array(jsonb_build_object('k', 'no', 'v', v.content->>'no'), jsonb_build_object('k', 'rev', 'v', v.content->>'revision'), jsonb_build_object('k', 'files', 'v', jsonb_array_length(v.content->'files')::text)) end
    from esg_documents d join esg_versions v on v.document_id = d.id and v.version = d.current_version where d.id = p_doc
$f$;

-- the names behind the ids of the frozen content, and the note of a paper closed with missing signatures
create or replace function public.esg_seal_input(p_document uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  perform esg_service_only();
  return (select jsonb_build_object('document_id', d.id, 'version_id', v.id, 'code', d.code, 'version', v.version, 'check', v.check_code, 'type', d.doc_type, 'title', d.title, 'status', v.status, 'closed_at', v.closed_at,
      'content', v.content, 'sha256', v.content_sha256, 'intact', esg_version_intact(v.id), 'strict', esg_is_strict(d.doc_type), 'path', case when s.version_id is not null then v.pdf_path end, 'note', v.close_note, 'sealed_at', s.at,
      'names', case when d.doc_type = 'minutes' then (select coalesce(jsonb_object_agg(z.id, z.n), '{}') from (select p.id::text id, coalesce(nullif(p.full_name, ''), p.email) n from profiles p where position(p.id::text in v.content::text) > 0 union all select m.id::text, m.official_name from master_projects m where position(m.id::text in v.content::text) > 0) z) end,
      'signatures', (select coalesce(jsonb_agg(jsonb_build_object('role', g.signer_role, 'name', g.signer_name, 'position', g.signer_position, 'at', g.signed_at, 'auth', g.auth_method, 'seal', g.seal, 'note', g.note, 'image', u.image) order by k.seq, g.signed_at), '[]')
        from esg_signatures g left join esg_signers k on k.version_id = g.version_id and k.user_id = g.user_id left join user_signatures u on u.user_id = g.user_id where g.version_id = v.id and g.decision = 'approve'))
    from esg_documents d join esg_versions v on v.document_id = d.id and v.version = d.current_version left join esg_seals s on s.version_id = v.id where d.id = p_document);
end $f$;
-- minutes with a signed version get their paper from the server only; the browser's file stays for minutes from before the trust center
-- (a function named in a storage policy must be open to every signed-in user: without the grant every upload, to any bucket, is refused)
create or replace function public.esg_mn_has_signed(p_minutes uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$ select esg_mn_version_for_pdf(p_minutes) is not null $f$;
revoke all on function public.esg_mn_has_signed(uuid) from public, anon; grant execute on function public.esg_mn_has_signed(uuid) to authenticated, service_role;
drop policy if exists office_minutes_final_pdf on storage.objects;
create policy office_minutes_final_pdf on storage.objects for insert to authenticated with check (
  bucket_id = 'office-minutes' and split_part(name, '/', 2) ~ '^final-[0-9]+\.pdf$'
  and exists (select 1 from ofc_minutes x where x.id = ofc_mn_path_minutes(name) and x.status = 'final' and x.final_pdf_path is null and x.deleted_at is null) and ofc_mn_may_file(ofc_mn_path_minutes(name))
  and not esg_mn_has_signed(ofc_mn_path_minutes(name)));

-- ── light marks: more papers
do $$ declare d text := pg_get_functiondef('public.esg_light_now(text,uuid)'::regprocedure); a text; begin
  if position('ms_request' in d) = 0 then
    a := E'  end if;\n  return o;';
    if position(a in d) = 0 then raise exception 'esg_light_now is not the expected version'; end if;
    d := replace(d, a, $x$  elsif p_table in ('ms_request', 'ms_claim') then
    select jsonb_build_object('title', case p_table when 'ms_request' then 'درخواست مأموریت ' else 'هزینهٔ مأموریت ' end || m.code, 'view', ms_can_view(m.id),
        'signed', (select jsonb_agg(jsonb_build_object('role', case g.slot when 'requester' then 'متقاضی' when 'manager' then 'مجری طرح' when 'support' then 'پشتیبانی' else 'امور اداری' end, 'name', g.name, 'at', g.signed_at) order by g.signed_at) from ms_form_signatures g where g.mission_id = m.id and g.doc = substr(p_table, 4) and g.revoked_at is null),
        'sha256', esg_sha256(concat_ws('|', p_table, m.id, m.code, m.requester_id, m.destination, m.start_date, m.end_date, case when p_table = 'ms_claim' then (select string_agg(x.id || ':' || x.total::text, ',' order by x.id) from ms_allowances x where x.mission_id = m.id) else m.expected_output end,
          (select string_agg(g.slot || g.user_id || g.signed_at, ',' order by g.slot) from ms_form_signatures g where g.mission_id = m.id and g.doc = substr(p_table, 4) and g.revoked_at is null))))
      into o from ms_missions m where m.id = p_id and case when p_table = 'ms_claim' then m.status = 'claimed' else m.approved_at is not null and m.status not in ('cancelled', 'rejected') and exists (select 1 from ms_form_signatures g where g.mission_id = m.id and g.doc = 'request' and g.slot = 'manager' and g.revoked_at is null) end;
  elsif p_table = 'ms_ticket' then
    select jsonb_build_object('title', 'درخواست بلیت ' || m.code || '-' || r.seq, 'view', ms_can_view(m.id),
        'signed', (select coalesce(jsonb_agg(jsonb_build_object('role', case g.slot when 'requester' then 'متقاضی' when 'manager' then 'مجری طرح' else 'امور اداری' end, 'name', g.name, 'at', g.signed_at) order by g.signed_at), '[]') from ms_form_signatures g where g.request_id = r.id and g.revoked_at is null),
        'sha256', esg_sha256(concat_ws('|', r.id, m.code, r.seq, r.directions::text, r.note, (select string_agg(g.slot || g.user_id || g.signed_at, ',' order by g.slot) from ms_form_signatures g where g.request_id = r.id and g.revoked_at is null))))
      into o from ms_ticket_requests r join ms_missions m on m.id = r.mission_id where r.id = p_id and r.status in ('sent', 'issued');
  elsif p_table = 'sv_month' then -- the id of the month's approving signature
    select jsonb_build_object('title', 'کارکرد نظارت ' || s.month, 'view', sv_can_read(s.master_project_id),
        'signed', (select jsonb_agg(jsonb_build_object('role', case g.step when 'prepared' then 'تهیه‌کننده' else 'تأییدکننده' end, 'name', g.signer_name, 'at', g.signed_at) order by g.signed_at) from sv_month_signatures g where g.master_project_id = s.master_project_id and g.month = s.month and g.revoked_at is null),
        'sha256', esg_sha256(concat_ws('|', s.master_project_id, s.month, s.snapshot::text, (select string_agg(g.step || g.user_id || g.signed_at, ',' order by g.step) from sv_month_signatures g where g.master_project_id = s.master_project_id and g.month = s.month and g.revoked_at is null))))
      into o from sv_month_signatures s where s.id = p_id and s.step = 'approved' and s.revoked_at is null;
  elsif p_table = 'wq_joints' then
    select jsonb_build_object('title', 'شناسنامهٔ سرجوش', 'view', ex_can_view(j.project_id),
        'signed', (select coalesce(jsonb_agg(jsonb_build_object('role', case k when 'weld_inspector' then 'ناظر جوش' when 'coat_inspector' then 'ناظر پوشش' when 'site_head' then 'سرپرست کارگاه' else 'سرپرست نظارت' end, 'name', x->>'name', 'at', x->>'at') order by x->>'at'), '[]') from jsonb_each(j.signs) e(k, x)),
        'sha256', esg_sha256(concat_ws('|', j.weld_id, j.final_status, j.closed_at, j.current_round, j.signs::text, (select string_agg(e.id || e.overall_status || coalesce(e.signed_at::text, ''), ',' order by e.id) from wq_evaluations e where e.weld_id = j.weld_id))))
      into o from wq_joints j where j.weld_id = p_id and j.is_closed and j.signs ? 'supervision_head';
  elsif p_table = 'wq_capa' then
    select jsonb_build_object('title', 'اقدام اصلاحی ' || c.code, 'view', ex_can_view(c.project_id),
        'signed', (select coalesce(jsonb_agg(jsonb_build_object('role', coalesce(nullif(x.role, ''), 'حاضر جلسه'), 'name', x.name, 'at', x.signed_at) order by x.signed_at), '[]') from wq_capa_attendees x where x.case_id = c.id and x.round = c.round and x.signed_at is not null),
        'sha256', esg_sha256(concat_ws('|', c.id, c.code, c.round, c.title, c.problem, c.root_cause, c.minutes, c.agreed_at, (select string_agg(x.name || x.signed_at, ',' order by x.id) from wq_capa_attendees x where x.case_id = c.id and x.round = c.round and x.signed_at is not null))))
      into o from wq_capa c where c.id = p_id and c.agreed_at is not null and c.status in ('agreed', 'verifying', 'closed');
$x$ || a);
    execute d;
  end if;
end $$;

-- ── the public checks: numbered copies, the originals of a sheet, and the seal of every signature
create or replace function public.esg_check_file(p_code text, p_sha256 text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare d esg_documents; v esg_versions; x esg_files; h text := lower(coalesce(p_sha256, '')); c text := upper(btrim(coalesce(p_code, '')));
begin
  if h !~ '^[0-9a-f]{64}$' then return jsonb_build_object('found', false); end if;
  -- without a code the file itself says which document it is
  select * into v from esg_versions where pdf_sha256 = h and (c = '' or document_id = (select id from esg_documents where code = c)) order by version desc limit 1;
  if v.id is null then
    select f.* into x from esg_files f join esg_documents q on q.id = f.document_id where f.sha256 = h and (c = '' or q.code = c) order by (q.status = 'signed') desc, f.at desc limit 1;
    if x.sha256 is not null then select * into v from esg_versions where id = x.version_id; end if;
  end if;
  select * into d from esg_documents where id = v.document_id or (v.id is null and code = c);
  perform esg_check_note('file', coalesce(d.code, c), v.id is not null);
  if d.id is null then return jsonb_build_object('found', false); end if;
  if v.id is null then return jsonb_build_object('found', true, 'match', false, 'code', d.code); end if;
  return jsonb_build_object('found', true, 'match', true, 'version', v.version, 'status', v.status, 'what', coalesce(x.kind, 'pdf'), 'name', x.name, 'copy', x.copy_no, 'code', d.code);
end $f$;
do $$ declare d text := pg_get_functiondef('public.esg_verify(text,text)'::regprocedure); a text; begin
  if position('esg_signature_seals' in d) = 0 then
    a := 'if k <> '''' then select version into hv from esg_versions where document_id = d.id and (check_code = k or pdf_sha256 = lower(k)) order by version desc limit 1; end if;';
    if position(a in d) = 0 then raise exception 'esg_verify is not the expected version'; end if;
    d := replace(d, a, 'if k <> '''' then select version into hv from esg_versions where document_id = d.id and (check_code = k or pdf_sha256 = lower(k) or exists (select 1 from esg_files f where f.version_id = esg_versions.id and f.sha256 = lower(k))) order by version desc limit 1; end if;');
    a := '''hash_ok'', g.content_sha256 = v.content_sha256, ''seal'', g.seal)';
    if position(a in d) = 0 then raise exception 'esg_verify is not the expected version (signatures)'; end if;
    d := replace(d, a, '''hash_ok'', g.content_sha256 = v.content_sha256, ''seal'', g.seal, ''keyed'', (select z.sig from esg_signature_seals z where z.signature_id = g.id), ''text'', case when lv = 3 then esg_signature_text(g.id) end)');
    execute d;
  end if;
  d := pg_get_functiondef('public.esg_document(uuid)'::regprocedure);
  if position('esg_signature_seals' in d) = 0 then
    a := 'jsonb_agg(to_jsonb(g) order by g.signed_at)';
    if position(a in d) = 0 then raise exception 'esg_document is not the expected version'; end if;
    d := replace(d, a, 'jsonb_agg(to_jsonb(g) || jsonb_build_object(''sealed_text'', esg_signature_text(g.id), ''ed25519'', (select z.sig from esg_signature_seals z where z.signature_id = g.id)) order by g.signed_at)');
    execute d;
  end if;
  -- the statement's working print carries the version and the check code in its QR code too
  d := pg_get_functiondef('public.ex_bd_statement_signs(uuid,uuid)'::regprocedure);
  if position('check_code' in d) = 0 then
    a := '''code'', d.code, ''status'', v.status,';
    if position(a in d) = 0 then raise exception 'ex_bd_statement_signs is not the expected version'; end if;
    d := replace(d, a, a || ' ''version'', v.version, ''check'', v.check_code,');
    execute d;
  end if;
end $$;
-- what the laboratory needs besides the server's key: who a copy belongs to
create or replace function public.esg_lab(p_code text, p_copy int) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare d esg_documents;
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into d from esg_documents where code = p_code;
  if d.id is null then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'title', d.title, 'status', d.status, 'current_version', d.current_version, 'copy', (select jsonb_build_object('no', c.no, 'name', c.name, 'org', c.org, 'at', c.at, 'purpose', c.purpose) from esg_copies c where c.document_id = d.id and c.no = p_copy));
end $f$;

do $$ declare s text; begin
  foreach s in array array['esg_signature_text(uuid)', 'esg_unsealed()', 'esg_seal_signatures(jsonb,int)', 'esg_copy_new(uuid,text,text,text,text,uuid)', 'esg_copy_input(uuid)', 'esg_copy_store(uuid,text,text)', 'esg_opened(uuid,uuid)', 'esg_doc_holders(uuid)', 'esg_copy_told(uuid)', 'esg_tell_holders(uuid,text)', 'esg_on_status()', 'esg_alert_set(uuid[])',
      'esg_check_note(text,text,boolean)', 'esg_note_forged(text)', 'esg_sheet_create(text,text,text,text,text,uuid,jsonb)', 'esg_sheet_list()', 'esg_doc_record()', 'esg_facts(uuid)', 'esg_seal_input(uuid)', 'esg_lab(text,int)', 'esg_check_file(text,text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', s);
  end loop;
  foreach s in array array['esg_copy_new(uuid,text,text,text,text,uuid)', 'esg_doc_holders(uuid)', 'esg_copy_told(uuid)', 'esg_alert_set(uuid[])', 'esg_note_forged(text)', 'esg_sheet_create(text,text,text,text,text,uuid,jsonb)', 'esg_sheet_list()', 'esg_lab(text,int)', 'esg_check_file(text,text)'] loop
    execute format('grant execute on function public.%s to authenticated', s);
  end loop;
  grant execute on function public.esg_check_file(text, text), public.esg_note_forged(text) to anon;
  foreach s in array array['esg_unsealed()', 'esg_seal_signatures(jsonb,int)', 'esg_copy_input(uuid)', 'esg_copy_store(uuid,text,text)', 'esg_opened(uuid,uuid)', 'esg_facts(uuid)', 'esg_seal_input(uuid)', 'esg_check_file(text,text)', 'esg_note_forged(text)'] loop
    execute format('grant execute on function public.%s to service_role', s);
  end loop;
end $$;
notify pgrst, 'reload schema';
