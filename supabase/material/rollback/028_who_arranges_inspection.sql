-- Undo of 028: the consultant calls the inspector everywhere. What was asked and answered stays in its columns; an open request goes to the consultant.
do $$ declare r record; d text; begin
  for r in select * from (values
    ('mtl_inspector_save(uuid,jsonb)', $x$if not (mtl_side(p_project, 'consultant') or mtl_can_configure()) then$x$,
      $x$if mtl_inspector_hand(p_project) is null or (mtl_inspector_hand(p_project) = 'contractor' and exists (select 1 from mtl_inspectors where project_id = p_project and user_id = v_user and by_side <> 'contractor')) then$x$),
    ('mtl_inspector_save(uuid,jsonb)', 'agency, active, valid_until) values (p_project,', 'agency, active, valid_until, by_side) values (p_project,'),
    ('mtl_inspector_save(uuid,jsonb)', $x$nullif(p->>'valid_until', '')::date)$x$, $x$nullif(p->>'valid_until', '')::date, mtl_inspector_hand(p_project))$x$),
    ('mtl_inspector_people(uuid,text)', $x$if not (mtl_side(p_project, 'consultant') or mtl_can_configure()) then$x$, 'if mtl_inspector_hand(p_project) is null then'),
    ('mtl_dossier_request(uuid,uuid,jsonb)', $x$update mtl_inspections set status = 'requested', point_ids$x$, $x$update mtl_inspections set status = 'requested', arranger = mtl_tpi_by(d.master_project_id, d.id), attend = null, attend_note = '', attend_by = null, attend_at = null, point_ids$x$),
    ('mtl_dossier_request(uuid,uuid,jsonb)', '  return v_id;', $x$  if nullif(p->>'inspector', '') is not null and mtl_tpi_by(d.master_project_id, d.id) = 'contractor' then
    perform mtl_visit_step(v_id, 'assign', jsonb_build_object('inspector', p->>'inspector', 'agreed_on', p->>'wanted_on', 'note', coalesce(p->>'call_note', '')));
  end if;
  return v_id;$x$),
    ('mtl_visit_step(uuid,text,jsonb)', $x$else perform mtl_need_side(d.master_project_id, 'consultant'); end if;$x$, $x$elsif p_step = 'assign' then perform mtl_need_side(d.master_project_id, i.arranger);
  else perform mtl_need_side(d.master_project_id, 'consultant'); end if;
  -- the contractor's own call is not a letter to be sent back
  if p_step = 'return' and i.arranger = 'contractor' and i.mode = 'visit' then raise exception 'copy_only'; end if;$x$),
    ('mtl_visit_step(uuid,text,jsonb)', $x$not mtl_side(d.master_project_id, 'consultant') then raise exception 'not_pending'$x$, $x$not mtl_side(d.master_project_id, i.arranger) then raise exception 'not_pending'$x$),
    ('mtl_visit_step(uuid,text,jsonb)', $x$payer = coalesce(nullif(p->>'payer', ''), 'contractor') where$x$, $x$payer = case when i.arranger = 'contractor' then 'contractor' else coalesce(nullif(p->>'payer', ''), 'consultant') end, attend = null, attend_note = '', attend_by = null, attend_at = null where$x$),
    ('mtl_visit_step(uuid,text,jsonb)', $x$  else raise exception 'invalid_kind'; end if;$x$, $x$  elsif p_step = 'attend' then
    if i.status <> 'assigned' or i.arranger <> 'contractor' then raise exception 'not_pending'; end if;
    perform set_config('mtl.dos', '1', true);
    update mtl_inspections set attend = coalesce((p->>'attend')::boolean, false), attend_note = v_note, attend_by = auth.uid(), attend_at = now() where id = p_id;
  else raise exception 'invalid_kind'; end if;$x$),
    ('mtl_dossier_get(uuid)', $x$jsonb_build_object('requested_name', mtl_who(v.requested_by),$x$, $x$jsonb_build_object('attend_name', mtl_who(v.attend_by), 'requested_name', mtl_who(v.requested_by),$x$),
    ('mtl_dossier_get(uuid)', $x$return to_jsonb(d) || jsonb_build_object($x$, $x$return to_jsonb(d) || jsonb_build_object('tpi', mtl_tpi_by(v_pr, d.id), $x$),
    ('mtl_dossier_setup(uuid)', $x$jsonb_build_object('can_make',$x$, $x$jsonb_build_object('tpi', mtl_tpi_by(p_project), 'can_make',$x$),
    ('mtl_dossier_tasks(uuid)', $x$when 'requested' then 'بررسی درخواست و تخصیص بازرس'$x$, $x$when 'requested' then case when v.mode = 'docs' then 'بررسی مدارک' when v.arranger = 'contractor' then 'بازرس را تعیین و دعوت کنید' else 'بررسی درخواست و تخصیص بازرس' end$x$),
    ('mtl_dossier_tasks(uuid)', $x$((v.status in ('requested','reported') and is_s)$x$, $x$((v.status = 'reported' and is_s) or (v.status = 'requested' and case when v.arranger = 'contractor' and v.mode = 'visit' then is_c else is_s end)$x$),
    ('mtl_dossier_tasks(uuid)', $x$        union all select 'waiver',$x$, $x$        union all select 'copy', 'c' || v.id || v.agreed_on, 'رونوشت جهت اطلاع: پیمانکار بازرسی ' || v.req_no || ' را هماهنگ کرد؛ اگر می‌خواهید شرکت کنید اعلام کنید', coalesce(v.requested_at, now())
          from mtl_inspections v where v.dossier_id = d.id and v.status = 'assigned' and v.arranger = 'contractor' and v.attend_at is null and v.agreed_on >= (now() at time zone 'Asia/Tehran')::date and is_s
        union all select 'waiver',$x$),
    ('mtl_dossier_tasks(uuid)', $x$'severity', case when g.at$x$, $x$'severity', case when g.kind = 'copy' then 'info' when g.at$x$),
    ('mtl_inspection_save(uuid,uuid,jsonb)', $x$update mtl_inspections set req_no = v_no, status = 'requested',$x$, $x$update mtl_inspections set req_no = v_no, status = 'requested', arranger = mtl_tpi_by(p_project), attend = null, attend_note = '', attend_by = null, attend_at = null,$x$),
    ('mtl_inspection_step(uuid,text,jsonb)', $x$when 'assign' then mtl_allows(v_pr, 'decide_discrepancy') when 'return' then mtl_allows(v_pr, 'decide_discrepancy')$x$,
      $x$when 'assign' then case when i.arranger = 'contractor' then mtl_allows(v_pr, 'submit_stage') or mtl_allows(v_pr, 'edit_packages') else mtl_allows(v_pr, 'decide_discrepancy') end
    when 'attend' then i.arranger = 'contractor' and mtl_allows(v_pr, 'decide_discrepancy') when 'return' then i.arranger = 'consultant' and mtl_allows(v_pr, 'decide_discrepancy')$x$),
    ('mtl_inspection_step(uuid,text,jsonb)', $x$when 'report' then mtl_allows(v_pr, 'inspect') or$x$, $x$when 'report' then (i.arranger = 'contractor' and (mtl_allows(v_pr, 'submit_stage') or mtl_allows(v_pr, 'edit_packages'))) or mtl_allows(v_pr, 'inspect') or$x$),
    ('mtl_inspection_step(uuid,text,jsonb)', $x$payer = coalesce(nullif(p->>'payer', ''), 'contractor') where$x$, $x$payer = case when i.arranger = 'contractor' then 'contractor' else coalesce(nullif(p->>'payer', ''), 'consultant') end, attend = null, attend_note = '', attend_by = null, attend_at = null where$x$),
    ('mtl_inspection_step(uuid,text,jsonb)', $x$  elsif p_step = 'return' then$x$, $x$  elsif p_step = 'attend' then
    if i.status <> 'assigned' then raise exception 'not_pending'; end if;
    update mtl_inspections set attend = coalesce((p->>'attend')::boolean, false), attend_note = v_note, attend_by = auth.uid(), attend_at = now() where id = p_id;
  elsif p_step = 'return' then$x$)
  ) v(fn, a, b) loop
    d := pg_get_functiondef(r.fn::regprocedure);
    execute replace(d, r.b, r.a);
  end loop;
end $$;
select set_config('mtl.dos', '1', false);
update mtl_inspections set arranger = 'consultant' where status in ('requested','returned','assigned');
select set_config('mtl.dos', '', false);
drop function if exists mtl_inspector_hand(uuid), mtl_tpi_rule(uuid), mtl_tpi_rule_save(uuid, text, text), mtl_tpi_dossier(uuid, text), mtl_tpi_can(uuid), mtl_tpi_by(uuid, uuid);
