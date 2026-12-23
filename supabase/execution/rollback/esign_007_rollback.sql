-- Undo supabase/esign/007. Run the rollback of 008 first. What was recorded stays (signature seals, copies, files, holders and
-- sheets are evidence; their tables are locked against deletion), only the functions and triggers go back to esign/005.
drop trigger if exists trg_esg_on_status on esg_documents;
drop trigger if exists trg_esg_doc on ex_issued_docs;
do $do$ declare d text; begin
  d := pg_get_functiondef('public.esg_can_see(uuid)'::regprocedure);
  if position('esg_sheets' in d) > 0 then
    d := replace(d, $n$if d.source_table = 'ex_issued_docs' then return coalesce((select ex_can_view(s.project_id) from ex_issued_docs s where s.id = d.source_id), false); end if;
  if d.source_table = 'esg_sheets' then return coalesce((select s.created_by = auth.uid() or (s.project_id is not null and rasta_user_can_access_master_project(s.project_id)) from esg_sheets s where s.id = d.source_id), false); end if;
  if d.source_table = 'ofc_minutes' then$n$, $n$if d.source_table = 'ofc_minutes' then$n$);
    if position('esg_sheets' in d) > 0 then raise exception 'esg_can_see(uuid) could not be put back'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.esg_light_now(text,uuid)'::regprocedure);
  if position('ms_request' in d) > 0 then
    d := replace(d, $n$  elsif p_table in ('ms_request', 'ms_claim') then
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
$n$, $n$$n$);
    if position('ms_request' in d) > 0 then raise exception 'esg_light_now(text,uuid) could not be put back'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.esg_verify(text,text)'::regprocedure);
  if position('esg_signature_seals' in d) > 0 then
    d := replace(d, $n$'seal', g.seal, 'keyed', (select z.sig from esg_signature_seals z where z.signature_id = g.id), 'text', case when lv = 3 then esg_signature_text(g.id) end)$n$, $n$'seal', g.seal)$n$);
    d := replace(d, $n$(check_code = k or pdf_sha256 = lower(k) or exists (select 1 from esg_files f where f.version_id = esg_versions.id and f.sha256 = lower(k)))$n$, $n$(check_code = k or pdf_sha256 = lower(k))$n$);
    if position('esg_signature_seals' in d) > 0 then raise exception 'esg_verify(text,text) could not be put back'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.esg_document(uuid)'::regprocedure);
  if position('esg_signature_seals' in d) > 0 then
    d := replace(d, $n$jsonb_agg(to_jsonb(g) || jsonb_build_object('sealed_text', esg_signature_text(g.id), 'ed25519', (select z.sig from esg_signature_seals z where z.signature_id = g.id)) order by g.signed_at)$n$, $n$jsonb_agg(to_jsonb(g) order by g.signed_at)$n$);
    if position('esg_signature_seals' in d) > 0 then raise exception 'esg_document(uuid) could not be put back'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_statement_signs(uuid,uuid)'::regprocedure);
  if position('check_code' in d) > 0 then
    d := replace(d, $n$ 'version', v.version, 'check', v.check_code,$n$, $n$$n$);
    if position('check_code' in d) > 0 then raise exception 'ex_bd_statement_signs(uuid,uuid) could not be put back'; end if;
    execute d;
  end if;
end $do$;
create or replace function public.esg_is_strict(p_type text) returns boolean language sql immutable as $f$ select p_type in ('payment_statement', 'change_request') $f$;
create or replace function public.esg_check_note(p_kind text, p_code text, p_ok boolean) returns void language plpgsql security definer set search_path to 'public' as $f$
declare w text := coalesce(auth.uid()::text, substr(esg_sha256('farin' || coalesce(nullif(esg_ctx()->>'ip', ''), '?')), 1, 16)); n int; bad int;
begin
  select count(*), count(*) filter (where not ok) into n, bad from esg_checks where who = w and at > now() - interval '1 hour';
  if n >= 400 or bad >= 40 then raise exception 'too_many_checks'; end if;
  insert into esg_checks (who, kind, code, ok) values (w, p_kind, left(coalesce(p_code, ''), 40), p_ok);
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
create or replace function public.esg_seal_input(p_document uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  perform esg_service_only();
  return (select jsonb_build_object('document_id', d.id, 'version_id', v.id, 'code', d.code, 'version', v.version, 'check', v.check_code, 'type', d.doc_type, 'title', d.title, 'status', v.status, 'closed_at', v.closed_at,
      'content', v.content, 'sha256', v.content_sha256, 'intact', esg_version_intact(v.id), 'strict', esg_is_strict(d.doc_type), 'path', case when s.version_id is not null then v.pdf_path end,
      'signatures', (select coalesce(jsonb_agg(jsonb_build_object('role', g.signer_role, 'name', g.signer_name, 'position', g.signer_position, 'at', g.signed_at, 'auth', g.auth_method, 'seal', g.seal, 'note', g.note, 'image', u.image) order by k.seq, g.signed_at), '[]')
        from esg_signatures g left join esg_signers k on k.version_id = g.version_id and k.user_id = g.user_id left join user_signatures u on u.user_id = g.user_id where g.version_id = v.id and g.decision = 'approve'))
    from esg_documents d join esg_versions v on v.document_id = d.id and v.version = d.current_version left join esg_seals s on s.version_id = v.id where d.id = p_document);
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
drop policy if exists office_minutes_final_pdf on storage.objects;
create policy office_minutes_final_pdf on storage.objects for insert to authenticated with check (
  bucket_id = 'office-minutes' and split_part(name, '/', 2) ~ '^final-[0-9]+\.pdf$'
  and exists (select 1 from ofc_minutes x where x.id = ofc_mn_path_minutes(name) and x.status = 'final' and x.final_pdf_path is null and x.deleted_at is null) and ofc_mn_may_file(ofc_mn_path_minutes(name)));
do $$ declare s text; begin
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_on_status' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_doc_record' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_sheet_create' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_sheet_list' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_lab' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_note_forged' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_alert_set' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_tell_holders' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_copy_told' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_doc_holders' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_opened' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_copy_store' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_copy_input' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_copy_new' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_seal_signatures' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_unsealed' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_signature_text' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_mn_has_signed' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
end $$;
