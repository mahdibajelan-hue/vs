/*
  Who may open the file of the goods and prepare its ITP. 026 left it to the contractor and the consultant alone, so the
  employer and the administrator who set the project up had no button and no reason why.
  Preparing is not approving: review stays with the consultant, approval with the employer, a waiver with the consultant
  and the project manager, and nobody approves what they sent themselves.
*/
create or replace function mtl_side(p_project uuid, p_side text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and case p_side
    when 'contractor' then exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role in ('contractor','controller'))
    when 'consultant' then exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role = 'consultant')
    when 'manager' then exists (select 1 from master_project_team where project_id = p_project and user_id = auth.uid() and position_key = 'project_manager')
      and not exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role in ('contractor','consultant'))
    when 'employer' then mtl_side(p_project, 'manager') or exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role = 'employer')
    -- opens the file and prepares the plan
    when 'maker' then is_admin_user() or mtl_side(p_project, 'manager') or exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role in ('contractor','controller','consultant','employer','manager'))
    else false end
$f$;

do $$ declare r record; d text; begin
  for r in select * from (values
    ('mtl_dossier_open(uuid,jsonb)', $x$mtl_need_side(p_project, 'contractor', 'consultant')$x$, $x$mtl_need_side(p_project, 'maker')$x$),
    -- a second plan (the coating after the making of the pipe) comes joined to the first
    ('mtl_dossier_open(uuid,jsonb)', 'mtl_itp_put_points(v_itp, tpl.points)', $x$mtl_itp_put_points(v_itp, coalesce(nullif(p->'points', 'null'), tpl.points))$x$),
    ('mtl_dossier_edit(uuid,jsonb)', $x$mtl_need_side(d.master_project_id, 'contractor', 'consultant')$x$, $x$mtl_need_side(d.master_project_id, 'maker')$x$),
    ('mtl_itp_save(uuid,uuid,jsonb)', $x$mtl_need_side(d.master_project_id, 'contractor', 'consultant')$x$, $x$mtl_need_side(d.master_project_id, 'maker')$x$),
    ('mtl_itp_step(uuid,text,text)', $x$mtl_need_side(d.master_project_id, 'contractor', 'consultant')$x$, $x$mtl_need_side(d.master_project_id, 'maker')$x$),
    -- who sends the plan answers for it, not who opened the file
    ('mtl_itp_step(uuid,text,text)', $x$status = 'submitted', submitted_at = now()$x$, $x$status = 'submitted', prepared_by = auth.uid(), submitted_at = now()$x$),
    ('mtl_dossier_get(uuid)', $x$array['contractor','consultant','employer','manager']$x$, $x$array['contractor','consultant','employer','manager','maker']$x$)
  ) v(fn, a, b) loop
    d := pg_get_functiondef(r.fn::regprocedure);
    if position(r.b in d) > 0 then continue; end if;
    if position(r.a in d) = 0 then raise exception '% is not the expected version', r.fn; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $$;

/* what a project needs before its goods can be followed, and who holds each part */
create or replace function mtl_dossier_setup(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not mtl_dossier_sees(p_project) then return null; end if;
  return jsonb_build_object('can_make', mtl_side(p_project, 'maker'),
    'orders', (select count(*) from mtl_purchase_orders o where o.master_project_id = p_project and o.status <> 'cancelled' and exists (select 1 from mtl_po_lines l where l.po_id = o.id)),
    'templates', (select count(*) from mtl_itp_templates where status = 'approved'), 'drafts', (select count(*) from mtl_itp_templates where status = 'draft'),
    'contractor', (select coalesce(jsonb_agg(distinct mtl_who(user_id)), '[]') from mtl_project_roles where project_id = p_project and active and role in ('contractor','controller')),
    'consultant', (select coalesce(jsonb_agg(distinct mtl_who(user_id)), '[]') from mtl_project_roles where project_id = p_project and active and role = 'consultant'),
    'employer', (select coalesce(jsonb_agg(distinct mtl_who(u)), '[]') from (select user_id u from mtl_project_roles where project_id = p_project and active and role = 'employer' union select user_id from master_project_team where project_id = p_project and position_key = 'project_manager') x),
    'manager', (select coalesce(jsonb_agg(distinct mtl_who(user_id)), '[]') from master_project_team where project_id = p_project and position_key = 'project_manager'),
    'inspectors', (select count(*) from mtl_inspectors where project_id = p_project and active and (valid_until is null or valid_until >= current_date)));
end $f$;
revoke all on function mtl_dossier_setup(uuid) from public, anon;
grant execute on function mtl_dossier_setup(uuid) to authenticated;
