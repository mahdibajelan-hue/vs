-- Undo of 014: removes the MRS signatures (they are lost) and the locks. The statements module of the same release needs mrs_date.
drop trigger if exists trg_mtl_mrs_line_guard on mtl_warehouse_lines;
drop trigger if exists trg_mtl_mrs_receipt_guard on mtl_warehouse_receipts;
drop function if exists mtl_mrs_sign(uuid, text);
drop function if exists mtl_mrs_signers(uuid);
drop function if exists mtl_mrs_reopen(uuid, text);
drop function if exists mtl_inspect_part(uuid, numeric);
drop function if exists mtl_mrs_line_guard();
drop function if exists mtl_mrs_receipt_guard();
drop table if exists mtl_mrs_signatures;
alter table mtl_warehouse_receipts drop column if exists mrs_date;
