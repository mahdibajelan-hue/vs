-- Rollback for supabase/office/017_final_minutes_pdf.sql (the stored PDFs stay in the bucket)
drop function if exists ofc_mn_set_final_pdf(uuid, text);
drop policy if exists office_minutes_final_pdf on storage.objects;
drop trigger if exists trg_ofc_mn_keep_final_pdf on ofc_minutes;
drop function if exists ofc_mn_keep_final_pdf();
alter table ofc_minutes drop column if exists final_pdf_at, drop column if exists final_pdf_path;
