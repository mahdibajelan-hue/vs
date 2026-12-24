-- execution/086: one approval, one stamp. The side that approves a document puts the AFD (basic design) or AFC (detailed
-- design) stamp on its PDF electronically; the maker no longer stamps and sends everything again. A document the operator has
-- accepted without comments gets the operator's stamp as well, by itself. And the numbers of the project's papers:
--   ex_project_tag(project)     the project's part of a number: the tag of the settings (trPrefix), or its code, or one made
--                               from its name; the rest is a running number of the project (…-BD-TR-0001, …-DD-TR-0001)
--   ex_bd_next_code(project)    the next transmittal number, to show before it is issued
--   ex_bd_op_ok(project)        documents whose approved revision the operator has accepted
--   ex_bd_stamp_plan(…)         what waits for a stamp, and what is written in it
--   ex_bd_stamp_store(…)        the stamped copy, registered by the edge function «esign» (action stamp) alone
-- Detailed design: a document approved through a transmittal has the credit «noAfd» of the settings until its AFC copy stands
-- (ex_dd_credit). Twins of detailed design are made at the end (ex_bd_mirror). Needs 072–085. Idempotent.
-- Rollback: rollback/execution_086_rollback.sql

-- ── the stamped copy knows where it comes from
alter table ex_eng_afd add column if not exists cycle_id uuid references ex_eng_doc_cycles(id) on delete set null;
alter table ex_eng_afd add column if not exists stamps jsonb not null default '[]';
do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.ex_eng_afd_guard()'::regprocedure);
  if position('new.stamps' in d) = 0 then
    a := 'new.uploaded_by := auth.uid();'; if position(a in d) = 0 then raise exception 'ex_eng_afd_guard is not the expected version'; end if;
    -- only the server writes the stamps of a copy; a file somebody uploads carries none
    d := replace(d, a, 'if auth.uid() is not null then new.uploaded_by := auth.uid(); new.stamps := ''[]''; new.cycle_id := null; end if;');
    d := replace(d, 'new.uploaded_by, new.uploaded_at)', 'new.uploaded_by, new.uploaded_at, new.stamps)');
    execute replace(d, 'old.uploaded_by, old.uploaded_at)', 'old.uploaded_by, old.uploaded_at, old.stamps)');
  end if;
end $$;

-- ── the numbers
/* a Latin tag out of a Persian name: the places, and the diameter or the kilometre; the usual words of a pipeline project left out */
create or replace function public.ex_tag_of_name(p_name text) returns text language plpgsql immutable set search_path to 'public' as $f$
declare s text := translate(coalesce(p_name, ''), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يكۀةآأإ' || chr(8204), '01234567890123456789یکههاااا '); num text; w text; k text; v text; o text := ''; n int := 0; i int; c text; nx text;
  known constant jsonb := '{"بندر عباس":"BANDARABBAS","بندرعباس":"BANDARABBAS","کوه مبارک":"KUHMOBARAK","عجب شیر":"AJABSHIR","سیریک":"SIRIK","لافت":"LAFT","گورزین":"GURZIN","تبریز":"TABRIZ","هفتکل":"HAFTKEL","ایذه":"IZEH","اهواز":"AHVAZ","مارون":"MARUN","گندمکار":"GANDOMKAR","سرخس":"SARAKHS","مشهد":"MASHHAD","همدان":"HAMEDAN","کوهدشت":"KUHDASHT","تهران":"TEHRAN","اصفهان":"ESFAHAN","شیراز":"SHIRAZ","عسلویه":"ASALUYEH","بوشهر":"BUSHEHR","یزد":"YAZD","کرمان":"KERMAN","کرمانشاه":"KERMANSHAH","سنندج":"SANANDAJ","ارومیه":"URMIA","اردبیل":"ARDABIL","زنجان":"ZANJAN","قزوین":"QAZVIN","رشت":"RASHT","ساری":"SARI","گرگان":"GORGAN","سمنان":"SEMNAN","قم":"QOM","اراک":"ARAK","ایلام":"ILAM","دهلران":"DEHLORAN","زاهدان":"ZAHEDAN","چابهار":"CHABAHAR","ایرانشهر":"IRANSHAHR","قشم":"QESHM","جاسک":"JASK","میناب":"MINAB","بیدبلند":"BIDBOLAND","پارس جنوبی":"SOUTHPARS","کنگان":"KANGAN","فراشبند":"FARASHBAND","دزفول":"DEZFUL","ماهشهر":"MAHSHAHR","تقویت فشار":"CS","لانچر":"LAUNCHER","رسیور":"RECEIVER"}';
  skip constant text[] := array['پروژه', 'طرح', 'احداث', 'اجرای', 'ساخت', 'تکمیل', 'خط', 'خطوط', 'لوله', 'انتقال', 'گاز', 'نفت', 'سراسری', 'اینچ', 'و', 'به', 'از', 'تا', 'با', 'در', 'بر', 'روی', 'حدفاصل', 'انشعاب', 'کارهای', 'تکمیلی', 'عملیات', 'تاسیسات', 'ایستگاه', 'ارایش', 'فرضی', 'ازمایشی', 'کیلومتر', 'قطعه', 'تقویتی', 'شهرک', 'صنعتی', 'اول', 'دوم', 'سوم', 'چهارم', 'پنجم', 'ششم', 'هفتم', 'هشتم', 'نهم', 'دهم', 'یازدهم', 'فاز', 'واحد', 'جدید', 'قرارداد', 'epc'];
begin
  num := coalesce((regexp_match(s, '(\d+)\s*اینچ'))[1], (regexp_match(s, 'اینچ\s*(\d+)'))[1]); if num is null then num := 'KM' || (regexp_match(s, 'کیلومتر\s*(\d+)'))[1]; end if;
  s := regexp_replace(s, '\([^)]*\)', ' ', 'g');
  for k, v in select key, value from jsonb_each_text(known) where position(' ' in key) > 0 order by length(key) desc loop s := replace(s, k, ' ' || v || ' '); end loop;
  foreach w in array regexp_split_to_array(btrim(regexp_replace(s, '[^A-Za-z\u0600-\u06ff]+', ' ', 'g')), '\s+') loop
    exit when n = 2; continue when w = '' or lower(w) = any (skip);
    v := known->>w;
    if v is null and w ~ '^[A-Za-z]+$' then v := upper(w); end if;
    if v is null then -- letter by letter: good enough to read, and the settings can name a better one
      v := '';
      for i in 1..length(w) loop
        c := substr(w, i, 1); nx := substr(w, i + 1, 1);
        v := v || case c when 'ا' then 'A' when 'ب' then 'B' when 'پ' then 'P' when 'ت' then 'T' when 'ث' then 'S' when 'ج' then 'J' when 'چ' then 'CH' when 'ح' then 'H' when 'خ' then 'KH' when 'د' then 'D' when 'ذ' then 'Z' when 'ر' then 'R' when 'ز' then 'Z' when 'ژ' then 'ZH' when 'س' then 'S' when 'ش' then 'SH'
          when 'ص' then 'S' when 'ض' then 'Z' when 'ط' then 'T' when 'ظ' then 'Z' when 'ع' then 'A' when 'غ' then 'GH' when 'ف' then 'F' when 'ق' then 'Q' when 'ک' then 'K' when 'گ' then 'G' when 'ل' then 'L' when 'م' then 'M' when 'ن' then 'N' when 'ه' then 'H' when 'و' then case when i = 1 or nx in ('ا', 'ی') then 'V' else 'U' end when 'ی' then case when i = 1 or nx = 'ا' then 'Y' else 'I' end else '' end;
      end loop;
    end if;
    if length(v) > 1 then o := o || case when n > 0 then '-' else '' end || left(v, 12); n := n + 1; end if;
  end loop;
  o := concat_ws('-', nullif(o, ''), num);
  return coalesce(nullif(o, ''), 'PRJ');
end $f$;
create or replace function public.ex_project_tag(p_project uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select upper(btrim(values_json->>'trPrefix')) from ex_settings where project_id = p_project and upper(btrim(values_json->>'trPrefix')) ~ '^[A-Z0-9][A-Z0-9-]{0,22}[A-Z0-9]$'),
    (select coalesce(upper(nullif(btrim(m.project_code), '')), ex_tag_of_name(coalesce(nullif(btrim(m.official_name), ''), m.short_name))) from master_projects m where m.id = p_project), 'PRJ') $f$;
do $$ declare x record; d text; begin
  -- every paper of the module takes the same tag: transmittals, letters, packages to the operator, certificates
  for x in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'ex\_bd\_%' and position('upper(coalesce(nullif(btrim(project_code), ''''), ''PRJ''))' in p.prosrc) > 0 loop
    d := pg_get_functiondef(x.oid); execute replace(d, 'upper(coalesce(nullif(btrim(project_code), ''''), ''PRJ''))', 'ex_project_tag(id)');
  end loop;
end $$;
create or replace function public.ex_bd_next_code(p_project uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when ex_can_view(p_project) then jsonb_build_object('tag', ex_project_tag(p_project), 'code', ex_project_tag(p_project) || '-BD-TR-' || lpad((select coalesce(max(no), 0) + 1 from ex_bd_transmittals where project_id = p_project)::text, 4, '0'),
    'auto', (select coalesce(upper(nullif(btrim(m.project_code), '')), ex_tag_of_name(coalesce(nullif(btrim(m.official_name), ''), m.short_name))) from master_projects m where m.id = p_project)) end $f$;

-- ── the operator's acceptance of the very revision that is approved
create or replace function public.ex_bd_op_ok(p_project uuid) returns table (doc_id uuid, cycle_id uuid, rev text, answered date, who text, code text, ref_no text) language sql stable security definer set search_path to 'public' as $f$
  select distinct on (i.doc_id) i.doc_id, i.cycle_id, i.rev, i.answer_on, i.answer_name, k.code, i.ref_no from ex_bd_pack_items i join ex_bd_packs k on k.id = i.pack_id and k.status = 'sent' join ex_eng_docs d on d.id = i.doc_id and d.stream = 'basic' and d.status <> 'superseded'
  where i.project_id = p_project and ex_can_view(p_project) and i.answer = 'no_objection'
    and i.cycle_id = (select c.id from ex_eng_doc_cycles c where c.doc_id = i.doc_id and c.result = 'approved' order by c.seq desc limit 1)
    and not exists (select 1 from ex_bd_pack_items z join ex_bd_packs zk on zk.id = z.pack_id and zk.status = 'sent' where z.cycle_id = i.cycle_id and z.answer in ('comment', 'reservation') and z.at > i.at)
  order by i.doc_id, i.at desc $f$;

-- ── what waits for a stamp. need: afd (the approving side presses the button) or op (added by itself once the operator accepts)
create or replace function public.ex_bd_stamp_plan(p_project uuid, p_docs uuid[] default null) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or not app_module_open('basicdesign') or not ex_can_view(p_project) or ex_bd_operator_only(p_project) and p_docs is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select jsonb_build_object('may', coalesce(ex_bd_may_receive(p_project), false), 'project', (select coalesce(nullif(short_name, ''), official_name) from master_projects where id = p_project), 'docs', coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'no', q.doc_no, 'title', q.title, 'rev', q.rev, 'cycle', q.cid, 'need', case when q.has_afd and (not q.has_op or q.frozen) then null when q.has_afd then 'op' else 'afd' end, 'frozen', q.frozen,
      'path', case when q.has_afd and a_cycle is null then a_path else q.file_path end, 'bucket', case when q.has_afd and a_cycle is null then 'eng-afd' else 'bd-files' end,
      'pdf', lower(coalesce(case when q.has_afd and a_cycle is null then a_path else q.file_path end, '')) ~ '\.pdf$', 'on', q.result_on, 'by', q.by_name, 'tr', q.tr, 'stamps', q.a_stamps,
      'op', case when q.op_on is not null then jsonb_build_object('on', q.op_on, 'who', q.op_who, 'code', q.op_code, 'ref', q.op_ref) end) order by q.doc_no), '[]'))
    from (select d.id, d.doc_no, d.title, c.id cid, c.rev, c.file_path, c.result_on, coalesce((select nullif(full_name, '') from profiles where id = c.result_by), '') by_name, t.code tr, a.cycle_id a_cycle, a.file_path a_path, coalesce(a.stamps, '[]') a_stamps,
        a.id is not null and (a.cycle_id = c.id or (a.cycle_id is null and ((a.uploaded_at at time zone 'Asia/Tehran')::date >= c.result_on or a.rev = c.rev))) has_afd, o.doc_id is not null and not coalesce(a.stamps, '[]') @> '[{"k": "op"}]' has_op,
        ex_bd_frozen_in(d.id) is not null frozen, o.answered op_on, o.who op_who, o.code op_code, o.ref_no op_ref
      from ex_eng_docs d join lateral (select * from ex_eng_doc_cycles y where y.doc_id = d.id and y.result = 'approved' order by y.seq desc limit 1) c on true
        left join ex_bd_transmittals t on t.id = c.transmittal_id left join lateral (select * from ex_eng_afd z where z.doc_id = d.id and z.voided_at is null order by z.uploaded_at desc limit 1) a on true left join ex_bd_op_ok(p_project) o on o.doc_id = d.id
      where d.project_id = p_project and d.stream = 'basic' and d.status <> 'superseded' and (p_docs is null or d.id = any (p_docs)) and t.id is not null) q
    where p_docs is not null or not q.has_afd or q.has_op);
end $f$;
/* by the server alone, after the file is in its store */
create or replace function public.ex_bd_stamp_store(p_doc uuid, p_cycle uuid, p_user uuid, p_path text, p_name text, p_size bigint, p_sha text, p_stamps jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v uuid; c ex_eng_doc_cycles; d ex_eng_docs;
begin
  select * into d from ex_eng_docs where id = p_doc and stream = 'basic' for update; select * into c from ex_eng_doc_cycles where id = p_cycle and doc_id = p_doc;
  if d.id is null or c.id is null or c.result <> 'approved' or exists (select 1 from ex_eng_doc_cycles where doc_id = p_doc and result = 'approved' and seq > c.seq) then raise exception 'وضعیت مدرک در این فاصله تغییر کرده است؛ دوباره تلاش کنید.'; end if;
  if exists (select 1 from ex_eng_afd where doc_id = p_doc and voided_at is null and cycle_id = p_cycle and stamps @> p_stamps) then raise exception 'این مدرک پیش‌تر مهر شده است.'; end if;
  insert into ex_eng_afd (doc_id, project_id, rev, file_path, file_name, size_bytes, sha256, stamped_on, note, uploaded_by, cycle_id, stamps)
    values (p_doc, d.project_id, c.rev, p_path, p_name, p_size, p_sha, ex_bd_today(), case when p_stamps @> '[{"k": "op"}]' then 'مهر الکترونیکی AFD و مهر تأیید بهره‌بردار' else 'مهر الکترونیکی AFD' end, p_user, p_cycle, p_stamps) returning id into v;
  return v;
end $f$;

-- ── detailed design: the credit of a final approval that has no AFC copy yet
create or replace function public.ex_dd_credit(d ex_eng_docs, p_day date, c jsonb, out step text, out pct numeric) language plpgsql stable security definer set search_path to 'public' as $f$
begin
  select k.step, k.pct into step, pct from ex_bd_credit(d, p_day, c) k;
  if step = 'no_afd' then
    if exists (select 1 from ex_eng_doc_cycles y where y.doc_id = d.id and y.result = 'approved' and y.transmittal_id is not null) then pct := least((c->>'approved')::numeric, coalesce((c->>'noAfd')::numeric, (c->>'noted')::numeric));
    else step := 'approved'; pct := (c->>'approved')::numeric; end if; -- approved before the transmittals: no copy is asked for
  end if;
end $f$;

-- the bell: the maker is told of a missing copy only where there is no PDF to stamp
do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.my_engineering_notifications()'::regprocedure);
  if position('no pdf to stamp' in d) = 0 then
    a := 'a.doc_id = d.id and a.voided_at is null)) afd'; if position(a in d) = 0 then raise exception 'my_engineering_notifications is not the expected version (3)'; end if;
    execute replace(d, a, 'a.doc_id = d.id and a.voided_at is null) and not exists (select 1 from ex_eng_doc_cycles y where y.doc_id = d.id and y.result = ''approved'' and lower(coalesce(y.file_path, '''')) like ''%.pdf'')) /* no pdf to stamp */ afd');
  end if;
end $$;
do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ex_tag_of_name', 'ex_project_tag', 'ex_bd_next_code', 'ex_bd_op_ok', 'ex_bd_stamp_plan', 'ex_bd_stamp_store') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n in ('ex_bd_next_code', 'ex_bd_op_ok', 'ex_bd_stamp_plan') then execute format('grant execute on function %s to authenticated', f.p); end if;
    execute format('grant execute on function %s to service_role', f.p);
  end loop;
end $$;
select ex_bd_mirror();
notify pgrst, 'reload schema';
