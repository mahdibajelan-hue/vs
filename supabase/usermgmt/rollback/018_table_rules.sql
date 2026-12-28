-- Undo of usermgmt 018: every module back to its own rule. The functions keep their new shape (they carry the old rule inside and follow it while
-- the switch is off), so turning the switch off is the whole undo; nothing depends on the switch being there.
update um_config set value = '{}'::jsonb, updated_at = now() where key = 'module_rules';
notify pgrst, 'reload schema';
