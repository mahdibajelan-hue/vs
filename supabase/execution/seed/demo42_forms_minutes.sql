-- Demo data for DEMO-42 (پروژهٔ فرضی ۴۲ اینچ سرخس–مشهد), front «جبههٔ جنوب»: the steps added to the line workbench that had
-- no demo minutes yet, written the way the workbench writes them (same detail keys), on the workbench's section grid.
--   · repair chain of three joints the film sent to repair (RTREPORT-018): weld repair → repair RT request (RP/RS/RT)
--     → repair film result (one accepted and coated with the full Coating1 sheet; one waits for its film; one waits
--     for its request)
--   · tie-in of sections 41→42 (approved, with its crew and machines) and 43→44 (submitted); field-joint coating of TI-41
--   · rock-shield zones on the chainage (project settings) and rock shield over the first zone; the bund (گرده‌ماهی)
--     over sections 41 and 42
-- Every report carries data.seed = 'demo42-forms'; cleanup: ../rollback/demo42_forms_cleanup.sql.
create or replace function pg_temp.seed_form(p_form text, p_date date, p_data jsonb, p_lines jsonb, p_final text) returns uuid language plpgsql as $f$
declare pid uuid := '6b25ebd9-e2f7-4385-90e7-c954a0880232'; me uuid := '244bc5e5-d9f2-4931-b417-d7eea2ffd444'; org uuid := '34f279f6-85d6-4c26-ae0c-614e82a11d47'; rid uuid;
begin
  insert into ex_reports (project_id, form_key, report_date, contractor_org_id, front, status, data, created_by, created_at)
  values (pid, p_form, p_date, org, 'جبههٔ جنوب', 'draft', coalesce(p_data, '{}'::jsonb) || '{"seed":"demo42-forms"}'::jsonb, me, p_date + time '08:30') returning id into rid;
  insert into ex_report_lines (report_id, line_no, detail, status, qty)
  select rid, (o - 1)::int, x, 'pending', 0 from jsonb_array_elements(p_lines) with ordinality t(x, o);
  if p_final in ('submitted', 'approved') then
    update ex_reports set status = 'submitted', submitted_by = me, submitted_at = p_date + time '17:30' where id = rid;
    insert into ex_report_history (report_id, at, actor, action, note) values (rid, p_date + time '17:30', me, 'submit', '');
  end if;
  if p_final = 'approved' then
    update ex_report_lines set status = 'approved', approved_qty = qty, reviewed_by = me, reviewed_at = p_date + interval '1 day 10 hours' where report_id = rid;
    update ex_reports set status = 'approved', reviewed_by = me, reviewed_at = p_date + interval '1 day 10 hours' where id = rid;
    insert into ex_report_history (report_id, at, actor, action, note) values (rid, p_date + interval '1 day 10 hours', me, 'review:approved', 'داده‌های آزمایشی');
  end if;
  if p_form in ('tie_in', 'rt_request_rp', 'rt_report', 'weld_repair', 'fj_coating') then perform ex_weld_sync(rid); end if;
  return rid;
end $f$;

-- the tie-in crew: the connection section of the resource catalog (active, inactive)
create or replace function pg_temp.seed_crew(p_report uuid, p_crew jsonb) returns void language sql as $f$
  insert into ex_report_resources (report_id, kind, section, name, total_qty, active_qty, idle_qty, stopped_qty, hours)
  select p_report, c->>'k', 'جوشکاری و خمکاری – کانکشن – اتصال نهایی', c->>'n', (c->>'on')::int + (c->>'off')::int, (c->>'on')::int,
         case when c->>'k' = 'equip' then (c->>'off')::int else 0 end, case when c->>'k' = 'man' then (c->>'off')::int else 0 end, 0
  from jsonb_array_elements(p_crew) c
$f$;

do $S$
declare
  pid uuid := '6b25ebd9-e2f7-4385-90e7-c954a0880232'; rid uuid;
  sheet jsonb := '{"time":"10:30","humidity":38,"ambientC":14,"dewC":0.2,"pipeC":19,"weather":"ok","sandCond":"ok","grading":"ok","airPressure":110,"airMoist":"none","airOil":"none","airOk":"ok","cleanliness":"ok","rough1":78,"rough2":82,"rough3":75,"rough4":80,"roughOk":"ok","cutback":"ok","contam":"none","maker":"نیا شیمی — ایران","sleeveType":"Heat shrink sleeve","prodNo":"54130","prodDate":"2024/04/22","primerType":"Epoxy primer EP-2","baseNo":"1991","baseDate":"2024/04/22","baseMix":"ترکیب کارخانه‌ای","cureNo":"14913","cureDate":"2024/04/22","cureMix":"ترکیب کارخانه‌ای"}';
  crew jsonb := '[{"k":"man","n":"سرپرست جوشکاری","on":1,"off":0},{"k":"man","n":"جوشکار","on":4,"off":0},{"k":"man","n":"کمک جوشکار","on":2,"off":0},{"k":"man","n":"فیتر","on":1,"off":0},{"k":"man","n":"راننده سایدبوم","on":2,"off":0},{"k":"man","n":"QC","on":1,"off":0},{"k":"man","n":"کارگر ساده","on":3,"off":1},{"k":"equip","n":"ساید بوم D8","on":2,"off":0},{"k":"equip","n":"کف‌جوش کامینز ۶ سیلندر","on":2,"off":1},{"k":"equip","n":"رکتی‌فایر","on":1,"off":0},{"k":"equip","n":"سرپیک گرمکن","on":1,"off":0},{"k":"equip","n":"خودرو دو دیفرانسیل","on":1,"off":0}]';
  j1 text; j2 text; j3 text; j4 text;
begin
  perform set_config('ex.rpc', '1', true);
  if exists (select 1 from ex_reports where project_id = pid and data->>'seed' = 'demo42-forms') then raise exception 'demo42-forms already seeded; run the cleanup first'; end if;

  -- ── repair chain ────────────────────────────────────────────────────────────────────────────
  perform pg_temp.seed_form('weld_repair', '2026-11-23', '{}', jsonb_build_array(
    jsonb_build_object('sec', '9', 'weldNo', 'W517', 'repairDone', 'done', 'stamp', 'B4', 'defectType', 'RS IP', 'defectLoc', 'cm 119-125', 'vtCheck', 'acc', 'rtReportNo', 'RTREPORT-018', 'rtReqNo', 'RT-S-014'),
    jsonb_build_object('sec', '9', 'weldNo', 'W519', 'repairDone', 'done', 'stamp', 'A1', 'defectType', 'RS IP', 'defectLoc', 'cm 40-48', 'vtCheck', 'acc', 'rtReportNo', 'RTREPORT-018', 'rtReqNo', 'RT-S-014'),
    jsonb_build_object('sec', '8', 'weldNo', 'W492', 'repairDone', 'done', 'stamp', 'C-11', 'defectType', 'RS IP', 'defectLoc', 'cm 210-222', 'vtCheck', 'acc', 'rtReportNo', 'RTREPORT-018', 'rtReqNo', 'RT-S-014')), 'approved');
  perform pg_temp.seed_form('rt_request_rp', '2026-11-24', '{"reqNo":"RT-RP-001","pipeSpec":"42\" API 5L X70 · API 1104"}', jsonb_build_array(
    jsonb_build_object('sec', '9', 'weldNo', 'W517', 'thkIn', 0.688, 'odIn', 42, 'repKind', 'RS', 'stNo', 'B4', 'segment', '119-125', 'remark', 'IP'),
    jsonb_build_object('sec', '9', 'weldNo', 'W519', 'thkIn', 0.688, 'odIn', 42, 'repKind', 'RS', 'stNo', 'A1', 'segment', '40-48', 'remark', 'IP')), 'approved');
  perform pg_temp.seed_form('rt_report', '2026-11-25', '{"rtContractor":"پرتونگار پارس","code":"API 1104","source":"gamma","isotope":"Ir-192","strength":"45 Ci","focal":"3 mm","iqi":"ASTM 1B","sensitivity":"2%","film":"AGFA D7","technique":"SWSI","groove":"V","sfd":"1066 mm","exposure":"2.5 min","ug":0.2,"process":"SMAW"}',
    jsonb_build_array(jsonb_build_object('sec', '9', 'weldNo', 'W517', 'result', 'acc', 'source', 'qc', 'rtReqNo', 'RT-RP-001', 'odIn', 42, 'thkIn', 0.688, 'round', 1)), 'approved');
  perform pg_temp.seed_form('fj_coating', '2026-11-26', '{"contractNo":"98/791219","formNo":"FJ-101"}',
    jsonb_build_array(sheet || jsonb_build_object('sec', '9', 'weldNo', 'W517', 'result', 'acc', 't3_1', 2150, 't3_2', 2210, 't3_3', 2180, 't3_4', 2240, 't6_1', 2090, 't6_2', 2130, 't6_3', 2160, 't6_4', 2120, 't9_1', 2200, 't9_2', 2170, 't9_3', 2230, 't9_4', 2190, 't12_1', 2110, 't12_2', 2080, 't12_3', 2140, 't12_4', 2100, 'thk3', 2150, 'thk6', 2090, 'thk9', 2170, 'thk12', 2080)), 'approved');

  -- ── tie-in 41→42 (approved) and 43→44 (submitted), with the day's crew; coating of TI-41 ───────────
  rid := pg_temp.seed_form('tie_in', '2026-11-27', '{"km":41.011,"workPlace":"Sec: 41-42","workType":"TIE IN-CONNECTION","pipeSpec":"42\" API 5L X70","tieSecFrom":"41","tieSecTo":"42","wid1":"A1","wid2":"B4","wid3":"4","wid4":"8","weldersCount":4,"routeN":2,"canalN":2}',
    '[{"sec":"41-42","weldNo":"TI-41","pipeNo":"P85","tieFrom":41,"tieTo":42,"km":41.011,"lengthM":11.83,"thkIn":0.562,"cutM":3.4}]', 'approved');
  perform pg_temp.seed_crew(rid, crew);
  rid := pg_temp.seed_form('tie_in', '2026-11-28', '{"km":43.004,"workPlace":"Sec: 43-44","workType":"TIE IN-CONNECTION","pipeSpec":"42\" API 5L X70","tieSecFrom":"43","tieSecTo":"44","wid1":"B4","wid2":"A1","wid3":"8","wid4":"C-11","weldersCount":4,"routeN":2,"canalN":2}',
    '[{"sec":"43-44","weldNo":"TI-43","pipeNo":"P251","tieFrom":43,"tieTo":44,"km":43.004,"lengthM":12.03,"thkIn":0.562,"cutM":2.1}]', 'submitted');
  perform pg_temp.seed_crew(rid, crew);
  perform pg_temp.seed_form('fj_coating', '2026-11-29', '{"contractNo":"98/791219","formNo":"FJ-102"}',
    jsonb_build_array(sheet || jsonb_build_object('time', '11:15', 'ambientC', 12, 'humidity', 41, 'dewC', -0.6, 'pipeC', 17, 'sec', '41-42', 'weldNo', 'TI-41', 'result', 'acc', 't3_1', 2220, 't3_2', 2190, 't3_3', 2250, 't3_4', 2210, 't6_1', 2140, 't6_2', 2180, 't6_3', 2120, 't6_4', 2160, 't9_1', 2230, 't9_2', 2200, 't9_3', 2260, 't9_4', 2240, 't12_1', 2100, 't12_2', 2150, 't12_3', 2130, 't12_4', 2170, 'thk3', 2190, 'thk6', 2120, 'thk9', 2200, 'thk12', 2100, 'remark', 'سرجوش تای‌این')), 'approved');

  -- ── rock shield: zones on the chainage, then the first zone shielded in two days ─────────────────
  update ex_settings set values_json = values_json || '{"rockZones":[{"id":"zdemo1","fromKm":41.3,"toKm":41.9,"note":"زمین سنگی — عبور از تپه"},{"id":"zdemo2","fromKm":43.4,"toKm":43.75,"note":"بستر سنگی آبراهه"}]}'::jsonb where project_id = pid;
  -- the joints at the ends of a range: a joint stands at the start of the pipe after it
  create temp table pk on commit drop as
    select distinct on (upper(l.detail->>'pipeNo')) upper(l.detail->>'pipeNo') p, (l.detail->>'km')::numeric km from ex_report_lines l join ex_reports r on r.id = l.report_id
    where r.project_id = pid and r.form_key = 'string' and l.status <> 'rejected' order by upper(l.detail->>'pipeNo'), r.report_date desc;
  create temp table jk on commit drop as
    select distinct l.detail->>'jointNo' j, pk.km from ex_report_lines l join ex_reports r on r.id = l.report_id join pk on pk.p = upper(l.detail->>'pipeNo')
    where r.project_id = pid and r.form_key = 'fitup' and l.status <> 'rejected';
  select j into j1 from jk where km >= 41.3 order by km limit 1; select j into j2 from jk where km <= 41.65 order by km desc limit 1;
  select j into j3 from jk where km >= 41.65 order by km limit 1; select j into j4 from jk where km <= 41.9 order by km desc limit 1;
  perform pg_temp.seed_form('rock_shield', '2026-11-24', '{"contractNo":"98/791219","standard":"API 1104 - 2021","weather":"sunny"}',
    jsonb_build_array(jsonb_build_object('sec', '42', 'kmFrom', 41.3, 'kmTo', 41.65, 'lengthM', 350, 'jointFrom', j1, 'jointTo', j2, 'sheetNo', 29)), 'approved');
  perform pg_temp.seed_form('rock_shield', '2026-11-25', '{"contractNo":"98/791219","standard":"API 1104 - 2021","weather":"cloudy"}',
    jsonb_build_array(jsonb_build_object('sec', '42', 'kmFrom', 41.65, 'kmTo', 41.9, 'lengthM', 250, 'jointFrom', j3, 'jointTo', j4, 'sheetNo', 21, 'remark', 'پایان منطقهٔ سنگی تپه')), 'submitted');

  -- ── bund (گرده‌ماهی) over the backfilled sections 41 and 42 ─────────────────────────────────────
  select j into j1 from jk where km >= 40.0 order by km limit 1; select j into j2 from jk where km < 41.0 order by km desc limit 1;
  select j into j3 from jk where km >= 41.0 order by km limit 1; select j into j4 from jk where km <= 41.9 order by km desc limit 1;
  perform pg_temp.seed_form('backfill', '2026-11-24', '{"contractNo":"98/791219"}',
    jsonb_build_array(jsonb_build_object('kind', 'bund', 'sec', '41', 'kmFrom', 40.0, 'kmTo', 41.0, 'lengthM', 1000, 'jointFrom', j1, 'jointTo', j2, 'result', 'acc')), 'approved');
  perform pg_temp.seed_form('backfill', '2026-11-26', '{"contractNo":"98/791219"}',
    jsonb_build_array(jsonb_build_object('kind', 'bund', 'sec', '42', 'kmFrom', 41.0, 'kmTo', 41.9, 'lengthM', 900, 'jointFrom', j3, 'jointTo', j4, 'result', 'acc', 'remark', 'تا انتهای منطقهٔ سنگی')), 'submitted');
end $S$;
