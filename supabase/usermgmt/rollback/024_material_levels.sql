-- Undo of usermgmt 024: the two levels as they were. (mtl_can_configure may stay: without the raised level it answers as before.)
update um_position_access set level = 'approve' where position_key = 'project_manager' and module_key = 'material' and level = 'manage';
update um_position_access set level = 'view' where position_key = 'site_supervisor' and module_key = 'material' and level = 'review';
