-- 029 — the two sample pipeline projects carried the same 21 issues (and the same lessons) twice: once in
-- «پروژهٔ فرضی: خط ۴۸ اینچ کوهدشت–سرخس» (codes ISS-00144…) and again, copied, in «پروژهٔ فرضی: خط ۴۲ اینچ سرخس–مشهد»
-- (ISS-00185…). Every report counted each of them twice. The copies in the 42-inch sample project are removed; the
-- 48-inch sample project keeps the originals. Only these two sample projects are touched, only rows whose title exists in
-- the other one. Idempotent (a second run finds nothing). No rollback: the rows were copies of rows that stay.

delete from im_issues d
where d.project_id = 'a1554466-b878-4196-85ed-5eead7cb211f'
  and exists (select 1 from im_issues o where o.project_id = '7fc531f0-dae9-4166-b6cb-85f3200078a8' and o.title = d.title);

delete from im_lessons d
where d.project_id = 'a1554466-b878-4196-85ed-5eead7cb211f'
  and exists (select 1 from im_lessons o where o.project_id = '7fc531f0-dae9-4166-b6cb-85f3200078a8' and o.title = d.title);
