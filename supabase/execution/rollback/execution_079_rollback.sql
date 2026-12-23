-- rollback of execution/079_document_review_library.sql: the comment bank, the checklists and their findings are deleted
drop function if exists public.ex_bd_check_set(uuid, text, text, text, text, text);
drop function if exists public.ex_bd_checklist_save(uuid, text, text, text, jsonb);
drop function if exists public.ex_bd_bank_used(uuid);
drop function if exists public.ex_bd_bank_save(uuid, uuid, jsonb);
drop table if exists ex_bd_check_marks;
drop table if exists ex_bd_checklists;
drop table if exists ex_bd_bank;
