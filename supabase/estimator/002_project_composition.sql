-- estimator/002: one estimator for every project. A project now starts with its composition (the units it is made of:
-- a pipeline with its detailed four-method estimate, platforms, wells, processing, compression, tanks, roads, land, ...),
-- then its estimate, feasibility and report. The separate «طرح‌های جامع» plans move into est_projects as projects
-- without the detailed pipeline unit. est_mega_plans is kept (no longer used by the app) so this step can be undone.
-- Idempotent.
alter table est_projects add column if not exists has_pipeline boolean not null default true;
alter table est_projects add column if not exists description text;
alter table est_projects add column if not exists components jsonb not null default '[]'::jsonb;
alter table est_projects add column if not exists plan_inputs jsonb;
alter table est_projects add column if not exists fin jsonb;
-- the last calculated total of the whole plan (USD), for the project list
alter table est_projects add column if not exists plan_total_usd numeric;

do $$
begin
  if to_regclass('public.est_mega_plans') is not null then
    insert into est_projects (id, name, description, has_pipeline, has_onshore, has_offshore, has_compressor_station, tie_in_count,
                              has_telecom_scada, components, plan_inputs, fin, plan_total_usd, created_by, created_at, updated_at)
    select m.id, m.name, m.description, false, false, false, false, 0, false, m.components, m.inputs, m.fin, m.total_usd,
           m.created_by, m.created_at, m.updated_at
      from est_mega_plans m
     where not exists (select 1 from est_projects p where p.id = m.id);
  end if;
end $$;
