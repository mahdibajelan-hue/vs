-- rollback of supabase/bale/004_neda_moved.sql
alter table ms_bale_links drop column if exists moved_notice_at;
