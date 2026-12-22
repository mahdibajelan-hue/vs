-- rollback of execution/072_basic_design_afd.sql. Uploaded AFD files stay in storage (bucket eng-afd) on purpose:
-- remove them by hand only if they are really no longer needed.
drop policy if exists eng_afd_obj_read on storage.objects;
drop policy if exists eng_afd_obj_write on storage.objects;
drop function if exists public.ex_afd_path_project(text);
drop trigger if exists ex_eng_doc_keep_afd on ex_eng_docs;
drop function if exists public.ex_eng_doc_keep_afd();
drop table if exists ex_eng_afd;
drop function if exists public.ex_eng_afd_guard();
delete from rasta_role_permissions where permission_id in (select id from rasta_permissions where module_key = 'basicdesign');
delete from rasta_permissions where module_key = 'basicdesign';
delete from rasta_user_module_access where module_key = 'basicdesign';
delete from um_position_access where module_key = 'basicdesign';
-- basic-design rows return to the one register (they would then count in detailed progress): review before running
alter table ex_eng_docs drop constraint if exists ex_eng_docs_stream_chk;
drop index if exists ex_eng_docs_stream_idx;
alter table ex_eng_docs drop column if exists stream;
delete from rasta_modules where key = 'basicdesign';
