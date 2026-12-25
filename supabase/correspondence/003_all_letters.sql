-- The other letters of the system enter the register:
--   · design (basic and detailed): the letters of a review round, the letters that take a package to the operator and remind him, the letter that goes with a stamped package;
--   · the office: the formal invitation of a meeting, written by the office and signed here by an authorised signer. It belongs to no project: project_id may now be empty,
--     and only people whose right is for «همهٔ پروژه‌ها» see, write or sign such letters.
-- A module that only names a letter (a claim, a delay notice, a change decision …) keeps its number; cor_uses finds those places again.
-- Needs 001, 002, execution/078–090, office/001–016. Idempotent. Undo: rollback/003_all_letters.sql.

alter table cor_letters alter column project_id drop not null;
alter table cor_letters add column if not exists about text, add column if not exists about_id uuid;   -- what a letter written here is about; unlike source_id it does not lock it
create index if not exists cor_letters_about on cor_letters (about, about_id) where about_id is not null;

-- ───────────── letters of no project
-- their files stand under the zero id
create or replace function cor_file_project(p_name text) returns uuid language sql immutable as $f$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then nullif(split_part(p_name, '/', 1)::uuid, '00000000-0000-0000-0000-000000000000') end $f$;
create or replace function cor_of_project(p_user uuid, p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from cor_people where user_id = p_user and (project_id is null or project_id = p_project)) or (p_project is not null and coalesce(rasta_project_scope_ok(p_user, p_project), false))
    or exists (select 1 from profiles where id = p_user and (is_admin or p_project is null));
$f$;
do $$ declare x record; d text; begin
  for x in select * from (values ('cor_save(uuid,jsonb)', 'and project_id = v_project and status in', 'and project_id is not distinct from v_project and status in'),
      ('cor_step(uuid,text,text)', 'where project_id = l.project_id and dir = ''in''', 'where project_id is not distinct from l.project_id and dir = ''in''')) v(f, a, b) loop
    d := pg_get_functiondef(('public.' || x.f)::regprocedure);
    if position(x.b in d) = 0 then
      if position(x.a in d) = 0 then raise exception '% is not the expected version', x.f; end if;
      execute replace(d, x.a, x.b);
    end if;
  end loop;
end $$;

-- ───────────── the number of a letter written in another module
create or replace function cor_signer_title(p_project uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select nullif(sign_title, '') from cor_people where user_id = auth.uid() and can_sign and (project_id is null or project_id = p_project) order by project_id nulls last limit 1), '') $f$;

create or replace function cor_source_number(p_module text, p_source uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare v_project uuid; v_status text; v_id uuid; r cor_letters; v_table text; v_may boolean;
begin
  v_table := case p_module when 'mtl_letter' then 'mtl_letters' when 'mtl_inquiry' then 'mtl_inquiries' when 'bd_letter' then 'ex_bd_letters' when 'dd_letter' then 'ex_dd_letters' end;
  if v_table is null then raise exception 'not_found'; end if;
  if p_module = 'mtl_letter' then select master_project_id, status into v_project, v_status from mtl_letters where id = p_source and kind <> 'record' for update;
  elsif p_module = 'mtl_inquiry' then select master_project_id, status into v_project, v_status from mtl_inquiries where id = p_source for update;
  else execute format('select project_id, status from %I where id = $1 for update', v_table) into v_project, v_status using p_source; end if;
  if v_project is null then raise exception 'not_found'; end if;
  if v_status <> 'draft' then raise exception 'letter_issued'; end if;
  v_may := case p_module when 'bd_letter' then ex_bd_can_approve(v_project) when 'dd_letter' then ex_dd_can_approve(v_project) else mtl_allows(v_project, 'approve_change') end;
  if not coalesce(v_may, false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not cor_can(v_project, 'sign') then raise exception 'signer_only' using errcode = '42501'; end if;
  select id into v_id from cor_letters where source_module = p_module and source_id = p_source;
  if v_id is null then insert into cor_letters (project_id, dir, source_module, source_id) values (v_project, 'out', p_module, p_source) returning id into v_id; end if;
  perform cor_give_number(v_id);
  update cor_letters set status = 'draft', signer_id = auth.uid(), created_by = auth.uid(), letter_date = cor_today(), from_name = coalesce((select full_name from profiles where id = auth.uid()), ''), from_title = cor_signer_title(v_project) where id = v_id returning * into r;
  execute format('update %I set letter_no = $1, letter_date = $2, signer_name = $3, signer_title = coalesce(nullif($4, ''''), signer_title) where id = $5', v_table) using r.no, r.letter_date, r.from_name, r.from_title, p_source;
  return jsonb_build_object('no', r.no, 'letter_date', r.letter_date, 'code', r.code, 'check', r.check_code, 'from_name', r.from_name, 'from_title', r.from_title);
end $f$;

-- the letter that goes out together with a step of a module: «auto» writes and numbers one now, in the name of the person who does the step (an authorised signer);
-- anything else has to be the number of a letter already issued in this project
create or replace function cor_step_letter(p_module text, p_id uuid, p_project uuid, p_given text, p_to text, p_subject text, p_body text, p_follows uuid default null) returns cor_letters language plpgsql security definer set search_path to 'public' as $f$
declare r cor_letters;
begin
  if p_given <> 'auto' then
    select * into r from cor_letters where project_id = p_project and dir = 'out' and status = 'issued' and no = p_given and cor_sees(id) order by issued_at desc limit 1;
    if r.id is null then raise exception 'letter_unknown'; end if;
    return r;
  end if;
  if not cor_can(p_project, 'sign') then raise exception 'signer_only' using errcode = '42501'; end if;
  -- a second reminder is a second letter: the first keeps its row without the link
  update cor_letters set source_id = null where source_module = p_module and source_id = p_id and status = 'issued';
  insert into cor_letters (project_id, dir, source_module, source_id, to_name, subject, body, follows, signer_id, from_name, from_title, file_bucket)
    values (p_project, 'out', p_module, p_id, p_to, p_subject, p_body, p_follows, auth.uid(), coalesce((select full_name from profiles where id = auth.uid()), ''), cor_signer_title(p_project), 'bd-files') returning * into r;
  perform cor_give_number(r.id);
  update cor_letters set status = 'issued', issued_by = auth.uid(), issued_at = now() where id = r.id returning * into r;
  insert into cor_events (letter_id, step) values (r.id, 'issue');
  return r;
end $f$;

-- the paper of such a letter, made by its signer's browser right after
create or replace function cor_source_paper(p_module text, p_source uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare l cor_letters; v_docs jsonb; s text := left(p_module, 2);
begin
  select * into l from cor_letters where source_module = p_module and source_id = p_source and status = 'issued' and signer_id = auth.uid() and file_path is null;
  if l.id is null or p_module !~ '^(bd|dd)_(pack|remind|release)$' then return null; end if;
  if p_module like '%\_release' then execute format('select jsonb_agg(jsonb_build_object(''no'', x->>''no'', ''title'', x->>''title'', ''rev'', x->>''rev'') order by o) from %I r, jsonb_array_elements(r.docs) with ordinality z(x, o) where r.id = $1', 'ex_' || s || '_releases') into v_docs using p_source;
  else execute format('select jsonb_agg(jsonb_build_object(''no'', d.doc_no, ''title'', d.title, ''rev'', i.rev) order by d.doc_no) from %I i join ex_eng_docs d on d.id = i.doc_id where i.pack_id = $1 %s', 'ex_' || s || '_pack_items', case when p_module like '%\_remind' then 'and i.answer = ''none''' else '' end) into v_docs using p_source; end if;
  return jsonb_build_object('project_id', l.project_id, 'no', l.no, 'letter_date', l.letter_date, 'code', l.code, 'check', l.check_code, 'to', l.to_name, 'subject', l.subject, 'body', l.body, 'from_name', l.from_name, 'from_title', l.from_title, 'follow_no', (select f.no from cor_letters f where f.id = l.follows), 'docs', coalesce(v_docs, '[]'));
end $f$;
create or replace function cor_source_file(p_module text, p_source uuid, p_file text, p_sha text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters;
begin
  select * into l from cor_letters where source_module = p_module and source_id = p_source and status = 'issued' for update;
  if l.id is null or l.signer_id is distinct from auth.uid() or p_module !~ '^(bd|dd)_(pack|remind|release)$' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if l.file_path is not null then raise exception 'letter_locked'; end if;
  if not coalesce(ex_bd_file_ok(l.project_id, p_file), false) or coalesce(p_sha, '') !~ '^[0-9a-f]{64}$' or exists (select 1 from cor_letters where file_path = p_file) then raise exception 'file_invalid'; end if;
  update cor_letters set file_path = p_file, file_sha = p_sha where id = l.id;
  if p_module like '%\_pack' then execute format('update %I set file_path = $1, file_name = $2 where id = $3 and file_path is null', 'ex_' || left(p_module, 2) || '_packs') using p_file, 'letter.pdf', p_source; end if;
end $f$;

-- ───────────── design: the letters of a review round
create or replace function cor_file_design(p_module text, p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare x ex_bd_letters; v_id uuid;
begin
  execute format('select r.* from %I t, jsonb_populate_record(null::ex_bd_letters, to_jsonb(t)) r where t.id = $1', case p_module when 'bd_letter' then 'ex_bd_letters' else 'ex_dd_letters' end) into x using p_id;   -- by name: the twin's columns may stand in another order
  if x.id is null or x.status = 'draft' then return; end if;
  select id into v_id from cor_letters where source_module = p_module and source_id = p_id;
  if v_id is null then insert into cor_letters (project_id, dir, source_module, source_id, no, created_by) values (x.project_id, 'out', p_module, p_id, x.letter_no, x.created_by) returning id into v_id; end if;
  update cor_letters set status = x.status, letter_date = x.letter_date, to_name = x.recipient, from_name = x.signer_name, from_title = x.signer_title, subject = x.subject, body = x.body, file_bucket = 'bd-files', file_path = case when x.file_path not like 'demo/%' then x.file_path end,
    attachments = (select coalesce(jsonb_agg(jsonb_build_object('path', a->>'path', 'name', coalesce(a->>'name', 'پیوست'))), '[]') from jsonb_array_elements(x.attachments) a where a->>'path' is not null and a->>'path' not like 'demo/%'),
    void_reason = case when x.status = 'void' then coalesce((select e->>'note' from jsonb_array_elements(x.log) with ordinality z(e, o) where e->>'act' = 'void' order by o desc limit 1), 'باطل شد') else '' end,
    issued_by = x.issued_by, issued_at = coalesce(x.issued_at, x.created_at) where id = v_id;
end $f$;
create or replace function cor_design_letter_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare m text := substr(tg_table_name, 4, 2) || '_letter';
begin
  if tg_op = 'DELETE' then
    update cor_letters set status = 'void', void_reason = 'پیش‌نویس حذف شد', source_id = null where source_module = m and source_id = old.id and seq is not null and status = 'draft';
    delete from cor_letters where source_module = m and source_id = old.id and status = 'draft'; return old;
  end if;
  if tg_when = 'BEFORE' then
    if auth.uid() is not null and old.status = 'draft' and new.status = 'issued' and not exists (select 1 from cor_letters where source_module = m and source_id = new.id and no = new.letter_no and signer_id = auth.uid()) then raise exception 'number_first'; end if;
    return new;
  end if;
  if new.status <> 'draft' and new.status is distinct from old.status then perform cor_file_design(m, new.id); end if;
  return new;
end $f$;

-- ───────────── design: a package to the operator, its reminder, and a package of stamped documents
create or replace function cor_design_pack_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare s text := substr(tg_table_name, 4, 2); r cor_letters;
begin
  if auth.uid() is null then return new; end if;   -- demo data and repairs
  if tg_op = 'INSERT' then
    r := cor_step_letter(s || '_pack', new.id, new.project_id, btrim(new.letter_no), new.recipient, new.subject, new.body);
    -- the term runs from the date of the letter, whatever date came with the request
    new.log := replace(new.log::text, '"auto"', to_json(r.no)::text)::jsonb; new.letter_no := r.no; new.letter_date := r.letter_date; new.due_on := ex_bd_add_workdays(new.project_id, r.letter_date, new.days);
  elsif new.remind_no is distinct from old.remind_no and new.remind_no <> '' then
    r := cor_step_letter(s || '_remind', new.id, new.project_id, btrim(new.remind_no), new.recipient, 'یادآوری: ' || new.subject,
      'مهلت اعلام نظر دربارهٔ مدارک زیر که برای آن مدیریت ارسال شده بود پایان یافته و پاسخی دریافت نشده است. خواهشمند است نظر خود را به تفکیک شمارهٔ مدرک، حداکثر ظرف ' || translate(greatest((new.rule->>'remind')::int, 1)::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹') || ' روز کاری از تاریخ این نامه اعلام فرمایید.',
      (select id from cor_letters where project_id = new.project_id and dir = 'out' and no = new.letter_no and status = 'issued' order by issued_at desc limit 1));
    new.log := replace(new.log::text, '"auto"', to_json(r.no)::text)::jsonb; new.remind_no := r.no;
  elsif new.status = 'void' and old.status <> 'void' then
    update cor_letters set status = 'void', void_reason = coalesce(new.log->-1->>'note', 'باطل شد') where source_module in (s || '_pack', s || '_remind') and source_id = new.id and status = 'issued';
  end if;
  return new;
end $f$;
create or replace function cor_design_release_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare s text := substr(tg_table_name, 4, 2); r cor_letters;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' and btrim(new.letter_no) <> '' then
    r := cor_step_letter(s || '_release', new.id, new.project_id, btrim(new.letter_no), new.recipient, 'ارسال مدارک مهرشدهٔ طراحی ' || case s when 'bd' then 'پایه' else 'تفصیلی' end || case when new.subject <> '' then ' — ' || new.subject else '' end,
      'به پیوست، ' || translate(jsonb_array_length(new.docs)::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹') || ' مدرک مهرشدهٔ طراحی مطابق فهرست زیر با کد بستهٔ ' || new.code || ' ارسال می‌شود. خواهشمند است از این پس همین ویرایش‌ها ملاک عمل باشد.' || case when new.replaces is not null then E'\nویرایش‌های پیشین این مدارک را که پیش‌تر ارسال شده است از گردش خارج فرمایید.' else '' end);
    new.letter_no := r.no; new.letter_date := r.letter_date;
  elsif tg_op = 'UPDATE' and new.status = 'void' and old.status <> 'void' then
    update cor_letters set status = 'void', void_reason = coalesce(nullif(new.reason, ''), 'باطل شد') where source_module = s || '_release' and source_id = new.id and status = 'issued';
  end if;
  return new;
end $f$;

-- both registers of documents: triggers, the narrower readers of the letters, and the letters of before
do $$ declare s text; begin
  foreach s in array array['bd', 'dd'] loop
    execute format('drop trigger if exists trg_cor_guard on ex_%1$s_letters; create trigger trg_cor_guard before update on ex_%1$s_letters for each row execute function cor_design_letter_trg()', s);
    execute format('drop trigger if exists trg_cor_file on ex_%1$s_letters; create trigger trg_cor_file after update or delete on ex_%1$s_letters for each row execute function cor_design_letter_trg()', s);
    execute format('drop trigger if exists trg_cor_pack on ex_%1$s_packs; create trigger trg_cor_pack before insert or update on ex_%1$s_packs for each row execute function cor_design_pack_trg()', s);
    execute format('drop trigger if exists trg_cor_release on ex_%1$s_releases; create trigger trg_cor_release before insert or update on ex_%1$s_releases for each row execute function cor_design_release_trg()', s);
    -- not every member of the project any more: who makes the documents, who decides on them, who reviews that round, and the people of the letters
    execute format('drop policy if exists ex_%1$s_letters_read on ex_%1$s_letters', s);
    execute format('create policy ex_%1$s_letters_read on ex_%1$s_letters for select to authenticated using (ex_can_view(project_id) and (ex_%1$s_can_approve(project_id) or (status = ''issued'' and (ex_%1$s_can_write(project_id) or ex_%1$s_is_reviewer(cycle_id) or cor_can(project_id, ''view'')))))', s);
    execute format('select cor_file_design(%2$L, id) from ex_%1$s_letters where status <> ''draft'' and not exists (select 1 from cor_letters c where c.source_module = %2$L and c.source_id = ex_%1$s_letters.id)', s, s || '_letter');
    execute format('insert into cor_letters (project_id, dir, source_module, source_id, status, no, letter_date, to_name, subject, body, from_name, file_bucket, file_path, created_by, issued_by, issued_at, void_reason)
      select project_id, ''out'', %2$L, id, case status when ''void'' then ''void'' else ''issued'' end, letter_no, letter_date, recipient, subject, body, sent_name, ''bd-files'', case when file_path not like ''demo/%%'' then file_path end, sent_by, sent_by, sent_at, case status when ''void'' then ''باطل شد'' else '''' end from ex_%1$s_packs k
      where not exists (select 1 from cor_letters c where (c.source_module = %2$L and c.source_id = k.id) or (c.project_id = k.project_id and c.dir = ''out'' and c.no = k.letter_no))', s, s || '_pack');
    execute format('insert into cor_letters (project_id, dir, source_module, source_id, status, no, letter_date, to_name, subject, from_name, file_bucket, created_by, issued_by, issued_at, void_reason)
      select project_id, ''out'', %2$L, id, case status when ''void'' then ''void'' else ''issued'' end, letter_no, letter_date, recipient, ''ارسال مدارک مهرشده — '' || code, created_name, ''bd-files'', created_by, created_by, created_at, reason from ex_%1$s_releases k
      where letter_no <> '''' and not exists (select 1 from cor_letters c where (c.source_module = %2$L and c.source_id = k.id) or (c.project_id = k.project_id and c.dir = ''out'' and c.no = k.letter_no))', s, s || '_release');
  end loop;
end $$;
-- the same readers for the files of those letters; every other file of the documents stays as it was
create or replace function cor_design_file_open(p_name text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select cor_file_ok(p_name, 'bd-files') or (ex_can_view(ex_afd_path_project(p_name)) and case
    when exists (select 1 from ex_bd_letters where file_path = p_name) then exists (select 1 from ex_bd_letters l where l.file_path = p_name and (ex_bd_can_approve(l.project_id) or (l.status = 'issued' and (ex_bd_can_write(l.project_id) or ex_bd_is_reviewer(l.cycle_id)))))
    when exists (select 1 from ex_dd_letters where file_path = p_name) then exists (select 1 from ex_dd_letters l where l.file_path = p_name and (ex_dd_can_approve(l.project_id) or (l.status = 'issued' and (ex_dd_can_write(l.project_id) or ex_dd_is_reviewer(l.cycle_id)))))
    else true end) $f$;
drop policy if exists bd_files_read on storage.objects;
create policy bd_files_read on storage.objects for select to authenticated using (bucket_id = 'bd-files' and cor_design_file_open(name));

-- ───────────── the office: the formal invitation of a meeting
create or replace function cor_meeting_mine(p_meeting uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and exists (select 1 from ofc_meetings m where m.id = p_meeting and ((m.scope = 'office' and ofc_role() is not null and (not m.confidential or ofc_role() in ('executive', 'admin') or m.created_by = auth.uid()))
    or (m.scope = 'personal' and (m.created_by = auth.uid() or auth.uid() in (m.chair_id, m.secretary_id))))) $f$;
create or replace function cor_invite_look(p_meeting uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when cor_meeting_mine(p_meeting) then jsonb_build_object(
    'signers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.user_id, 'name', coalesce(f.full_name, ''), 'title', p.sign_title) order by f.full_name), '[]') from cor_people p join profiles f on f.id = p.user_id where p.project_id is null and p.can_sign),
    'letter', (select jsonb_build_object('id', l.id, 'status', l.status, 'no', l.no, 'letter_date', l.letter_date, 'code', l.code, 'check', l.check_code, 'signer_id', l.signer_id, 'signer', coalesce((select full_name from profiles where id = l.signer_id), ''), 'from_name', l.from_name, 'from_title', l.from_title, 'note', l.return_note, 'body', l.body)
      from cor_letters l where l.about = 'ofc_meeting' and l.about_id = p_meeting and l.status <> 'void' order by l.created_at desc limit 1)) end $f$;
/* writes the letter, or writes it again as long as it is not signed, and lays it before the signer */
create or replace function cor_invite_save(p_meeting uuid, p_signer uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare m ofc_meetings; v_id uuid;
begin
  if not cor_meeting_mine(p_meeting) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into m from ofc_meetings where id = p_meeting for update;
  if m.status in ('cancelled', 'done') then raise exception 'letter_locked'; end if;
  if not exists (select 1 from cor_people where user_id = p_signer and can_sign and project_id is null) then raise exception 'signer_not_allowed'; end if;
  if btrim(coalesce(p->>'subject', '')) = '' or btrim(coalesce(p->>'body', '')) = '' then raise exception 'letter_incomplete'; end if;
  select id into v_id from cor_letters where about = 'ofc_meeting' and about_id = p_meeting and status in ('draft', 'to_sign') order by created_at desc limit 1 for update;
  if v_id is null then insert into cor_letters (dir, about, about_id) values ('out', 'ofc_meeting', p_meeting) returning id into v_id; insert into cor_events (letter_id, step) values (v_id, 'create'); end if;
  update cor_letters set status = 'to_sign', signer_id = p_signer, to_honor = '', to_name = btrim(coalesce(p->>'to', '')), subject = btrim(p->>'subject'), body = p->>'body', cc = coalesce(p->>'cc', ''), secret = m.confidential, return_note = '', updated_at = now() where id = v_id;
  insert into cor_events (letter_id, step) values (v_id, 'send');
  return v_id;
end $f$;

-- ───────────── where a letter's number was written down. Runs with the reader's own rights: it only shows what they may open anyway
create or replace function cor_uses(p_letter uuid) returns table (kind text, title text, on_date date) language plpgsql stable set search_path to 'public' as $f$
#variable_conflict use_column
declare l cor_letters; k text[];
begin
  select * into l from cor_letters where id = p_letter;
  k := array_remove(array_remove(array[l.no, nullif(l.their_no, '')], null), '');
  if l.id is null or l.project_id is null or cardinality(k) = 0 then return; end if;
  return query
    select 'claim', c.claim_number || ' · ' || c.title, c.submitted_date from fin_claims c join fin_contracts q on q.id = c.contract_id where q.master_project_id = l.project_id and c.correspondence_ref = any (k)
    union all select 'delay', r.report_no || coalesce(' · ' || nullif(s.description, ''), ''), s.notice_date from ex_report_stoppages s join ex_reports r on r.id = s.report_id where r.project_id = l.project_id and s.notice_ref = any (k)
    union all select 'change', c.cr_number || ' · ' || c.title, s.reference_date from cm_request_steps s join chg_change_requests c on c.id = s.request_id where c.master_project_id = l.project_id and s.reference_no = any (k)
    union all select 'change', c.cr_number || ' · ' || c.title, null::date from cm_exceptions s join chg_change_requests c on c.id = s.request_id where c.master_project_id = l.project_id and s.evidence_ref = any (k)
    union all select 'quote', q.supplier, null::date from mtl_quotes q where q.master_project_id = l.project_id and q.letter_no = any (k)
    union all select 'inquiry', i.letter_no || ' · ' || i.subject, i.reply_date from mtl_inquiries i where i.master_project_id = l.project_id and i.reply_no = any (k)
    limit 50;
end $f$;

do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('cor_signer_title', 'cor_source_number', 'cor_step_letter', 'cor_source_paper', 'cor_source_file', 'cor_file_design', 'cor_design_letter_trg', 'cor_design_pack_trg', 'cor_design_release_trg', 'cor_design_file_open', 'cor_meeting_mine', 'cor_invite_look', 'cor_invite_save', 'cor_uses') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n in ('cor_source_number', 'cor_source_paper', 'cor_source_file', 'cor_design_file_open', 'cor_invite_look', 'cor_invite_save', 'cor_uses') then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
