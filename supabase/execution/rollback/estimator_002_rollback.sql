-- rollback of estimator/002: remove the projects that came from est_mega_plans (est_mega_plans itself was kept) and the
-- composition columns. Plans created after 002 without a pipeline unit are lost with the columns; export them first.
delete from est_projects p where exists (select 1 from est_mega_plans m where m.id = p.id);
alter table est_projects drop column if exists plan_total_usd;
alter table est_projects drop column if exists fin;
alter table est_projects drop column if exists plan_inputs;
alter table est_projects drop column if exists components;
alter table est_projects drop column if exists description;
alter table est_projects drop column if exists has_pipeline;
