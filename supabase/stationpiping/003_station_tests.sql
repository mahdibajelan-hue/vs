-- 003 — the hydrotest packages of the stations, read by the station page for everyone who may open it (they belong to the
-- testing module, which stays the only place where they are written). Rollback: rollback/003_rollback.sql
create or replace function sp_station_tests(p_project uuid) returns table (id uuid, code text, station text, title text, stage text, failed boolean, planned_date date) language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or not app_module_open('stationpiping') or p_project not in (select my_projects()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select k.id, k.code, k.station, k.title, k.stage, k.failed, k.planned_date from ht_packs k where k.master_project_id = p_project and k.category = 'station' order by k.code;
end $f$;
revoke all on function sp_station_tests(uuid) from public, anon;
grant execute on function sp_station_tests(uuid) to authenticated;
