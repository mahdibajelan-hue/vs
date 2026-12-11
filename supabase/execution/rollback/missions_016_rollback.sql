-- rollback of missions 016 (station reports). The report column is kept by default (it holds what travellers wrote);
-- uncomment the last line to drop it as well.
drop function if exists ms_station_evidence_sync(uuid);
drop function if exists ms_station_report(uuid, text, jsonb, jsonb);
drop policy if exists "mission_station_photo_insert" on storage.objects;
drop policy if exists "mission_station_photo_read" on storage.objects;
drop policy if exists "mission_station_photo_delete" on storage.objects;
-- alter table ms_plan_items drop column if exists report;
