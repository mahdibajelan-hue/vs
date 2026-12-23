-- execution/075: demonstration data of «مدیریت طراحی پایه» for the demo project DEMO-42 (42-inch Sarakhs–Mashhad line).
-- Every part of the module in use: a contract, an approved list with a revision waiting for the employer, transmittals in
-- every state and both review modes, comments and answers, AFD copies (two missing), overdue items, two approved
-- statements (posted to the project's budget, one paid) and one waiting for approval. Dates count from the day it runs.
-- Runs only when that project exists and its basic design is empty; running it again does nothing. Files are samples
-- shipped with the app (path «demo/…», public/demo). To remove or reload it: rollback/execution_075_rollback.sql
do $$
declare
  pid uuid; t0 date := (now() at time zone 'Asia/Tehran')::date; r record; k text[]; tok text; v uuid; c uuid; d ex_eng_docs; cut int; j jsonb; tt jsonb; st uuid; i int := 0; it jsonb;
  dn text := 'مهندس رضایی (نمونه)'; en text := 'مهندس کریمی (نمونه)';
begin
  select id into pid from master_projects where project_code = 'DEMO-42';
  if pid is null or exists (select 1 from ex_bd_contracts where project_id = pid) or exists (select 1 from ex_eng_docs where project_id = pid and stream = 'basic') then return; end if;

  insert into ex_bd_contracts (project_id, contract_no, title, consultant, signed_on, start_on, end_on, amount, advance_amount, adv_pct, ret_pct, ins_pct, tax_pct, vat_pct, note)
    values (pid, 'KS-BD-01', 'خدمات طراحی پایهٔ خط انتقال گاز ۴۲ اینچ سرخس–مشهد', 'مهندسین مشاور طراحی انرژی توس (نمونه)', t0 - 215, t0 - 205, t0 + 45, 48000000000, 4800000000, 10, 10, 5, 0, 10, 'دادهٔ آزمایشی');

  -- code | title | discipline | type | weight | planned issue | planned approval | critical
  for r in select * from (values
    ('PR-PFD-001', 'نمودار جریان فرآیند خط و ایستگاه‌ها (PFD)', 'Process', 'DWG', 4, -185, -150, true),
    ('PR-BOD-001', 'مبانی طراحی (Basis of Design)', 'Process', 'REP', 4, -190, -160, true),
    ('PR-CAL-001', 'محاسبات هیدرولیک خط در حالت پایدار', 'Process', 'CAL', 4, -175, -140, true),
    ('PR-CAL-002', 'محاسبات هیدرولیک حالت گذرا و پک خط', 'Process', 'CAL', 3, -120, -85, false),
    ('PR-REP-001', 'گزارش انتخاب قطر و فشار طراحی', 'Process', 'REP', 3, -170, -135, true),
    ('PR-PID-001', 'نمودار لوله‌کشی و ابزار دقیق ایستگاه‌های شیر بین‌راهی (P&ID)', 'Process', 'DWG', 3, -110, -70, true),
    ('PR-PID-002', 'نمودار لوله‌کشی و ابزار دقیق لانچر و رسیور', 'Process', 'DWG', 3, -105, -65, false),
    ('PL-RTE-001', 'گزارش مطالعات و انتخاب مسیر', 'Pipeline', 'REP', 4, -180, -145, true),
    ('PL-DWG-001', 'نقشهٔ کلیات مسیر (Route Map) ۱:۵۰٬۰۰۰', 'Pipeline', 'DWG', 3, -165, -130, false),
    ('PL-DWG-002', 'پلان و پروفیل کیلومتر ۰ تا ۴۰', 'Pipeline', 'DWG', 3, -130, -95, false),
    ('PL-DWG-003', 'پلان و پروفیل کیلومتر ۴۰ تا ۸۰', 'Pipeline', 'DWG', 3, -120, -85, false),
    ('PL-DWG-004', 'پلان و پروفیل کیلومتر ۸۰ تا ۱۲۵', 'Pipeline', 'DWG', 3, -85, -50, false),
    ('PL-CAL-001', 'محاسبات ضخامت جدار و کلاس مکان', 'Pipeline', 'CAL', 3, -150, -115, true),
    ('PL-CAL-002', 'محاسبات تنش در تقاطع جاده و راه‌آهن', 'Pipeline', 'CAL', 2, -80, -45, false),
    ('PL-SPC-001', 'مشخصات فنی لولهٔ ۴۲ اینچ API 5L X65', 'Pipeline', 'SPC', 3, -140, -105, true),
    ('PL-SPC-002', 'مشخصات فنی پوشش سه‌لایهٔ پلی‌اتیلن', 'Pipeline', 'SPC', 2, -120, -90, false),
    ('PL-DWG-005', 'جزئیات تیپ تقاطع رودخانه و مسیل', 'Pipeline', 'DWG', 2, -60, -25, false),
    ('PP-LAY-001', 'جانمایی ایستگاه‌های شیر بین‌راهی', 'Piping', 'DWG', 3, -100, -65, false),
    ('PP-LAY-002', 'جانمایی ایستگاه لانچر و رسیور', 'Piping', 'DWG', 2, -70, -35, false),
    ('PP-SPC-001', 'مشخصات فنی شیرآلات و اتصالات', 'Piping', 'SPC', 2, -75, -40, false),
    ('ME-DSH-001', 'برگهٔ دادهٔ شیرهای خط ۴۲ اینچ', 'Mechanical', 'DSH', 2, -90, -55, true),
    ('ME-DSH-002', 'برگهٔ دادهٔ لانچر و رسیور پیگ', 'Mechanical', 'DSH', 2, -50, -15, false),
    ('ME-DSH-003', 'برگهٔ دادهٔ فیلتر و گرم‌کن گاز', 'Mechanical', 'DSH', 2, -30, 5, false),
    ('CP-REP-001', 'گزارش مقاومت ویژهٔ خاک', 'Cathodic Protection', 'REP', 2, -110, -80, false),
    ('CP-CAL-001', 'محاسبات حفاظت کاتدیک', 'Cathodic Protection', 'CAL', 2, -60, -25, false),
    ('CP-DWG-001', 'نقشهٔ جانمایی ایستگاه‌های حفاظت کاتدیک', 'Cathodic Protection', 'DWG', 2, -20, 12, false),
    ('EL-SLD-001', 'نمودار تک‌خطی برق ایستگاه‌ها', 'Electrical', 'DWG', 2, -55, -20, false),
    ('EL-CAL-001', 'محاسبات بار و انتخاب منبع تغذیه', 'Electrical', 'CAL', 2, -15, 15, false),
    ('EL-SPC-001', 'مشخصات فنی سامانهٔ خورشیدی ایستگاه‌های شیر', 'Electrical', 'SPC', 1, 10, 35, false),
    ('IN-ARC-001', 'معماری سامانهٔ اسکادا و ارتباطات', 'Instrument', 'DWG', 2, -45, -10, true),
    ('IN-SPC-001', 'فلسفهٔ کنترل و ایزولهٔ اضطراری خط', 'Instrument', 'SPC', 2, -25, 8, true),
    ('IN-IDX-001', 'فهرست ابزار دقیق', 'Instrument', 'IDX', 1, 5, 30, false),
    ('CV-REP-001', 'گزارش ژئوتکنیک مسیر', 'Civil', 'REP', 2, -125, -90, false),
    ('CV-DWG-001', 'نقشهٔ تیپ ترانشه و خاک‌ریزی', 'Civil', 'DWG', 2, -65, -30, false),
    ('CV-DWG-002', 'فونداسیون و محوطهٔ ایستگاه‌های شیر', 'Civil', 'DWG', 2, -12, 20, false),
    ('HS-REP-001', 'گزارش HAZOP و فهرست اقدامات', 'Safety', 'REP', 3, -50, -15, true),
    ('HS-REP-002', 'ارزیابی اثرات زیست‌محیطی (EIA)', 'Safety', 'REP', 2, -95, -60, true),
    ('HS-REP-003', 'ارزیابی کمّی ریسک خط (QRA)', 'Safety', 'REP', 2, 0, 28, false),
    ('GN-EST-001', 'برآورد هزینهٔ اجرا (Class 3)', 'General', 'EST', 2, 15, 40, true),
    ('GN-TND-001', 'اسناد فنی مناقصهٔ EPC', 'General', 'REP', 4, 20, 44, true)
  ) x(code, title, disc, cat, w, pp, pa, crit) loop
    insert into ex_eng_docs (project_id, doc_no, title, discipline, category, phase, weight, list_weight, planned_prepared, planned_approved, critical, target_issue, stream, preparer, approver)
      values (pid, 'KS42-BD-' || r.code, r.title, r.disc, r.cat, 'BD', r.w, r.w, t0 + r.pp, t0 + r.pa, r.crit, 'IFA', 'basic', 'مشاور طراح', 'کارفرما');
  end loop;

  -- the list: Rev 0, Rev 1 (two documents added), and Rev 2 waiting for the employer
  it := ex_bd_list_items(pid);
  insert into ex_bd_lists (project_id, rev, status, items, note, submitted_at, decided_at, log) values
    (pid, 0, 'approved', (select jsonb_agg(x) from jsonb_array_elements(it) x where x->>'doc_no' not in ('KS42-BD-HS-REP-003', 'KS42-BD-EL-SPC-001')), 'نسخهٔ اول طبق پیوست قرارداد', now() - interval '200 days', now() - interval '196 days',
      jsonb_build_array(jsonb_build_object('at', now() - interval '200 days', 'name', dn, 'act', 'submit', 'note', ''), jsonb_build_object('at', now() - interval '196 days', 'name', en, 'act', 'approve', 'note', ''))),
    (pid, 1, 'approved', it, 'افزودن QRA و مشخصات سامانهٔ خورشیدی', now() - interval '102 days', now() - interval '99 days',
      jsonb_build_array(jsonb_build_object('at', now() - interval '104 days', 'name', dn, 'act', 'revise', 'note', 'افزودن QRA و مشخصات سامانهٔ خورشیدی'), jsonb_build_object('at', now() - interval '102 days', 'name', dn, 'act', 'submit', 'note', ''), jsonb_build_object('at', now() - interval '99 days', 'name', en, 'act', 'approve', 'note', '')));

  -- transmittals: no | issued | received | status | mode | subject
  for r in select * from (values
    (1, -180, -178, 'received', 'status', 'مدارک پایهٔ فرآیند و مسیر'), (2, -155, -154, 'received', 'status', 'ویرایش دوم مبانی طراحی و محاسبات خط'), (3, -133, -131, 'received', 'status', 'مشخصات لوله و پلان‌پروفیل قطعهٔ اول'),
    (4, -108, null, 'refused', 'status', 'بستهٔ P&ID (ارسال ناقص)'), (5, -104, -102, 'received', 'status', 'بستهٔ P&ID، پوشش و خاک'), (6, -74, -72, 'received', 'status', 'ایستگاه‌ها، زیست‌محیطی و پلان‌پروفیل'),
    (7, -50, -49, 'received', 'comments', 'لوله‌کشی ایستگاه‌ها و محاسبات تقاطع'), (8, -44, null, 'withdrawn', 'status', 'مدارک برق و ابزار دقیق'), (9, -36, -35, 'received', 'comments', 'پاسخ کامنت‌ها، حفاظت کاتدیک و پیگ'),
    (10, -22, -20, 'received', 'status', 'HAZOP، اسکادا و شیرآلات'), (11, -3, null, 'issued', 'status', 'گرم‌کن گاز و جانمایی حفاظت کاتدیک')
  ) x(no, iss, rec, st, mode, subj) loop
    insert into ex_bd_transmittals (project_id, no, code, subject, mode, status, issued_on, issued_by, issued_at, received_on, reason, log)
      values (pid, r.no, 'DEMO-42-BD-TR-' || lpad(r.no::text, 4, '0'), r.subj, r.mode, r.st, t0 + r.iss, null, now() + make_interval(days => r.iss), t0 + r.rec, case r.st when 'refused' then 'فایل دو مدرک خوانا نبود و شمارهٔ ویرایش روی نقشه با فهرست یکی نیست.' when 'withdrawn' then 'برای تکمیل محاسبات بار' else '' end,
        jsonb_build_array(jsonb_build_object('at', now() + make_interval(days => r.iss), 'name', dn, 'act', 'issue', 'note', '')) || case r.st
          when 'received' then jsonb_build_array(jsonb_build_object('at', now() + make_interval(days => r.rec), 'name', en, 'act', 'receive', 'note', ''))
          when 'refused' then jsonb_build_array(jsonb_build_object('at', now() - interval '106 days', 'name', en, 'act', 'refuse', 'note', 'فایل دو مدرک خوانا نبود'))
          when 'withdrawn' then jsonb_build_array(jsonb_build_object('at', now() - interval '43 days', 'name', dn, 'act', 'withdraw', 'note', 'برای تکمیل محاسبات بار')) else '[]' end);
  end loop;

  -- submissions «transmittal:rev:purpose:result:answer day» (pending: the status entered but not confirmed) and AFD days (the immutable-copy guard stamps the day; the seed needs earlier days)
  alter table ex_eng_afd disable trigger ex_eng_afd_guard;
  for r in select * from (values
    ('PR-PFD-001', '1:A:IFR:commented:-168 3:B:IFA:approved:-126 afd:-120'), ('PR-BOD-001', '1:A:IFA:approved_as_noted:-170 2:B:IFA:approved:-150 afd:-145'), ('PR-CAL-001', '1:A:IFR:commented:-165 2:B:IFA:approved_as_noted:-148 3:C:IFC:approved:-128 afd:-121'),
    ('PR-CAL-002', '5:A:IFA:rejected:-95 6:B:IFA:commented:-66 9:C:IFA:approved_as_noted:-28'), ('PR-REP-001', '1:A:IFA:approved:-166 afd:-160'), ('PR-PID-001', '4:A:IFR:withdrawn:-108 5:A:IFR:commented:-94 6:B:IFA:approved:-64 afd:-60'),
    ('PR-PID-002', '4:A:IFA:withdrawn:-108 5:A:IFA:approved_as_noted:-92 7:B:IFC:approved:-42 afd:-36'), ('PL-RTE-001', '1:A:IFA:approved:-164 afd:-158'), ('PL-DWG-001', '2:A:IFA:approved:-146 afd:-140'), ('PL-DWG-002', '3:A:IFR:commented:-124 5:B:IFA:approved:-90 afd:-84'),
    ('PL-DWG-003', '5:A:IFA:approved_as_noted:-91 6:B:IFA:approved:-63 afd:-58'), ('PL-DWG-004', '6:A:IFA:commented:-62 10:B:IFA:pending:'), ('PL-CAL-001', '2:A:IFA:approved_as_noted:-147 3:B:IFC:approved:-127 afd:-119'), ('PL-CAL-002', '7:A:IFA:commented:-41 9:B:IFA:approved:-29'),
    ('PL-SPC-001', '3:A:IFA:approved:-125 afd:-118'), ('PL-SPC-002', '5:A:IFA:approved:-93 afd:-86'), ('PL-DWG-005', '9:A:IFR:commented:-27'), ('PP-LAY-001', '6:A:IFA:approved:-65 afd:-59'), ('PP-LAY-002', '7:A:IFA:approved_as_noted:-43'), ('PP-SPC-001', '7:A:IFA:rejected:-40 10:B:IFA:pending:'),
    ('ME-DSH-001', '6:A:IFA:approved_as_noted:-61 10:B:IFC:pending:approved'), ('ME-DSH-002', '9:A:IFA:commented:-26'), ('ME-DSH-003', '11:A:IFA:pending:'), ('CP-REP-001', '5:A:IFI:approved:-96 afd:-88'), ('CP-CAL-001', '9:A:IFA:approved_as_noted:-25'), ('CP-DWG-001', '11:A:IFA:pending:'),
    ('EL-SLD-001', '8:A:IFA:withdrawn:-44 10:A:IFA:pending:approved_as_noted'), ('EL-CAL-001', '8:A:IFA:withdrawn:-44'), ('IN-ARC-001', '8:A:IFR:withdrawn:-44 10:A:IFR:pending:commented'), ('CV-REP-001', '3:A:IFA:commented:-123 6:B:IFA:approved:-60 afd:-55'),
    ('CV-DWG-001', '7:A:IFA:approved:-44 afd:-38'), ('HS-REP-001', '10:A:IFA:pending:'), ('HS-REP-002', '6:A:IFI:approved:-67')
  ) x(code, flow) loop
    select * into d from ex_eng_docs where project_id = pid and doc_no = 'KS42-BD-' || r.code; i := 0;
    foreach tok in array string_to_array(r.flow, ' ') loop
      k := string_to_array(tok, ':');
      if k[1] = 'afd' then
        insert into ex_eng_afd (doc_id, project_id, rev, file_path, file_name, size_bytes, stamped_on, note, uploaded_by, uploaded_at)
          values (d.id, pid, (select rev from ex_eng_doc_cycles where doc_id = d.id order by seq desc limit 1), 'demo/' || d.id || '/afd-sample.pdf', d.doc_no || '-AFD.pdf', 60000, t0 + k[2]::int, 'نمونه', null, now() + make_interval(days => k[2]::int));
        continue;
      end if;
      i := i + 1;
      insert into ex_eng_doc_cycles (project_id, doc_id, seq, rev, purpose, submitted_on, submitted_by, result, result_on, transmittal_id, received_on, proposed_result, proposed_on, file_path, file_name)
        select pid, d.id, i, k[2], k[3], x.issued_on, null, k[4], case when k[4] <> 'pending' then t0 + k[5]::int end, x.id, x.received_on, case when k[4] = 'pending' then nullif(k[5], '') end, case when k[4] = 'pending' and k[5] <> '' then t0 - 2 end,
               'demo/' || d.id || '/document-sample.pdf', d.doc_no || '-' || k[2] || '.pdf' from ex_bd_transmittals x where x.project_id = pid and x.no = k[1]::int;
    end loop;
  end loop;
  alter table ex_eng_afd enable trigger ex_eng_afd_guard;

  -- comments of the two transmittals reviewed in the app; the last ones are still unanswered
  for r in select * from (values
    ('PL-CAL-002', 7, 'ضریب بار ترافیکی برای تقاطع راه‌آهن طبق API RP 1102 لحاظ نشده است.', 'در Rev B با بار Cooper E-80 دوباره محاسبه شد.'),
    ('PL-CAL-002', 7, 'عمق دفن زیر جادهٔ اصلی در متن ۱٫۲ متر و در نقشه ۱٫۵ متر است؛ یکی شود.', 'عمق ۱٫۵ متر ملاک شد و متن اصلاح گردید.'),
    ('PP-SPC-001', 7, 'کلاس فشار شیرها با فشار طراحی خط (۱۰۵۰ psi) هم‌خوان نیست؛ مدرک بازنگری اساسی شود.', 'کلاس ۶۰۰ جایگزین شد؛ مدرک کامل بازنویسی و در Rev B ارسال شد.'),
    ('PP-LAY-002', 7, 'فاصلهٔ محوطهٔ لانچر تا فنس کمتر از حریم ایمنی است؛ در ویرایش نهایی اصلاح شود.', null),
    ('PR-CAL-002', 9, 'سناریوی بسته‌شدن هم‌زمان دو شیر بین‌راهی به گزارش افزوده شود.', null),
    ('PL-DWG-005', 9, 'جزئیات وزنهٔ بتنی در مسیل‌های فصلی مشخص نیست.', null), ('PL-DWG-005', 9, 'عمق آب‌شستگی برای دورهٔ بازگشت ۱۰۰ ساله ذکر شود.', 'محاسبات هیدرولوژی در حال تکمیل است و در Rev B می‌آید.'),
    ('ME-DSH-002', 9, 'طول بشکهٔ لانچر برای پیگ هوشمند کافی نیست (حداقل ۶٫۵ متر).', null), ('CP-CAL-001', 9, 'مقاومت بستر آند با گزارش خاک تطبیق داده شود.', 'با مقادیر گزارش CP-REP-001 به‌روز می‌شود.')
  ) x(code, tr, q, a) loop
    select y.id into c from ex_eng_doc_cycles y join ex_eng_docs e on e.id = y.doc_id join ex_bd_transmittals x on x.id = y.transmittal_id where x.project_id = pid and x.no = r.tr and e.doc_no = 'KS42-BD-' || r.code;
    insert into ex_bd_comments (project_id, cycle_id, side, body, author, author_name, created_at) select pid, c, 'employer', r.q, null, en, y.result_on from ex_eng_doc_cycles y where y.id = c returning id into v;
    if r.a is not null then insert into ex_bd_comments (project_id, cycle_id, parent_id, side, body, author, author_name, created_at) select pid, c, v, 'designer', r.a, null, dn, y.result_on + 3 from ex_eng_doc_cycles y where y.id = c; end if;
  end loop;

  -- statements: two approved, the third waits for the employer
  i := 0;
  foreach cut in array array[-100, -55, -7] loop
    i := i + 1; j := ex_bd_compute(pid, t0 + cut); tt := j->'totals';
    insert into ex_bd_statements (project_id, no, cutoff, prev_cutoff, status, contract, totals, cum_amount, prev_amount, this_amount, payable, note, created_by, created_at, submitted_at)
      values (pid, i, t0 + cut, (j->>'prev_cutoff')::date, 'submitted', j->'contract', tt, (tt->>'cum')::numeric, (tt->>'prev')::numeric, (tt->>'this')::numeric, (tt->>'payable')::numeric, 'دادهٔ آزمایشی', null, now() + make_interval(days => cut + 1), now() + make_interval(days => cut + 2)) returning id into st;
    insert into ex_bd_statement_lines (statement_id, doc_id, pos, doc_no, title, discipline, rev, weight, share, amount, step, pct, cum_amount, prev_amount)
      select st, x.doc_id, x.pos, x.doc_no, x.title, x.discipline, coalesce(x.rev, ''), x.weight, x.share, x.amount, x.step, x.pct, x.cum_amount, x.prev_amount
        from jsonb_to_recordset(j->'lines') x(doc_id uuid, pos int, doc_no text, title text, discipline text, rev text, weight numeric, share numeric, amount numeric, step text, pct numeric, cum_amount numeric, prev_amount numeric);
    if i < 3 then update ex_bd_statements set status = 'approved', approved_at = now() + make_interval(days => cut + 8) where id = st; end if;
    if i = 1 then insert into fin_payments (certificate_id, payment_date, amount, method, reference_number, notes, created_by) select fin_certificate_id, t0 - 80, payable, 'حواله', 'DEMO-BD-01', 'دادهٔ آزمایشی', null from ex_bd_statements where id = st; end if;
  end loop;

  -- Rev 2: a new document and a changed weight; until the employer answers, progress and statements stay on Rev 1
  update ex_eng_docs set weight = 3 where project_id = pid and doc_no = 'KS42-BD-GN-TND-001';
  insert into ex_eng_docs (project_id, doc_no, title, discipline, category, phase, weight, planned_prepared, planned_approved, target_issue, stream, preparer, approver)
    values (pid, 'KS42-BD-IN-REP-001', 'گزارش سامانهٔ نشت‌یابی خط (LDS)', 'Instrument', 'REP', 'BD', 1, t0 + 12, t0 + 38, 'IFA', 'basic', 'مشاور طراح', 'کارفرما');
  insert into ex_bd_lists (project_id, rev, status, items, note, submitted_at, log) values (pid, 2, 'submitted', ex_bd_list_items(pid), 'افزودن گزارش نشت‌یابی و اصلاح وزن اسناد مناقصه', now() - interval '2 days',
    jsonb_build_array(jsonb_build_object('at', now() - interval '3 days', 'name', dn, 'act', 'revise', 'note', 'افزودن گزارش نشت‌یابی'), jsonb_build_object('at', now() - interval '2 days', 'name', dn, 'act', 'submit', 'note', '')));
end $$;
