-- rollback of execution/074_basic_design_transmittals.sql — deletes the lists, transmittals and comments of basic design.
-- Afterwards re-run 072 (AFD policies) and 073 (ex_bd_can_*, ex_bd_credit, ex_bd_compute, ex_bd_lock_guard, notifications).
-- The contracts and certificates already posted to finance stay there; remove them in the finance module if needed.
drop trigger if exists ex_bd_statement_fin on ex_bd_statements;
drop trigger if exists ex_bd_contract_fin on ex_bd_contracts;
drop trigger if exists ex_bd_cycle_guard on ex_eng_doc_cycles;
drop function if exists public.ex_bd_statement_fin();
drop function if exists public.ex_bd_contract_fin();
drop function if exists public.ex_bd_cycle_guard();
drop function if exists public.ex_bd_fin_post(uuid);
drop function if exists public.ex_bd_fin_sync(uuid);
drop function if exists public.ex_bd_rules();
drop function if exists public.ex_bd_comment_del(uuid);
drop function if exists public.ex_bd_comment_add(uuid, text, uuid, text, text);
drop function if exists public.ex_bd_review_undo(uuid);
drop function if exists public.ex_bd_review(uuid, jsonb, boolean);
drop function if exists public.ex_bd_transmittal_act(uuid, text, text);
drop function if exists public.ex_bd_transmittal_issue(uuid, text, text, date, jsonb);
drop function if exists public.ex_bd_list_act(uuid, text, text);
drop table if exists ex_bd_comments;
delete from ex_eng_doc_cycles where transmittal_id is not null;
alter table ex_eng_doc_cycles drop column if exists transmittal_id, drop column if exists received_on, drop column if exists proposed_result, drop column if exists proposed_on, drop column if exists proposed_by, drop column if exists file_path, drop column if exists file_name;
drop table if exists ex_bd_transmittals;
drop table if exists ex_bd_lists;
drop trigger if exists ex_bd_lock_guard on ex_eng_docs;
drop function if exists public.ex_bd_lock_guard();
drop function if exists public.ex_bd_list_items(uuid);
drop function if exists public.ex_bd_list_status(uuid);
drop function if exists public.ex_bd_begin(uuid);
drop function if exists public.ex_bd_log(text, text);
drop function if exists public.ex_bd_file_ok(uuid, text);
alter table ex_eng_docs drop column if exists list_weight;
drop policy if exists merged_insert on ex_eng_docs;
create policy merged_insert on ex_eng_docs for insert to authenticated with check (ex_allows(project_id, 'edit_activities') or ex_can_configure(project_id));
drop policy if exists merged_update on ex_eng_docs;
create policy merged_update on ex_eng_docs for update to authenticated using (ex_allows(project_id, 'edit_activities') or ex_can_configure(project_id)) with check (ex_allows(project_id, 'edit_activities') or ex_can_configure(project_id));
drop policy if exists merged_delete on ex_eng_docs;
create policy merged_delete on ex_eng_docs for delete to authenticated using (ex_allows(project_id, 'edit_activities') or ex_can_configure(project_id));
drop policy if exists bd_files_read on storage.objects;
drop policy if exists bd_files_write on storage.objects;
do $$ declare t text; begin
  foreach t in array array['ex_eng_docs', 'ex_eng_doc_cycles', 'ex_eng_afd', 'ex_project_roles', 'ex_settings'] loop
    execute format('drop policy if exists app_module_gate on %I', t);
    execute format('create policy app_module_gate on %I as restrictive for all to authenticated using ((select public.app_module_open(''execution''))) with check ((select public.app_module_open(''execution'')))', t);
  end loop;
end $$;
delete from ex_project_roles where role = 'designer';
delete from um_positions where key = 'design_consultant' and not exists (select 1 from master_project_team where position_key = 'design_consultant');
