import assert from 'node:assert/strict'
import { DR_OPS, drSheet, offSheet, opOf } from './drSheet.ts'
import { buildReport, drRows, tableGrid, typeOf } from './reportBuilder.ts'

const R = (id, formKey, reportDate, status = 'approved', extra = {}) => ({ id, projectId: 'p', formKey, reportNo: id.toUpperCase(), reportDate, status, front: 'F', data: {}, completionOf: null, ...extra })
const L = (id, reportId, detail, status = 'approved', extra = {}) => ({ id, reportId, lineNo: 0, activityId: null, qty: 0, kmFrom: null, kmTo: null, location: '', note: '', detail, status, approvedQty: null, reviewNote: '', sourceReportId: null, ...extra })
const A = (id, title, sort, extra = {}) => ({ id, title, unit: 'متر', itemNo: String(sort), sort, station: '', chapter: '', active: true, weight: 0, unitPrice: 1, parentActivityId: null, ...extra })
const day = '2026-11-30'
const reports = [
  R('e1', 'pipe_entry', '2026-11-20'), R('e2', 'pipe_entry', day),
  R('s1', 'string', '2026-11-28'), R('s2', 'string', day, 'draft'),
  R('b1', 'backfill', day), R('q1', 'rt_request', day),
  R('w1', 'work', '2026-11-25'), R('w2', 'work', day),
]
const lines = [
  L('1', 'e1', { lengthM: 12, thkIn: '0.406' }), L('2', 'e1', { lengthM: 11.8, thkIn: 0.406 }), L('3', 'e1', { lengthM: 12.1, thkIn: '0.750' }),
  L('4', 'e2', { lengthM: 12, thkIn: 0.75, km: 40.1 }), L('5', 'e2', { lengthM: 12, thkIn: 0.75 }, 'rejected'),
  L('6', 's1', { lengthM: 12, thkIn: 0.406 }), L('7', 's2', { lengthM: 12, thkIn: 0.406 }),
  L('8', 'b1', { kind: 'bund', kmFrom: 40, kmTo: 40.5, lengthM: 500 }), L('9', 'q1', { weldNo: 'W1' }),
  L('10', 'w1', {}, 'approved', { activityId: 'tr1', qty: 1000 }), L('11', 'w2', {}, 'submitted', { activityId: 'tr2', qty: 200, kmFrom: 3, kmTo: 3.2 }),
  L('12', 'w1', {}, 'approved', { activityId: 'cs1', qty: 50 }), L('13', 'w1', {}, 'approved', { activityId: 'cs2', qty: 100 }),
  L('14', 'w1', {}, 'approved', { activityId: 'str', qty: 900 }), L('15', 'w1', {}, 'approved', { activityId: 'slab', qty: 5 }),
  L('16', 'w2', {}, 'approved', { activityId: 'rv', qty: 1 }),
]
const ch = 'فصل ششم - عبور از موانع'
const activities = [
  A('tr1', 'حفاری کانال در زمین غیر سنگی', 1, { unit: 'متر مکعب' }), A('tr2', 'حفاری کانال در زمین سنگی', 2, { unit: 'مترمکعب' }), A('sur', 'اضافه بها به ردیف های کانال کنی', 3, { unit: 'مترمکعب' }),
  A('str', 'ریسه لوله 56 اینچ در کنار کانال', 4, { chapter: 'فصل اول - عملیات ریسه' }), A('slab', 'تهیه و نصب دال بتنی پیش ساخته', 5, { unit: 'مترمکعب' }),
  A('cs1', 'بتن فونداسیون', 50, { station: 'ایستگاه لانچر', chapter: 'سیویل', unit: 'مترمکعب' }), A('cs2', 'نصب شیر', 51, { station: 'ایستگاه لانچر', chapter: 'مکانیکال', unit: 'عدد' }),
  A('rv', 'عبور خط لوله از رودخانه', 60, { chapter: ch, unit: 'یک قلم' }), A('rd', 'اجرای خط لوله در زیر جاده', 61, { chapter: ch, unit: 'یک قلم' }),
]
const g = drSheet({ activities, reports, lines, day, baseOf: (a) => ({ tr1: 5000, tr2: 1000, str: 50000, cs1: 100, cs2: 100, rv: 2, rd: 7 })[a.id] ?? 10, totals: { 'pipe_entry|joints|0.406': 3267, 'pipe_entry|length|0.406': 39192, 'pipe_entry|joints|0.75': 546, 'pipe_entry|length|0.75': 6559 } })

// the sheet's rows, row for row as the site prints them — every row each day, then the stations and the crossings
assert.deepEqual(g.map((x) => x.title), [...DR_OPS.filter((o) => !o.optional).map((o) => o.title), 'ایستگاه لانچر', 'عبور از موانع'])
assert.deepEqual(g.slice(0, 4).map((x) => x.title), ['برداشت اولیه مسیر', 'نقشه برداری و پیاده سازی مسیر', 'مسیرسازی (تسطیح و رگلاژ مسیر)', 'حفاری کانال'])
// trenching: the two price-list rows of it added up as one line (the same unit written two ways); the surcharge left out
const tr = g.find((x) => x.key === 'trench')
assert.deepEqual(tr.subs[0].lines.map((x) => [x.prev, x.today, x.cum, x.total]), [[1000, 200, 1200, 6000]])
assert.deepEqual([tr.subs[0].lines[0].kmFrom, tr.subs[0].lines[0].kmTo], [3, 3.2])
// a row with no work: the row is there with its unit
assert.deepEqual(g[0].subs[0].lines.map((x) => [x.unit, x.cum, x.total]), [['متر', 0, null]])
// pipe delivery by thickness (0.75 and 0.750 are one), joints / metres, the total of the thicknesses
const pe = g.find((x) => x.key === 'pipe_entry')
assert.deepEqual(pe.subs.map((s) => s.label), ['0.406', '0.75', 'مجموع'])
assert.deepEqual(pe.subs[1].lines.map((x) => [x.unit, x.prev, x.today, x.cum, x.total]), [['شاخه', 1, 1, 2, 546], ['متر', 12.1, 12, 24.1, 6559]])
assert.deepEqual(pe.subs[2].lines.map((x) => [x.cum, x.total, x.from]), [[4, 3813, 'sum'], [47.9, 45751, 'sum']])
// stringing from the minutes (a draft counts for nothing); the price-list stringing row is not listed again
const st = g.find((x) => x.key === 'string')
assert.deepEqual(st.subs.map((s) => [s.label, s.lines[0].today, s.lines[0].cum]), [['0.406', 0, 1]])
assert.equal(opOf(activities[3]), 'string')
// the bund from the minutes
assert.deepEqual(g.find((x) => x.key === 'bund').subs[0].lines.map((x) => [x.unit, x.today]), [['متر', 500]])
// a station: its disciplines in percent
assert.deepEqual(g.find((x) => x.key === 'station:ایستگاه لانچر').subs.map((s) => [s.label, Math.round(s.lines[0].cum), s.lines[0].pct]), [['سیویل', 50, true], ['مکانیکال', 100, true]])
// the crossings: the fixed kinds always, each counted
const cr = g.at(-1)
assert.deepEqual(cr.subs.map((s) => s.label), ['مسیل و آبرو', 'رودخانه', 'کانال', 'کابل', 'جاده', 'خط لوله'])
assert.deepEqual(cr.subs.map((s) => [s.lines[0].today, s.lines[0].total]), [[0, null], [1, 2], [0, null], [0, null], [0, 7], [0, null]])
// a price-list row of no DR row (a concrete slab) is not on the sheet
assert.deepEqual(offSheet(activities).map((a) => a.id), ['slab'])
assert.ok(!g.some((x) => x.title.includes('دال')))

// the printed rows: number and name down the row's lines, the thickness down its units; percents with ٪
const rows = drRows(g)
const peAt = rows.findIndex((r) => r[1]?.v === 'ورود لوله')
assert.deepEqual([rows[peAt][1].rs, rows[peAt][2].rs, rows[peAt][2].v], [6, 2, '۰.۴۰۶'])
assert.equal(rows[0][1].cs, 2)
assert.deepEqual([rows[peAt][3].v, rows[peAt][4].v, rows[peAt][10].v, rows[peAt][11].v], ['شاخه', 3267, 3265, '۰.۰۶٪'])
const stRow = rows.find((r) => r[1]?.v === 'ایستگاه لانچر')
assert.deepEqual([stRow[2].v, stRow[4].v, stRow[9].v], ['سیویل', '۱۰۰٪', '۵۰٪'])
// the report: one table, a two-row header; for Excel the merges are spread out
const rep = buildReport({ activities, reports, lines, resources: [], stoppages: [], baselines: [], blines: [], baseOf: () => 100, employer: 'off' }, { from: day, to: day, label: '', key: 'd' }, typeOf('daily'), ['dr_progress'])
const t = rep.tables[0]
assert.equal(t.heads.length, 2)
assert.ok(t.note.includes('۱ ردیف دیگر فهرست‌بها'))
const grid = tableGrid(t)
assert.ok(grid.aoa.every((r) => r.length === 13))
assert.ok(grid.merges.some((m) => m.s.r === 0 && m.s.c === 1 && m.e.c === 2))
console.log('drSheet: ok')
// numbers as the site writes them: «,» between thousands and «.» before the decimals (not the look-alike ٬ and ٫)
{ const { fmtNum } = await import('./reportBuilder.ts'); assert.equal(fmtNum(54915.5), '۵۴,۹۱۵.۵'); assert.equal(fmtNum(1250), '۱,۲۵۰'); assert.equal(fmtNum(1.25), '۱.۲۵') }
