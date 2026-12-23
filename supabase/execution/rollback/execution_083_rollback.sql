-- Rollback of 083. The declared sources, the cases with their reasons and the stops are lost; approvals are untouched.
drop trigger if exists ex_bd_cycle_validity on ex_eng_doc_cycles;
drop trigger if exists ex_bd_cycle_basis on ex_eng_doc_cycles;
do $$ declare d text; f record; begin
  d := replace(pg_get_functiondef('public.my_engineering_notifications()'::regprocedure), ' || ex_bd_validity_notices()', ''); execute d;
  d := replace(pg_get_functiondef('public.ex_bd_transmittal_issue(uuid,text,text,date,jsonb)'::regprocedure), ' and not ex_bd_reopened(d.id)', ''); execute d;
  d := replace(pg_get_functiondef('public.ex_bd_ready_set(uuid,jsonb)'::regprocedure), ' and not ex_bd_reopened(p_doc)', ''); execute d;
  d := replace(pg_get_functiondef('public.ex_bd_comment_act(uuid,text,text,jsonb)'::regprocedure), 'ex_bd_last_result(k.doc_id) = ''approved''', 'exists (select 1 from ex_eng_doc_cycles where doc_id = k.doc_id and result = ''approved'')'); execute d;
  for f in select oid::regprocedure p from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ex_bd_cycle_validity', 'ex_bd_cycle_basis', 'ex_bd_last_result', 'ex_bd_was_approved', 'ex_bd_reopened', 'ex_bd_link_state', 'ex_bd_check_doc', 'ex_bd_basis_set', 'ex_bd_source_save', 'ex_bd_may_confirm', 'ex_bd_reval_act', 'ex_bd_stop_set', 'ex_bd_validity', 'ex_bd_afd_alerts', 'ex_bd_validity_notices', 'ex_bd_can_view_reval') loop execute 'drop function if exists ' || f.p; end loop;
end $$;
drop table if exists ex_bd_links, ex_bd_basis, ex_bd_basis_log, ex_bd_revals, ex_bd_stops, ex_bd_sources;
-- the columns basis and change_note of ex_eng_doc_cycles stay: they are part of what was sent
