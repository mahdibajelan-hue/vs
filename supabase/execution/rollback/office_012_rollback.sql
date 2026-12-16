-- Rollback for supabase/office/012_minutes_delete.sql
drop function if exists ofc_mn_delete(uuid, text);
-- To bring back a deleted set of minutes (by its code):
-- select set_config('ofc.mn_rpc', 'on', true);
-- update ofc_minutes set deleted_at = null, cancel_reason = null where code = '<code>';
