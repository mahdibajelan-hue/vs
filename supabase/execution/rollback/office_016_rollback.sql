-- Rollback for supabase/office/016_unit_heads.sql
-- 1) re-run supabase/office/015_personal_meetings.sql (ofc_stamp, ofc_meetings_ins, ofc_mn_can_create as 015 left them)
-- 2) then:
drop function if exists ofc_unit_list();
drop function if exists ofc_unit_set(uuid, text);
drop function if exists ofc_unit_remove(uuid);
drop function if exists ofc_can_own_meetings();
drop function if exists ofc_is_unit_head(uuid);
drop table if exists ofc_units;
