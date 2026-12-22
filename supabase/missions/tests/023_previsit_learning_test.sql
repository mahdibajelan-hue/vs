-- Test of missions/023 (everything is rolled back):
--   psql -v ON_ERROR_STOP=1 -f supabase/missions/tests/023_previsit_learning_test.sql
-- Three finished trips to one project and a new one: the new one sees the undone stations and the serious problem not
-- handed over; the learning finds the hand-written station of two trips and the template station left undone 3 of 3;
-- the bulk handover moves the approved problem to Issue management.
begin;
do $$
declare adm uuid := (select id from profiles where is_admin limit 1);
  p uuid := (select id from master_projects where not (id::text like '53ea4e50%' or id::text like '07b39e09%')
              and exists (select 1 from rasta_project_mappings m where m.master_project_id = master_projects.id and m.source_module = 'issues' and m.status = 'confirmed') limit 1);
  m1 uuid; m2 uuid; m3 uuid; mn uuid; pv jsonb; tl jsonb; f1 uuid; b jsonb;
begin
  if p is null then raise exception 'test data missing: a project mapped to Issue management'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  insert into ms_missions (requester_id, master_project_id, destination, start_date, end_date, status, discipline) values (adm, p, 'TEST', '2026-01-01', '2026-01-02', 'claimed', 'hse') returning id into m1;
  insert into ms_missions (requester_id, master_project_id, destination, start_date, end_date, status, discipline) values (adm, p, 'TEST', '2026-02-01', '2026-02-02', 'claimed', 'hse') returning id into m2;
  insert into ms_missions (requester_id, master_project_id, destination, start_date, end_date, status, discipline) values (adm, p, 'TEST', '2026-03-01', '2026-03-02', 'ready_for_claim', 'hse') returning id into m3;
  insert into ms_missions (requester_id, master_project_id, destination, start_date, end_date, status, discipline) values (adm, p, 'TEST', '2026-12-30', '2026-12-31', 'ticketing', 'hse') returning id into mn;
  insert into ms_plan_items (mission_id, day, title, status) values (m1, '2026-01-01', 'بازدید  کمپ کارگری', 'done'), (m2, '2026-02-01', 'بازدید کمپ کارگری', 'done');
  insert into ms_plan_items (mission_id, day, title, status, template_key, station_key) values
    (m1, '2026-01-01', 'بازدید انبار مواد شیمیایی', 'planned', 'hse', 'chem'), (m2, '2026-02-01', 'بازدید انبار مواد شیمیایی', 'planned', 'hse', 'chem'),
    (m3, '2026-03-01', 'بازدید انبار مواد شیمیایی', 'planned', 'hse', 'chem');
  insert into ms_findings (mission_id, kind, topic_key, title, description, severity, confidence, user_confirmed, approval)
    values (m3, 'issue', 'hse', 'نبود کپسول آتش‌نشانی در انبار', 'x', 'critical', 1, true, 'approved') returning id into f1;
  pv := ms_previsit(mn);
  if not exists (select 1 from jsonb_array_elements(pv) e where e->>'kind' = 'finding' and e->>'id' = f1::text) then raise exception 'FAIL 1: serious finding missing'; end if;
  if (select count(*) from jsonb_array_elements(pv) e where e->>'kind' = 'station') <> 3 then raise exception 'FAIL 2: undone stations'; end if;
  tl := ms_template_learning();
  if not exists (select 1 from jsonb_array_elements(tl->'add') e where (e->>'trips')::int = 2) then raise exception 'FAIL 3: add suggestion'; end if;
  if not exists (select 1 from jsonb_array_elements(tl->'drop') e where e->>'station_key' = 'chem') then raise exception 'FAIL 4: drop suggestion'; end if;
  b := ms_transfer_findings_bulk(m3, 'issue', '{}'::jsonb);
  if (b->>'transferred')::int <> 1 then raise exception 'FAIL 5: bulk handover %', b; end if;
  if not exists (select 1 from jsonb_array_elements(ms_previsit(mn)) e where e->>'kind' = 'issue' and e->>'id' = f1::text) then raise exception 'FAIL 6: handed-over finding should show as an open issue'; end if;
end $$;
select 'missions/023 tests passed' as result;
rollback;
