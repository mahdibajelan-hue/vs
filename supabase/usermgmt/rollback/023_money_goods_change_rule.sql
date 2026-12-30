-- Undo of usermgmt 023: the three modules back to their own questions. The old question of each function lives beside it (…_own) and is the one
-- asked while the switch is off, and the extra policies answer «yes» then, so turning the switches off is the whole undo.
update um_config set value = value - 'statements' - 'change' - 'material', updated_at = now() where key = 'module_rules';
notify pgrst, 'reload schema';
