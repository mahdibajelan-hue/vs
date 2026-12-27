-- testing/006-007, pssr/007-008, stationpiping/003, scheduling/006-007: run on the TEST database as its owner; everything is rolled back.
begin;
do $$ declare h uuid; sy uuid; pr uuid := '5aa1afc2-c569-4546-a07f-2ca4160c2e63'; a uuid; k uuid; n int; j jsonb; d uuid;
begin
  select id into a from profiles where is_admin limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into ht_packs (master_project_id, code, station, design_pressure_bar, test_pressure_bar, hold_h) values (pr, 'TP-FLOW', 'ST-01', 100, 150, 4) returning id into k;
  begin update ht_packs set stage = 'accepted' where id = k; raise exception 'FAIL 1'; exception when insufficient_privilege then null; end;
  begin insert into ht_readings (master_project_id, target_kind, target_id, phase, at, pressure_bar) values (pr, 'pack', k, 'strength', now(), 151); raise exception 'FAIL 2'; exception when others then if sqlerrm <> 'ht_not_running' then raise; end if; end;
  begin perform ht_stage_set('pack', k, 'strength', false); raise exception 'FAIL 3: a step was skipped'; exception when others then if sqlerrm <> 'ht_stage_changed' then raise; end if; end;
  perform ht_stage_set('pack', k, 'filling', false); perform ht_stage_set('pack', k, 'strength', false);
  insert into ht_readings (master_project_id, target_kind, target_id, phase, at, pressure_bar, location) values (pr, 'pack', k, 'strength', now() - interval '9 hours', 152, 'g1'), (pr, 'pack', k, 'strength', now() - interval '5 hours', 151.8, 'g1');
  perform ht_stage_set('pack', k, 'strength', true, 'leak at a flange');
  perform ht_stage_set('pack', k, 'filling', false, 'repaired'); perform ht_stage_set('pack', k, 'strength', false);
  -- the four good hours of the failed run do not count for the second one
  begin perform ht_stage_set('pack', k, 'stabilization', false); raise exception 'FAIL 4: old readings counted'; exception when others then if sqlerrm <> 'ht_hold_short' then raise; end if; end;
  -- two gauges at different heights: each is compared with itself
  insert into ht_readings (master_project_id, target_kind, target_id, phase, at, pressure_bar, location) values (pr, 'pack', k, 'strength', now() - interval '4 hours', 155, 'g1'), (pr, 'pack', k, 'strength', now() - interval '4 hours', 151, 'g2'), (pr, 'pack', k, 'strength', now(), 154.9, 'g1'), (pr, 'pack', k, 'strength', now() + interval '1 second', 150.9, 'g2');
  perform ht_stage_set('pack', k, 'stabilization', false);
  select count(*) into n from ht_readings where target_id = k and run = 2; if n <> 4 then raise exception 'FAIL 5: %', n; end if;
  begin delete from ht_packs where id = k; raise exception 'FAIL 6'; exception when insufficient_privilege then null; end;
  begin perform ht_plan_replace(pr, '[{"seq":1}]'); raise exception 'FAIL 7'; exception when others then if sqlerrm <> 'ht_plan_started' then raise; end if; end;
  j := pssr_evidence(pr);
  if not exists (select 1 from jsonb_array_elements(j -> 'ht_packs') x where x ->> 'code' = 'TP-FLOW' and (x ->> 'km')::numeric = 80) then raise exception 'FAIL 8: %', j -> 'ht_packs'; end if;
  select count(*) into n from sp_station_tests(pr) where code = 'TP-FLOW'; if n <> 1 then raise exception 'FAIL 9'; end if;
  select id into d from sch_versions where project_id = pr and status = 'draft' limit 1;
  if d is not null then begin perform sch_set_current(d); raise exception 'FAIL 10'; exception when others then if sqlerrm <> 'approve_first' then raise; end if; end; end if;
  -- a line section is not accepted without the passed minutes of its run
  reset role;
  select id into h from ht_sections where master_project_id = pr and code = 'HT-05'; perform set_config('ht.rpc', '1', true); update ht_sections set stage = 'dewatering' where id = h; perform set_config('ht.rpc', '', true);
  set local role authenticated;
  begin perform ht_stage_set('section', h, 'accepted', false); raise exception 'FAIL 11'; exception when others then if sqlerrm <> 'ht_form_missing' then raise; end if; end;
  insert into ht_forms (master_project_id, target_kind, target_id, kind, result, run) values (pr, 'section', h, 'strength', 'pass', 1), (pr, 'section', h, 'leak', 'pass', 1);
  perform ht_stage_set('section', h, 'accepted', false);
  -- the systems of the line are held by the sections they cross; the accepted one is not among them
  select id into sy from pssr_systems where master_project_id = pr and code = 'SYS-01';
  select count(*) into n from pssr_hydro(pr) x where x.system_id = sy; if n < 5 then raise exception 'FAIL 12: %', n; end if;
  if exists (select 1 from pssr_hydro(pr) x where x.system_id = sy and x.code in ('HT-01', 'HT-05')) then raise exception 'FAIL 13'; end if;
  if not exists (select 1 from pssr_hydro(pr) x join pssr_systems s on s.id = x.system_id where s.code = 'ST-01' and x.code = 'TP-FLOW') then raise exception 'FAIL 14'; end if;
  if exists (select 1 from pssr_hydro(pr) x where x.system_id = sy and x.code = 'TP-FLOW') then raise exception 'FAIL 15'; end if;
  begin perform pssr_hydro_left(sy); raise exception 'FAIL 16'; exception when insufficient_privilege then null; end;
  j := sch_works(pr); if jsonb_array_length(j -> 'sections') < 30 or jsonb_array_length(j -> 'stations') < 6 or j::text like '%signer_email%' then raise exception 'FAIL 17'; end if;
  insert into sch_links (project_id, activity_uid, target_type, target_id) values (pr, gen_random_uuid(), 'ht_section', h);
  reset role; raise notice 'four modules flow: ok';
end $$;
rollback;
