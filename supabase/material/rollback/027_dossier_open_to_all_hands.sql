-- Undo of 027: only the contractor and the consultant open files and prepare plans. mtl_side keeps the unused word «maker».
do $$ declare r record; d text; begin
  for r in select * from (values
    ('mtl_dossier_open(uuid,jsonb)', $x$mtl_need_side(p_project, 'contractor', 'consultant')$x$, $x$mtl_need_side(p_project, 'maker')$x$),
    ('mtl_dossier_open(uuid,jsonb)', 'mtl_itp_put_points(v_itp, tpl.points)', $x$mtl_itp_put_points(v_itp, coalesce(nullif(p->'points', 'null'), tpl.points))$x$),
    ('mtl_dossier_edit(uuid,jsonb)', $x$mtl_need_side(d.master_project_id, 'contractor', 'consultant')$x$, $x$mtl_need_side(d.master_project_id, 'maker')$x$),
    ('mtl_itp_save(uuid,uuid,jsonb)', $x$mtl_need_side(d.master_project_id, 'contractor', 'consultant')$x$, $x$mtl_need_side(d.master_project_id, 'maker')$x$),
    ('mtl_itp_step(uuid,text,text)', $x$mtl_need_side(d.master_project_id, 'contractor', 'consultant')$x$, $x$mtl_need_side(d.master_project_id, 'maker')$x$),
    ('mtl_itp_step(uuid,text,text)', $x$status = 'submitted', submitted_at = now()$x$, $x$status = 'submitted', prepared_by = auth.uid(), submitted_at = now()$x$),
    ('mtl_dossier_get(uuid)', $x$array['contractor','consultant','employer','manager']$x$, $x$array['contractor','consultant','employer','manager','maker']$x$)
  ) v(fn, a, b) loop
    d := pg_get_functiondef(r.fn::regprocedure);
    execute replace(d, r.b, r.a);
  end loop;
end $$;
drop function if exists mtl_dossier_setup(uuid);
