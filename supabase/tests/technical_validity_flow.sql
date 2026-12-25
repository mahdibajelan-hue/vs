-- Flow and access test of execution/083 with a separate person in every place. Test database only: it ends with an
-- exception on purpose («RESULT …»), so nothing it does stays. Every «BAD» in the result is a failure.
do $t$
declare u uuid[]; hd uuid; pm uuid; dx uuid; ld uuid; pid uuid; s uuid; d uuid; e uuid; ext uuid; tr uuid; cyc uuid; k uuid; o text := ''; f text; n int; path text; cr jsonb; before numeric; mid numeric; day date := (now() at time zone 'Asia/Tehran')::date; j jsonb; was date;
begin
  select project_id, array_agg(id order by doc_no) into pid, u from ex_eng_docs x where stream = 'basic' and status = 'approved' and list_weight is not null and not critical and not exists (select 1 from ex_bd_comments c where c.doc_id = x.id and c.parent_id is null and c.status in ('open', 'reopened', 'answered')) group by 1 having count(*) >= 3 limit 1;
  s := u[1]; d := u[2]; e := u[3];
  select array_agg(id) into u from (select p.id from profiles p where not coalesce(p.is_admin, false) and not exists (select 1 from ex_project_roles x where x.user_id = p.id and x.project_id = pid)
    and not rasta_has_permission(p.id, 'execution', 'configure') and not exists (select 1 from master_project_team t where t.user_id = p.id and t.project_id = pid) order by p.id limit 4) q;
  if pid is null or coalesce(array_length(u, 1), 0) < 4 then raise exception 'RESULT no data to test with'; end if;
  hd := u[1]; pm := u[2]; dx := u[3]; ld := u[4];
  insert into rasta_user_module_access (user_id, module_key, has_access) select x, 'basicdesign', true from unnest(u) x on conflict (user_id, module_key) do update set has_access = true, expires_at = null;
  insert into master_project_team (project_id, user_id, person_name, position_key) values (pid, hd, 'hd', 'engineering_head'), (pid, pm, 'pm', 'design_consultant_pm');
  insert into ex_project_roles (project_id, user_id, role, active) values (pid, hd, 'employer', true), (pid, pm, 'designer', true), (pid, dx, 'designer', true), (pid, ld, 'viewer', true) on conflict do nothing;
  insert into sec_verified (user_id, session_id, purpose, method, verified_at) values (pm, 'flow', 'sign', 'totp', now()); -- execution/094: a transmittal asks for a one-time code
  insert into user_signatures (user_id, image) values (pm, 'data:image/png;base64,PM') on conflict (user_id) do nothing;
  insert into ex_bd_experts (project_id, side, discipline, user_id, lead) select distinct pid, 'employer', ex_bd_disc(discipline, doc_no), ld, true from ex_eng_docs where id in (s, d, e) on conflict do nothing;
  insert into ex_bd_experts (project_id, side, discipline, user_id, lead) select distinct pid, 'designer', ex_bd_disc(discipline, doc_no), dx, true from ex_eng_docs where id in (s, d, e) on conflict do nothing;
  delete from ex_bd_basis where doc_id in (s, d, e); delete from ex_bd_links where doc_id in (s, d, e);
  select credits into cr from ex_bd_contracts where project_id = pid; cr := coalesce(cr, '{"first":60,"later":70,"noted":80,"approved":100}');
  select pct into before from ex_eng_docs x, lateral ex_bd_credit(x, day, cr) where x.id = s; select actual_approved into was from ex_eng_docs where id = s;
  select name into path from storage.objects where bucket_id = 'bd-files' and ex_afd_path_project(name) = pid and lower(name) like '%.pdf' limit 1;
  j := jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('doc_id', s, 'rev', 'Z', 'purpose', 'IFA', 'file_path', path, 'file_name', 'x.pdf')));
  -- letter → S → D → E
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
  begin perform ex_bd_transmittal_issue(pid, '', '', null, j); o := o || 'BAD approved document sent again without a case; '; exception when others then null; end;
  ext := ex_bd_source_save(pid, null, 'Design letter', 'letter', '1', '');
  perform ex_bd_basis_set(s, jsonb_build_array(jsonb_build_object('source_id', ext, 'topic', 'design pressure')));
  perform ex_bd_basis_set(d, jsonb_build_array(jsonb_build_object('source_doc', s, 'topic', 'line size'))); perform ex_bd_basis_set(e, jsonb_build_array(jsonb_build_object('source_doc', d)));
  if exists (select 1 from ex_bd_revals where doc_id in (s, d, e)) then o := o || 'BAD case without a change; '; end if;
  begin perform ex_bd_source_save(pid, ext, 'Design letter', 'letter', '2', ''); o := o || 'BAD change without words; '; exception when others then null; end;
  perform ex_bd_source_save(pid, ext, 'Design letter', 'letter', '2', 'pressure 75 to 85 bar');
  if (select count(*) from ex_bd_revals where doc_id in (s, d, e) and status = 'open') <> 1 then o := o || 'BAD the alarm ran down the chain; '; end if;
  select id into k from ex_bd_revals where doc_id = s and status = 'open';
  if (select status from ex_eng_docs where id = s) <> 'approved' then o := o || 'BAD approval lost; '; end if;
  -- editing the number does not silence the case
  perform ex_bd_basis_set(s, jsonb_build_array(jsonb_build_object('source_id', ext, 'topic', 'design pressure')));
  if (select seq from ex_bd_links where doc_id = s) <> 1 then o := o || 'BAD basis moved without a judgement; '; end if;
  begin perform ex_bd_basis_set(s, '[]'); o := o || 'BAD source removed under a case; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', dx, 'role', 'authenticated')::text, true);
  if not exists (select 1 from jsonb_array_elements(ex_bd_validity_notices()) x where x->>'id' like 'bd-va-%') then o := o || 'BAD expert is not told; '; end if;
  begin perform ex_bd_reval_act(array[k], 'assess', '{"outcome":"none","reason":"ok"}'); o := o || 'BAD judged without a reason; '; exception when others then null; end;
  begin perform ex_bd_reval_act(array[k], 'assess', '{"outcome":"revise","reason":"wall thickness changes with pressure"}'); o := o || 'BAD revision without a cause; '; exception when others then null; end;
  perform ex_bd_reval_act(array[k], 'assess', '{"outcome":"revise","reason":"wall thickness changes with pressure","cause":"employer"}');
  begin perform ex_bd_reval_act(array[k], 'confirm'); o := o || 'BAD consultant confirms; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ld, 'role', 'authenticated')::text, true);
  begin perform ex_bd_reval_act(array[k], 'confirm'); o := o || 'BAD lead reopens an approved document; '; exception when others then o := o || sqlerrm || ' | '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  if not exists (select 1 from jsonb_array_elements(my_engineering_notifications()) x where x->>'id' like 'bd-vc-%') then o := o || 'BAD head is not told; '; end if;
  perform ex_bd_reval_act(array[k], 'confirm');
  -- the next revision of S
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
  begin perform ex_bd_transmittal_issue(pid, '', '', null, j); o := o || 'BAD sent on an old basis; '; exception when others then o := o || sqlerrm || ' | '; end;
  perform ex_bd_basis_set(s, jsonb_build_array(jsonb_build_object('source_id', ext, 'topic', 'design pressure')));
  begin perform ex_bd_transmittal_issue(pid, '', '', null, j); o := o || 'BAD sent without saying what changed; '; exception when others then o := o || sqlerrm || ' | '; end;
  tr := ex_bd_transmittal_issue(pid, '', '', null, jsonb_build_array(j->0 || '{"change":"wall thickness 17.5 to 19.1"}'));
  select id into cyc from ex_eng_doc_cycles where transmittal_id = tr; select basis::text into f from ex_eng_doc_cycles where id = cyc; o := o || '[basis ' || f || '] ';
  select status || ' ' || (actual_approved = was) into f from ex_eng_docs where id = s; select pct into mid from ex_eng_docs x, lateral ex_bd_credit(x, day, cr) where x.id = s; o := o || format('[in circulation: %s, credit %s -> %s] ', f, before, mid);
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  perform ex_bd_transmittal_act(tr, 'receive');
  perform ex_bd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'approved')), true);
  select string_agg(status, ',') into f from ex_bd_revals where doc_id = s; o := o || '[S: ' || f || '] ';
  select string_agg(status || ' ' || from_rev || '>' || to_rev || ' ' || changed, ',') into f from ex_bd_revals where doc_id = d; o := o || '[D: ' || coalesce(f, 'BAD none') || '] ';
  if exists (select 1 from ex_bd_revals where doc_id = e) then o := o || 'BAD E alarmed before D changed; '; end if;
  -- the approval of S taken back, and given again
  perform ex_bd_review_undo(cyc); if exists (select 1 from ex_bd_revals where doc_id = d and status = 'open') then o := o || 'BAD case left after undo; '; end if;
  perform ex_bd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'approved')), true);
  select id into k from ex_bd_revals where doc_id = d and status = 'open'; if k is null then o := o || 'BAD no case after the second approval; '; end if;
  -- D: no effect, with a reason, confirmed by the lead
  perform set_config('request.jwt.claims', json_build_object('sub', dx, 'role', 'authenticated')::text, true);
  perform ex_bd_reval_act(array[k], 'assess', '{"outcome":"none","reason":"outside diameter is unchanged"}');
  perform set_config('request.jwt.claims', json_build_object('sub', ld, 'role', 'authenticated')::text, true);
  begin perform ex_bd_stop_set(d, 'because I say so'); o := o || 'BAD lead stops a document; '; exception when others then null; end;
  perform ex_bd_reval_act(array[k], 'confirm');
  select r.status || ' basis ' || l.rev into f from ex_bd_revals r join ex_bd_links l on l.doc_id = r.doc_id where r.id = k; o := o || '[D: ' || f || '] ';
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  perform ex_bd_stop_set(d, 'site must not build from it'); select string_agg(state, ',') into f from ex_bd_afd_alerts(pid) where doc_id = d; o := o || '[AFD: ' || coalesce(f, 'BAD none') || '] '; perform ex_bd_stop_set(d, 'cleared after the site meeting');
  if (select count(*) from jsonb_array_elements(ex_bd_validity(pid)->'stop_log')) < 2 then o := o || 'BAD stops not logged; '; end if;
  if has_table_privilege('authenticated', 'ex_bd_revals', 'select') or has_table_privilege('authenticated', 'ex_bd_links', 'insert') or has_function_privilege('authenticated', 'ex_bd_check_doc(uuid)', 'execute') then o := o || 'BAD privileges; '; end if;
  raise exception 'RESULT %', o;
end $t$;
