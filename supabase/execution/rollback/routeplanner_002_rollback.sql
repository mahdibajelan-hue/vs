-- Removes supabase/routeplanner/002_routeplanner_analysis.sql (run by hand only: layers, DEM records, analyses,
-- settings, reviews and scenarios are deleted; the uploaded original files stay in the rpl-files bucket).
begin;
drop function if exists rpl_analyze_version(uuid, numeric);
drop table if exists rpl_scenarios, rpl_risk_reviews, rpl_settings, rpl_analyses, rpl_dems, rpl_layer_features, rpl_layers;
drop function if exists rpl_fill_feature_geom(), rpl_settings_touch(), rpl_layer_count();
delete from rpl_files where format in ('shp', 'tif');
alter table rpl_files drop constraint if exists rpl_files_format_check;
alter table rpl_files add constraint rpl_files_format_check check (format in ('kmz', 'kml', 'geojson', 'gpx'));
delete from rpl_profiles where source = 'dem';
alter table rpl_profiles drop constraint if exists rpl_profiles_source_check;
alter table rpl_profiles add constraint rpl_profiles_source_check check (source in ('file', 'open-meteo', 'copernicus'));
commit;
