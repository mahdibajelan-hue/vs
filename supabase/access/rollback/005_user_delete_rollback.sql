-- rollback of supabase/access/005_user_delete.sql
drop function if exists uc_admin_delete_user(uuid, text, text);
drop function if exists uc_admin_user_refs(uuid);
alter table profiles drop column if exists deleted_at;
