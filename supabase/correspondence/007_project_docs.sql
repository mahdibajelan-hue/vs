-- «مکاتبات»: the documents the modules have issued for a project, beside its letters, so that a project's folder can sort both into
-- subfolders by the module they came from. Nothing is copied: each row names the original, which opens in its own module.
--   cor_docs       the issued documents of a project (project null: minutes that belong to no project). It runs with the READER'S own
--                  rights (security invoker): the row security of every module decides, as in the module itself
--   cor_doc_days   how many there are on each day of the two kinds that come by the hundred — daily reports and closed welds — so the
--                  folder shows months, and a month's rows are read only when it is opened
--   cor_docs_freeze  certificates of design freeze and stamped packages: their tables are read only through functions, so the same
--                  condition as ex_bd_freeze_data is asked here
-- Drafts are not documents: only what was approved, issued or signed.
-- Needs 001-006, execution/084, 085, 090. Idempotent. Undo: rollback/007_project_docs.sql.

create or replace function cor_norm(t text) returns text language sql immutable set search_path to 'public' as $f$
  select btrim(regexp_replace(translate(lower(coalesce(t, '')), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يك' || chr(8204), '01234567890123456789یک '), '\s+', ' ', 'g')) $f$;
/* every word of the question is somewhere in the text */
create or replace function cor_hit(t text, q text) returns boolean language sql immutable set search_path to 'public' as $f$
  select q is null or not exists (select 1 from regexp_split_to_table(cor_norm(q), ' ') w where position(w in cor_norm(t)) = 0) $f$;

create or replace function cor_docs_freeze(p_project uuid) returns table (kind text, id text, no text, title text, on_date date, status text) language plpgsql stable security definer set search_path to 'public' as $f$
declare s text;
begin
  foreach s in array array['bd', 'dd'] loop
    if not coalesce(ex_can_view(p_project) and app_module_open(case s when 'bd' then 'basicdesign' else 'engineering' end), false) then continue; end if;
    return query execute format('select %L::text, id::text, code, note, coalesce(frozen_on, created_at::date), status from ex_%s_freezes where project_id = $1 and status in (''frozen'', ''superseded'')', s || '_freeze', s) using p_project;
    -- a package that went out with a letter is already in the register
    return query execute format('select %L::text, r.id::text, r.code, concat_ws('' — '', nullif(r.subject, ''''), nullif(r.recipient, '''')), coalesce(r.letter_date, r.created_at::date), r.status from ex_%s_releases r where r.project_id = $1 and r.status = ''issued'' and r.letter_no = ''''', s || '_release', s) using p_project;
  end loop;
end $f$;

create or replace function cor_docs(p_project uuid, p_kind text default null, p_from date default null, p_to date default null, p_q text default null)
returns table (kind text, id text, no text, title text, on_date date, status text) language plpgsql stable security invoker set search_path to 'public' as $f$
#variable_conflict use_column
declare q text := nullif(cor_norm(p_q), ''); f date := coalesce(p_from, '-infinity'); t date := coalesce(p_to, 'infinity');
  -- the kinds of the hundreds only when they are asked for: by name (one month), or by a search
  many boolean := p_kind is not null or q is not null;
begin
  if auth.uid() is null then return; end if;
  if p_project is null then
    return query select 'minutes'::text, m.id::text, m.code, m.title, m.held_on, m.status from ofc_minutes m where m.status = 'final' and m.deleted_at is null and not exists (select 1 from ofc_minutes_projects x where x.minutes_id = m.id)
      and cor_hit(concat_ws(' ', m.code, m.title), q) order by m.held_on desc limit 500;
    return;
  end if;
  if many and (p_kind is null or p_kind = 'ex_report') then
    return query select 'ex_report'::text, r.id::text, r.report_no, concat_ws(' · ', r.form_key, nullif(r.front, ''), nullif(r.station, '')), r.report_date, r.status from ex_reports r
      where r.project_id = p_project and r.status = 'approved' and r.report_date between f and t and cor_hit(concat_ws(' ', r.report_no, r.front, r.station), q) order by r.report_date desc, r.report_no limit case when p_kind is null then 60 else 1000 end;
  end if;
  if many and (p_kind is null or p_kind = 'wq_joint') then
    return query select 'wq_joint'::text, j.weld_id::text, w.weld_raw, concat_ws(' · ', 'بخش ' || nullif(w.section_raw, ''), nullif(j.service_type, '')), j.closed_at::date, j.final_status from wq_joints j join ex_welds w on w.id = j.weld_id
      where j.project_id = p_project and j.is_closed and j.closed_at::date between f and t and cor_hit(concat_ws(' ', 'سرجوش', w.weld_raw, w.section_raw), q) order by j.closed_at desc limit case when p_kind is null then 60 else 1000 end;
  end if;
  if p_kind is not null then return; end if;
  return query select x.* from cor_docs_freeze(p_project) x where cor_hit(concat_ws(' ', 'گواهی تثبیت', x.no, x.title), q);
  return query select 'ex_issued'::text, d.id::text, d.doc_no, d.title, coalesce(d.approved_at, d.prepared_at)::date, d.status from ex_issued_docs d where d.project_id = p_project and d.status <> 'superseded' and cor_hit(concat_ws(' ', d.doc_no, d.title), q);
  return query select 'sv_month'::text, s.month, s.month, ''::text, coalesce(s.to_day, s.updated_at::date), s.status from sv_month_signoffs s where s.master_project_id = p_project and s.status = 'approved' and cor_hit(concat_ws(' ', 'کارکرد ماهانهٔ نظارت', s.month), q);
  return query select 'wq_capa'::text, c.id::text, c.code, c.title, coalesce(c.agreed_at, c.opened_at)::date, c.status from wq_capa c where c.project_id = p_project and c.status in ('agreed', 'verifying', 'closed') and cor_hit(concat_ws(' ', 'اقدام اصلاحی', c.code, c.title), q);
  return query select 'bd_statement'::text, s.id::text, s.no::text, coalesce(s.note, ''), s.cutoff, s.status from ex_bd_statements s where s.project_id = p_project and s.status = 'approved' and cor_hit(concat_ws(' ', 'صورت‌وضعیت طراحی پایه', s.no, s.note), q);
  return query select 'statement'::text, s.id::text, s.part || '-' || s.no, concat_ws(' · ', (select c.contract_number from fin_contracts c where c.id = s.contract_id), nullif(s.note, '')), s.period_to, s.status from pst_statements s
    where s.master_project_id = p_project and s.status in ('approved', 'posted') and s.voided_at is null and cor_hit(concat_ws(' ', 'صورت‌وضعیت', s.part, s.no, s.note), q);
  return query select 'claim'::text, c.id::text, c.claim_number, c.title, c.submitted_date, c.status from fin_claims c join fin_contracts k on k.id = c.contract_id where k.master_project_id = p_project and cor_hit(concat_ws(' ', 'ادعا', c.claim_number, c.title), q);
  return query select 'change'::text, c.id::text, c.cr_number, c.title, coalesce(c.submitted_at, c.created_at)::date, c.status from chg_change_requests c where c.master_project_id = p_project and c.status not in ('draft', 'returned', 'cancelled') and cor_hit(concat_ws(' ', 'درخواست تغییر', c.cr_number, c.title), q);
  return query select 'voucher'::text, r.id::text, r.number, concat_ws(' · ', nullif(r.purpose, ''), nullif(r.facility, ''), nullif(r.front, '')), coalesce(r.issued_at::date, r.request_date), r.status from mtl_requisitions r where r.master_project_id = p_project and r.status = 'issued' and cor_hit(concat_ws(' ', 'حواله', r.number, r.purpose, r.facility, r.front), q);
  if to_regclass('mtl_inspections') is not null then
    return query select 'inspection'::text, i.id::text, i.req_no, concat_ws(' · ', nullif(i.manufacturer, ''), nullif(i.place, '')), i.requested_at::date, i.status from mtl_inspections i where i.master_project_id = p_project and i.status not in ('returned', 'cancelled') and cor_hit(concat_ws(' ', 'بازرسی', i.req_no, i.manufacturer, i.place), q);
  end if;
  return query select 'minutes'::text, m.id::text, m.code, m.title, m.held_on, m.status from ofc_minutes m join ofc_minutes_projects x on x.minutes_id = m.id where x.project_id = p_project and m.status = 'final' and m.deleted_at is null and cor_hit(concat_ws(' ', 'صورت‌جلسه', m.code, m.title), q);
end $f$;

create or replace function cor_doc_days(p_project uuid) returns table (kind text, day date, n int) language sql stable security invoker set search_path to 'public' as $f$
  select 'ex_report', r.report_date, count(*)::int from ex_reports r where r.project_id = p_project and r.status = 'approved' and auth.uid() is not null group by r.report_date
  union all select 'wq_joint', j.closed_at::date, count(*)::int from wq_joints j where j.project_id = p_project and j.is_closed and j.closed_at is not null and auth.uid() is not null group by j.closed_at::date $f$;

revoke all on function cor_norm(text), cor_hit(text, text), cor_docs_freeze(uuid), cor_docs(uuid, text, date, date, text), cor_doc_days(uuid) from public, anon;
grant execute on function cor_norm(text), cor_hit(text, text), cor_docs_freeze(uuid), cor_docs(uuid, text, date, date, text), cor_doc_days(uuid) to authenticated;
notify pgrst, 'reload schema';
