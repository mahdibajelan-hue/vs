-- «مکاتبات», every paper that goes between the parties has a number of the register and can be checked by anyone who holds it.
-- A transmittal of design documents is entered as a received letter the moment it is issued: register number, sender, its own code as the sender's number. The person who issues it needs no role in the
-- correspondence: nothing is signed for the employer here. Withdrawn or refused, its entry is void.
-- The public check (QR code) now also answers for received letters. Requests of third-party inspection and of tests of employer goods get the light mark of authenticity.
-- Needs 001-003, execution/074 and 085, esign/005, material/020, 021 and 024. Idempotent. Undo: rollback/004_transmittals.sql.

create or replace function cor_file_transmittal(p_module text, p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare t record; v_id uuid; v_org text; s text := left(p_module, 2);
begin
  execute format('select id, project_id, code, subject, note, status, reason, issued_on, issued_by, issued_at from %I where id = $1', 'ex_' || s || '_transmittals') into t using p_id;
  if t.id is null then return; end if;
  select id into v_id from cor_letters where source_module = p_module and source_id = p_id;
  if v_id is null then
    if t.status in ('refused', 'withdrawn') then return; end if;
    -- basic design comes from the consultant, detailed design from the contractor
    select o.name into v_org from master_projects p join organizations o on o.id = case s when 'bd' then p.consultant_org_id else p.contractor_org_id end where p.id = t.project_id;
    insert into cor_letters (project_id, dir, source_module, source_id, letter_date, from_org, from_name, subject, body, their_no, their_date, file_bucket, created_by)
      values (t.project_id, 'in', p_module, p_id, t.issued_on, coalesce(v_org, case s when 'bd' then 'مشاور طراح' else 'پیمانکار' end), coalesce((select full_name from profiles where id = t.issued_by), ''),
        'ترانسمیتال ' || t.code || case when t.subject <> '' then ' — ' || t.subject else '' end, t.note, t.code, t.issued_on, 'bd-files', t.issued_by) returning id into v_id;
    perform cor_give_number(v_id);
    update cor_letters set status = 'registered', issued_by = t.issued_by, issued_at = t.issued_at where id = v_id;
    insert into cor_events (letter_id, step, by_user) values (v_id, 'register', t.issued_by);
  elsif t.status in ('refused', 'withdrawn') then
    update cor_letters set status = 'void', void_reason = coalesce(nullif(t.reason, ''), case t.status when 'refused' then 'پذیرفته نشد' else 'پس گرفته شد' end), updated_at = now() where id = v_id and status <> 'void';
  end if;
end $f$;
create or replace function cor_transmittal_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare m text := substr(tg_table_name, 4, 2) || '_transmittal';
begin
  if tg_op = 'DELETE' then update cor_letters set status = 'void', void_reason = 'ترانسمیتال حذف شد', source_id = null where source_module = m and source_id = old.id; return old; end if;
  perform cor_file_transmittal(m, new.id); return new;
end $f$;

-- number and code for the printed paper of such a record, to whoever may open the record
create or replace function cor_mark(p_module text, p_source uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('no', l.no, 'code', l.code, 'check', l.check_code) from cor_letters l where l.source_module = p_module and l.source_id = p_source and l.no is not null and l.status in ('issued', 'registered', 'void')
    and (cor_sees(l.id) or (p_module ~ '^(bd|dd)_(transmittal|pack|release)$' and ex_can_view(l.project_id))) limit 1 $f$;

create or replace function cor_look(p_code text, p_check text default null) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select jsonb_build_object('found', true, 'dir', l.dir, 'status', case l.status when 'registered' then 'issued' else l.status end, 'no', l.no, 'date', l.letter_date, 'sha', l.file_sha)
    || case when not l.secret and l.check_code = upper(btrim(coalesce(p_check, ''))) then jsonb_build_object('subject', l.subject, 'their_no', l.their_no, 'to', concat_ws('، ', nullif(btrim(concat_ws(' ', nullif(l.to_honor, ''), nullif(l.to_name, ''))), ''), nullif(l.to_title, ''), nullif(l.to_org, '')),
        'from', concat_ws('، ', nullif(l.from_name, ''), nullif(l.from_title, ''), nullif(l.from_org, '')), 'project', (select official_name from master_projects where id = l.project_id)) else '{}'::jsonb end
    from cor_letters l where l.code = upper(btrim(p_code)) and (l.dir = 'out' and l.status in ('issued','void') or l.dir = 'in' and l.no is not null and l.status in ('registered','void'))), jsonb_build_object('found', false));
$f$;

do $$ declare s text; x uuid; begin
  foreach s in array array['bd', 'dd'] loop
    execute format('drop trigger if exists trg_cor_transmittal on ex_%1$s_transmittals; create trigger trg_cor_transmittal after insert or update of status or delete on ex_%1$s_transmittals for each row execute function cor_transmittal_trg()', s);
    -- the transmittals of before, in the order they were issued
    for x in execute format('select id from ex_%s_transmittals order by issued_at, no', s) loop perform cor_file_transmittal(s || '_transmittal', x); end loop;
  end loop;
end $$;

-- ───────────── the light mark of the two requests that go to somebody outside
do $$ declare d text := pg_get_functiondef('public.esg_light_now(text,uuid)'::regprocedure); a text := E'  end if;\n  return o;'; begin
  if position('mtl_inspections' in d) = 0 then
    if position(a in d) = 0 then raise exception 'esg_light_now is not the expected version'; end if;
    execute replace(d, a, $x$  elsif p_table = 'mtl_inspections' then
    select jsonb_build_object('title', 'درخواست بازرسی شخص ثالث ' || i.req_no, 'view', rasta_user_can_access_master_project(i.master_project_id),
        'signed', jsonb_build_array(jsonb_build_object('role', 'درخواست‌کننده', 'name', (select full_name from profiles where id = i.requested_by), 'at', i.requested_at)),
        'sha256', esg_sha256(concat_ws('|', i.id, i.req_no, i.items::text, i.itp_ref, i.itp_clause, i.point, i.scope, i.manufacturer, i.place, i.contact, i.wanted_on, i.wanted_time, i.wanted_days, i.standards)))
      into o from mtl_inspections i where i.id = p_id and i.status not in ('returned', 'cancelled');
  elsif p_table = 'mtl_employer_tests' then
    select jsonb_build_object('title', 'درخواست آزمایش کالای کارفرما ' || t.test_no, 'view', rasta_user_can_access_master_project(t.master_project_id),
        'signed', jsonb_build_array(jsonb_build_object('role', 'درخواست‌کننده', 'name', (select full_name from profiles where id = t.requested_by), 'at', t.created_at)),
        'sha256', esg_sha256(concat_ws('|', t.id, t.test_no, t.kinds::text, t.requested_on, t.due_on, t.scope)))
      into o from mtl_employer_tests t where t.id = p_id and t.status <> 'cancelled';
$x$ || a);
  end if;
end $$;

revoke all on function cor_file_transmittal(text, uuid), cor_transmittal_trg(), cor_mark(text, uuid) from public, anon, authenticated;
grant execute on function cor_mark(text, uuid) to authenticated;
notify pgrst, 'reload schema';
