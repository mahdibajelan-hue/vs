-- Rollback of supabase/missions/023_previsit_learning.sql
drop function if exists ms_previsit(uuid);
drop function if exists ms_transfer_findings_bulk(uuid, text, jsonb);
drop function if exists ms_template_learning();
