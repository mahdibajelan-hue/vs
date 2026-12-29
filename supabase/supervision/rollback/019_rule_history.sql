-- Undo 019: the switches are changed as before; the kept history goes with the table.
drop trigger if exists sv_settings_rule_guard on sv_settings;
drop trigger if exists sv_settings_rule_note on sv_settings;
drop function if exists sv_rule_guard();
drop function if exists sv_rule_note();
drop table if exists sv_rule_log;
notify pgrst, 'reload schema';
