-- Undo of usermgmt 026: the level as it was.
update um_position_access set level = 'review' where position_key = 'contractor_pm' and module_key = 'landacq' and level = 'submit';
