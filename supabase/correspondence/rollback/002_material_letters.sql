-- Undo of 002: the letters of material control stand alone again (numbers typed by hand); their readers are again every member of the project.
drop trigger if exists trg_cor_guard on mtl_letters; drop trigger if exists trg_cor_guard on mtl_inquiries;
drop trigger if exists trg_cor_file on mtl_letters; drop trigger if exists trg_cor_file on mtl_inquiries;
drop policy if exists mtl_letters_sel on mtl_letters;
create policy mtl_letters_sel on mtl_letters for select to authenticated using (((select is_admin_user()) or rasta_user_can_access_master_project(master_project_id))
  and (status = 'issued' or mtl_allows(master_project_id, 'decide_discrepancy') or mtl_allows(master_project_id, 'approve_change')));
drop policy if exists mtl_inquiries_sel on mtl_inquiries;
create policy mtl_inquiries_sel on mtl_inquiries for select to authenticated using (((select is_admin_user()) or rasta_user_can_access_master_project(master_project_id)) and (status <> 'draft' or mtl_inquiry_can(master_project_id)));
drop policy if exists mtl_docs_read on storage.objects;
create policy mtl_docs_read on storage.objects for select to authenticated using (bucket_id = 'mtl-docs' and (is_admin_user() or rasta_user_can_access_master_project(mtl_file_project(name))));
drop function if exists cor_material_trg() cascade;
drop function if exists cor_file_material(text, uuid), cor_source_number(text, uuid), mtl_file_open(text), mtl_only_contractor(uuid), mtl_has_role(uuid);
delete from cor_letters where source_module in ('mtl_letter','mtl_inquiry');
