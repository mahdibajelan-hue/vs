-- execution/077: sample data of the document review on the demonstration project DEMO-42 — one document with two revisions
-- (public/demo/review-rev-a.pdf and review-rev-b.pdf), comments of every kind and state on Rev A, and Rev B on the
-- employer's desk with the experts' drafts. Does nothing where that project or its document is missing, or when run before.
-- Rollback: rollback/execution_077_rollback.sql
do $$
declare pid uuid; d uuid; a uuid; b uuid; tb uuid; k uuid; r record; t0 date := (now() at time zone 'Asia/Tehran')::date; em text := 'مهندس کریمی (نمونه)'; pr text := 'مهندس احمدی، فرآیند (نمونه)'; ins text := 'مهندس صالحی، ابزار دقیق (نمونه)'; dn text := 'مهندس رضایی (نمونه)';
begin
  select id into pid from master_projects where project_code = 'DEMO-42';
  select id into d from ex_eng_docs where project_id = pid and doc_no = 'KS42-BD-PP-SPC-001' and stream = 'basic';
  select id into a from ex_eng_doc_cycles where doc_id = d and rev = 'A' and result = 'rejected';
  select id, transmittal_id into b, tb from ex_eng_doc_cycles where doc_id = d and rev = 'B' and result = 'pending';
  if a is null or b is null or exists (select 1 from ex_bd_comments where doc_id = d and page is not null) then return; end if;
  update ex_eng_doc_cycles set file_path = 'demo/' || d || '/review-rev-a.pdf', file_name = 'KS42-BD-PP-SPC-001_RevA.pdf' where id = a;
  update ex_eng_doc_cycles set file_path = 'demo/' || d || '/review-rev-b.pdf', file_name = 'KS42-BD-PP-SPC-001_RevB.pdf' where id = b;
  update ex_bd_transmittals set mode = 'comments' where id = tb;
  for r in select * from (values
    (2, 'closed', 2, 'cloud', '[[0.415,0.085],[0.53,0.175]]', 'ظرفیت PSV-101', 'اندازهٔ 4" × 6" برای سناریوی Blocked Outlet با دبی 412,000 lb/h کافی نیست؛ اوریفیس و تعداد شیرها طبق API 520 بازبینی شود.', 'Process', 'error', true, 'critical', 'mixed', 'API 520 Part I §5.6', pr, 'fixed', 'دو شیر PSV-101A/B با اوریفیس R (یک در حال کار و یک یدک) جایگزین شد؛ محاسبه در صفحهٔ ۳ به‌روز شده است.', '', 20),
    (3, 'reopened', 2, 'highlight', '[[0.068,0.805],[0.31,0.832]]', 'ارجاع استاندارد', 'بند مورد ارجاع در یادداشت ۲ مربوط به شیرهای مایع است؛ برای سرویس گاز به بند ۵٫۶ ارجاع داده شود.', 'Process', 'standard', true, 'normal', 'fa', 'API 520 §5.6', pr, 'explained', 'بند ۵٫۲ کلیات محاسبه را پوشش می‌دهد.', 'ارجاع باید به بند محاسبهٔ گاز باشد؛ متن یادداشت اصلاح شود.', 5),
    (4, 'answered', 2, 'box', '[[0.495,0.235],[0.575,0.45]]', 'تگ ظرف', 'KO DRUM شمارهٔ تجهیز ندارد؛ طبق رویهٔ شماره‌گذاری پروژه تگ داده شود.', 'Mechanical', 'drawing', true, 'normal', 'mixed', '', em, 'fixed', 'تگ V-102 داده شد.', '', 12),
    (5, 'open', 2, 'point', '[[0.407,0.54]]', '', 'LV-12A: please confirm the failure position (FC/FO) and show it on the drawing.', 'Instrument', 'unclear', true, 'high', 'en', '', ins, null, null, '', -6),
    (6, 'closed', 2, 'arrow', '[[0.74,0.12],[0.8,0.2]]', 'قطر خط خروجی', 'پیشنهاد می‌شود با توجه به سرعت گاز، خط 30"-GAS-1004 به 36" افزایش یابد.', 'Piping', 'improve', false, 'normal', 'mixed', '', pr, 'fixed', 'به 36" تغییر کرد.', '', 15),
    (7, 'answered', 3, 'highlight', '[[0.05,0.63],[0.96,0.7]]', 'افت فشار ورودی', 'افت فشار خط ورودی شیر اطمینان محاسبه و با حد ۳ درصد فشار تنظیم مقایسه شود.', 'Process', 'calc', true, 'high', 'fa', 'API 520 Part II', pr, 'explained', 'محاسبه انجام شد: ۲٫۴ درصد فشار تنظیم، کمتر از حد مجاز.', '', 12)
  ) v(no, st, page, shape, geom, topic, body, disc, kind, mand, prio, lang, std, who, ans, reply, back, due) loop
    insert into ex_bd_comments (project_id, cycle_id, doc_id, side, body, author, author_name, created_at, no, status, sent_at, page, shape, geom, topic, discipline, kind, mandatory, priority, lang, std_ref, due_on, answer_act, answered_at, closed_at, closed_by_name)
      values (pid, a, d, 'employer', r.body, null, r.who, now() - interval '42 days', r.no, r.st, now() - interval '40 days', r.page, r.shape, r.geom::jsonb, r.topic, r.disc, r.kind, r.mand, r.prio, r.lang, r.std, t0 + r.due, r.ans, case when r.ans is not null then now() - interval '25 days' end,
        case when r.st = 'closed' then now() - interval '18 days' end, case when r.st = 'closed' then em else '' end) returning id into k;
    insert into ex_bd_comment_log (comment_id, project_id, at, name, act, internal) values (k, pid, now() - interval '42 days', r.who, 'create', true), (k, pid, now() - interval '40 days', em, 'send', false);
    if r.ans is not null then
      insert into ex_bd_comments (project_id, cycle_id, doc_id, parent_id, side, body, author, author_name, created_at, status, sent_at, answer_act, mandatory) values (pid, a, d, k, 'designer', r.reply, null, dn, now() - interval '25 days', 'reply', now() - interval '25 days', r.ans, false);
      insert into ex_bd_comment_log (comment_id, project_id, at, name, act) values (k, pid, now() - interval '25 days', dn, 'answer');
    end if;
    if r.back <> '' then
      insert into ex_bd_comments (project_id, cycle_id, doc_id, parent_id, side, body, author, author_name, created_at, status, sent_at, mandatory) values (pid, a, d, k, 'employer', r.back, null, em, now() - interval '17 days', 'reply', now() - interval '17 days', false);
      insert into ex_bd_comment_log (comment_id, project_id, at, name, act, note) values (k, pid, now() - interval '17 days', em, 'reopen', r.back);
    end if;
    if r.st = 'closed' then insert into ex_bd_comment_log (comment_id, project_id, at, name, act) values (k, pid, now() - interval '18 days', em, 'close'); end if;
  end loop;
  -- Rev B: two experts are looking at it
  insert into ex_bd_reviewers (project_id, cycle_id, user_id, user_name, discipline, due_on, done_at, added_by, added_at) values
    (pid, b, gen_random_uuid(), pr, 'Process', t0 + 3, now() - interval '1 day', null, now() - interval '6 days'), (pid, b, gen_random_uuid(), ins, 'Instrument', t0 + 3, null, null, now() - interval '6 days');
  for r in select * from (values
    ('[[0.42,0.085],[0.6,0.175]]', 'cloud', 'بین PSV-101A و PSV-101B شیر قطع قفل‌دار (LO/LC) و خط تعادل نشان داده نشده است.', 'Process', 'error', true, pr, 'mixed'),
    ('[[0.44,0.1],[0.57,0.17]]', 'box', 'Interlocked isolation valves are missing between PSV-101A and PSV-101B.', 'Instrument', 'error', true, ins, 'en'),
    ('[[0.855,0.505]]', 'point', 'برای BDV-1005 زمان تخلیه و سطح صدا در محاسبات ذکر شود.', 'Process', 'calc', false, pr, 'mixed')
  ) v(geom, shape, body, disc, kind, mand, who, lang) loop
    insert into ex_bd_comments (project_id, cycle_id, doc_id, side, body, author, author_name, created_at, status, page, shape, geom, discipline, kind, mandatory, lang)
      values (pid, b, d, 'employer', r.body, null, r.who, clock_timestamp() - interval '2 days', 'draft', 2, r.shape, r.geom::jsonb, r.disc, r.kind, r.mand, r.lang) returning id into k;
    insert into ex_bd_comment_log (comment_id, project_id, at, name, act, internal) values (k, pid, now() - interval '2 days', r.who, 'create', true);
  end loop;
end $$;
