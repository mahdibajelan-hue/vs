-- The letters of material control enter the register: the app numbers them at issue, only an authorised signer issues them, and the issued paper is filed under «مکاتبات».
-- Their readers narrow from every member of the project to the people of material control and of the letters. Undo: rollback/002_material_letters.sql.

create or replace function mtl_has_role(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select is_admin_user() or exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active) $f$;
create or replace function mtl_only_contractor(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select not is_admin_user() and coalesce((select bool_and(role = 'contractor') from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active), false) $f$;
drop policy if exists mtl_letters_sel on mtl_letters;
create policy mtl_letters_sel on mtl_letters for select to authenticated using ((mtl_has_role(master_project_id) or cor_can(master_project_id, 'view'))
  and (status = 'issued' or mtl_allows(master_project_id, 'decide_discrepancy') or mtl_allows(master_project_id, 'approve_change')));
-- the inquiry goes to the employer's own stores: not for the contractor
drop policy if exists mtl_inquiries_sel on mtl_inquiries;
create policy mtl_inquiries_sel on mtl_inquiries for select to authenticated using (((mtl_has_role(master_project_id) and not mtl_only_contractor(master_project_id)) or cor_can(master_project_id, 'view')) and (status <> 'draft' or mtl_inquiry_can(master_project_id)));
-- the same for the files of those letters
create or replace function mtl_file_open(p_name text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select case when exists (select 1 from mtl_inquiries i where p_name = i.file_path or i.attachments @> jsonb_build_array(jsonb_build_object('path', p_name)) or i.reply_files @> jsonb_build_array(jsonb_build_object('path', p_name)))
      then (mtl_has_role(mtl_file_project(p_name)) and not mtl_only_contractor(mtl_file_project(p_name))) or cor_can(mtl_file_project(p_name), 'view') or cor_file_ok(p_name, 'mtl-docs')
    when exists (select 1 from mtl_letters l where p_name = l.file_path or l.attachments @> jsonb_build_array(jsonb_build_object('path', p_name)))
      then mtl_has_role(mtl_file_project(p_name)) or cor_can(mtl_file_project(p_name), 'view') or cor_file_ok(p_name, 'mtl-docs')
    else is_admin_user() or rasta_user_can_access_master_project(mtl_file_project(p_name)) end $f$;
drop policy if exists mtl_docs_read on storage.objects;
create policy mtl_docs_read on storage.objects for select to authenticated using (bucket_id = 'mtl-docs' and mtl_file_open(name));

-- the number of a letter about to be issued: fixed on it and on its row in the register; asking again gives the same one
create or replace function cor_source_number(p_module text, p_source uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare v_project uuid; v_status text; v_id uuid; r cor_letters;
begin
  if p_module = 'mtl_letter' then select master_project_id, status into v_project, v_status from mtl_letters where id = p_source and kind <> 'record' for update;
  elsif p_module = 'mtl_inquiry' then select master_project_id, status into v_project, v_status from mtl_inquiries where id = p_source for update;
  end if;
  if v_project is null then raise exception 'not_found'; end if;
  if v_status <> 'draft' then raise exception 'letter_issued'; end if;
  if not mtl_allows(v_project, 'approve_change') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not cor_can(v_project, 'sign') then raise exception 'signer_only' using errcode = '42501'; end if;
  select id into v_id from cor_letters where source_module = p_module and source_id = p_source;
  if v_id is null then insert into cor_letters (project_id, dir, source_module, source_id) values (v_project, 'out', p_module, p_source) returning id into v_id; end if;
  perform cor_give_number(v_id);
  update cor_letters set status = 'draft', signer_id = auth.uid(), created_by = auth.uid(), letter_date = cor_today(), from_name = coalesce((select full_name from profiles where id = auth.uid()), ''),
    from_title = coalesce((select nullif(sign_title, '') from cor_people where user_id = auth.uid() and can_sign and (project_id is null or project_id = v_project) order by project_id nulls last limit 1), '') where id = v_id returning * into r;
  if p_module = 'mtl_letter' then update mtl_letters set letter_no = r.no, letter_date = r.letter_date, signer_name = r.from_name, signer_title = coalesce(nullif(r.from_title, ''), signer_title) where id = p_source;
  else update mtl_inquiries set letter_no = r.no, letter_date = r.letter_date, signer_name = r.from_name, signer_title = coalesce(nullif(r.from_title, ''), signer_title) where id = p_source; end if;
  return jsonb_build_object('no', r.no, 'letter_date', r.letter_date, 'code', r.code, 'check', r.check_code, 'from_name', r.from_name, 'from_title', r.from_title);
end $f$;

-- the row in the register follows the letter
create or replace function cor_file_material(p_module text, p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare x record; v_id uuid;
begin
  if p_module = 'mtl_letter' then
    select master_project_id pid, kind, letter_no, letter_date, recipient, cc, subject, body, signer_name, signer_title, reply_by, attachments, file_path, created_by, issued_by, issued_at, created_at, '' reply_no, null::date reply_date into x from mtl_letters where id = p_id and status = 'issued';
  else select master_project_id pid, 'inquiry' kind, letter_no, letter_date, recipient, cc, subject, body, signer_name, signer_title, reply_by, attachments, file_path, created_by, issued_by, issued_at, created_at, reply_no, reply_date into x from mtl_inquiries where id = p_id and status <> 'draft'; end if;
  if x.pid is null then return; end if;
  select id into v_id from cor_letters where source_module = p_module and source_id = p_id;
  if v_id is null then insert into cor_letters (project_id, dir, source_module, source_id, no, created_by) values (x.pid, case when x.kind = 'record' then 'in' else 'out' end, p_module, p_id, case when x.kind = 'record' then null else x.letter_no end, x.created_by) returning id into v_id; end if;
  update cor_letters set status = case when x.kind = 'record' then 'registered' else 'issued' end, letter_date = x.letter_date, their_no = case when x.kind = 'record' then x.letter_no else '' end, their_date = case when x.kind = 'record' then x.letter_date end,
    to_name = split_part(x.recipient, E'\n', 1), to_title = coalesce(nullif(regexp_replace(x.recipient, E'^[^\n]*\n?', ''), ''), ''), from_name = x.signer_name, from_title = x.signer_title, cc = x.cc, subject = x.subject, body = x.body,
    reply_by = case when x.reply_no <> '' or x.reply_date is not null then null else x.reply_by end, attachments = x.attachments, file_bucket = 'mtl-docs', file_path = coalesce(x.file_path, case when x.kind = 'record' then x.attachments->0->>'path' end), issued_by = coalesce(x.issued_by, x.created_by), issued_at = coalesce(x.issued_at, x.created_at) where id = v_id;
end $f$;
create or replace function cor_material_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op = 'DELETE' then   -- a removed record or draft; a number that was already given stays in the register as void
    update cor_letters set status = 'void', void_reason = 'پیش‌نویس حذف شد', source_id = null where source_module = tg_argv[0] and source_id = old.id and seq is not null;
    delete from cor_letters where source_module = tg_argv[0] and source_id = old.id; return old;
  end if;
  if tg_when = 'BEFORE' then
    if old.status = 'draft' and new.status in ('issued','sent') and to_jsonb(new)->>'kind' is distinct from 'record'
      and not exists (select 1 from cor_letters where source_module = tg_argv[0] and source_id = new.id and no = new.letter_no and signer_id = auth.uid()) then raise exception 'number_first'; end if;
    return new;
  end if;
  perform cor_file_material(tg_argv[0], new.id);
  return new;
end $f$;
drop trigger if exists trg_cor_guard on mtl_letters; create trigger trg_cor_guard before update on mtl_letters for each row execute function cor_material_trg('mtl_letter');
drop trigger if exists trg_cor_guard on mtl_inquiries; create trigger trg_cor_guard before update on mtl_inquiries for each row execute function cor_material_trg('mtl_inquiry');
drop trigger if exists trg_cor_file on mtl_letters; create trigger trg_cor_file after insert or update or delete on mtl_letters for each row execute function cor_material_trg('mtl_letter');
drop trigger if exists trg_cor_file on mtl_inquiries; create trigger trg_cor_file after insert or update or delete on mtl_inquiries for each row execute function cor_material_trg('mtl_inquiry');
-- the letters issued before the register keep the numbers they were sent with
select cor_file_material('mtl_letter', id) from mtl_letters where status = 'issued' and not exists (select 1 from cor_letters c where c.source_module = 'mtl_letter' and c.source_id = mtl_letters.id);
select cor_file_material('mtl_inquiry', id) from mtl_inquiries where status <> 'draft' and not exists (select 1 from cor_letters c where c.source_module = 'mtl_inquiry' and c.source_id = mtl_inquiries.id);

revoke all on function mtl_has_role(uuid), mtl_only_contractor(uuid), mtl_file_open(text), cor_source_number(text, uuid), cor_file_material(text, uuid), cor_material_trg() from public, anon, authenticated;
grant execute on function mtl_has_role(uuid), mtl_only_contractor(uuid), mtl_file_open(text), cor_source_number(text, uuid) to authenticated;
