-- Rollback of supabase/usermgmt/011_office_role_from_file.sql
drop function if exists public.um_set_office_role(uuid, text);
