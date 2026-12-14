-- Rollback of supabase/office/004_gcal_lock_status.sql (by hand only); the two columns of ofc_google stay (harmless).
drop function if exists ofc_gcal_try_lock(int), ofc_gcal_unlock();
-- then run the ofc_google_status() of 002_bot_gcal.sql again
