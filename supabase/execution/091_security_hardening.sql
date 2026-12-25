-- execution/091: what the security audit and penetration test of Dey 1405 found open in the database, closed.
--   1. internal helpers (SECURITY DEFINER, no check of their own) could be called directly by any signed-in user: the text of
--      any minutes, the approval steps of a change request, forged lines in the histories, forced scoring of a test …
--   2. visitors without an account held rights on nearly every table and on helpers they never need
--   3. files of station piping, PSSR and the lifecycle were open to every signed-in user; so were writes to other projects
--   4. the second step of sign-in was asked by the pages only; a stolen password alone could still read the data
--      through the API. sec_gate() now runs before every request (PostgREST pre-request); it also shuts out a disabled
--      account at once, and refuses direct calls to the one helper that must stay executable
--   5. setting a new password ends the sessions opened with the old one (sec_end_sessions, service only)
-- Idempotent. Rollback: rollback/execution_091_rollback.sql

-- ── 1, 2: functions
do $$ declare f record; a boolean; s boolean; needed text[];
  inner_only constant text[] := array['app_can', 'cm_activate_next', 'cm_basis', 'cm_build_steps', 'cm_can_evaluate', 'cm_can_submit', 'cm_has_role', 'cm_log', 'cm_resolve', 'cm_roles_in',
    'cm_t2', 'cm_t3', 'comp_decision_note_count', 'comp_doc_object_size', 'comp_doc_validate', 'comp_increment_question_usage',
    'comp_mcq_candidate_answer', 'comp_mcq_score_test_core', 'comp_public_extra_scores_get', 'comp_public_results_get_v1_unused',
    'comp_readiness_percent', 'comp_self_service_add_attachment', 'create_im_project_with_admin', 'create_rm_project_with_manager', 'ds_me',
    'esg_daily_anchor', 'esg_is_id_officer', 'esg_may_sign', 'esg_mn_content', 'esg_required_level', 'esg_revoke_device', 'esg_step_up',
    'ex_bd_comment_add', 'ex_bd_comment_del', 'ex_bd_is_lead', 'ex_bd_may_issue', 'ex_bd_me', 'ex_bd_mode', 'ex_can_register', 'ex_contractor_signed',
    'ex_dd_comment_add', 'ex_dd_comment_del', 'ex_dd_freeze_notices', 'ex_dd_is_head', 'ex_dd_is_lead', 'ex_dd_may_issue', 'ex_dd_me', 'ex_dd_mode',
    'ex_dd_review_notices', 'ex_dd_validity_notices', 'ex_doc_comment_add', 'ex_final_signed', 'ex_hist', 'ex_is_sup_head', 'ex_ncr_create',
    'ex_ncr_links_refresh', 'ex_ncr_log', 'ex_person_signer_ok', 'ex_pkg_can', 'ex_pkg_notices', 'ex_qc_allows', 'ex_register_entry_pipes',
    'ex_report_status_of', 'ex_statement_prev', 'ex_weld_conflict_scan', 'fin_can_configure', 'fin_contract_project', 'fin_save_cashflow_plan',
    'fin_sync_change', 'im_bale_new_code', 'im_bale_unlink', 'im_central_access', 'im_enqueue', 'im_ingest_issue', 'im_notif_mark_read',
    'im_project_role', 'im_resolve_recipients', 'im_team_manager', 'inbox_my_items_base', 'la_can_delete', 'ms_bale_attach', 'ms_bale_dismiss',
    'ms_transition_v1_unused', 'mtl_is_member', 'mtl_item_project', 'mtl_onhand', 'mtl_stage_project', 'ofc_bale_new_code',
    'ofc_bale_unlink', 'ofc_is_unit_head', 'ofc_mn_bell', 'ofc_mn_problems', 'ofc_office_bell_core', 'personality_increment_question_usage',
    'personality_public_results_get', 'personality_score_assessment_core', 'personality_test_has_progress', 'pst_can_write',
    'rasta_direct_project_access', 'rasta_project_scope_ok', 'rm_central_access', 'rm_enqueue', 'rm_resolve_recipients', 'sec_require_step_up',
    'sms_month_usage', 'sv_can_manage', 'sv_fill_absent', 'sv_self_punch', 'tm_list_project_users', 'um_consistency_report', 'um_module_open_for',
    'um_position_access_on', 'um_position_level', 'um_position_role_for_source', 'wq_capa_can', 'wq_capa_me'];
  no_visitor constant text[] := array['chg_can_write_project', 'cm_can_manage_rules', 'cm_can_view', 'comp_can_access_assessment', 'comp_can_manage_development_plan',
    'comp_can_manage_documents', 'comp_can_rate_interview', 'comp_can_view_documents', 'comp_docs_staff_can_read', 'comp_docs_staff_can_write',
    'comp_inservice_is_rater', 'comp_inservice_manager', 'comp_is_assessment_designer', 'comp_is_lead', 'comp_is_question_designer', 'ex_allows',
    'ex_can_configure', 'ex_can_register_personnel', 'ex_can_register_pipes', 'fin_can_write', 'im_can_manage', 'im_can_see_decision', 'im_can_see_issue',
    'im_can_write_issue', 'im_is_project_member', 'la_can_edit', 'la_can_view', 'la_parcel_project', 'ms_can_edit_request', 'ms_is_admin_affairs',
    'ms_is_executive', 'ms_is_interested', 'ms_is_manager', 'ms_is_support', 'ms_mission_status', 'mtl_allows', 'mtl_can_configure',
    'personality_can_access_assessment', 'personality_is_assessment_designer', 'personality_is_module_admin', 'personality_is_report_viewer',
    'pf_can_govern', 'pf_can_score', 'project_role', 'pst_can_approve', 'pst_can_view', 'pst_certificate_project', 'pst_contract_project',
    'rasta_scope_ok_for_source', 'rasta_user_can_access_master_project', 'rm_can_edit', 'rm_can_manage', 'rm_can_view', 'rm_can_write_risk',
    'rm_is_any_manager', 'rm_is_project_member', 'rm_project_role', 'rm_risk_project', 'rp_can_configure', 'rp_can_review', 'rpl_access', 'rpl_can',
    'sch_can_edit', 'sh_can_access', 'sv_can_read', 'sv_can_write', 'sv_day_locked', 'sv_entry_ok', 'sv_is_head', 'um_position_access_on',
    'um_position_level'];
begin
  -- a helper that a row rule or a function running with the caller's own rights has come to use stays open
  select coalesce(array_agg(n), '{}') into needed from unnest(inner_only) n where exists (select 1 from pg_policies y where strpos(coalesce(y.qual, '') || coalesce(y.with_check, ''), n || '(') > 0)
    or exists (select 1 from pg_proc i where i.pronamespace = 'public'::regnamespace and not i.prosecdef and i.proname <> n and i.prosrc ~ ('\m' || n || '\s*\('));
  for f in select p.oid, p.oid::regprocedure sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.proname = any (inner_only || no_visitor) loop
    a := has_function_privilege('authenticated', f.oid, 'execute') and (not f.proname = any (inner_only) or f.proname = any (needed)); s := has_function_privilege('service_role', f.oid, 'execute');
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to postgres', f.sig);
    if a then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if s then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
  -- left over from tests of the change module, and superseded by newer versions
  for f in select p.oid::regprocedure sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('cm_t1', 'cm_t2', 'cm_t3', 'comp_public_results_get_v1_unused', 'ms_transition_v1_unused') loop execute format('drop function %s', f.sig); end loop;
end $$;

-- ── 2: tables. The public pages work through functions; the one table they read is the text of the maturity levels
revoke all on all tables in schema public from anon;
do $$ begin if to_regclass('public.comp_role_maturity_guidance') is not null then grant select on comp_role_maturity_guidance to anon; end if; end $$;
revoke truncate, references, trigger on all tables in schema public from authenticated;
do $$ declare r text; begin
  foreach r in array array['postgres', 'supabase_admin'] loop
    begin execute format('alter default privileges for role %I in schema public revoke all on tables from anon', r); execute format('alter default privileges for role %I in schema public revoke truncate, references, trigger on tables from authenticated', r);
    exception when insufficient_privilege then null; end; -- on the cloud the tables of supabase_admin are not ours to set
  end loop;
end $$;

-- ── 3: only inside one's own projects
do $$ declare t record; begin
  for t in select c.table_name t, c.column_name k from information_schema.columns c join pg_class p on p.relname = c.table_name and p.relnamespace = 'public'::regnamespace and p.relkind = 'r'
    where c.table_schema = 'public' and ((c.table_name ~ '^plc_' and c.column_name = 'project_id') or (c.table_name ~ '^sp_' and c.column_name = 'master_project_id')) and c.data_type = 'uuid' loop
    execute format('drop policy if exists sec_own_projects on %I', t.t);
    execute format('create policy sec_own_projects on %I as restrictive for all to authenticated using (%I in (select my_projects())) with check (%I in (select my_projects()))', t.t, t.k, t.k);
  end loop;
end $$;
drop policy if exists plc_docs_read_authenticated on storage.objects; drop policy if exists plc_docs_write_authenticated on storage.objects; drop policy if exists plc_docs_update_authenticated on storage.objects;
drop policy if exists plc_docs_read on storage.objects; drop policy if exists plc_docs_write on storage.objects;
create policy plc_docs_read on storage.objects for select to authenticated using (bucket_id = 'plc-docs' and (select my_module_any(array['lifecycle', 'stagegate'])) and split_part(name, '/', 1) in (select p::text from my_projects() p));
create policy plc_docs_write on storage.objects for insert to authenticated with check (bucket_id = 'plc-docs' and (select my_module_any(array['lifecycle', 'stagegate'])) and split_part(name, '/', 1) in (select p::text from my_projects() p));
drop policy if exists sp_drawings_read on storage.objects; drop policy if exists sp_drawings_write on storage.objects;
create policy sp_drawings_read on storage.objects for select to authenticated using (bucket_id = 'sp-drawings' and (select my_module_any(array['stationpiping', 'execution'])) and split_part(name, '/', 1) in (select p::text from my_projects() p));
create policy sp_drawings_write on storage.objects for insert to authenticated with check (bucket_id = 'sp-drawings' and (select my_module_any(array['stationpiping', 'execution'])) and split_part(name, '/', 1) in (select p::text from my_projects() p));
drop policy if exists pssr_docs_read on storage.objects; drop policy if exists pssr_docs_write on storage.objects;
create policy pssr_docs_read on storage.objects for select to authenticated using (bucket_id = 'pssr-docs' and (select my_module_any(array['pssr'])) and exists (select 1 from public.pssr_systems s where s.id::text = split_part(objects.name, '/', 1) and s.master_project_id in (select my_projects())));
create policy pssr_docs_write on storage.objects for insert to authenticated with check (bucket_id = 'pssr-docs' and (select my_module_any(array['pssr'])) and exists (select 1 from public.pssr_systems s where s.id::text = split_part(objects.name, '/', 1) and s.master_project_id in (select my_projects())));
-- rules of files that need a signed-in person are not weighed for visitors at all (they would read tables a visitor may not)
do $$ declare p text; begin
  for p in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and 'public' = any (roles) and policyname not in ('avatars_public_read', 'ms_carrier_logos_obj_read') loop execute format('alter policy %I on storage.objects to authenticated', p); end loop;
end $$;
-- a photo is a photo: this bucket is public, and a page or a drawing with a script in it must not be served from it
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'], file_size_limit = coalesce(file_size_limit, 10485760) where id = 'avatars';

-- ── 4: the session itself
/* active account, and — for whoever has an authenticator, while the admin asks for the second step — a session that passed it */
create or replace function public.sec_session_ok() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is null or (
    not exists (select 1 from profiles where id = auth.uid() and coalesce(account_status, 'active') <> 'active')
    and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or coalesce((select login_2fa from sec_settings where id = 1), 'off') = 'off'
      or exists (select 1 from sec_verified v where v.user_id = auth.uid() and v.session_id = auth.jwt() ->> 'session_id' and v.purpose = 'login')
      or not exists (select 1 from auth.mfa_factors m where m.user_id = auth.uid() and m.status = 'verified'))) $f$;
create or replace function public.sec_gate() returns void language plpgsql security definer set search_path to 'public' as $f$
declare p text := coalesce(current_setting('request.path', true), '');
begin
  if p = '/rpc/im_log_event' then raise exception 'not_allowed' using errcode = '42501'; end if; -- written by the triggers only
  -- what the page of the second step itself needs
  if auth.uid() is null or p in ('/rpc/sec_my_policy', '/rpc/sec_mark_totp', '/profiles') then return; end if;
  if not sec_session_ok() then raise exception 'second_step_required' using errcode = '42501', hint = 'complete the second step of sign-in'; end if;
end $f$;
revoke all on function public.sec_session_ok(), public.sec_gate() from public;
grant execute on function public.sec_session_ok(), public.sec_gate() to anon, authenticated, service_role;
drop policy if exists sec_session on public.profiles;
create policy sec_session on public.profiles as restrictive for select to authenticated using (id = (select auth.uid()) or (select sec_session_ok()));
drop policy if exists sec_session on storage.objects;
create policy sec_session on storage.objects as restrictive for all to authenticated using ((select public.sec_session_ok())) with check ((select public.sec_session_ok()));
alter role authenticator set pgrst.db_pre_request = 'public.sec_gate';

-- ── 5
create or replace function public.sec_end_sessions(p_user uuid) returns int language plpgsql security definer set search_path to 'public' as $f$
declare n int; begin delete from auth.sessions where user_id = p_user; get diagnostics n = row_count; delete from sec_verified where user_id = p_user; return n; end $f$;
revoke all on function public.sec_end_sessions(uuid) from public, anon, authenticated;
grant execute on function public.sec_end_sessions(uuid) to service_role;
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
