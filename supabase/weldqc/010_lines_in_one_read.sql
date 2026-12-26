-- Quality control: the report rows of every weld of a project in one answer.
-- The page read them 150 at a time, one request after another: 594 welds took about twenty seconds, a whole line minutes.
-- The caller's right to the project is checked once here; the row rules of the tables would check it for every row.
create or replace function public.wq_weld_lines(p_project uuid, p_after uuid default null, p_limit int default 4000) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $f$
declare out jsonb;
begin
  if auth.uid() is null or not coalesce(app_module_open('execution'), false) or not coalesce(ex_can_view(p_project), false) then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_array(x.line_id, x.weld_id, x.report_id, x.status, x.km_from, x.detail) order by x.line_id), '[]'::jsonb) into out
  from (select k.line_id, k.weld_id, l.report_id, l.status, l.km_from, jsonb_strip_nulls(l.detail) detail
          from ex_line_welds k join ex_report_lines l on l.id = k.line_id
         where k.project_id = p_project and (p_after is null or k.line_id > p_after)
         order by k.line_id limit least(greatest(p_limit, 1), 10000)) x;
  return out;
end $f$;
revoke all on function public.wq_weld_lines(uuid, uuid, int) from public, anon;
grant execute on function public.wq_weld_lines(uuid, uuid, int) to authenticated;
notify pgrst, 'reload schema';
