-- back to 095. Run after this file, to restore the earlier bodies: 063_sign_sends.sql (ex_report_submit_core), 095_minutes_in_statements.sql
-- (ex_form_basis, ex_payable_basis_core, ex_approved_total). Both are safe to run again. Then:
-- the price-list minutes and the shared reference stay in their tables until these lines are run on purpose.
delete from public.ex_sign_slots where form_key = 'price_rows';
drop function if exists public.ex_action_rows(uuid, uuid, jsonb);
drop function if exists public.ex_lib_learn(uuid, jsonb);
drop table if exists public.ex_surcharge_use, public.ex_row_works, public.ex_lib_rules, public.ex_lib_items, public.ex_lib_books;
drop function if exists public.ex_lib_editor();
