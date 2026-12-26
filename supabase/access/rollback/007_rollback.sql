-- run by hand: takes back 007
drop trigger if exists trg_md_project_keep on master_projects;
drop function if exists md_project_keep(), md_project_records(uuid), md_project_records_all(uuid, boolean);
