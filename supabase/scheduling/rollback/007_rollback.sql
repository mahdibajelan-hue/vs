-- links to the three new kinds are lost with the rollback
delete from sch_links where target_type in ('sp_station','ht_section','pssr_system');
alter table sch_links drop constraint if exists sch_links_target_type_check;
alter table sch_links add constraint sch_links_target_type_check check (target_type in ('exec_activity','eng_doc','mtl_package','risk','issue','land_parcel','change_request'));
drop function if exists sch_works(uuid);
