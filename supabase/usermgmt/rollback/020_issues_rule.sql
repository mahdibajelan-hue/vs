-- Undo of usermgmt 020: issues and actions back to its own rule. The functions carry the old rule inside and follow it while the switch is off,
-- so turning the switch off is the whole undo.
update um_config set value = value - 'issues', updated_at = now() where key = 'module_rules';
notify pgrst, 'reload schema';
