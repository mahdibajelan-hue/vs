-- Signing turns of a basic design statement (execution/080) and its commitment + one-time code (esign/006) with four separate people. Test database only: ends
-- with an exception on purpose («RESULT …»), so nothing stays. Every «BAD» is a failure.
do $t$
declare u uuid[]; pid uuid; st uuid; o text := ''; i int; r text; x uuid; j jsonb; keys text[] := array['design_consultant_pm', 'engineering_head', 'contract_affairs', 'finance_officer']; nid text[] := array['9988771118', '9988771126', '9988771134', '9988771142']; -- made-up numbers with a right check digit
begin
  select project_id, id into pid, st from ex_bd_statements where status = 'submitted' limit 1;
  select array_agg(id) into u from (select p.id from profiles p where not coalesce(p.is_admin, false) and coalesce(p.account_status, 'active') = 'active' and not exists (select 1 from master_project_team t where t.user_id = p.id) and not exists (select 1 from ex_project_roles t where t.user_id = p.id) order by p.id limit 5) q;
  if st is null or array_length(u, 1) < 5 then raise exception 'RESULT no data to test with (% people)', array_length(u, 1); end if;
  update ex_bd_statements set status = 'draft' where id = st;
  perform set_config('esg.rpc', 'on', true);
  for i in 1..4 loop
    insert into rasta_user_module_access (user_id, module_key, has_access) values (u[i], 'basicdesign', true) on conflict (user_id, module_key) do update set has_access = true, expires_at = null;
    update profiles set phone_verified_at = now() where id = u[i];
    insert into sec_identity (user_id, national_id, birth_date, updated_at) values (u[i], nid[i], '1985-03-21', now()) on conflict (user_id) do update set national_id = excluded.national_id, birth_date = excluded.birth_date;
    insert into esg_enrollment (user_id, status, commitment_version) values (u[i], 'active', 1) on conflict (user_id) do update set status = 'active';
    insert into user_signatures (user_id, image) values (u[i], 'data:image/png;base64,AA') on conflict (user_id) do nothing;
    insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values (gen_random_uuid(), u[i], 't' || i, 'totp', 'verified', now(), now());
    insert into esg_id_reviews (user_id, verified_by, expires_at) values (u[i], u[i], now() + interval '1 year');
    if i <> 3 then insert into esg_authority (user_id, doc_class, project_id, granted_by) values (u[i], 'financial', pid, u[i]); end if;
    insert into sec_verified (user_id, session_id, purpose, method, verified_at) values (u[i], 's' || i, 'sign', 'totp', now()) on conflict do nothing; -- an ordinary second step: must not be enough here
  end loop;
  perform set_config('esg.rpc', 'off', true);
  -- nobody holds the positions yet: the statement cannot be sent
  insert into ex_project_roles (project_id, user_id, role, active) values (pid, u[1], 'designer', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated', 'session_id', 's1')::text, true);
  begin perform ex_bd_statement_act(st, 'submitted'); o := o || 'BAD sent without signers; '; exception when others then o := o || '[' || left(sqlerrm, 60) || '] '; end;
  perform set_config('request.jwt.claims', '', true);
  for i in 1..4 loop insert into master_project_team (project_id, user_id, position_key, person_name) values (pid, u[i], keys[i], 'p' || i); end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated', 'session_id', 's1')::text, true);
  begin perform ex_bd_sign_steps_save(pid, '[{"title":"a","position_key":"other"},{"title":"b","position_key":"other"}]'); o := o || 'BAD a user set the turns; '; exception when others then null; end;
  perform ex_bd_statement_act(st, 'submitted');
  begin perform ex_bd_statement_sign(st); o := o || 'BAD signed without the code; '; exception when others then if sqlerrm !~ 'fin_confirm_required' then o := o || 'BAD ' || sqlerrm || '; '; end if; end;
  -- an old code, no agreement, then the right way; the same code or confirmation never works twice
  j := esg_fin_open('ex_bd_statement_sign', st); o := o || format('[%s | %s | %s chars] ', j->>'title', j->'facts', length(j->>'commitment'));
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated', 'session_id', 's1', 'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint - 60)))::text, true);
  begin perform esg_fin_confirm((j->>'id')::uuid, 'totp', true); o := o || 'BAD old code; '; exception when others then if sqlerrm !~ 'fin_code_required' then o := o || 'BAD ' || sqlerrm || '; '; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated', 'session_id', 's1', 'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
  begin perform esg_fin_confirm((j->>'id')::uuid, 'totp', false); o := o || 'BAD no agreement; '; exception when others then null; end;
  begin perform esg_fin_confirm((j->>'id')::uuid, 'sms', true); o := o || 'BAD sms while off; '; exception when others then null; end;
  perform esg_fin_confirm((j->>'id')::uuid, 'totp', true);
  j := esg_fin_open('ex_bd_statement_sign', st);
  begin perform esg_fin_confirm((j->>'id')::uuid, 'totp', true); o := o || 'BAD one code for two; '; exception when others then if sqlerrm !~ 'fin_code_used' then o := o || 'BAD ' || sqlerrm || '; '; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated', 'session_id', 'other')::text, true);
  begin perform ex_bd_statement_sign(st); o := o || 'BAD another session; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated', 'session_id', 's1')::text, true);
  r := ex_bd_statement_sign(st); o := o || r || ' ';
  if not exists (select 1 from esg_events e where e.version_id = ex_bd_open_version(st) and e.kind = 'signed' and e.detail->>'auth' = 'totp' and length(e.detail->>'commitment') > 300) then o := o || 'BAD commitment not in the chain; '; end if;
  begin perform ex_bd_statement_sign(st); o := o || 'BAD signed twice; '; exception when others then null; end;
  -- the third before the second
  perform set_config('request.jwt.claims', json_build_object('sub', u[3], 'role', 'authenticated', 'session_id', 's3')::text, true);
  begin perform ex_bd_statement_sign(st); o := o || 'BAD out of turn; '; exception when others then null; end;
  -- the second set up a new authenticator after the check in person: refused until seen again
  perform set_config('request.jwt.claims', json_build_object('sub', u[2], 'role', 'authenticated', 'session_id', 's2', 'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
  if not exists (select 1 from jsonb_array_elements(my_engineering_notifications()) k where k->>'id' like 'bd-st-%' and k->>'body' like '%امضای شماست') then o := o || 'BAD no notice of the turn; '; end if;
  if not ex_bd_can_approve(pid) then o := o || 'BAD head of engineering cannot review; '; end if;
  update auth.mfa_factors set created_at = now() + interval '1 second' where user_id = u[2];
  begin perform esg_fin_open('ex_bd_statement_sign', st); o := o || 'BAD new authenticator accepted; '; exception when others then o := o || '[' || left(sqlerrm, 60) || '] '; end;
  update auth.mfa_factors set created_at = now() where user_id = u[2];
  perform esg_fin_confirm((esg_fin_open('ex_bd_statement_sign', st)->>'id')::uuid, 'totp', true);
  -- a figure changed behind the signatures
  update ex_bd_statements set payable = payable, totals = jsonb_set(totals, '{payable}', '1') where id = st;
  begin perform ex_bd_statement_sign(st); o := o || 'BAD signed changed content; '; exception when others then o := o || '[' || left(sqlerrm, 50) || '] '; end;
  update ex_bd_statements set totals = (select content->'totals' from esg_versions where id = ex_bd_open_version(st)) where id = st;
  r := ex_bd_statement_sign(st); o := o || r || ' ';
  -- the consultant can no longer take it back
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated', 'session_id', 's1')::text, true);
  begin perform ex_bd_statement_act(st, 'draft'); o := o || 'BAD withdrawn after a signature; '; exception when others then null; end;
  begin perform ex_bd_statement_act(st, 'approved'); o := o || 'BAD approved without signatures; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[3], 'role', 'authenticated', 'session_id', 's3', 'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
  begin perform esg_fin_open('ex_bd_statement_sign', st); o := o || 'BAD signed without authority; '; exception when others then o := o || '[' || left(sqlerrm, 50) || '] '; end;
  perform set_config('esg.rpc', 'on', true); insert into esg_authority (user_id, doc_class, project_id, granted_by) values (u[3], 'financial', pid, u[3]); perform set_config('esg.rpc', 'off', true);
  perform esg_fin_confirm((esg_fin_open('ex_bd_statement_sign', st)->>'id')::uuid, 'totp', true); r := ex_bd_statement_sign(st); o := o || r || ' ';
  perform set_config('request.jwt.claims', json_build_object('sub', u[4], 'role', 'authenticated', 'session_id', 's4', 'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
  perform esg_fin_confirm((esg_fin_open('ex_bd_statement_sign', st)->>'id')::uuid, 'totp', true); r := ex_bd_statement_sign(st); o := o || r || ' ';
  if not exists (select 1 from ex_bd_statements where id = st and status = 'approved' and fin_certificate_id is not null) then o := o || 'BAD not posted to finance; '; end if;
  j := ex_bd_statement_signs(pid, st); if (select count(*) from jsonb_array_elements(j->0->'signers') k where k->>'image' is not null and k->>'state' = 'signed') <> 4 then o := o || 'BAD signature pictures; '; end if;
  -- the public page, signed out
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  j := esg_verify(j->0->>'code'); o := o || format('[verify: %s, intact %s, %s signatures, title %s, facts %s]', j->>'status', j->'versions'->0->>'intact', jsonb_array_length(j->'versions'->0->'signatures'), coalesce(j->>'title', 'hidden'), j->'facts');
  raise exception 'RESULT %', o;
end $t$;
