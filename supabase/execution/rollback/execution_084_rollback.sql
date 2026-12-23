-- Rollback of 084. The packages, the operator's answers, the points and the certificates of the module are lost; what was
-- signed stays in the trust center (esg_*), the meetings and minutes in the office module, the requests in change management.
drop trigger if exists ex_bd_hold on ex_bd_revals;
drop trigger if exists ex_bd_hold on ex_eng_doc_cycles;
drop trigger if exists ex_bd_hold on ex_eng_docs;
drop trigger if exists ex_bd_hold on ex_eng_afd;
drop policy if exists ex_bd_contracts_not_operator on ex_bd_contracts;
drop policy if exists ex_bd_statements_not_operator on ex_bd_statements;
drop policy if exists bd_files_write_operator on storage.objects;
do $$ declare d text; f record; begin
  execute replace(pg_get_functiondef('public.my_engineering_notifications()'::regprocedure), ' || ex_bd_freeze_notices()', '');
  execute replace(pg_get_functiondef('public.ofc_can_own_meetings()'::regprocedure), ' or ex_bd_is_head()', '');
  execute replace(pg_get_functiondef('public.ofc_mn_can_create()'::regprocedure), ' or ex_bd_is_head()', '');
  execute replace(pg_get_functiondef('public.ex_bd_preview(uuid,date)'::regprocedure), ' and not ex_bd_operator_only(p_project)', '');
  d := replace(pg_get_functiondef('public.esg_can_see(uuid)'::regprocedure), ' and not ex_bd_operator_only(s.project_id)', '');
  execute replace(d, 'if d.source_table = ''ex_bd_freezes'' then return coalesce((select ex_can_view(s.project_id) from ex_bd_freezes s where s.id = d.source_id), false); end if;', '');
  d := pg_get_functiondef('public.esg_facts(uuid)'::regprocedure);
  execute regexp_replace(d, 'when ''ex_bd_freezes'' then [^\n]*\n\s*', '');
  for f in select oid::regprocedure p from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ex_bd_is_operator', 'ex_bd_operator_only', 'ex_bd_is_head', 'ex_bd_today', 'ex_bd_add_workdays', 'ex_bd_op_rule', 'ex_bd_need_head', 'ex_bd_frozen_in', 'ex_bd_change_of', 'ex_bd_minutes_of', 'ex_bd_review_final', 'ex_bd_reopen', 'ex_bd_pack_send', 'ex_bd_pack_act', 'ex_bd_pack_answer', 'ex_bd_review_plan', 'ex_bd_review_link', 'ex_bd_review_choices', 'ex_bd_point_save', 'ex_bd_point_act',
      'ex_bd_freeze_gates', 'ex_bd_freeze_check', 'ex_bd_gates_pass', 'ex_bd_freeze_open', 'ex_bd_hash_todo', 'ex_bd_hash_put', 'ex_bd_hash_checked', 'ex_bd_freeze_content', 'ex_bd_freeze_version', 'ex_bd_freeze_turn', 'ex_bd_freeze_send', 'ex_bd_freeze_sign', 'ex_bd_freeze_act', 'ex_bd_freeze_hold', 'ex_bd_impact', 'ex_bd_change_impact', 'ex_bd_change_open', 'ex_bd_change_release', 'ex_bd_change_unlink', 'ex_bd_freeze_data', 'ex_bd_frozen_docs', 'ex_bd_freeze_notices') loop
    execute format('drop function if exists %s', f.p);
  end loop;
end $$;
drop table if exists ex_bd_changes, ex_bd_freeze_docs, ex_bd_freezes, ex_bd_points, ex_bd_reviews, ex_bd_pack_items, ex_bd_packs;
delete from ex_bd_signs where kind = 'pack';
alter table ex_bd_signs drop constraint if exists ex_bd_signs_kind_check;
alter table ex_bd_signs add constraint ex_bd_signs_kind_check check (kind in ('tr_issue', 'tr_receive', 'letter'));
-- the position «نمایندهٔ بهره‌بردار» stays: people may hold it. esg_is_strict keeps «design_freeze», so signed certificates still verify
notify pgrst, 'reload schema';
