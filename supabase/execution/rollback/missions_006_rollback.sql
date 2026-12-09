-- Rollback of supabase/missions/006_bale_links.sql (the Bale links are lost; users link again after a re-apply).
drop function if exists ms_bale_can_send(uuid);
drop function if exists ms_bale_new_code();
drop table if exists ms_bale_codes;
drop table if exists ms_bale_links;
