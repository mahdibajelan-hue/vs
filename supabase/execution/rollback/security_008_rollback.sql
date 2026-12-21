-- Rollback for supabase/security/008_reset_by_phone.sql
drop function if exists sec_users_by_phone(text);
drop function if exists sec_norm_mobile(text);
