-- Flow and access test of execution/094: only a named person issues a transmittal, with his own code, and his signature is on it.
-- Test database only: it ends with an exception on purpose («RESULT …»), so nothing it does stays. Every «BAD» is a failure.
do $t$
declare u uuid[]; pm uuid; dx uuid; pid uuid := '6b25ebd9-e2f7-4385-90e7-c954a0880232'; adm uuid; s text; st text; o text := ''; t uuid; ins text; r jsonb;
begin
  select id into adm from profiles where is_admin and coalesce(account_status, 'active') = 'active' limit 1;
  select array_agg(id) into u from (select p.id from profiles p where not coalesce(p.is_admin, false) and coalesce(p.account_status, 'active') = 'active' and not exists (select 1 from ex_project_roles x where x.user_id = p.id and x.project_id = pid) and not rasta_has_permission(p.id, 'execution', 'configure') order by p.id limit 2) q;
  pm := u[1]; dx := u[2];
  insert into rasta_user_module_access (user_id, module_key, has_access) select x, m, true from unnest(u) x, unnest(array['basicdesign', 'engineering']) m on conflict (user_id, module_key) do update set has_access = true, expires_at = null;
  delete from master_project_team where project_id = pid and position_key in ('design_consultant_pm', 'contractor_pm'); delete from user_signatures where user_id in (pm, dx);
  foreach s in array array['bd', 'dd'] loop
    st := case s when 'bd' then 'basic' else 'detail' end;
    delete from ex_project_roles where project_id = pid and user_id in (pm, dx); insert into ex_project_roles (project_id, user_id, role, active) select pid, x, case s when 'bd' then 'designer' else 'contractor' end, true from unnest(u) x;
    delete from sec_verified where session_id = 'flow'; delete from user_signatures where user_id in (pm, dx);
    ins := format('insert into ex_%s_transmittals (project_id, no, code, issued_on) values (%L, 9990, ''X'', current_date) returning id', s, pid);
    -- nobody is named: neither a designer nor the administrator
    perform set_config('request.jwt.claims', json_build_object('sub', dx, 'session_id', 'flow', 'role', 'authenticated')::text, true);
    begin execute ins; o := o || 'BAD unnamed designer; '; exception when others then if sqlerrm !~ 'صادرکنندهٔ مجاز' then o := o || 'BAD ' || sqlerrm; end if; end;
    begin perform ex_tr_save(pid, st, array[dx]); o := o || 'BAD names himself; '; exception when others then if sqlerrm <> 'admin_only' then o := o || 'BAD ' || sqlerrm; end if; end;
    if jsonb_array_length(ex_tr_look(pid)->st->'pool') <> 0 then o := o || 'BAD pool shown; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
    delete from ex_tr_issuers where project_id = pid;
    begin execute ins; o := o || 'BAD unnamed administrator; '; exception when others then null; end;
    begin perform ex_tr_save(pid, st, array[gen_random_uuid()]); o := o || 'BAD a stranger is named; '; exception when others then null; end;
    perform ex_tr_save(pid, st, array[pm]);
    -- named: the signature first, then the code
    perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
    begin execute ins; o := o || 'BAD without a signature; '; exception when others then if sqlerrm !~ 'نمونه‌امضا' then o := o || 'BAD ' || sqlerrm; end if; end;
    insert into user_signatures (user_id, image) values (pm, 'data:image/png;base64,PM');
    begin execute ins; o := o || 'BAD without a code; '; exception when others then if sqlerrm <> 'step_up_required' then o := o || 'BAD ' || sqlerrm; end if; end;
    insert into sec_verified (user_id, session_id, purpose, method, verified_at) values (pm, 'flow', 'sign', 'totp', now() - interval '3 hours');
    begin execute ins; o := o || 'BAD old code; '; exception when others then null; end;
    update sec_verified set verified_at = now() where session_id = 'flow'; execute ins into t;
    execute format('select ex_%s_paper_signs($1)', s) into r using t; if r->0->>'image' is null or r->0->>'method' <> 'totp' or r->0->>'kind' <> 'tr_issue' then o := o || 'BAD sign ' || r::text; end if;
    execute format('select ex_%s_routing($1)', s) into r using pid; if not (r->>'may_transmit')::boolean or jsonb_array_length(r->'issuers') <> 1 then o := o || 'BAD routing; '; end if;
    -- taken off the list again
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true); perform ex_tr_save(pid, st, '{}');
    perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true);
    begin execute replace(ins, '9990', '9991'); o := o || 'BAD after removal; '; exception when others then null; end;
    -- the project manager of the makers, by position
    perform set_config('request.jwt.claims', '', true); insert into master_project_team (project_id, user_id, person_name, position_key) values (pid, pm, 'pm', case s when 'bd' then 'design_consultant_pm' else 'contractor_pm' end);
    perform set_config('request.jwt.claims', json_build_object('sub', pm, 'session_id', 'flow', 'role', 'authenticated')::text, true); execute replace(ins, '9990', '9992');
    o := o || s || ' ok; ';
  end loop;
  raise exception 'RESULT %', o;
end $t$;
