import assert from 'node:assert/strict'
import { contractTotals, earthTable, gsiOf, routeRow, routeSpans, trenchGround, trenchRow } from './earthworks.ts'
import { drSheet } from './drSheet.ts'
import { drRows } from './reportBuilder.ts'

// the trench: a trapezoid section ((bottom + top) ÷ 2 × depth) × length, split by the share of rock
const t = trenchRow({ sec: '3', kmFrom: 12.6, kmTo: 12.5, bottomM: 0.8, topM: 1.6, depthM: 2, rockPct: 25, remark: '' })
assert.deepEqual([t.kmFrom, t.kmTo, t.lengthM, t.areaM2, t.volM3, t.soilM3, t.rockM3, t.sec], [12.5, 12.6, 100, 2.4, 240, 180, 60, '3'])
// the route: a stretch with the volume worked out elsewhere (from its cross sections) and its ground type
const r = routeRow({ kmFrom: 1.05, kmTo: 1, volM3: 600, gsi: 3, remark: 'تپه' })
assert.deepEqual([r.kmFrom, r.kmTo, r.lengthM, r.volM3, r.gsi, r.remark], [1, 1.05, 50, 600, '3', 'تپه'])

// the contract quantities from the price list
const A = (id, title, base, extra = {}) => ({ id, title, unit: 'مترمکعب', baseQty: base, active: true, parentActivityId: null, itemNo: id, sort: 0, station: '', chapter: '', weight: 0, unitPrice: 1, ...extra })
const acts = [A('s1', 'حفاری کانال در زمین غیر سنگی تا عمق 2 متر', 1000), A('r1', 'حفاری کانال در زمین سنگی با عمق 2 متر', 400), A('r2', 'کانال کنی در زمین ھای سنگی تا عمق ٢ متر', 100),
  A('x', 'اضافه بها به ردیف های کانال کنی ... عمق بیش از 2 متر', 999), A('g1', 'خاکبرداری در زمین نوع I و حمل مواد', 5000), A('g3', 'خاکبرداری در زمین نوع III و حمل', 800), A('g7', 'خاکبرداری در زمین نوع VIIو حمل مواد', 70), A('g4', 'خاکبرداری در زمین نوع IV', 40)]
assert.deepEqual(acts.map(trenchGround), ['soil', 'rock', 'rock', null, null, null, null, null])
assert.deepEqual(acts.map(gsiOf), [null, null, null, null, 1, 3, 7, 4])
const tot = contractTotals(acts, (a) => a.baseQty)
assert.deepEqual([tot.trench.soil, tot.trench.rock, [...tot.gsi].sort()], [1000, 500, [[1, 5000], [3, 800], [4, 40], [7, 70]]])

// the step's table: before today / today (today's draft counts) / to date
const R = (id, formKey, reportDate, status = 'approved') => ({ id, projectId: 'p', formKey, reportNo: id, reportDate, status, completionOf: null, front: '' })
const L = (id, reportId, detail) => ({ id, reportId, detail, status: 'pending', qty: 0, activityId: null, kmFrom: null, kmTo: null })
const reports = [R('t1', 'trench', '2026-12-01'), R('t2', 'trench', '2026-12-02', 'draft'), R('t0', 'trench', '2026-11-30', 'draft'), R('q1', 'route', '2026-12-01')]
const lines = [L('1', 't1', t), L('2', 't2', trenchRow({ sec: '', kmFrom: 12.6, kmTo: 12.65, bottomM: 1, topM: 1, depthM: 2, rockPct: 0, remark: '' })), L('3', 't0', t), L('4', 'q1', r)]
const tt = earthTable('trench', lines, reports, '2026-12-02', tot)
assert.deepEqual(tt.map((x) => [x.key, x.total, x.prev, x.today, x.cum]), [['soil', 1000, 180, 100, 280], ['rock', 500, 60, 0, 60], ['vol', 1500, 240, 100, 340], ['length', null, 100, 50, 150]])
const rt = earthTable('route', lines, reports, '2026-12-02', tot)
assert.deepEqual(rt.map((x) => [x.key, x.total, x.cum]), [['g1', 5000, 0], ['g3', 800, 600], ['g4', 40, 0], ['g7', 70, 0], ['vol', 5910, 600], ['length', null, 50]])

// the daily sheet: the trench by soft ground / rock with their contract quantities; the route by ground type
const dr = drSheet({ activities: acts, reports, lines, day: '2026-12-02', baseOf: (a) => a.baseQty })
const tr = dr.find((g) => g.key === 'trench')
assert.deepEqual(tr.subs[0].lines.map((x) => [x.unit, x.total, x.cum]), [['مترمکعب خاک نرم', 1000, 180], ['مترمکعب سنگی', 500, 60], ['متر', null, 100]])
const gr = dr.find((g) => g.key === 'grade')
assert.deepEqual(gr.subs.map((s) => [s.label, s.lines.map((x) => [x.unit, x.total, x.cum])]), [
  ['نوع ۱ (I)', [['مترمکعب', 5000, 0]]], ['نوع ۳ (III)', [['مترمکعب', 800, 600]]], ['نوع ۴ (IV)', [['مترمکعب', 40, 0]]], ['نوع ۷ (VII)', [['مترمکعب', 70, 0]]],
  ['مجموع', [['مترمکعب', 5910, 600], ['متر', null, 50]]]])
assert.equal(gr.thick, false)
// the names are printed as they are (not as a wall thickness)
const rows = drRows(dr)
assert.ok(rows.some((row) => row.some((c) => c.v === 'نوع ۳ (III)')))
// the stretches on the chainage bar: today's marked, a rejected minute left out
const sp = routeSpans([...lines, L('9', 'q9', routeRow({ kmFrom: 2, kmTo: 2.1, volM3: 50, gsi: 7, remark: '' }))], [...reports, { ...R('q9', 'route', '2026-12-02', 'rejected') }], '2026-12-02')
assert.deepEqual(sp.map((x) => [x.from, x.to, x.gsi, x.volM3, x.today]), [[1, 1.05, 3, 600, false]])
console.log('earthworks: ok')
