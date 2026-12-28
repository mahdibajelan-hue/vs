-- Undo of usermgmt 021: the four modules back to their own roles. The functions carry the old rule inside and follow it while the switch is off,
-- and the extra policies answer «yes» then, so turning the switch off is the whole undo.
update um_config set value = value - 'execution', updated_at = now() where key = 'module_rules';
notify pgrst, 'reload schema';
