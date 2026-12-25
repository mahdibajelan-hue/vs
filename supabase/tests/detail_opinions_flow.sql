-- Flow and access test of execution/085: contractor issues, supervision consultant receives and approves, the employer only
-- gives opinions. Test database only: it ends with an exception on purpose («RESULT …»), so nothing it does stays.
-- Every «BAD» in the result is a failure.
do $t$
declare u uuid[]; hd uuid; pm uuid; em uuid; pid uuid := '6b25ebd9-e2f7-4385-90e7-c954a0880232'; did uuid; cyc uuid; tr uuid; o text := ''; f text; op uuid; op2 uuid; n int; j jsonb; b0 text; path text;
begin
  select md5(coalesce(string_agg(d::text, '|' order by d.id), '')) into b0 from ex_eng_docs d where project_id = pid and stream = 'basic';
  select array_agg(id) into u from (select p.id from profiles p where not coalesce(p.is_admin, false) and not exists (select 1 from ex_project_roles x where x.user_id = p.id and x.project_id = pid)
    and not rasta_has_permission(p.id, 'execution', 'configure') and not exists (select 1 from master_project_team t where t.user_id = p.id and t.project_id = pid) order by p.id limit 3) q;
  if coalesce(array_length(u, 1), 0) < 3 then raise exception 'RESULT no data to test with'; end if;
  hd := u[1]; pm := u[2]; em := u[3];
  insert into rasta_user_module_access (user_id, module_key, has_access) select x, 'engineering', true from unnest(u) x on conflict (user_id, module_key) do update set has_access = true, expires_at = null;
  insert into master_project_team (project_id, user_id, person_name, position_key) values (pid, hd, 'hd', 'consultant_pm'), (pid, pm, 'pm', 'contractor_pm'), (pid, em, 'em', 'engineering_head');
  insert into ex_project_roles (project_id, user_id, role, active) values (pid, hd, 'consultant', true), (pid, pm, 'contractor', true), (pid, em, 'employer', true) on conflict (project_id, user_id, role) do update set active = true;
  insert into sec_verified (user_id, session_id, purpose, method, verified_at) values (pm, 'flow', 'sign', 'totp', now()); -- execution/094: a transmittal asks for a one-time code
  insert into user_signatures (user_id, image) values (pm, 'data:image/png;base64,PM'), (hd, 'data:image/png;base64,HD') on conflict (user_id) do update set image = excluded.image;
  select id into did from ex_eng_docs d where project_id = pid and stream = 'detail' and status <> 'superseded' and not exists (select 1 from ex_eng_doc_cycles c where c.doc_id = d.id) order by doc_no limit 1;
  if did is null then raise exception 'RESULT no detail document without a submission'; end if;

  update ex_settings set values_json = values_json - 'ddMode' where project_id = pid; delete from ex_dd_lists where project_id = pid; update ex_eng_docs set list_weight = null where project_id = pid and stream = 'detail';
  -- the list: made by the contractor, approved by the consultant, never by the employer
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
  if ex_dd_can_approve(pid) then o := o || 'BAD contractor approves; '; end if;
  begin perform ex_dd_transmittal_issue(pid, '', '', null, jsonb_build_array(jsonb_build_object('doc_id', did, 'rev', 'A', 'purpose', 'IFA'))); o := o || 'BAD sent before the list was approved; '; exception when others then null; end;
  begin perform ex_doc_submit(did, 'A', 'IFA', current_date); o := o || 'BAD submitted without a transmittal; '; exception when others then null; end;
  perform ex_dd_list_act(pid, 'submit', '');
  perform set_config('request.jwt.claims', json_build_object('sub', em, 'role', 'authenticated')::text, true);
  if ex_dd_can_approve(pid) or ex_dd_can_write(pid) or ex_dd_may_receive(pid) then o := o || 'BAD employer holds a part of the circulation; '; end if;
  begin perform ex_dd_list_act(pid, 'approve', ''); o := o || 'BAD employer approves the list; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  perform ex_dd_list_act(pid, 'approve', '');

  -- the transmittal
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
  perform ex_dd_basis_set(did, '[]'::jsonb);
  perform ex_dd_transmittal_issue(pid, 's', '', null, jsonb_build_array(jsonb_build_object('doc_id', did, 'rev', 'A', 'purpose', 'IFA')));
  select c.id, c.transmittal_id into cyc, tr from ex_eng_doc_cycles c where c.doc_id = did order by seq desc limit 1;
  if tr is null then o := o || 'BAD no submission; '; end if;
  if (select code from ex_dd_transmittals where id = tr) like '%-BD-%' then o := o || 'BAD code of basic design; '; end if;

  -- the employer's opinion: added, seen by the consultant, not by the contractor, and it holds nothing
  begin perform ex_dd_opinion_add(cyc, 'نظر پیمانکار'); o := o || 'BAD contractor gives an opinion; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', em, 'role', 'authenticated')::text, true);
  begin perform ex_dd_transmittal_act(tr, 'receive', ''); o := o || 'BAD employer receives; '; exception when others then null; end;
  op := ex_dd_opinion_add(cyc, 'دسترسی تعمیرات بررسی شود.'); op2 := ex_dd_opinion_add(cyc, 'عنوان نقشه کامل نیست.');
  begin perform ex_dd_opinion_act(op, 'answer', 'خودم پاسخ می‌دهم'); o := o || 'BAD employer answers himself; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
  if jsonb_array_length(ex_dd_opinion_list(pid)->'list') > 0 then o := o || 'BAD contractor sees opinions; '; end if;
  if ex_dd_notices()::text like '%dd-op-%' then o := o || 'BAD contractor is told of opinions; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  if (select count(*) from jsonb_array_elements(ex_dd_opinion_list(pid)->'list') x where x->>'id' in (op::text, op2::text)) <> 2 then o := o || 'BAD consultant does not see opinions; '; end if;
  if ex_dd_notices()::text not like '%dd-op-%' then o := o || 'BAD consultant is not told; '; end if;
  perform ex_dd_transmittal_act(tr, 'receive', '');
  perform ex_dd_opinion_act(op, 'take', '');
  select count(*) into n from ex_dd_comments where cycle_id = cyc and body like 'دسترسی تعمیرات%' and side = 'employer'; if n <> 1 then o := o || 'BAD opinion did not become a comment; '; end if;
  begin perform ex_dd_opinion_act(op, 'answer', 'دوباره'); o := o || 'BAD handled twice; '; exception when others then null; end;
  delete from ex_dd_comments where cycle_id = cyc;
  -- op2 is still open: the approval does not wait for it
  perform ex_dd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'approved', 'on', (select submitted_on from ex_eng_doc_cycles where id = cyc))), true);
  select status into f from ex_eng_docs where id = did; o := o || 'status ' || f || '; '; if f <> 'approved' then o := o || 'BAD not approved; '; end if;
  perform ex_dd_opinion_act(op2, 'answer', 'در ویرایش بعدی اصلاح می‌شود.');
  if (select md5(coalesce(string_agg(d::text, '|' order by d.id), '')) from ex_eng_docs d where project_id = pid and stream = 'basic') is distinct from b0 then o := o || 'BAD basic design changed; '; end if;
  raise exception 'RESULT %', o;
end $t$;
