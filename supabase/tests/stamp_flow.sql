-- Flow and access test of execution/086 (the stamp of the approving side, the operator's stamp, the numbers). Test database
-- only: it ends with an exception on purpose («RESULT …»), so nothing it does stays. Every «BAD» is a failure.
do $t$
declare u uuid[]; hd uuid; pm uuid; pid uuid := '6b25ebd9-e2f7-4385-90e7-c954a0880232'; did uuid; cyc uuid; pk uuid; it uuid; o text := ''; j jsonb; k record; c jsonb := '{"first":60,"later":70,"noted":80,"noAfd":92,"approved":100}'; v text;
begin
  -- the number and the signer of a letter (correspondence/003) have their own test: supabase/tests/correspondence_flow.sql
  if to_regprocedure('cor_design_pack_trg()') is not null then alter table ex_dd_packs disable trigger trg_cor_pack; end if;
  if ex_tag_of_name('خط لوله انتقال گاز ۴۲ اینچ سیریک/ کوه مبارک') <> 'SIRIK-KUHMOBARAK-42' then o := o || 'BAD tag; '; end if;
  if ex_tag_of_name('') <> 'PRJ' then o := o || 'BAD empty tag; '; end if;
  select array_agg(id) into u from (select p.id from profiles p where not coalesce(p.is_admin, false) and not exists (select 1 from ex_project_roles x where x.user_id = p.id and x.project_id = pid)
    and not rasta_has_permission(p.id, 'execution', 'configure') and not exists (select 1 from master_project_team t where t.user_id = p.id and t.project_id = pid) order by p.id limit 2) q;
  hd := u[1]; pm := u[2];
  insert into rasta_user_module_access (user_id, module_key, has_access) select x, 'engineering', true from unnest(u) x on conflict (user_id, module_key) do update set has_access = true, expires_at = null;
  insert into master_project_team (project_id, user_id, person_name, position_key) values (pid, hd, 'hd', 'consultant_pm'), (pid, pm, 'pm', 'contractor_pm');
  insert into ex_project_roles (project_id, user_id, role, active) values (pid, hd, 'consultant', true), (pid, pm, 'contractor', true) on conflict (project_id, user_id, role) do update set active = true;
  select d.id, y.id into did, cyc from ex_eng_docs d join ex_eng_doc_cycles y on y.doc_id = d.id and y.result = 'approved' and y.transmittal_id is not null and lower(y.file_path) like '%.pdf' where d.project_id = pid and d.stream = 'detail' and ex_dd_frozen_in(d.id) is null limit 1;
  if did is null then raise exception 'RESULT no approved document of a transmittal'; end if;
  perform set_config('ex_bd.flow', 'on', true); alter table ex_eng_afd disable trigger user; update ex_eng_afd set voided_at = now() where doc_id = did; alter table ex_eng_afd enable trigger user;
  delete from ex_dd_pack_items where doc_id = did;
  -- the number, and the short name of the settings
  update ex_settings set values_json = values_json || '{"trPrefix":"sirik-42"}' where project_id = pid;
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated')::text, true);
  if ex_dd_next_code(pid)->>'code' not like 'SIRIK-42-DD-TR-____' then o := o || 'BAD number; '; end if;
  update ex_settings set values_json = values_json || '{"trPrefix":"نام"}' where project_id = pid; if ex_project_tag(pid) <> 'DEMO-42' then o := o || 'BAD wrong name accepted; '; end if;
  -- the credit waits for the copy
  select * into k from ex_eng_docs d, lateral ex_dd_credit(d, ex_bd_today(), c) z where d.id = did; if k.pct <> 92 then o := o || 'BAD credit without a copy ' || k.pct || '; '; end if;
  -- the contractor may look, not stamp
  j := ex_dd_stamp_plan(pid, array[did]); if (j->>'may')::boolean then o := o || 'BAD contractor may stamp; '; end if; if j->'docs'->0->>'need' is distinct from 'afd' then o := o || 'BAD nothing waits; '; end if;
  if has_function_privilege('authenticated', 'public.ex_dd_stamp_store(uuid,uuid,uuid,text,text,bigint,text,jsonb)', 'execute') then o := o || 'BAD anybody registers a stamp; '; end if;
  insert into ex_eng_afd (doc_id, project_id, rev, file_path, file_name, stamps) values (did, pid, 'A', 'x/y.pdf', 'y.pdf', '[{"k":"op"}]'); if exists (select 1 from ex_eng_afd where doc_id = did and voided_at is null and stamps <> '[]') then o := o || 'BAD forged stamps; '; end if;
  alter table ex_eng_afd disable trigger user; update ex_eng_afd set voided_at = now() where doc_id = did and voided_at is null; alter table ex_eng_afd enable trigger user;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  if not (ex_dd_stamp_plan(pid, array[did])->>'may')::boolean then o := o || 'BAD the head may not stamp; '; end if;
  -- the server registers it
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform ex_dd_stamp_store(did, cyc, hd, pid || '/a.pdf', 'a.pdf', 1, 'x', '[{"k":"afd"}]');
  begin perform ex_dd_stamp_store(did, cyc, hd, pid || '/b.pdf', 'b.pdf', 1, 'x', '[{"k":"afd"}]'); o := o || 'BAD stamped twice; '; exception when others then null; end;
  begin perform ex_bd_stamp_store(did, cyc, hd, pid || '/b.pdf', 'b.pdf', 1, 'x', '[{"k":"afd"}]'); o := o || 'BAD stamped in the other register; '; exception when others then null; end;
  select * into k from ex_eng_docs d, lateral ex_dd_credit(d, ex_bd_today(), c) z where d.id = did; if k.pct <> 100 then o := o || 'BAD credit with a copy; '; end if;
  -- the operator accepts: his stamp is due; with a remark it is not
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  if ex_dd_stamp_plan(pid, array[did])->'docs'->0->>'need' is not null then o := o || 'BAD still waits; '; end if;
  pk := ex_dd_pack_send(pid, jsonb_build_object('subject', 's', 'recipient', 'op', 'letter_no', '1', 'letter_date', ex_bd_today()::text, 'docs', jsonb_build_array(did))); select id into it from ex_dd_pack_items where pack_id = pk;
  perform ex_dd_pack_answer(array[it], '[]', jsonb_build_object('ref_no', '9', 'ref_date', ex_bd_today()::text));
  if ex_dd_stamp_plan(pid, array[did])->'docs'->0->>'need' is distinct from 'op' then o := o || 'BAD operator stamp is not due; '; end if;
  if (select count(*) from ex_dd_op_ok(pid) where doc_id = did) <> 1 then o := o || 'BAD no mark; '; end if;
  perform ex_dd_pack_answer(array[it], '[{"body":"a remark","kind":"comment"}]', jsonb_build_object('ref_no', '10', 'ref_date', ex_bd_today()::text));
  if exists (select 1 from ex_dd_op_ok(pid) where doc_id = did) then o := o || 'BAD mark with a remark; '; end if;
  raise exception 'RESULT %', coalesce(nullif(o, ''), 'all as expected');
end $t$;
