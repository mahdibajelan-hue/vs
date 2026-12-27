-- issue_mgmt/032, scheduling/008, stakeholders/003: run on the TEST database as its owner; everything is rolled back.
begin;
do $$ declare a uuid; pr uuid := '5aa1afc2-c569-4546-a07f-2ca4160c2e63'; s uuid; c uuid; i uuid; r uuid; j jsonb; n int; x record; ev uuid; other uuid; t timestamptz := clock_timestamp();
begin
  select id into a from profiles where is_admin limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); set local role authenticated;
  select id into s from sh_stakeholders where master_project_id = pr limit 1;
  insert into sh_concerns (stakeholder_id, master_project_id, title, category, priority, created_by) values (s, pr, 'flow concern', 'permit', 'high', a) returning id into c;
  -- to an issue, once
  j := sh_concern_raise(c, 'issue'); i := (j ->> 'id')::uuid; if not (j ->> 'created')::boolean then raise exception 'FAIL 1'; end if;
  j := sh_concern_raise(c, 'issue'); if (j ->> 'created')::boolean or (j ->> 'id')::uuid <> i then raise exception 'FAIL 2'; end if;
  begin update sh_concerns set status = 'resolved' where id = c; raise exception 'FAIL 3'; exception when others then if sqlerrm <> 'concern_work_is_open' then raise; end if; end;
  perform set_config('sh.rpc', '', true);
  begin update sh_concerns set issue_id = null where id = c; raise exception 'FAIL 4'; exception when others then if sqlerrm <> 'link_by_hand' then raise; end if; end;
  select * into x from sh_concern_work(pr) where concern_id = c; if x.state <> 'registered' or x.done then raise exception 'FAIL 5'; end if;
  -- no work without an action of a person with a date, whatever door is tried
  perform im_transition(i, 'validated'); perform im_transition(i, 'analysis'); perform im_transition(i, 'action_plan', '', '{"root_cause_summary":"cause"}');
  begin perform im_transition(i, 'in_progress'); raise exception 'FAIL 6'; exception when others then if sqlerrm <> 'action_required' then raise; end if; end;
  begin update im_issues set status = 'in_progress' where id = i; exception when others then if sqlerrm <> 'action_required' then raise; end if; end;
  if (select stage from im_issues where id = i) = 'in_progress' then raise exception 'FAIL 7'; end if;
  insert into im_issue_tasks (issue_id, title) values (i, 'nobody');
  begin perform im_transition(i, 'in_progress'); raise exception 'FAIL 8'; exception when others then if sqlerrm <> 'action_person_and_date_required' then raise; end if; end;
  insert into im_issue_tasks (issue_id, title, executor_id, approver_id, due_date) values (i, 'work', a, a, current_date + 3);
  perform im_transition(i, 'in_progress');
  -- the end of the issue closes the concern with its result; opening it again brings the concern back
  reset role; perform set_config('request.jwt.claims', '', true); delete from im_issue_tasks where issue_id = i;
  alter table im_issues disable trigger trg_00_im_issue_guard;
  update im_issues set stage = 'closed', resolution_summary = 'permit received' where id = i;
  select status, resolution into x from sh_concerns where id = c; if x.status <> 'resolved' or x.resolution not like '%permit received%' then raise exception 'FAIL 9: %', x; end if;
  update im_issues set stage = 'reopened' where id = i; select status into x from sh_concerns where id = c; if x.status <> 'in_progress' then raise exception 'FAIL 10'; end if;
  update im_issues set stage = 'cancelled' where id = i;
  alter table im_issues enable trigger trg_00_im_issue_guard;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); set local role authenticated;
  -- to a risk, which the schedule then reads from the register
  j := sh_concern_raise(c, 'risk'); r := (j ->> 'id')::uuid;
  select * into x from sch_register(array[pr]) where risk_id = r; if x.probability <> .5 or not x.alive then raise exception 'FAIL 11: %', x; end if;
  insert into sch_risk_events (project_id, title, risk_id, probability) values (pr, 'flow', r, .5) returning id into ev;
  begin insert into sch_risk_events (project_id, title, risk_id, probability) values (pr, 'flow', r, .5); raise exception 'FAIL 12'; exception when others then if sqlerrm <> 'risk_already_in_analysis' then raise; end if; end;
  select k.id into other from rm_risks k join rasta_project_mappings m on m.source_module = 'risk' and m.source_project_id = k.project_id where m.master_project_id <> pr limit 1;
  begin update sch_risk_events set risk_id = other where id = ev; raise exception 'FAIL 13'; exception when others then if sqlerrm <> 'risk_of_another_project' then raise; end if; end;
  update rm_risks set status = 'closed', closed_reason = 'the owner agreed' where id = r;
  select alive into x from sch_register(array[pr]) where risk_id = r; if x.alive then raise exception 'FAIL 14'; end if;
  select status, resolution into x from sh_concerns where id = c; if x.status <> 'resolved' or x.resolution not like '%the owner agreed%' then raise exception 'FAIL 15: %', x; end if;
  -- somebody without a project sees and makes nothing
  select p.id into other from profiles p where not p.is_admin and not exists (select 1 from im_project_members q where q.user_id = p.id) and p.account_status = 'active' limit 1;
  if other is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
    if not rasta_user_can_access_master_project(pr) then
      select count(*) into n from sh_concern_work(pr); if n > 0 then raise exception 'FAIL 16'; end if;
      begin perform sh_concern_raise(c, 'issue'); raise exception 'FAIL 17'; exception when others then if sqlerrm <> 'concern_not_found' then raise; end if; end;
    end if;
  end if;
  raise exception 'ALL OK % ms', round(extract(epoch from clock_timestamp() - t) * 1000);
end $$;
rollback;
