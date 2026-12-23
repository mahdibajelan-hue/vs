-- rollback of execution/073_basic_design_contract_statements.sql — deletes the basic-design contracts and statements.
-- my_engineering_notifications goes back by re-running its previous definition (execution/041_eng_doc_cycles.sql or later).
drop trigger if exists ex_bd_lock_guard on ex_eng_docs;
drop function if exists public.ex_bd_lock_guard();
drop function if exists public.ex_bd_statement_act(uuid, text, text);
drop function if exists public.ex_bd_statement_save(uuid, date, text, uuid);
drop function if exists public.ex_bd_preview(uuid, date);
drop function if exists public.ex_bd_compute(uuid, date);
drop function if exists public.ex_bd_credit(ex_eng_docs, date, jsonb);
drop table if exists ex_bd_statement_lines;
drop table if exists ex_bd_statements;
drop table if exists ex_bd_contracts;
drop function if exists public.ex_bd_contract_guard();
drop function if exists public.ex_bd_can_write(uuid);
drop function if exists public.ex_bd_can_approve(uuid);
