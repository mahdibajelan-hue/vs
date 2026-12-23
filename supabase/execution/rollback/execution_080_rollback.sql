-- rollback of execution/080_statement_signatures.sql. The trust center's records of the signatures stay.
-- Afterwards re-run 073 (ex_bd_statement_act), 074 (ex_bd_can_approve, notices), 076 (notices of the review) and esign/001 (esg_can_see, esg_verify).
drop function if exists public.ex_bd_statement_signs(uuid, uuid);
drop function if exists public.ex_bd_statement_sign(uuid, text);
drop function if exists public.ex_bd_my_sign_turn(uuid) cascade;
drop function if exists public.ex_bd_open_version(uuid);
drop function if exists public.ex_bd_statement_content(uuid);
drop function if exists public.ex_bd_sign_steps_save(uuid, jsonb);
drop function if exists public.ex_bd_sign_flow(uuid);
drop function if exists public.ex_bd_signers(uuid);
drop function if exists public.esg_facts(uuid);
drop table if exists ex_bd_sign_steps;
update um_positions set active = false where key in ('engineering_head', 'design_consultant_pm');
