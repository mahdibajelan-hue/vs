-- Rollback of 082. The lists of experts, the review matrix, the files made ready and the signature pictures are lost.
drop trigger if exists ex_bd_tr_steps on ex_bd_transmittals;
drop trigger if exists ex_bd_letter_sign on ex_bd_letters;
drop trigger if exists ex_bd_cycle_ready on ex_eng_doc_cycles;
do $$ declare f record; begin
  for f in select oid::regprocedure p from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ex_bd_tr_steps', 'ex_bd_letter_sign', 'ex_bd_cycle_ready', 'ex_bd_disc', 'ex_bd_doc_type', 'ex_bd_route_default', 'ex_bd_named', 'ex_bd_holds', 'ex_bd_may_issue', 'ex_bd_may_receive', 'ex_bd_is_lead',
    'ex_bd_side_people', 'ex_bd_workday', 'ex_bd_add_days', 'ex_bd_route', 'ex_bd_route_again', 'ex_bd_reviewer_set', 'ex_bd_put_sign', 'ex_bd_sign_mine', 'ex_bd_paper_signs', 'ex_bd_unanswered', 'ex_bd_ready_set', 'ex_bd_routing', 'ex_bd_experts_save', 'ex_bd_route_save', 'ex_bd_owner_set', 'ex_bd_owner') loop
    execute 'drop function if exists ' || f.p || ' cascade';
  end loop;
end $$;
drop table if exists ex_bd_experts, ex_bd_routes, ex_bd_owners, ex_bd_ready, ex_bd_signs;
alter table ex_bd_reviewers drop column if exists lead, drop column if exists advice;
-- then run 076, 078 and 081 again for ex_bd_reviewer_set, ex_bd_comment_act, ex_bd_comment_save and ex_bd_review_notices
