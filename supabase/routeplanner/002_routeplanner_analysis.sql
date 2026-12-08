-- ============================================================================
-- «مسیریابی هوشمند خطوط لوله» (routeplanner) — phases 2–4: spatial layers, DEMs, analyses, risk reviews, settings,
-- scenarios, and the crossing / zone / proximity analysis done by PostGIS on the server.
-- ============================================================================
-- Layers: every layer belongs to one project, records where its data came from (organisation, date, accuracy,
-- reliability) and whether it is a legal / technical hard constraint. A missing layer is never a zero: the analysis
-- reports «not analysed — no data» for its category.
-- Analyses are immutable rows (inputs, parameters and result together), so every number can be reproduced.
-- Rollback: execution/rollback/routeplanner_002_rollback.sql (by hand only).
-- ============================================================================

create extension if not exists postgis with schema extensions;

-- original files may now also be a zipped shapefile or a GeoTIFF elevation model
alter table rpl_files drop constraint if exists rpl_files_format_check;
alter table rpl_files add constraint rpl_files_format_check check (format in ('kmz', 'kml', 'geojson', 'gpx', 'shp', 'tif'));
-- a profile may also come from an elevation model uploaded for the project
alter table rpl_profiles drop constraint if exists rpl_profiles_source_check;
alter table rpl_profiles add constraint rpl_profiles_source_check check (source in ('file', 'open-meteo', 'copernicus', 'dem'));

create table if not exists rpl_layers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references rpl_projects(id),
  category text not null check (category in (
    'river', 'stream', 'canal', 'flood', 'catchment',
    'fault', 'landslide', 'unstable_soil', 'rocky', 'subsidence', 'liquefaction',
    'residential', 'agricultural', 'industrial', 'forest', 'protected', 'military',
    'road', 'railway', 'pipeline', 'powerline', 'facility', 'other')),
  name text not null check (btrim(name) <> ''),
  source_org text not null default '',
  source_date date,
  accuracy_m numeric check (accuracy_m > 0),
  reliability text not null default 'medium' check (reliability in ('high', 'medium', 'low')),
  -- a legal or technical limit that may not be traded against cost (e.g. a military zone): treated as impassable
  legal_hard boolean not null default false,
  file_id uuid references rpl_files(id),
  crs text not null default 'EPSG:4326',
  feature_count int not null default 0,
  note text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid
);

create table if not exists rpl_layer_features (
  id uuid primary key default gen_random_uuid(),
  layer_id uuid not null references rpl_layers(id),
  project_id uuid not null references rpl_projects(id),
  name text not null default '',
  geometry jsonb not null,
  geom extensions.geometry(Geometry, 4326),
  props jsonb not null default '{}'::jsonb
);

-- elevation models uploaded for a project (GeoTIFF, kept unchanged in the bucket)
create table if not exists rpl_dems (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references rpl_projects(id),
  file_id uuid not null references rpl_files(id),
  label text not null,
  crs text not null,
  resolution_m numeric,
  bbox jsonb not null,             -- [lonMin, latMin, lonMax, latMax]
  width int not null, height int not null,
  nodata numeric,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid
);

create table if not exists rpl_analyses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references rpl_projects(id),
  version_id uuid references rpl_route_versions(id),
  kind text not null check (kind in ('gis', 'risk', 'cost', 'alternatives', 'mcda')),
  params jsonb not null default '{}'::jsonb,
  result jsonb not null,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);

-- weights, unit rates, thresholds of a project (one row; every change is kept in the analyses that used it)
create table if not exists rpl_settings (
  project_id uuid primary key references rpl_projects(id),
  settings jsonb not null default '{}'::jsonb,
  updated_by uuid default auth.uid(), updated_at timestamptz not null default now()
);

-- an expert's change of a calculated risk score, with the reason (the calculated value stays in the analysis)
create table if not exists rpl_risk_reviews (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references rpl_route_versions(id),
  segment int not null check (segment >= 0),
  category text not null,
  computed numeric,
  adjusted numeric not null check (adjusted between 0 and 100),
  reason text not null check (btrim(reason) <> ''),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid
);

create table if not exists rpl_scenarios (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references rpl_projects(id),
  name text not null check (btrim(name) <> ''),
  settings jsonb not null,
  result jsonb not null default '{}'::jsonb,
  note text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid
);

create index if not exists rpl_layers_project on rpl_layers(project_id);
create index if not exists rpl_features_layer on rpl_layer_features(layer_id);
create index if not exists rpl_features_project on rpl_layer_features(project_id);
create index if not exists rpl_features_geom on rpl_layer_features using gist (geom);
create index if not exists rpl_dems_project on rpl_dems(project_id);
create index if not exists rpl_analyses_project on rpl_analyses(project_id, kind);
create index if not exists rpl_analyses_version on rpl_analyses(version_id);
create index if not exists rpl_reviews_version on rpl_risk_reviews(version_id);
create index if not exists rpl_scenarios_project on rpl_scenarios(project_id);

-- ── PostGIS column of a layer feature (any geometry; polygons are made valid)
create or replace function rpl_fill_feature_geom() returns trigger language plpgsql set search_path to 'public', 'extensions' as $f$
declare g extensions.geometry;
begin
  if new.geometry ->> 'type' not in ('Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon') then raise exception 'rpl_geometry_kind'; end if;
  g := st_force2d(st_setsrid(st_geomfromgeojson(new.geometry::text), 4326));
  if st_dimension(g) = 2 and not st_isvalid(g) then g := st_collectionextract(st_makevalid(g), 3); end if;
  new.geom := g;
  return new;
end $f$;
drop trigger if exists rpl_features_geom on rpl_layer_features;
create trigger rpl_features_geom before insert or update of geometry on rpl_layer_features for each row execute function rpl_fill_feature_geom();
drop trigger if exists rpl_settings_touch on rpl_settings;
create or replace function rpl_settings_touch() returns trigger language plpgsql as $f$ begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $f$;
create trigger rpl_settings_touch before update on rpl_settings for each row execute function rpl_settings_touch();

-- ── row-level security: nothing is deleted (layers, DEMs, reviews and scenarios are withdrawn with removed_at)
alter table rpl_layers enable row level security;
alter table rpl_layer_features enable row level security;
alter table rpl_dems enable row level security;
alter table rpl_analyses enable row level security;
alter table rpl_settings enable row level security;
alter table rpl_risk_reviews enable row level security;
alter table rpl_scenarios enable row level security;

drop policy if exists rpl_layers_sel on rpl_layers;
create policy rpl_layers_sel on rpl_layers for select to authenticated using (rpl_can(project_id, 'view'));
drop policy if exists rpl_layers_ins on rpl_layers;
create policy rpl_layers_ins on rpl_layers for insert to authenticated with check (rpl_can(project_id, 'create'));
drop policy if exists rpl_layers_upd on rpl_layers;
create policy rpl_layers_upd on rpl_layers for update to authenticated using (rpl_can(project_id, 'edit')) with check (rpl_can(project_id, 'edit'));

drop policy if exists rpl_features_sel on rpl_layer_features;
create policy rpl_features_sel on rpl_layer_features for select to authenticated using (rpl_can(project_id, 'view'));
drop policy if exists rpl_features_ins on rpl_layer_features;
create policy rpl_features_ins on rpl_layer_features for insert to authenticated
  with check (rpl_can(project_id, 'create') and exists (select 1 from rpl_layers l where l.id = layer_id and l.project_id = rpl_layer_features.project_id));

drop policy if exists rpl_dems_sel on rpl_dems;
create policy rpl_dems_sel on rpl_dems for select to authenticated using (rpl_can(project_id, 'view'));
drop policy if exists rpl_dems_ins on rpl_dems;
create policy rpl_dems_ins on rpl_dems for insert to authenticated with check (rpl_can(project_id, 'create'));
drop policy if exists rpl_dems_upd on rpl_dems;
create policy rpl_dems_upd on rpl_dems for update to authenticated using (rpl_can(project_id, 'edit')) with check (rpl_can(project_id, 'edit'));

drop policy if exists rpl_analyses_sel on rpl_analyses;
create policy rpl_analyses_sel on rpl_analyses for select to authenticated using (rpl_can(project_id, 'view'));
drop policy if exists rpl_analyses_ins on rpl_analyses;
create policy rpl_analyses_ins on rpl_analyses for insert to authenticated with check (rpl_can(project_id, 'create'));

drop policy if exists rpl_settings_sel on rpl_settings;
create policy rpl_settings_sel on rpl_settings for select to authenticated using (rpl_can(project_id, 'view'));
drop policy if exists rpl_settings_ins on rpl_settings;
create policy rpl_settings_ins on rpl_settings for insert to authenticated with check (rpl_can(project_id, 'edit'));
drop policy if exists rpl_settings_upd on rpl_settings;
create policy rpl_settings_upd on rpl_settings for update to authenticated using (rpl_can(project_id, 'edit')) with check (rpl_can(project_id, 'edit'));

drop policy if exists rpl_reviews_sel on rpl_risk_reviews;
create policy rpl_reviews_sel on rpl_risk_reviews for select to authenticated
  using (exists (select 1 from rpl_route_versions v join rpl_routes r on r.id = v.route_id where v.id = version_id and rpl_can(r.project_id, 'view')));
drop policy if exists rpl_reviews_ins on rpl_risk_reviews;
create policy rpl_reviews_ins on rpl_risk_reviews for insert to authenticated
  with check (exists (select 1 from rpl_route_versions v join rpl_routes r on r.id = v.route_id where v.id = version_id and rpl_can(r.project_id, 'review'))
              or exists (select 1 from rpl_route_versions v join rpl_routes r on r.id = v.route_id where v.id = version_id and rpl_can(r.project_id, 'edit')));
drop policy if exists rpl_reviews_upd on rpl_risk_reviews;
create policy rpl_reviews_upd on rpl_risk_reviews for update to authenticated
  using (exists (select 1 from rpl_route_versions v join rpl_routes r on r.id = v.route_id where v.id = version_id and rpl_can(r.project_id, 'edit')))
  with check (exists (select 1 from rpl_route_versions v join rpl_routes r on r.id = v.route_id where v.id = version_id and rpl_can(r.project_id, 'edit')));

drop policy if exists rpl_scenarios_sel on rpl_scenarios;
create policy rpl_scenarios_sel on rpl_scenarios for select to authenticated using (rpl_can(project_id, 'view'));
drop policy if exists rpl_scenarios_ins on rpl_scenarios;
create policy rpl_scenarios_ins on rpl_scenarios for insert to authenticated with check (rpl_can(project_id, 'create'));
drop policy if exists rpl_scenarios_upd on rpl_scenarios;
create policy rpl_scenarios_upd on rpl_scenarios for update to authenticated using (rpl_can(project_id, 'edit')) with check (rpl_can(project_id, 'edit'));

grant select, insert, update on rpl_layers, rpl_dems, rpl_settings, rpl_risk_reviews, rpl_scenarios to authenticated;
grant select, insert on rpl_layer_features, rpl_analyses to authenticated;
revoke all on function rpl_fill_feature_geom() from public, anon, authenticated;

-- ── the analysis of one route version against the project's active layers, done by PostGIS
--   crossings: every point where the route crosses a line feature (river, road, fault …), its chainage along the
--              route (geodesic, metres) and the crossing angle (degrees, 0–90)
--   zones:     every stretch of the route inside a polygon feature (flood zone, protected area …), from / to / length
--   near:      features within p_buffer_m of the route that it does not cross, with the distance and the chainage
--   access:    every kilometre, the distance to the nearest road or railway of the layers (null = none within ~5 km)
-- Runs with the caller's rights (row-level security applies to the layers).
create or replace function rpl_analyze_version(p_version uuid, p_buffer_m numeric default 500)
returns jsonb language plpgsql stable security invoker set search_path to 'public', 'extensions' as $f$
declare
  v_geom extensions.geometry; v_project uuid; v_len numeric; v_out jsonb;
begin
  select rv.geom, rt.project_id into v_geom, v_project from rpl_route_versions rv join rpl_routes rt on rt.id = rv.route_id where rv.id = p_version;
  if v_geom is null then raise exception 'rpl_not_found'; end if;
  v_len := st_length(v_geom::geography, true);

  with feats as (
    select f.id fid, f.name fname, l.id layer_id, l.category, l.name layer_name, l.legal_hard, f.geom
      from rpl_layer_features f join rpl_layers l on l.id = f.layer_id
     where l.project_id = v_project and l.removed_at is null and f.geom && st_expand(v_geom, 0.05)
  ),
  cx as (
    select f.*, (d).geom pt
      from feats f, lateral st_dump(st_intersection(v_geom, f.geom)) d
     where st_dimension(f.geom) = 1 and st_intersects(v_geom, f.geom) and st_geometrytype((d).geom) = 'ST_Point'
  ),
  cx2 as (
    select c.*, st_linelocatepoint(v_geom, c.pt) fr,
           (select g.geom from st_dump(c.geom) g order by st_distance(g.geom, c.pt) limit 1) part
      from cx c
  ),
  cx3 as (
    select c.*,
      st_azimuth(st_lineinterpolatepoint(v_geom, greatest(c.fr - 0.0005, 0))::geography, st_lineinterpolatepoint(v_geom, least(c.fr + 0.0005, 1))::geography) az1,
      st_azimuth(st_lineinterpolatepoint(c.part, greatest(st_linelocatepoint(c.part, c.pt) - 0.01, 0))::geography,
                 st_lineinterpolatepoint(c.part, least(st_linelocatepoint(c.part, c.pt) + 0.01, 1))::geography) az2
      from cx2 c
  ),
  zn as (
    select f.*, (d).geom seg
      from feats f, lateral st_dump(st_intersection(v_geom, f.geom)) d
     where st_dimension(f.geom) = 2 and st_intersects(v_geom, f.geom) and st_geometrytype((d).geom) = 'ST_LineString'
  ),
  nr as (
    select f.*, st_distance(v_geom::geography, f.geom::geography) dist_m, st_closestpoint(v_geom, f.geom) cp
      from feats f
     where not st_intersects(v_geom, f.geom) and st_dwithin(v_geom::geography, f.geom::geography, p_buffer_m)
  ),
  km as (
    select k, st_lineinterpolatepoint(v_geom, least(1.0, k * 1000.0 / nullif(v_len, 0))) p
      from generate_series(0, floor(v_len / 1000)::int) k
  )
  select jsonb_build_object(
    'length_m', round(v_len, 3),
    'buffer_m', p_buffer_m,
    'layers', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'category', l.category, 'name', l.name, 'features', l.feature_count, 'legal_hard', l.legal_hard,
                          'source_org', l.source_org, 'source_date', l.source_date, 'accuracy_m', l.accuracy_m, 'reliability', l.reliability))
                        from rpl_layers l where l.project_id = v_project and l.removed_at is null), '[]'::jsonb),
    'crossings', coalesce((select jsonb_agg(jsonb_build_object(
        'layer_id', c.layer_id, 'category', c.category, 'layer', c.layer_name, 'feature_id', c.fid, 'name', c.fname, 'legal_hard', c.legal_hard,
        'chainage_m', round(st_length(st_linesubstring(v_geom, 0, c.fr)::geography, true)::numeric, 1),
        'lon', round(st_x(c.pt)::numeric, 7), 'lat', round(st_y(c.pt)::numeric, 7),
        'angle_deg', case when c.az1 is null or c.az2 is null then null else round(degrees(least(abs(c.az1 - c.az2) - floor(abs(c.az1 - c.az2) / pi()) * pi(), pi() - (abs(c.az1 - c.az2) - floor(abs(c.az1 - c.az2) / pi()) * pi())))::numeric, 1) end
      ) order by c.fr) from cx3 c), '[]'::jsonb),
    'zones', coalesce((select jsonb_agg(jsonb_build_object(
        'layer_id', z.layer_id, 'category', z.category, 'layer', z.layer_name, 'feature_id', z.fid, 'name', z.fname, 'legal_hard', z.legal_hard,
        'from_m', round(least(a, b)::numeric, 1), 'to_m', round(greatest(a, b)::numeric, 1), 'length_m', round(st_length(z.seg::geography, true)::numeric, 1)
      ) order by least(a, b)) from (
        select z.*, st_length(st_linesubstring(v_geom, 0, st_linelocatepoint(v_geom, st_startpoint(z.seg)))::geography, true) a,
                    st_length(st_linesubstring(v_geom, 0, st_linelocatepoint(v_geom, st_endpoint(z.seg)))::geography, true) b
          from zn z) z), '[]'::jsonb),
    'near', coalesce((select jsonb_agg(jsonb_build_object(
        'layer_id', n.layer_id, 'category', n.category, 'layer', n.layer_name, 'feature_id', n.fid, 'name', n.fname,
        'distance_m', round(n.dist_m::numeric, 1),
        'chainage_m', round(st_length(st_linesubstring(v_geom, 0, st_linelocatepoint(v_geom, n.cp))::geography, true)::numeric, 1)
      ) order by n.dist_m) from (select * from nr order by dist_m limit 500) n), '[]'::jsonb),
    'access', coalesce((select jsonb_agg(jsonb_build_object('km', k.k,
        'road_m', (select round(min(st_distance(k.p::geography, f.geom::geography))::numeric, 0) from feats f where f.category in ('road', 'railway')))
      order by k.k) from km k), '[]'::jsonb),
    'has_roads', exists (select 1 from rpl_layers l where l.project_id = v_project and l.removed_at is null and l.category in ('road', 'railway'))
  ) into v_out;
  return v_out;
end $f$;
revoke all on function rpl_analyze_version(uuid, numeric) from public, anon;
grant execute on function rpl_analyze_version(uuid, numeric) to authenticated;

-- the count shown on a layer, kept by the database
create or replace function rpl_layer_count() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  update rpl_layers set feature_count = feature_count + 1 where id = new.layer_id;
  return new;
end $f$;
drop trigger if exists rpl_features_count on rpl_layer_features;
create trigger rpl_features_count after insert on rpl_layer_features for each row execute function rpl_layer_count();
revoke all on function rpl_layer_count() from public, anon, authenticated;
