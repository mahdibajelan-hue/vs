-- Rollback of supabase/usermgmt/008_person_file.sql
drop function if exists public.um_person_trust(uuid);
