-- rollback of office/019: the bulk delete goes; ofc_mn_delete returns to office/012 (re-run 012 to restore it)
drop function if exists ofc_mn_delete_many(uuid[], text);
