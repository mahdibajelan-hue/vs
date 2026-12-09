-- Rollback of supabase/missions/007_carrier_logos_bale_recipients.sql (uploaded logo files stay in the bucket).
drop function if exists ms_bale_recipients(uuid);
drop policy if exists ms_carrier_logos_obj_read on storage.objects;
drop policy if exists ms_carrier_logos_obj_write on storage.objects;
drop policy if exists ms_carrier_logos_obj_update on storage.objects;
drop policy if exists ms_carrier_logos_obj_delete on storage.objects;
drop table if exists ms_carrier_logos;
