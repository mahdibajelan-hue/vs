-- ============================================================================
-- «مسیریابی هوشمند خطوط لوله» (routeplanner) — phase 1: PostGIS, tables, access rules, private file bucket
-- ============================================================================
-- Prefix rpl_ (rp_ belongs to the reporting module).
-- A route-planning project usually starts before an execution project exists, so it stands on its own; it may be
-- linked to a project of «اطلاعات پایه» (master_project_id), and then only members of that project see it.
--
-- Who may do what (User Center, module «routeplanner»):
--   view      → see projects, routes, versions, profiles and files
--   create    → new project, import a route file (a new immutable version), constraints
--   edit      → project details, route name / kind / status, withdraw a constraint
--   export    → downloads (checked in the screen; the data itself is readable with view)
--   configure → everything above
-- System admins may do everything. Nothing is deleted: versions are immutable, constraints are withdrawn (removed_at),
-- files are kept as uploaded with their SHA-256.
--
-- Geometry: the screen sends GeoJSON (WGS84 lon/lat); a trigger fills a real PostGIS column next to it, which the
-- crossing analyses of phase 2 use. Rollback: execution/rollback/routeplanner_001_rollback.sql (by hand only).
-- ============================================================================

create extension if not exists postgis with schema extensions;

-- ── module registration
insert into rasta_modules (key, label_fa, is_active) values ('routeplanner', 'مسیریابی هوشمند خطوط لوله', true) on conflict (key) do nothing;
insert into rasta_permissions (module_key, action)
select 'routeplanner', a.a from (values ('view'), ('create'), ('edit'), ('delete'), ('submit'), ('review'), ('approve'), ('reject'), ('export'), ('configure')) a(a)
where not exists (select 1 from rasta_permissions p where p.module_key = 'routeplanner' and p.action = a.a);
insert into rasta_roles (name, description, is_system) values
  ('کارشناس مسیریابی خط لوله', 'تعریف پروژهٔ مسیریابی، ورود فایل مسیر، قیود و خروجی (ماژول مسیریابی هوشمند)', true),
  ('مدیر مسیریابی خط لوله', 'همهٔ کارهای ماژول مسیریابی هوشمند خطوط لوله', true)
on conflict (name) do nothing;
insert into rasta_role_permissions (role_id, permission_id)
select r.id, p.id from rasta_roles r join rasta_permissions p on p.module_key = 'routeplanner'
where (r.name = 'کارشناس مسیریابی خط لوله' and p.action in ('view', 'create', 'edit', 'export'))
   or (r.name = 'مدیر مسیریابی خط لوله')
on conflict do nothing;

-- ── tables
create table if not exists rpl_projects (
  id uuid primary key default gen_random_uuid(),
  code text not null default '',
  name text not null check (btrim(name) <> ''),
  master_project_id uuid references master_projects(id),
  -- general
  client text not null default '', consultant text not null default '', contractor text not null default '',
  province text not null default '', start_date date, end_date date, description text not null default '',
  -- line
  diameter_in numeric check (diameter_in > 0), wall_thickness_mm numeric check (wall_thickness_mm > 0),
  material_grade text not null default '', design_pressure_bar numeric, maop_bar numeric, design_temp_c numeric,
  fluid text not null default '', coating text not null default '', design_code text not null default '',
  -- origin and destination (WGS84)
  origin_name text not null default '', origin_lon numeric check (origin_lon between -180 and 180), origin_lat numeric check (origin_lat between -90 and 90),
  dest_name text not null default '', dest_lon numeric check (dest_lon between -180 and 180), dest_lat numeric check (dest_lat between -90 and 90),
  extra jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now()
);

create table if not exists rpl_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references rpl_projects(id),
  storage_path text not null unique,
  file_name text not null,
  format text not null check (format in ('kmz', 'kml', 'geojson', 'gpx')),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes bigint not null check (size_bytes >= 0),
  crs text not null default 'EPSG:4326',
  uploaded_by uuid default auth.uid(), uploaded_at timestamptz not null default now()
);

create table if not exists rpl_routes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references rpl_projects(id),
  name text not null check (btrim(name) <> ''),
  kind text not null default 'initial' check (kind in ('initial', 'economic', 'low_risk', 'balanced', 'manual')),
  -- deliberately no «approved for construction»: this module proposes, it never approves a route for execution
  status text not null default 'draft' check (status in ('draft', 'in_review', 'proposed')),
  color text not null default '#38bdf8',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now()
);

create table if not exists rpl_route_versions (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references rpl_routes(id),
  version int not null check (version > 0),
  geometry jsonb not null,                              -- GeoJSON LineString, [lon, lat] or [lon, lat, z]
  geom extensions.geometry(LineString, 4326),           -- filled by the trigger below
  length_m numeric not null check (length_m >= 0),      -- geodesic, WGS84 ellipsoid (computed in the screen, checked here)
  point_count int not null check (point_count >= 2),
  turn_points jsonb not null default '[]'::jsonb,       -- [{i, lon, lat, angle, km}]
  qc jsonb not null default '[]'::jsonb,                -- findings of the import check
  params jsonb not null default '{}'::jsonb,            -- turn threshold, placemarks chosen, …
  source_file_id uuid references rpl_files(id),
  note text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  unique (route_id, version)
);

create table if not exists rpl_constraints (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references rpl_projects(id),
  kind text not null check (kind in ('waypoint', 'no_go')),
  name text not null default '',
  geometry jsonb not null,                              -- GeoJSON Point (waypoint) or Polygon (no-go area)
  geom extensions.geometry(Geometry, 4326),
  note text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid
);

create table if not exists rpl_profiles (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references rpl_route_versions(id),
  source text not null check (source in ('file', 'open-meteo', 'copernicus')),
  source_label text not null,                           -- e.g. «Copernicus GLO-90 از طریق Open-Meteo»
  resolution_m numeric,                                 -- 90 for GLO-90; null when the file's own heights are used
  step_m numeric not null check (step_m > 0),
  points jsonb not null,                                -- [[distance_m, elevation_m, lon, lat], …]
  stats jsonb not null default '{}'::jsonb,             -- min, max, max grade, steep stretches
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);

create index if not exists rpl_routes_project on rpl_routes(project_id);
create index if not exists rpl_versions_route on rpl_route_versions(route_id);
create index if not exists rpl_files_project on rpl_files(project_id);
create index if not exists rpl_constraints_project on rpl_constraints(project_id);
create index if not exists rpl_profiles_version on rpl_profiles(version_id);
create index if not exists rpl_versions_geom on rpl_route_versions using gist (geom);
create index if not exists rpl_constraints_geom on rpl_constraints using gist (geom);

-- ── access helpers
create or replace function rpl_access(p_master uuid, p_action text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and (
    is_admin_user()
    or ((p_master is null or p_master in (select my_projects()))
        and (rasta_has_permission(auth.uid(), 'routeplanner', p_action) or rasta_has_permission(auth.uid(), 'routeplanner', 'configure')))
  );
$f$;
create or replace function rpl_can(p_project uuid, p_action text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select rpl_access(p.master_project_id, p_action) from rpl_projects p where p.id = p_project), false);
$f$;

-- ── triggers: PostGIS column from GeoJSON (with a length check), updated_at / updated_by. Versions have no update policy: immutable
create or replace function rpl_fill_geom() returns trigger language plpgsql set search_path to 'public', 'extensions' as $f$
begin
  if tg_table_name = 'rpl_route_versions' then
    if new.geometry ->> 'type' is distinct from 'LineString' then raise exception 'rpl_geometry_not_linestring'; end if;
    new.geom := st_force2d(st_setsrid(st_geomfromgeojson(new.geometry::text), 4326));
    new.point_count := st_npoints(new.geom);
    -- the screen's geodesic length must agree with PostGIS's own (spheroid) within 0.1 %
    if abs(new.length_m - st_length(new.geom::geography, true)) > greatest(1, st_length(new.geom::geography, true) * 0.001) then
      raise exception 'rpl_length_mismatch';
    end if;
  else
    if new.geometry ->> 'type' not in ('Point', 'Polygon', 'MultiPolygon') then raise exception 'rpl_geometry_kind'; end if;
    new.geom := st_force2d(st_setsrid(st_geomfromgeojson(new.geometry::text), 4326));
  end if;
  return new;
end $f$;
drop trigger if exists rpl_versions_geom on rpl_route_versions;
create trigger rpl_versions_geom before insert on rpl_route_versions for each row execute function rpl_fill_geom();
drop trigger if exists rpl_constraints_geom on rpl_constraints;
create trigger rpl_constraints_geom before insert or update of geometry on rpl_constraints for each row execute function rpl_fill_geom();

create or replace function rpl_touch() returns trigger language plpgsql as $f$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $f$;
drop trigger if exists rpl_projects_touch on rpl_projects;
create trigger rpl_projects_touch before update on rpl_projects for each row execute function rpl_touch();
drop trigger if exists rpl_routes_touch on rpl_routes;
create trigger rpl_routes_touch before update on rpl_routes for each row execute function rpl_touch();

-- ── row-level security (no delete policy anywhere: nothing is deleted)
alter table rpl_projects enable row level security;
alter table rpl_files enable row level security;
alter table rpl_routes enable row level security;
alter table rpl_route_versions enable row level security;
alter table rpl_constraints enable row level security;
alter table rpl_profiles enable row level security;

drop policy if exists rpl_projects_sel on rpl_projects;
create policy rpl_projects_sel on rpl_projects for select to authenticated using (rpl_access(master_project_id, 'view'));
drop policy if exists rpl_projects_ins on rpl_projects;
create policy rpl_projects_ins on rpl_projects for insert to authenticated with check (rpl_access(master_project_id, 'create'));
drop policy if exists rpl_projects_upd on rpl_projects;
create policy rpl_projects_upd on rpl_projects for update to authenticated using (rpl_access(master_project_id, 'edit')) with check (rpl_access(master_project_id, 'edit'));

drop policy if exists rpl_files_sel on rpl_files;
create policy rpl_files_sel on rpl_files for select to authenticated using (rpl_can(project_id, 'view'));
drop policy if exists rpl_files_ins on rpl_files;
create policy rpl_files_ins on rpl_files for insert to authenticated with check (rpl_can(project_id, 'create'));

drop policy if exists rpl_routes_sel on rpl_routes;
create policy rpl_routes_sel on rpl_routes for select to authenticated using (rpl_can(project_id, 'view'));
drop policy if exists rpl_routes_ins on rpl_routes;
create policy rpl_routes_ins on rpl_routes for insert to authenticated with check (rpl_can(project_id, 'create'));
drop policy if exists rpl_routes_upd on rpl_routes;
create policy rpl_routes_upd on rpl_routes for update to authenticated using (rpl_can(project_id, 'edit')) with check (rpl_can(project_id, 'edit'));

drop policy if exists rpl_versions_sel on rpl_route_versions;
create policy rpl_versions_sel on rpl_route_versions for select to authenticated
  using (exists (select 1 from rpl_routes r where r.id = route_id and rpl_can(r.project_id, 'view')));
drop policy if exists rpl_versions_ins on rpl_route_versions;
create policy rpl_versions_ins on rpl_route_versions for insert to authenticated
  with check (exists (select 1 from rpl_routes r where r.id = route_id and rpl_can(r.project_id, 'create')));

drop policy if exists rpl_constraints_sel on rpl_constraints;
create policy rpl_constraints_sel on rpl_constraints for select to authenticated using (rpl_can(project_id, 'view'));
drop policy if exists rpl_constraints_ins on rpl_constraints;
create policy rpl_constraints_ins on rpl_constraints for insert to authenticated with check (rpl_can(project_id, 'create'));
drop policy if exists rpl_constraints_upd on rpl_constraints;
create policy rpl_constraints_upd on rpl_constraints for update to authenticated using (rpl_can(project_id, 'edit')) with check (rpl_can(project_id, 'edit'));

drop policy if exists rpl_profiles_sel on rpl_profiles;
create policy rpl_profiles_sel on rpl_profiles for select to authenticated
  using (exists (select 1 from rpl_route_versions v join rpl_routes r on r.id = v.route_id where v.id = version_id and rpl_can(r.project_id, 'view')));
drop policy if exists rpl_profiles_ins on rpl_profiles;
create policy rpl_profiles_ins on rpl_profiles for insert to authenticated
  with check (exists (select 1 from rpl_route_versions v join rpl_routes r on r.id = v.route_id where v.id = version_id and rpl_can(r.project_id, 'create')));

grant select, insert, update on rpl_projects, rpl_files, rpl_routes, rpl_constraints to authenticated;
grant select, insert on rpl_route_versions, rpl_profiles to authenticated;
revoke all on function rpl_access(uuid, text) from public;
revoke all on function rpl_can(uuid, text) from public;
grant execute on function rpl_access(uuid, text) to authenticated;
grant execute on function rpl_can(uuid, text) to authenticated;
revoke all on function rpl_fill_geom() from public, anon, authenticated;

-- ── original files: private bucket, path «<rpl project id>/<file id>.<ext>», never overwritten
insert into storage.buckets (id, name, public, file_size_limit) values ('rpl-files', 'rpl-files', false, 52428800) on conflict (id) do nothing;
create or replace function rpl_path_project(p_name text) returns uuid language plpgsql immutable set search_path to 'public' as $f$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then return null;
end $f$;
drop policy if exists rpl_files_obj_read on storage.objects;
create policy rpl_files_obj_read on storage.objects for select to authenticated using (bucket_id = 'rpl-files' and rpl_can(rpl_path_project(name), 'view'));
drop policy if exists rpl_files_obj_write on storage.objects;
create policy rpl_files_obj_write on storage.objects for insert to authenticated with check (bucket_id = 'rpl-files' and rpl_can(rpl_path_project(name), 'create'));
