-- 007 — the schedule hears the real progress of three more kinds of work: a station of the route, a hydrotest section of the
-- line, a start-up system. They are linked to an activity like an execution activity is. The figures are worked out on the page
-- by those modules' own rules (spCore, htCore, pssrCore) from the records given here, so there is one way to count them; the
-- records come through this function because someone who plans may not have those modules. Rollback: rollback/007_rollback.sql
alter table sch_links drop constraint if exists sch_links_target_type_check;
alter table sch_links add constraint sch_links_target_type_check check (target_type in ('exec_activity','eng_doc','mtl_package','risk','issue','land_parcel','change_request','sp_station','ht_section','pssr_system'));

create or replace function sch_works(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or not app_module_open('scheduling') or not ex_can_view(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'stations', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'name', name, 'kind', kind, 'km', km, 'planned_start', planned_start, 'planned_finish', planned_finish, 'weights', weights) order by km nulls last, code), '[]') from sp_stations where master_project_id = p_project and not archived),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'station_id', i.station_id, 'discipline', i.discipline, 'title', i.title, 'unit', i.unit, 'qty', i.qty, 'weight', i.weight, 'planned_start', i.planned_start, 'planned_finish', i.planned_finish)), '[]') from sp_items i where i.master_project_id = p_project and not i.archived),
    -- the days of an item in one line: its sum, its first and its last day
    'logs', (select coalesce(jsonb_agg(l), '[]') from (select station_id, item_id, sum(qty) qty, min(at) first, max(at) at from sp_logs where master_project_id = p_project and not archived and at <= (now() at time zone 'Asia/Tehran')::date group by 1, 2) l),
    'welds', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'station_id', station_id, 'size_in', size_in, 'weld_date', weld_date, 'ndt_method', ndt_method, 'ndt_date', ndt_date, 'ndt_result', ndt_result, 'repairs', repairs, 'buried', buried, 'blast_date', blast_date, 'coat_date', coat_date)), '[]') from sp_welds where master_project_id = p_project and not archived),
    'sections', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'code', h.code, 'km_from', h.km_from, 'km_to', h.km_to, 'stage', h.stage, 'failed', h.failed,
        'first', (select min(e.at) from ht_events e where e.target_id = h.id and e.stage <> 'planned'), 'last', (select max(e.at) from ht_events e where e.target_id = h.id)) order by h.seq), '[]') from ht_sections h where h.master_project_id = p_project),
    'systems', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'name', name, 'kind', kind, 'km_from', km_from, 'km_to', km_to, 'summary', summary,
        'hydro', (select count(*) from pssr_hydro_left(s.id))) order by code), '[]') from pssr_systems s where master_project_id = p_project),
    'checks', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'system_id', c.system_id, 'mandatory', c.mandatory, 'status', c.status, 'priority', c.priority)), '[]') from pssr_checks c join pssr_systems s on s.id = c.system_id where s.master_project_id = p_project),
    'meetings', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'system_id', c.system_id, 'held_on', c.held_on)), '[]') from pssr_meetings c join pssr_systems s on s.id = c.system_id where s.master_project_id = p_project),
    'punches', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'system_id', c.system_id, 'category', c.category, 'status', c.status)), '[]') from pssr_punches c join pssr_systems s on s.id = c.system_id where s.master_project_id = p_project),
    -- who signs is not told to the planner: only which places are signed
    'signers', (select coalesce(jsonb_agg(jsonb_build_object('seq', seq, 'person_label', person_label, 'step_rule', step_rule, 'is_manual', is_manual) order by seq, id), '[]') from pssr_signers where master_project_id = p_project),
    'signoffs', (select coalesce(jsonb_agg(jsonb_build_object('system_id', c.system_id, 'seq', c.seq, 'person_label', c.person_label, 'decision', c.decision, 'signed_at', c.signed_at)), '[]') from pssr_signoffs c join pssr_systems s on s.id = c.system_id where s.master_project_id = p_project),
    'permits', (select coalesce(jsonb_agg(jsonb_build_object('system_id', c.system_id, 'status', c.status)), '[]') from pssr_gasin_permits c join pssr_systems s on s.id = c.system_id where s.master_project_id = p_project));
end $f$;
revoke all on function sch_works(uuid) from public, anon;
grant execute on function sch_works(uuid) to authenticated;
