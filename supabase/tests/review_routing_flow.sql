-- Flow and access test of execution/082 with a separate person in every place. Test database only: it ends with an
-- exception on purpose («RESULT …»), so nothing it does stays. Every «BAD» in the result is a failure.
do $t$
declare u uuid[]; hd uuid; pm uuid; dx uuid; ld uuid; e2 uuid; e3 uuid; pid uuid; did uuid; cyc uuid; tr uuid; a uuid; b uuid; k record; o text := ''; f text; n int; dt text; main text; j jsonb; path text;
begin
  select d.project_id, d.id, ex_bd_doc_type(d.doc_no, d.title), ex_bd_disc(d.discipline, d.doc_no) into pid, did, dt, main from ex_eng_docs d join ex_bd_comments c on c.doc_id = d.id and c.parent_id is null and c.status in ('open', 'reopened')
    where d.list_weight is not null and (select result from ex_eng_doc_cycles x where x.doc_id = d.id and x.result <> 'withdrawn' order by seq desc limit 1) in ('commented', 'approved_as_noted') limit 1;
  select array_agg(id) into u from (select p.id from profiles p where not coalesce(p.is_admin, false) and not exists (select 1 from ex_project_roles x where x.user_id = p.id and x.project_id = pid)
    and not rasta_has_permission(p.id, 'execution', 'configure') and not exists (select 1 from master_project_team t where t.user_id = p.id and t.project_id = pid) order by p.id limit 6) q;
  if pid is null or coalesce(array_length(u, 1), 0) < 6 then raise exception 'RESULT no data to test with'; end if;
  hd := u[1]; pm := u[2]; dx := u[3]; ld := u[4]; e2 := u[5]; e3 := u[6];
  insert into rasta_user_module_access (user_id, module_key, has_access) select x, 'basicdesign', true from unnest(u) x on conflict (user_id, module_key) do update set has_access = true, expires_at = null;
  insert into master_project_team (project_id, user_id, person_name, position_key) values (pid, hd, 'hd', 'engineering_head'), (pid, pm, 'pm', 'design_consultant_pm');
  insert into ex_project_roles (project_id, user_id, role, active) values (pid, hd, 'employer', true), (pid, pm, 'designer', true), (pid, dx, 'designer', true), (pid, ld, 'viewer', true), (pid, e2, 'viewer', true), (pid, e3, 'viewer', true) on conflict do nothing;
  insert into sec_verified (user_id, session_id, purpose, method, verified_at) values (pm, 'flow', 'sign', 'totp', now()); -- execution/094: a transmittal asks for a one-time code
  insert into user_signatures (user_id, image) values (pm, 'data:image/png;base64,PM'), (hd, 'data:image/png;base64,HD') on conflict (user_id) do update set image = excluded.image;
  select name into path from storage.objects where bucket_id = 'bd-files' and ex_afd_path_project(name) = pid and lower(name) like '%.pdf' limit 1;
  -- the head sets up his side; the consultant's manager his own
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  perform ex_bd_experts_save(pid, 'employer', jsonb_build_array(jsonb_build_object('discipline', main, 'user_id', ld, 'lead', true), jsonb_build_object('discipline', 'Welding', 'user_id', e2), jsonb_build_object('discipline', 'Coating', 'user_id', e3)));
  begin perform ex_bd_experts_save(pid, 'designer', '[]'); o := o || 'BAD head edits the consultant; '; exception when others then null; end;
  begin perform ex_bd_experts_save(pid, 'employer', jsonb_build_array(jsonb_build_object('discipline', main, 'user_id', dx))); o := o || 'BAD designer reviews; '; exception when others then null; end;
  perform ex_bd_route_save(pid, dt, array['Welding']);
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
  perform ex_bd_experts_save(pid, 'designer', jsonb_build_array(jsonb_build_object('discipline', main, 'user_id', dx, 'lead', true)));
  begin perform ex_bd_experts_save(pid, 'employer', '[]'); o := o || 'BAD consultant edits the employer; '; exception when others then null; end;
  if exists (select 1 from jsonb_array_elements(ex_bd_routing(pid)->'experts') x where x->>'side' = 'employer') then o := o || 'BAD consultant sees the reviewers; '; end if;
  -- answers before the next revision
  j := jsonb_build_array(jsonb_build_object('doc_id', did, 'rev', 'Z', 'purpose', 'IFA', 'file_path', path, 'file_name', 'x.pdf'));
  begin perform ex_bd_transmittal_issue(pid, '', '', null, j); o := o || 'BAD sent with open comments; '; exception when others then o := o || sqlerrm || ' | '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', dx, 'role', 'authenticated')::text, true);
  if path is not null then begin perform ex_bd_ready_set(did, j->0); o := o || 'BAD ready with open comments; '; exception when others then null; end; end if;
  for k in select id from ex_bd_comments where doc_id = did and parent_id is null and status in ('open', 'reopened') loop perform ex_bd_comment_act(k.id, 'answer', 'done', '{"answer":"fixed"}'); end loop;
  if not exists (select 1 from jsonb_array_elements(ex_bd_review_notices()) x where x->>'id' like 'bd-up-' || did || '%') then o := o || 'BAD expert is not told to upload; '; end if;
  if path is not null then perform ex_bd_ready_set(did, j->0); else o := o || 'no stored pdf; '; end if;
  begin perform ex_bd_transmittal_issue(pid, '', '', null, j); o := o || 'BAD expert issues; '; exception when others then o := o || sqlerrm || ' | '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
  if path is not null and not exists (select 1 from jsonb_array_elements(ex_bd_review_notices()) x where x->>'id' like 'bd-rd-%') then o := o || 'BAD manager is not told of the ready file; '; end if;
  if path is null then j := j #- '{0,file_path}'; end if;
  perform ex_bd_basis_set(did, '[]'); -- execution/083: the sources are declared before sending
  tr := ex_bd_transmittal_issue(pid, '', '', null, j);
  if exists (select 1 from ex_bd_ready where doc_id = did) then o := o || 'BAD ready file left behind; '; end if;
  begin perform ex_bd_transmittal_act(tr, 'receive'); o := o || 'BAD sender receives; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ld, 'role', 'authenticated')::text, true);
  begin perform ex_bd_transmittal_act(tr, 'receive'); o := o || 'BAD expert receives; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  perform ex_bd_transmittal_act(tr, 'receive');
  select id into cyc from ex_eng_doc_cycles where transmittal_id = tr;
  select string_agg(discipline || case when lead then '*' else '' end || ' ' || due_on, ', ' order by lead desc) into f from ex_bd_reviewers where cycle_id = cyc; o := o || '[asked: ' || coalesce(f, 'nobody') || '] ';
  if exists (select 1 from ex_bd_reviewers where cycle_id = cyc and user_id = e3) then o := o || 'BAD outside the matrix; '; end if;
  select string_agg(x->>'kind' || '=' || (x->>'title') || '=' || right(x->>'image', 2), ', ' order by x->>'kind') into f from jsonb_array_elements(ex_bd_paper_signs(tr)) x; o := o || '[signed: ' || coalesce(f, '') || '] ';
  -- the experts, then the lead
  perform set_config('request.jwt.claims', json_build_object('sub', e2, 'role', 'authenticated')::text, true);
  a := ex_bd_comment_save(cyc, null, '{"body":"weld detail is missing","mandatory":true}'); b := ex_bd_comment_save(cyc, null, '{"body":"wrong remark","mandatory":false}');
  begin perform ex_bd_comment_act(a, 'internal'); o := o || 'BAD expert coordinates; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ld, 'role', 'authenticated')::text, true);
  begin perform ex_bd_reviewer_set(cyc, null, 'done', p_advice => 'commented'); o := o || 'BAD lead before the experts; '; exception when others then o := o || sqlerrm || ' | '; end;
  begin perform ex_bd_comment_act(b, 'drop'); o := o || 'BAD set aside without a reason; '; exception when others then null; end;
  perform ex_bd_comment_act(b, 'drop', 'outside the scope');
  perform set_config('request.jwt.claims', json_build_object('sub', e2, 'role', 'authenticated')::text, true);
  begin perform ex_bd_comment_act(b, 'restore'); o := o || 'BAD writer restores; '; exception when others then null; end;
  perform ex_bd_reviewer_set(cyc, null, 'done');
  perform set_config('request.jwt.claims', json_build_object('sub', ld, 'role', 'authenticated')::text, true);
  if not exists (select 1 from jsonb_array_elements(ex_bd_review_notices()) x where x->>'id' = 'bd-rv-' || cyc || '-merge') then o := o || 'BAD lead is not told to merge; '; end if;
  begin perform ex_bd_reviewer_set(cyc, null, 'done'); o := o || 'BAD handed over without a status; '; exception when others then null; end;
  perform ex_bd_reviewer_set(cyc, null, 'done', p_advice => 'commented');
  begin perform ex_bd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'commented')), true); o := o || 'BAD lead decides; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  if not exists (select 1 from jsonb_array_elements(ex_bd_review_notices()) x where x->>'id' = 'bd-dn-' || cyc) then o := o || 'BAD head is not told to decide; '; end if;
  perform ex_bd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'commented')), true);
  select string_agg(status, ' ' order by status) into f from ex_bd_comments where cycle_id = cyc and parent_id is null; o := o || '[sent: ' || f || '] ';
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from ex_bd_reviewers where cycle_id = cyc; if n > 0 then o := o || 'BAD consultant reads the reviewers; '; end if;
  begin perform 1 from ex_bd_signs; o := o || 'BAD signatures read directly; '; exception when others then null; end;
  execute 'reset role';
  raise exception 'RESULT %', o;
end $t$;
