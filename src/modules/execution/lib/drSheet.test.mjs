import assert from 'node:assert/strict'
import { drSheet } from './drSheet.ts'
import { buildReport, drRows, tableGrid, typeOf } from './reportBuilder.ts'

const R = (id, formKey, reportDate, status = 'approved', extra = {}) => ({ id, projectId: 'p', formKey, reportNo: id.toUpperCase(), reportDate, status, front: 'F', data: {}, completionOf: null, ...extra })
const L = (id, reportId, detail, status = 'approved', extra = {}) => ({ id, reportId, lineNo: 0, activityId: null, qty: 0, kmFrom: null, kmTo: null, location: '', note: '', detail, status, approvedQty: null, reviewNote: '', sourceReportId: null, ...extra })
const A = (id, title, sort, extra = {}) => ({ id, title, unit: 'متر', itemNo: String(sort), sort, station: '', ...extra })
const day = '2026-11-30'
const reports = [
  R('e1', 'pipe_entry', '2026-11-20'), R('e2', 'pipe_entry', day),
  R('s1', 'string', '2026-11-28'), R('s2', 'string', day, 'draft'),
  R('b1', 'backfill', day), R('q1', 'rt_request', day),
  R('w1', 'work', '2026-11-25'), R('w2', 'work', day),
  R('form:x', 'work', day),
]
const lines = [
  L('1', 'e1', { lengthM: 12, thkIn: '0.406' }), L('2', 'e1', { lengthM: 11.8, thkIn: 0.406 }), L('3', 'e1', { lengthM: 12.1, thkIn: '0.750' }),
  L('4', 'e2', { lengthM: 12, thkIn: 0.75, km: 40.1 }), L('5', 'e2', { lengthM: 12, thkIn: 0.75 }, 'rejected'),
  L('6', 's1', { lengthM: 12, thkIn: 0.406 }), L('7', 's2', { lengthM: 12, thkIn: 0.406 }),
  L('8', 'b1', { kind: 'bund', kmFrom: 40, kmTo: 40.5, lengthM: 500 }), L('9', 'q1', { weldNo: 'W1' }),
  L('10', 'w1', {}, 'approved', { activityId: 'clear', qty: 1000 }), L('11', 'w2', {}, 'submitted', { activityId: 'clear', qty: 200, kmFrom: 3, kmTo: 3.2 }),
  L('12', 'w1', {}, 'approved', { activityId: 'cs1', qty: 10 }), L('13', 'w1', {}, 'approved', { activityId: 'cs2', qty: 5 }),
  L('14', 'form:x', {}, 'approved', { activityId: 'bundA', qty: 500 }),
]
const activities = [A('clear', 'برداشت اولیه مسیر', 1), A('bundA', 'گرده ماهی (فهرست‌بها)', 30), A('cs1', 'سیویل', 50, { station: 'ایستگاه لانچر', unit: 'درصد' }), A('cs2', 'مکانیکال', 51, { station: 'ایستگاه لانچر', unit: 'درصد' })]
const maps = [{ id: 'm', projectId: 'p', formKey: 'backfill', metricKey: 'bund', groupValue: '', activityId: 'bundA' }]
const g = drSheet({ activities, reports, lines, day, baseOf: (a) => (a.id === 'clear' ? 5000 : a.id === 'bundA' ? 2000 : 100), maps, totals: { 'pipe_entry|joints|0.406': 3267, 'pipe_entry|length|0.406': 39192, 'pipe_entry|joints|0.75': 546, 'pipe_entry|length|0.75': 6559 } })

// the order of the work: the price list's first rows, the operations of the line, the stations
assert.deepEqual(g.map((x) => x.title), ['برداشت اولیه مسیر', 'ورود لوله', 'ریسه لوله', 'گرده ماهی', 'ایستگاه لانچر'])
// pipe delivery by thickness (0.75 and 0.750 are one), units joints / metres, and the total of the thicknesses
const pe = g[1]
assert.deepEqual(pe.subs.map((s) => s.label), ['0.406', '0.75', 'مجموع'])
assert.deepEqual(pe.subs[1].lines.map((x) => [x.unit, x.prev, x.today, x.cum, x.total]), [['شاخه', 1, 1, 2, 546], ['متر', 12.1, 12, 24.1, 6559]])
assert.deepEqual(pe.subs[2].lines.map((x) => [x.cum, x.total, x.from]), [[4, 3813, 'sum'], [47.9, 45751, 'sum']])
assert.deepEqual([pe.subs[1].lines[0].kmFrom, pe.subs[1].lines[0].kmTo], [40.1, 40.1])
// a draft minute counts for nothing; a thickness with no total stays without one (no total for the sum either)
const st = g[2]
assert.deepEqual(st.subs.map((s) => [s.label, s.lines[0].today, s.lines[0].cum, s.lines[0].total]), [['0.406', 0, 1, null]])
// the bund linked to a price-list activity: in the operation's place, its total the activity's; the activity not again
assert.deepEqual(g[3].subs[0].lines.map((x) => [x.unit, x.today, x.total, x.from]), [['متر', 500, 2000, 'link']])
// the station's activities under its name
assert.deepEqual(g[4].subs.map((s) => [s.label, s.lines[0].cum]), [['سیویل', 10], ['مکانیکال', 5]])
// a radiography request is not work done
assert.ok(!g.some((x) => x.formKey === 'rt_request'))

// the printed rows: number and name down the operation's rows, the thickness down its units
const rows = drRows(g)
assert.equal(rows.length, 1 + 6 + 2 + 1 + 2)
assert.deepEqual([rows[1][0].rs, rows[1][1].rs, rows[1][2].rs, rows[1][2].v], [6, 6, 2, '۰٫۴۰۶'])
assert.equal(rows[0][1].cs, 2) // an operation without sub-rows spans both name columns
assert.equal(rows[2].length, 10) // the next unit of the same thickness: only its own cells
const p406 = rows[1]
assert.deepEqual([p406[3].v, p406[4].v, p406[10].v, p406[11].v], ['شاخه', 3267, 3265, '۰٫۰۶٪'])
// the report: the sheet as one table with its two-row header; for Excel the merges are spread out
const rep = buildReport({ activities, reports, lines, resources: [], stoppages: [], baselines: [], blines: [], baseOf: () => 100, employer: 'off', maps }, { from: day, to: day, label: '', key: 'd' }, typeOf('daily'), ['dr_progress'])
const t = rep.tables[0]
assert.equal(t.heads.length, 2)
const grid = tableGrid(t)
assert.ok(grid.aoa.every((r) => r.length === 13))
assert.ok(grid.merges.some((m) => m.s.r === 0 && m.s.c === 1 && m.e.c === 2))
console.log('drSheet: ok')

// the crossings: one operation «عبور از موانع», each crossing a row named by what it crosses
{
  const ch = 'فصل ششم - عبور از موانع'
  const acts = [A('c1', 'اجرای خط لوله در زیر جاده و تا محور 38 متر', 60, { chapter: ch, unit: 'یک قلم' }), A('c2', 'عبور خط لوله از رودخانه قابل انحراف', 61, { chapter: ch, unit: 'یک قلم' }),
    A('c3', 'اجرای خط لوله در زیر خطوط انتقال و کابلهای زیر زمینی و کانالهای موجود', 62, { chapter: ch, unit: 'یک قلم' }), A('c4', 'نصب لوله های فولادی جهت عبور آبهای سطحی', 63, { chapter: ch, unit: 'یک قلم' }),
    A('c5', 'عبور لوله از زیر موانع به روش پایپ جکینگ', 64, { chapter: ch, unit: 'یک قلم' }), A('x', 'حفاری کانال در زمین غیر سنگی', 5, { chapter: 'فصل سیزدهم - عملیات خاکی' })]
  const ls = ['c1', 'c2', 'c3', 'c4', 'c5', 'x'].map((id, i) => L(`k${i}`, 'w1', {}, 'approved', { activityId: id, qty: 1 }))
  const gg = drSheet({ activities: acts, reports, lines: ls, day, baseOf: () => 2 })
  assert.deepEqual(gg.map((x) => [x.title, x.kind]), [['حفاری کانال در زمین غیر سنگی', 'activity'], ['عبور از موانع', 'crossing']])
  assert.deepEqual(gg[1].subs.map((x) => x.label), ['جاده', 'رودخانه', 'کابل و خطوط زیرزمینی', 'مسیل و آبرو', 'پایپ جکینگ'])
  const rr = drRows(gg)
  assert.deepEqual([rr[1][1].v, rr[1][1].rs, rr[1][2].v], ['عبور از موانع', 5, 'جاده'])
}
console.log('drSheet crossings: ok')
