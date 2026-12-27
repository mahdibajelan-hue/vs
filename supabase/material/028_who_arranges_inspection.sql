/*
  Who hires and pays the third-party inspector, as the contract of each project says:
    contractor (the usual contract): the contractor calls the inspector and pays; no letter goes to the consultant for a
      decision, only a copy, and the consultant says whether they will attend;
    consultant: the contractor asks, the consultant calls the inspector (the way of 021 and 026).
  One piece of goods may go the other way (mtl_dossiers.arranger). What was asked before keeps the way it was asked in.
  The report is read by the consultant in both ways: the one who pays the inspector does not accept the goods.
*/
create table if not exists mtl_tpi_rules (project_id uuid primary key references master_projects (id) on delete cascade, arranger text not null check (arranger in ('contractor','consultant')), note text not null default '', by uuid default auth.uid(), at timestamptz not null default now());
alter table mtl_tpi_rules enable row level security;
revoke all on mtl_tpi_rules from public, anon, authenticated;
alter table mtl_dossiers add column if not exists arranger text check (arranger in ('contractor','consultant')); -- null: as the project
alter table mtl_inspections add column if not exists arranger text not null default 'consultant' check (arranger in ('contractor','consultant')),
  add column if not exists attend boolean, add column if not exists attend_note text not null default '', add column if not exists attend_by uuid, add column if not exists attend_at timestamptz; -- the consultant's answer to the copy
alter table mtl_inspectors add column if not exists by_side text not null default 'consultant';

create or replace function mtl_tpi_by(p_project uuid, p_dossier uuid default null) returns text language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select arranger from mtl_dossiers where id = p_dossier), (select arranger from mtl_tpi_rules where project_id = p_project), 'contractor') $f$;
create or replace function mtl_tpi_can(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select is_admin_user() or mtl_side(p_project, 'manager') or exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role = 'manager') $f$;
create or replace function mtl_tpi_rule(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not mtl_dossier_sees(p_project) then return null; end if;
  return jsonb_build_object('arranger', mtl_tpi_by(p_project), 'can', mtl_tpi_can(p_project), 'set', false) || coalesce((select jsonb_build_object('set', true, 'note', note, 'by', mtl_who(by), 'at', at) from mtl_tpi_rules where project_id = p_project), '{}');
end $f$;
create or replace function mtl_tpi_rule_save(p_project uuid, p_arranger text, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or not mtl_tpi_can(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if coalesce(p_arranger, '') not in ('contractor','consultant') then raise exception 'invalid_kind'; end if;
  insert into mtl_tpi_rules (project_id, arranger, note) values (p_project, p_arranger, btrim(coalesce(p_note, '')))
    on conflict (project_id) do update set arranger = excluded.arranger, note = excluded.note, by = auth.uid(), at = now();
  -- a request nobody has acted on follows the new rule
  perform set_config('mtl.dos', '1', true);
  update mtl_inspections i set arranger = mtl_tpi_by(p_project, i.dossier_id) where master_project_id = p_project and status in ('requested','returned');
  perform set_config('mtl.dos', '', true);
end $f$;
/* the exception for one piece of goods; '' : as the project. Not by the contractor */
create or replace function mtl_tpi_dossier(p_id uuid, p_arranger text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_id);
begin
  if not (mtl_tpi_can(d.master_project_id) or mtl_side(d.master_project_id, 'employer') or mtl_side(d.master_project_id, 'consultant')) then raise exception 'side_consultant' using errcode = '42501'; end if;
  if coalesce(p_arranger, '') not in ('','contractor','consultant') then raise exception 'invalid_kind'; end if;
  if d.arranger is not distinct from nullif(p_arranger, '') then return; end if;
  update mtl_dossiers set arranger = nullif(p_arranger, '') where id = p_id;
  perform set_config('mtl.dos', '1', true);
  update mtl_inspections set arranger = mtl_tpi_by(d.master_project_id, p_id) where dossier_id = p_id and status in ('requested','returned');
  perform set_config('mtl.dos', '', true);
  perform mtl_dossier_note(p_id, 'arranger', null, case p_arranger when 'contractor' then 'بازرس این کالا را پیمانکار می‌گیرد' when 'consultant' then 'بازرس این کالا را مشاور می‌گیرد' else 'بازرس این کالا طبق تنظیم پروژه' end);
end $f$;

/* the inspectors are named by the one who hires them */
create or replace function mtl_inspector_hand(p_project uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when mtl_side(p_project, 'consultant') or mtl_can_configure() then 'consultant'
    when mtl_side(p_project, 'contractor') and (mtl_tpi_by(p_project) = 'contractor' or exists (select 1 from mtl_dossiers where master_project_id = p_project and status = 'open' and arranger = 'contractor')) then 'contractor' end $f$;
do $$ declare r record; d text; begin
  for r in select * from (values
    ('mtl_inspector_save(uuid,jsonb)', $x$if not (mtl_side(p_project, 'consultant') or mtl_can_configure()) then$x$,
      $x$if mtl_inspector_hand(p_project) is null or (mtl_inspector_hand(p_project) = 'contractor' and exists (select 1 from mtl_inspectors where project_id = p_project and user_id = v_user and by_side <> 'contractor')) then$x$),
    ('mtl_inspector_save(uuid,jsonb)', 'agency, active, valid_until) values (p_project,', 'agency, active, valid_until, by_side) values (p_project,'),
    ('mtl_inspector_save(uuid,jsonb)', $x$nullif(p->>'valid_until', '')::date)$x$, $x$nullif(p->>'valid_until', '')::date, mtl_inspector_hand(p_project))$x$),
    ('mtl_inspector_people(uuid,text)', $x$if not (mtl_side(p_project, 'consultant') or mtl_can_configure()) then$x$, 'if mtl_inspector_hand(p_project) is null then'),
    -- the request of the contractor; with an inspector in it, it is an invitation at once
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
    -- goods without a file (021)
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
    if position(r.b in d) > 0 then continue; end if;
    if position(r.a in d) = 0 then raise exception '% is not the expected version: %', r.fn, left(r.a, 60); end if;
    execute replace(d, r.a, r.b);
  end loop;
end $$;
do $$ declare f text; begin
  foreach f in array array['mtl_tpi_by(uuid,uuid)','mtl_tpi_can(uuid)','mtl_inspector_hand(uuid)','mtl_tpi_rule(uuid)','mtl_tpi_rule_save(uuid,text,text)','mtl_tpi_dossier(uuid,text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f ~ '^mtl_tpi_(rule|dossier)' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
