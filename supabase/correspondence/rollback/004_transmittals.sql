-- Undo of 004: transmittals are no longer entered in the register (their entries go), the public check answers for sent letters only, the two requests lose their mark.
do $$ declare s text; begin foreach s in array array['bd', 'dd'] loop execute format('drop trigger if exists trg_cor_transmittal on ex_%s_transmittals', s); end loop; end $$;
drop function if exists cor_transmittal_trg(), cor_file_transmittal(text, uuid), cor_mark(text, uuid);
delete from cor_letters where source_module ~ '^(bd|dd)_transmittal$';
create or replace function cor_look(p_code text, p_check text default null) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select jsonb_build_object('found', true, 'status', l.status, 'no', l.no, 'date', l.letter_date, 'sha', l.file_sha)
    || case when not l.secret and l.check_code = upper(btrim(coalesce(p_check, ''))) then jsonb_build_object('subject', l.subject, 'to', concat_ws('، ', nullif(btrim(concat_ws(' ', nullif(l.to_honor, ''), nullif(l.to_name, ''))), ''), nullif(l.to_title, ''), nullif(l.to_org, '')), 'from', concat_ws('، ', nullif(l.from_name, ''), nullif(l.from_title, '')), 'project', (select official_name from master_projects where id = l.project_id)) else '{}'::jsonb end
    from cor_letters l where l.code = upper(btrim(p_code)) and l.dir = 'out' and l.status in ('issued','void')), jsonb_build_object('found', false));
$f$;
do $$ declare d text := pg_get_functiondef('public.esg_light_now(text,uuid)'::regprocedure); begin
  execute replace(d, $x$  elsif p_table = 'mtl_inspections' then
    select jsonb_build_object('title', 'درخواست بازرسی شخص ثالث ' || i.req_no, 'view', rasta_user_can_access_master_project(i.master_project_id),
        'signed', jsonb_build_array(jsonb_build_object('role', 'درخواست‌کننده', 'name', (select full_name from profiles where id = i.requested_by), 'at', i.requested_at)),
        'sha256', esg_sha256(concat_ws('|', i.id, i.req_no, i.items::text, i.itp_ref, i.itp_clause, i.point, i.scope, i.manufacturer, i.place, i.contact, i.wanted_on, i.wanted_time, i.wanted_days, i.standards)))
      into o from mtl_inspections i where i.id = p_id and i.status not in ('returned', 'cancelled');
  elsif p_table = 'mtl_employer_tests' then
    select jsonb_build_object('title', 'درخواست آزمایش کالای کارفرما ' || t.test_no, 'view', rasta_user_can_access_master_project(t.master_project_id),
        'signed', jsonb_build_array(jsonb_build_object('role', 'درخواست‌کننده', 'name', (select full_name from profiles where id = t.requested_by), 'at', t.created_at)),
        'sha256', esg_sha256(concat_ws('|', t.id, t.test_no, t.kinds::text, t.requested_on, t.due_on, t.scope)))
      into o from mtl_employer_tests t where t.id = p_id and t.status <> 'cancelled';
$x$, '');
end $$;
notify pgrst, 'reload schema';
