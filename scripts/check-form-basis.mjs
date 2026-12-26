// Compares the statement basis the DATABASE computes from the site minutes (supabase/execution/095) with what the app counts
// in the progress (formWorkRows + cumulative), on random projects. Print the SQL with: node --import <scripts/ts-resolve-hook> scripts/check-form-basis.mjs, run it on a scratch database holding the tables and 095,
// then the printed select lists every difference (none expected).
import { FORMS } from '../src/modules/execution/lib/formCatalog.ts'
import { formWorkRows } from '../src/modules/execution/lib/formProgress.ts'
import { countedReports } from '../src/modules/execution/lib/formLinks.ts'
import { cumulative } from '../src/modules/execution/lib/progress.ts'
let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = (a) => a[Math.floor(R() * a.length)], N = (n) => Math.floor(R() * n)
let c = 0; const uid = () => `00000000-0000-4000-8000-${(++c).toString(16).padStart(12, '0')}`, q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`)
const forms = FORMS.filter((f) => f.metrics.length), out = ['begin;', 'create temp table want(project uuid, until date, activity uuid, qty numeric);']
for (let p = 0; p < 60; p++) {
  const pid = uid(), binding = p % 3 === 0, acts = Array.from({ length: 6 }, uid), maps = [], reports = [], lines = []
  out.push(`insert into ex_settings values(${q(pid)}, '${JSON.stringify({ employerStep: binding ? 'binding' : 'off' })}');`)
  for (const a of acts) out.push(`insert into ex_activities(id,project_id,unit_price,base_qty) values(${q(a)},${q(pid)},1,100);`)
  for (let i = 0; i < 14; i++) { const f = pick(forms), m = pick(f.metrics), g = m.groupBy ? pick(['', '', '0.75', '0.750', '0.562', '—']) : '', a = pick(acts); if (maps.some((x) => x.formKey === f.key && x.metricKey === m.key && x.groupValue === g && x.activityId === a)) continue; maps.push({ id: uid(), projectId: pid, formKey: f.key, metricKey: m.key, groupValue: g, activityId: a, factor: pick([1, 1, 0.5, 2.4]) }) }
  for (const m of maps) out.push(`insert into ex_form_activity_map(id,project_id,form_key,metric_key,group_value,activity_id,factor) values(${q(m.id)},${q(pid)},${q(m.formKey)},${q(m.metricKey)},${q(m.groupValue)},${q(m.activityId)},${m.factor});`)
  for (let i = 0; i < 40; i++) {
    const work = R() < .25, src = R() < .12 ? pick(reports) : null, f = pick(maps)?.formKey ?? 'string'
    const r = { id: uid(), projectId: pid, formKey: src ? src.formKey : work ? 'work' : f, reportNo: String(i), reportDate: `2026-05-0${1 + N(6)}`, front: pick(['A', 'B', '']), status: pick(['approved', 'approved', 'approved', 'submitted', 'partially_approved', 'draft', 'returned', 'rejected', 'incomplete']), completionOf: src && src.formKey ? src.id : null }
    reports.push(r); out.push(`insert into ex_reports values(${q(r.id)},${q(pid)},${q(r.formKey)},'n',${q(r.reportDate)},${q(r.front)},${q(r.status)},${q(r.completionOf)});`)
    const def = FORMS.find((x) => x.key === r.formKey)
    for (let k = N(6); k >= 0; k--) {
      const d = {}; if (def) for (const m of def.metrics) { for (const x of m.fields ?? []) d[x] = pick([12, 11.5, '3.25', '4٫5', '', 'abc', ' 7 ']); if (m.groupBy) d[m.groupBy] = pick([0.75, '0.750', 0.562, '', '0.688']); if (m.where) d[m.where.field] = pick([m.where.eq, 'x', '']) }
      const st = pick(['approved', 'approved', 'approved', 'pending', 'rejected', 'returned']), w = r.formKey === 'work', qty = w ? 1 + N(9) : 0, minute = w && R() < .3 ? pick(reports.filter((x) => x.formKey !== 'work')) : null, es = pick([null, 'approved', 'rejected'])
      const l = { id: uid(), reportId: r.id, lineNo: k, activityId: w ? pick(acts) : null, qty, detail: d, status: st, approvedQty: w && st === 'approved' ? qty : null, sourceReportId: minute?.id ?? null, employerStatus: es, employerQty: es === 'approved' ? qty : es ? 0 : null }
      lines.push(l); out.push(`insert into ex_report_lines(id,report_id,line_no,activity_id,qty,detail,status,approved_qty,source_report_id,employer_status,employer_qty) values(${q(l.id)},${q(r.id)},${k},${q(l.activityId)},${qty},${q(JSON.stringify(d))},${q(st)},${l.approvedQty ?? 'null'},${q(l.sourceReportId)},${q(es)},${l.employerQty ?? 'null'});`)
    }
  }
  const cr = countedReports(reports), fw = formWorkRows(cr, lines, maps)
  for (const until of ['2026-05-03', '2026-05-09']) { const cum = cumulative([...cr, ...fw.reports], [...lines, ...fw.lines], { until, mode: 'approved', employer: binding ? 'binding' : 'off' }); for (const a of acts) out.push(`insert into want values(${q(pid)},${q(until)},${q(a)},${cum.get(a) ?? 0});`) }
}
out.push(`select count(*) compared, count(*) filter (where qty > 0) not_zero from want;`, `select w.*, b.sys_qty from (select distinct project, until from want) k cross join lateral ex_payable_basis_core(k.project, k.until) b join want w on w.project = k.project and w.until = k.until and w.activity = b.activity_id where abs(w.qty - b.sys_qty) > 1e-6 limit 20;`,
  `select count(*) filter (where abs(w.qty - b.sys_qty) > 1e-6) one_row_differs from want w cross join lateral ex_payable_basis_core(w.project, w.until, w.activity) b;`, 'rollback;')
console.log(out.join('\n'))
