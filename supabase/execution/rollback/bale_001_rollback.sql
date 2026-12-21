-- Rollback for supabase/bale/001_neda_one_bot.sql: the office and issues bots' own link tables come back
-- (their links made through «ندا» are not copied back; people link the old bots again)
drop trigger if exists trg_neda_link_prefs on ms_bale_links;
drop function if exists neda_link_prefs();
drop view if exists ofc_bale_links;
drop view if exists im_bale_links;
do $$ begin
  if to_regclass('public.ofc_bale_links_legacy') is not null then alter table ofc_bale_links_legacy rename to ofc_bale_links; end if;
  if to_regclass('public.im_bale_links_legacy') is not null then alter table im_bale_links_legacy rename to im_bale_links; end if;
end $$;
alter table if exists ofc_bale_links drop column if exists farewell_at;
alter table if exists im_bale_links drop column if exists farewell_at;
drop function if exists neda_farewell_code(uuid);
-- ms_bale_new_code: re-run supabase/missions/006_bale_links.sql
alter table ms_bale_codes drop column if exists expires_at;
