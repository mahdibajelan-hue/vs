-- Removes the demo minutes of seed/demo42_forms_minutes.sql (data.seed = 'demo42-forms') and the demo rock-shield zones.
do $C$
declare pid uuid := '6b25ebd9-e2f7-4385-90e7-c954a0880232'; ids uuid[];
begin
  perform set_config('ex.rpc', '1', true);
  select coalesce(array_agg(id), '{}') into ids from ex_reports where project_id = pid and data->>'seed' = 'demo42-forms';
  delete from ex_line_welds where line_id in (select id from ex_report_lines where report_id = any(ids));
  delete from ex_welds w where w.project_id = pid and w.first_report_id = any(ids) and not exists (select 1 from ex_line_welds lw where lw.weld_id = w.id);
  delete from ex_report_resources where report_id = any(ids);
  delete from ex_report_history where report_id = any(ids);
  delete from ex_report_lines where report_id = any(ids);
  delete from ex_reports where id = any(ids);
  update ex_settings set values_json = values_json - 'rockZones'
  where project_id = pid and values_json->'rockZones' @> '[{"id":"zdemo1"}]'::jsonb;
end $C$;
