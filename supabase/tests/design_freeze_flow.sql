-- Flow and access test of execution/084 with a separate person in every place. Test database only: it ends with an exception
-- on purpose («RESULT …»), so nothing it does stays. Every «BAD» in the result is a failure.
do $t$
declare u uuid[]; hd uuid; pm uuid; op uuid; ex uuid; pid uuid; a uuid; b uuid; c uuid; o text := ''; f text; n int; j jsonb; pk uuid; pk2 uuid; rv uuid; mn uuid; pt uuid; pt2 uuid; fz uuid; f2 uuid; cr uuid; tr uuid; cyc uuid; path text; ids uuid[]; who record; w jsonb; rl uuid; rl2 uuid; k text;
  today date := (now() at time zone 'Asia/Tehran')::date; sha text := repeat('a', 64);
begin
  -- the number and the signer of a letter (correspondence/003) have their own test: supabase/tests/correspondence_flow.sql
  if to_regprocedure('cor_design_pack_trg()') is not null then alter table ex_bd_packs disable trigger trg_cor_pack; end if;
  perform set_config('request.jwt.claims', '', true);
  select project_id, array_agg(id order by doc_no) into pid, ids from ex_eng_docs x where stream = 'basic' and status = 'approved' and list_weight is not null and not exists (select 1 from ex_bd_comments k where k.doc_id = x.id and k.parent_id is null and k.status in ('open', 'reopened', 'answered')) and project_id not in (select project_id from ex_bd_freezes) group by project_id having count(*) >= 3 order by count(*) desc limit 1;
  select array_agg(id) into u from (select p.id from profiles p where not coalesce(p.is_admin, false) and coalesce(p.account_status, 'active') = 'active' and not exists (select 1 from ex_project_roles x where x.user_id = p.id and x.project_id = pid) and not rasta_has_permission(p.id, 'execution', 'configure') and not exists (select 1 from master_project_team t where t.user_id = p.id and t.project_id = pid) order by p.id limit 4) q;
  if pid is null or coalesce(array_length(u, 1), 0) < 4 then raise exception 'RESULT no data to test with'; end if;
  hd := u[1]; pm := u[2]; op := u[3]; ex := u[4]; a := ids[1]; b := ids[2]; c := ids[3];
  insert into rasta_user_module_access (user_id, module_key, has_access) select x, 'basicdesign', true from unnest(u) x on conflict (user_id, module_key) do update set has_access = true, expires_at = null;
  delete from master_project_team where project_id = pid and position_key in ('engineering_head', 'design_consultant_pm', 'operator_rep');
  insert into master_project_team (project_id, user_id, person_name, position_key) values (pid, hd, 'hd', 'engineering_head'), (pid, pm, 'pm', 'design_consultant_pm'), (pid, op, 'op', 'operator_rep'), (pid, ex, 'ex', 'executive');
  insert into ex_project_roles (project_id, user_id, role, active) values (pid, hd, 'employer', true), (pid, pm, 'designer', true) on conflict do nothing;
  insert into sec_verified (user_id, session_id, purpose, method, verified_at) values (pm, 'spm', 'sign', 'totp', now()); -- execution/094: a transmittal asks for a one-time code
  perform set_config('esg.rpc', 'on', true);
  for n in 1..4 loop
    update profiles set phone_verified_at = now() where id = u[n];
    insert into sec_identity (user_id, national_id, birth_date, updated_at) values (u[n], (array['9988771118', '9988771126', '9988771134', '9988771142'])[n], '1985-03-21', now()) on conflict (user_id) do nothing;
    insert into esg_enrollment (user_id, status, commitment_version) values (u[n], 'active', 1) on conflict (user_id) do update set status = 'active';
    insert into user_signatures (user_id, image) values (u[n], 'data:image/png;base64,AA') on conflict (user_id) do nothing;
    insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values (gen_random_uuid(), u[n], 'tz' || n, 'totp', 'verified', now(), now());
    insert into esg_id_reviews (user_id, verified_by, expires_at) values (u[n], u[n], now() + interval '1 year');
  end loop;
  perform set_config('esg.rpc', 'off', true);
  update ex_bd_revals set status = 'void' where doc_id = any (ids[1:3]) and status in ('open', 'assessed', 'revise'); delete from ex_bd_stops where doc_id = any (ids[1:3]);
  delete from ex_bd_basis where doc_id = any (ids[1:3]); delete from ex_bd_links where doc_id = any (ids[1:3]);
  insert into ex_bd_basis (doc_id, project_id) select x, pid from unnest(ids[1:3]) x;
  insert into ex_bd_links (project_id, doc_id, source_doc, seq, rev) select pid, b, a, y.seq, y.rev from ex_eng_doc_cycles y where y.doc_id = a and y.result = 'approved' order by y.seq desc limit 1;
  -- 1. the package
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated', 'session_id', 'spm')::text, true);
  j := jsonb_build_object('subject', 's', 'recipient', 'r', 'letter_no', '12', 'letter_date', today - 40, 'docs', to_jsonb(ids[1:2]));
  begin perform ex_bd_pack_send(pid, j); o := o || 'BAD consultant sends; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  begin perform ex_bd_pack_send(pid, j - 'letter_no'); o := o || 'BAD no letter; '; exception when others then null; end;
  pk := ex_bd_pack_send(pid, j); select due_on - letter_date into n from ex_bd_packs where id = pk; o := o || format('[15 workdays = %s days] ', n);
  if n < 16 then o := o || 'BAD not working days; '; end if;
  begin perform ex_bd_pack_send(pid, j); o := o || 'BAD asked twice; '; exception when others then null; end;
  begin perform ex_bd_pack_act(pk, 'lapse', '{"reason":"silence means consent"}'); o := o || 'BAD silence without a meeting; '; exception when others then o := o || left(sqlerrm, 60) || ' | '; end;
  begin perform ex_bd_pack_answer(array(select id from ex_bd_pack_items where pack_id = pk), '[]', '{}'); o := o || 'BAD answer without a letter; '; exception when others then null; end;
  -- the operator's own person
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated', 'session_id', 'sop')::text, true);
  if not exists (select 1 from jsonb_array_elements(ex_bd_freeze_notices()) q where q->>'id' like 'bd-op-%') then o := o || 'BAD operator is not told; '; end if;
  if not ex_bd_operator_only(pid) then o := o || 'BAD operator sees money; '; end if;
  begin perform ex_bd_preview(pid, today); o := o || 'BAD operator reads the statement; '; exception when others then null; end;
  begin perform ex_bd_point_save(pid, '{"body":"x y z","by_name":"q"}'); o := o || 'BAD operator writes for others; '; exception when others then null; end;
  perform ex_bd_pack_answer(array(select id from ex_bd_pack_items where pack_id = pk and doc_id = a), '[{"body":"Add a pig launcher","kind":"comment"},{"body":"Operator building later","kind":"reservation"}]');
  begin perform ex_bd_pack_answer(array(select id from ex_bd_pack_items where pack_id = pk and doc_id = a), '[]'); o := o || 'BAD answer overwritten; '; exception when others then null; end;
  select answer into f from ex_bd_pack_items where pack_id = pk and doc_id = a; if f <> 'reservation' then o := o || 'BAD answer ' || f || '; '; end if;
  select id into pt from ex_bd_points where project_id = pid and doc_id = a and kind = 'comment' and status = 'open'; select id into pt2 from ex_bd_points where project_id = pid and doc_id = a and kind = 'reservation' and status = 'open';
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated', 'session_id', 'spm')::text, true);
  perform ex_bd_point_act(pt, 'answer', '{"text":"Will be added"}');
  begin perform ex_bd_point_act(pt, 'settle', '{"outcome":"clarified","text":"decided by consultant"}'); o := o || 'BAD consultant settles; '; exception when others then null; end;
  -- 2. the meeting (minutes final: the office module's own rules are not part of this test)
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  begin perform ex_bd_point_act(pt, 'settle', '{"outcome":"rejected","text":"not needed in this phase"}'); o := o || 'BAD operator turned down at a desk; '; exception when others then o := o || left(sqlerrm, 60) || ' | '; end;
  rv := ex_bd_review_plan(pid, jsonb_build_object('title', 'Design review', 'starts_at', now() - interval '3 hours', 'ends_at', now() - interval '1 hour', 'invitees', jsonb_build_array(jsonb_build_object('user_id', op, 'name', 'Operator'))));
  if not (ofc_can_own_meetings() and ofc_mn_can_create()) then o := o || 'BAD head cannot hold the meeting; '; end if;
  perform set_config('ofc.mn_rpc', 'on', true);
  insert into ofc_minutes (code, title, held_on, status, office_meeting_id, created_by) select 'T-1', 'Design review', today, 'draft', meeting_id, hd from ex_bd_reviews where id = rv returning id into mn;
  begin perform ex_bd_pack_act(pk, 'lapse', jsonb_build_object('reason', 'decided in the meeting', 'review_id', rv)); o := o || 'BAD lapse on a draft; '; exception when others then null; end;
  perform set_config('request.jwt.claims', '', true); update ofc_minutes set status = 'final' where id = mn; perform set_config('ofc.mn_rpc', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  perform ex_bd_pack_act(pk, 'lapse', jsonb_build_object('reason', 'decided in the meeting', 'review_id', rv));
  select note into f from ex_bd_pack_items where pack_id = pk and doc_id = b; o := o || '[lapsed: ' || f || '] ';
  -- 3. the gates
  w := '{"operator":"short"}'; j := jsonb_build_object('docs', to_jsonb(ids[1:3]), 'signers', jsonb_build_array(jsonb_build_object('user_id', pm, 'title', 'Consultant'), jsonb_build_object('user_id', hd, 'title', 'Head'), jsonb_build_object('user_id', ex, 'title', 'Executive')));
  begin perform ex_bd_freeze_open(pid, j); o := o || 'BAD frozen over open points; '; exception when others then o := o || left(sqlerrm, 90) || ' | '; end;
  perform ex_bd_point_act(pt2, 'settle', '{"outcome":"reserved","text":"stays as a reservation of the operator"}');
  perform ex_bd_point_act(pt, 'settle', jsonb_build_object('outcome', 'apply', 'text', 'to be added in the next revision', 'review_id', rv));
  if not ex_bd_reopened(a) then o := o || 'BAD accepted comment opens nothing; '; end if;
  begin perform ex_bd_freeze_open(pid, j); o := o || 'BAD frozen while revising; '; exception when others then o := o || left(sqlerrm, 90) || ' | '; end;
  select name into path from storage.objects where bucket_id = 'bd-files' and ex_afd_path_project(name) = pid and lower(name) like '%.pdf' limit 1;
  update ex_bd_comments set answered_at = coalesce(answered_at, now()) where doc_id = a;
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated', 'session_id', 'spm')::text, true);
  perform ex_bd_basis_set(a, '[]');
  tr := ex_bd_transmittal_issue(pid, '', '', null, jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('doc_id', a, 'rev', 'X1', 'purpose', 'IFA', 'file_path', path, 'file_name', 'x.pdf', 'change', 'pig launcher added'))));
  select id into cyc from ex_eng_doc_cycles where transmittal_id = tr;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  perform ex_bd_transmittal_act(tr, 'receive'); perform ex_bd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'approved')), true);
  -- b was made from a: 083 asks for a judgement, and the freeze waits for it
  begin perform ex_bd_freeze_open(pid, j); o := o || 'BAD frozen over an open case; '; exception when others then null; end;
  perform ex_bd_reval_act(array(select id from ex_bd_revals where doc_id = b and status = 'open'), 'assess', '{"outcome":"none","reason":"no line of this document is touched"}');
  update ex_bd_revals set assessed_by = pm where doc_id = b and status = 'assessed'; perform ex_bd_reval_act(array(select id from ex_bd_revals where doc_id = b and status = 'assessed'), 'confirm');
  begin perform ex_bd_freeze_open(pid, j || jsonb_build_object('waived', w)); o := o || 'BAD passed with a short reason; '; exception when others then o := o || left(sqlerrm, 70) || ' | '; end;
  w := '{"operator":"document C is outside the operator scope","afd":"stamped copies follow next week","file":"paper originals are in the archive"}'; j := j || jsonb_build_object('waived', w);
  -- the head of the project signs last (089)
  begin perform ex_bd_freeze_open(pid, j || jsonb_build_object('signers', jsonb_build_array(j->'signers'->2, j->'signers'->0, j->'signers'->1))); o := o || 'BAD the head of the project is not last; '; exception when others then o := o || left(sqlerrm, 40) || ' | '; end;
  fz := ex_bd_freeze_open(pid, j);
  if (ex_bd_freeze_content(fz)->>'total')::int is distinct from (select count(*)::int from ex_eng_docs where project_id = pid and stream = 'basic' and status <> 'superseded') then o := o || 'BAD total; '; end if;
  o := o || '[' || jsonb_array_length(ex_bd_freeze_content(fz)->'docs') || ' of ' || (ex_bd_freeze_content(fz)->>'total') || ', lead ' || coalesce(ex_bd_freeze_content(fz)->>'lead', 'BAD none') || '] ';
  if exists (select 1 from ex_bd_freeze_docs where freeze_id = fz and file_path is not null and file_path not like 'demo/%') then
    begin perform ex_bd_freeze_send(fz); o := o || 'BAD sent without fingerprints; '; exception when others then o := o || left(sqlerrm, 60) || ' | '; end;
    perform ex_bd_hash_put(fz, (select jsonb_agg(jsonb_build_object('doc', doc_id, 'kind', 'file', 'sha', sha)) from ex_bd_freeze_docs where freeze_id = fz));
    if exists (select 1 from ex_bd_freeze_docs where freeze_id = fz and file_sha256 is not null and file_path not like 'demo/%') then o := o || 'BAD fingerprint from a browser; '; end if;
  end if;
  begin perform ex_bd_hash_todo(fz); o := o || 'BAD paths handed out; '; exception when others then null; end;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform ex_bd_hash_put(fz, (select jsonb_agg(jsonb_build_object('doc', q->>'doc', 'kind', q->>'kind', 'sha', sha)) from jsonb_array_elements(ex_bd_hash_todo(fz)) q));
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  perform ex_bd_freeze_send(fz);
  -- the signatures, in turn, each with a code
  begin perform ex_bd_freeze_sign(fz); o := o || 'BAD signed out of turn; '; exception when others then null; end;
  for who in select * from (values (1, pm, 'spm'), (2, hd, 'shd'), (3, ex, 'sex')) z(i, id, s) order by i loop
    perform set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated', 'session_id', who.s)::text, true);
    begin perform ex_bd_freeze_sign(fz); o := o || 'BAD signed without a code; '; exception when others then if who.i = 1 then o := o || sqlerrm || ' | '; end if; end;
    insert into sec_verified (user_id, session_id, purpose, method) values (who.id, who.s, 'sign', 'totp') on conflict (user_id, session_id, purpose) do update set verified_at = now();
    if who.i = 3 and not exists (select 1 from jsonb_array_elements(my_engineering_notifications()) q where q->>'id' like 'bd-fz-%') then o := o || 'BAD signer is not told; '; end if;
    perform esg_consent(ex_bd_freeze_version(fz)); o := o || ex_bd_freeze_sign(fz) || ' ';
  end loop;
  select d.id into cyc from esg_documents d where d.source_table = 'ex_bd_freezes' and d.source_id = fz; o := o || 'facts ' || esg_facts(cyc)::text || ' ';
  if not (esg_check_file(null, sha)->>'match')::boolean then o := o || 'BAD file not recognised; '; end if;
  -- 4. nothing moves any more
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  begin perform ex_bd_review_undo((select cycle_id from ex_bd_freeze_docs where freeze_id = fz and doc_id = a)); o := o || 'BAD approval withdrawn; '; exception when others then o := o || left(sqlerrm, 60) || ' | '; end;
  perform set_config('ex_bd.flow', 'on', true);
  begin update ex_eng_docs set title = 'x' where id = a; o := o || 'BAD title changed; '; exception when others then null; end;
  begin delete from ex_eng_docs where id = a; o := o || 'BAD document deleted; '; exception when others then null; end;
  begin insert into ex_bd_revals (project_id, doc_id, to_seq, status, outcome) values (pid, a, 9, 'revise', 'revise'); o := o || 'BAD reopened without a request; '; exception when others then o := o || left(sqlerrm, 90) || ' | '; end;
  begin perform ex_bd_freeze_open(pid, j); o := o || 'BAD certificate without a change; '; exception when others then null; end;
  -- the way out (090): only what is in the certificate and stamped, and only by the head
  if exists (select 1 from ex_bd_freeze_docs x where x.freeze_id = fz and x.doc_id = a and ex_bd_copy_of(x.doc_id, x.cycle_id) is null) then
    begin perform ex_bd_release_open(pid, jsonb_build_object('kind', 'contract', 'recipient', 'EPC contract', 'docs', to_jsonb(ids[1:2]))); o := o || 'BAD unstamped goes out; '; exception when others then o := o || left(sqlerrm, 60) || ' | '; end; end if;
  insert into ex_eng_afd (doc_id, project_id, rev, file_path, file_name, size_bytes, sha256, stamped_on, cycle_id, stamps) select x.doc_id, pid, x.rev, pid || '/t/' || x.doc_id || '-t1.pdf', 't.pdf', 10, repeat('c', 64), today, x.cycle_id, '[{"k": "afd", "code": "ST-TESTTESTTT"}]' from ex_bd_freeze_docs x where x.freeze_id = fz and x.doc_id = any (ids[1:2]);
  begin perform ex_bd_release_open(pid, jsonb_build_object('kind', 'contract', 'recipient', ' ', 'docs', to_jsonb(ids[1:2]))); o := o || 'BAD no receiver; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated', 'session_id', 'spm')::text, true);
  begin perform ex_bd_release_open(pid, jsonb_build_object('kind', 'contract', 'recipient', 'EPC contract', 'docs', to_jsonb(ids[1:2]))); o := o || 'BAD given out by the maker; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  rl := ex_bd_release_open(pid, jsonb_build_object('kind', 'contract', 'recipient', 'EPC contract', 'docs', to_jsonb(ids[1:2])));
  w := ex_bd_release_files(rl); if jsonb_array_length(w->'docs') <> 2 or w->'docs'->0->>'path' is null then o := o || 'BAD files; '; end if;
  if (select log->-1->>'act' from ex_bd_releases where id = rl) <> 'download' then o := o || 'BAD download not noted; '; end if;
  k := w->>'check_code'; o := o || '[' || (select code from ex_bd_releases where id = rl) || ' ' || k || '] ';
  if (select string_agg(q->>'state', ',') from jsonb_array_elements(ex_release_look(k)->'docs') q) <> 'ok,ok' then o := o || 'BAD states 1 ' || ex_release_look(k)::text; end if;
  if (ex_release_look('RL-AAAAAAAAAA')->>'found')::boolean then o := o || 'BAD found a made-up code; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated', 'session_id', 'sop')::text, true);
  begin perform ex_bd_release_files(rl); o := o || 'BAD operator takes the package; '; exception when others then null; end;
  -- a change
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated', 'session_id', 'spm')::text, true);
  cr := ex_bd_change_open(pid, jsonb_build_object('docs', to_jsonb(ids[1:1]), 'title', 'Design pressure', 'description', 'pressure from 75 to 85 bar', 'reason', 'new gas supply conditions', 'cost', 5, 'days', 10));
  select format('[impact %s: %s] ', jsonb_array_length(impact), (select string_agg(q->>'depth', ',') from jsonb_array_elements(impact) q)) into f from ex_bd_changes where cr_id = cr; o := o || f;
  select status || '/' || change_type || '/' || jsonb_array_length(affected_documents) into f from chg_change_requests where id = cr; o := o || f || ' ';
  begin perform ex_bd_change_open(pid, jsonb_build_object('docs', to_jsonb(ids[1:1]), 'title', 'Design pressure', 'description', 'pressure from 75 to 85 bar', 'reason', 'new gas supply conditions')); o := o || 'BAD second request; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  begin perform ex_bd_change_release(cr); o := o || 'BAD opened before approval; '; exception when others then o := o || left(sqlerrm, 80) || ' | '; end;
  perform set_config('app.cm_rpc', '1', true); perform set_config('request.jwt.claims', '', true); update chg_change_requests set status = 'approved', approved_at = now() where id = cr; perform set_config('app.cm_rpc', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  if not exists (select 1 from jsonb_array_elements(ex_bd_freeze_notices()) q where q->>'id' like 'bd-cr-%') then o := o || 'BAD head is not told; '; end if;
  perform ex_bd_change_release(cr);
  if not ex_bd_reopened(a) or ex_bd_reopened(b) then o := o || 'BAD wrong documents opened; '; end if;
  insert into ex_bd_revals (project_id, doc_id, to_seq, status, outcome) values (pid, b, 9, 'revise', 'revise'); delete from ex_bd_revals where doc_id = b and to_seq = 9; -- a dependent one is covered
  begin insert into ex_bd_revals (project_id, doc_id, to_seq, status, outcome) values (pid, c, 9, 'revise', 'revise'); o := o || 'BAD a stranger is covered; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated', 'session_id', 'spm')::text, true);
  tr := ex_bd_transmittal_issue(pid, '', '', null, jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('doc_id', a, 'rev', 'X2', 'purpose', 'IFA', 'file_path', path, 'file_name', 'x.pdf', 'change', '85 bar'))));
  select id into cyc from ex_eng_doc_cycles where transmittal_id = tr;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  perform ex_bd_transmittal_act(tr, 'receive'); perform ex_bd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'approved')), true);
  perform ex_bd_reval_act(array(select id from ex_bd_revals where doc_id = b and status = 'open'), 'assess', '{"outcome":"none","reason":"no line of this document is touched"}');
  update ex_bd_revals set assessed_by = pm where doc_id = b and status = 'assessed'; perform ex_bd_reval_act(array(select id from ex_bd_revals where doc_id = b and status = 'assessed'), 'confirm');
  o := o || '[package after the new revision: ' || (select string_agg(q->>'state', ',') from jsonb_array_elements(ex_release_look(k)->'docs') q) || '] ';
  j := jsonb_build_object('docs', to_jsonb(ids[1:1]), 'signers', j->'signers', 'waived', '{"operator":"the change came from the operator himself","afd":"stamped copies follow next week","file":"paper originals are in the archive"}'::jsonb);
  f2 := ex_bd_freeze_open(pid, j);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); perform ex_bd_hash_put(f2, (select coalesce(jsonb_agg(jsonb_build_object('doc', q->>'doc', 'kind', q->>'kind', 'sha', repeat('b', 64))), '[]') from jsonb_array_elements(ex_bd_hash_todo(f2)) q));
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true); perform ex_bd_freeze_send(f2);
  for who in select * from (values (1, pm, 'spm'), (2, hd, 'shd'), (3, ex, 'sex')) z(i, id, s) order by i loop
    perform set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated', 'session_id', who.s)::text, true);
    perform esg_consent(ex_bd_freeze_version(f2)); f := ex_bd_freeze_sign(f2);
  end loop;
  select string_agg(no || ':' || status, ' ' order by no) into f from ex_bd_freezes where project_id = pid; o := o || '[' || f || '] ';
  select string_agg(source_code || ':' || status, ' ' order by source_code) into f from esg_documents where source_table = 'ex_bd_freezes' and source_id in (fz, f2); o := o || '[' || f || '] ';
  select string_agg(change || coalesce('<' || prev_rev, '') || coalesce(' ' || z.cr, ''), ', ' order by pos) into f from ex_bd_freeze_docs z where freeze_id = f2; o := o || '[' || f || '] ';
  if (select closed_by from ex_bd_changes where cr_id = cr) is distinct from f2 then o := o || 'BAD request left open; '; end if;
  begin insert into ex_bd_revals (project_id, doc_id, to_seq, status, outcome) values (pid, a, 9, 'revise', 'revise'); o := o || 'BAD an old request opens again; '; exception when others then null; end;
  -- the new revision goes to the same receiver, and the old package is settled
  insert into ex_eng_afd (doc_id, project_id, rev, file_path, file_name, size_bytes, sha256, stamped_on, cycle_id) select x.doc_id, pid, x.rev, pid || '/t/' || x.doc_id || '-t2.pdf', 't.pdf', 10, repeat('d', 64), today, x.cycle_id from ex_bd_freeze_docs x where x.freeze_id = f2 and x.doc_id = a;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated', 'session_id', 'shd')::text, true);
  rl2 := ex_bd_release_open(pid, jsonb_build_object('kind', 'contract', 'recipient', 'EPC contract', 'docs', to_jsonb(ids[1:1]), 'replaces', rl));
  select string_agg((r->>'no') || ':' || (select string_agg((q->>'state') || case when (q->>'sent')::boolean then '+' else '' end, ',') from jsonb_array_elements(r->'docs') q), ' ') into f from jsonb_array_elements(ex_bd_freeze_data(pid)->'releases') r; o := o || '[packages ' || f || ', next ' || (ex_release_look(k)->>'next') || '] ';
  perform ex_bd_release_void(rl2, 'wrong receiver'); begin perform ex_bd_release_files(rl2); o := o || 'BAD a void package is given out; '; exception when others then null; end;
  if ex_bd_freeze_data(pid) is null then o := o || 'BAD no data; '; end if;
  raise exception 'RESULT %', o;
end $t$;
