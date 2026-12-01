import assert from 'node:assert/strict'
import { minuteRows, groupText } from './minuteWork.ts'
import { buildReport, typeOf } from './reportBuilder.ts'

const R = (id, formKey, reportDate, status = 'approved', extra = {}) => ({ id, projectId: 'p', formKey, reportNo: id.toUpperCase(), reportDate, status, front: 'F', data: {}, completionOf: null, ...extra })
const L = (id, reportId, detail, status = 'approved') => ({ id, reportId, lineNo: 0, activityId: null, qty: 0, kmFrom: null, kmTo: null, location: '', note: '', detail, status, approvedQty: null, reviewNote: '', sourceReportId: null })
const reports = [R('s1', 'string', '2026-11-28'), R('s2', 'string', '2026-11-30', 'submitted'), R('s3', 'string', '2026-11-30', 'draft'), R('b1', 'backfill', '2026-11-30'), R('w1', 'welding', '2026-12-01')]
const lines = [
  L('a', 's1', { pipeNo: 'P1', lengthM: 12, thkIn: 0.562, km: 40.0 }), L('b', 's1', { pipeNo: 'P2', lengthM: 11.5, thkIn: 0.688, km: 40.012 }),
  L('c', 's2', { pipeNo: 'P3', lengthM: 12.2, thkIn: 0.562, km: 40.024 }), L('d', 's2', { pipeNo: 'P4', lengthM: 12, thkIn: 0.562 }, 'rejected'),
  L('e', 's3', { pipeNo: 'P5', lengthM: 12, thkIn: 0.562 }),
  L('f', 'b1', { kind: 'bund', kmFrom: 40, kmTo: 40.5, lengthM: 500 }), L('g', 'b1', { kind: 'backfill', kmFrom: 40, kmTo: 40.3, lengthM: 300 }),
]
// a day: before it / on it / to date, by wall thickness; drafts and rejected rows left out; the day's chainage
const day = minuteRows(reports, lines, '2026-11-30', '2026-11-30')
const st = day.filter((x) => x.formKey === 'string' && x.metricKey === 'length')
assert.deepEqual(st.map((x) => [x.group, x.prev, x.period, x.cum]), [['0.562', 12, 12.2, 24.2], ['0.688', 11.5, 0, 11.5]])
assert.deepEqual([st[0].kmFrom, st[0].kmTo], [40.024, 40.024])
const bf = day.filter((x) => x.formKey === 'backfill')
assert.deepEqual(bf.map((x) => [x.metricKey, x.period]), [['backfill', 300], ['bund', 500]])
assert.equal(day.some((x) => x.formKey === 'welding'), false) // after the day
assert.equal(groupText('0.562'), 'ضخامت ۰٫۵۶۲″')
// a counter linked to a price-list activity says so
const linked = minuteRows(reports, lines, '2026-11-30', '2026-11-30', [{ id: 'm', projectId: 'p', formKey: 'backfill', metricKey: 'bund', groupValue: '', activityId: 'A1' }])
assert.equal(linked.find((x) => x.metricKey === 'bund').activityId, 'A1')

// the daily report: the site minutes' counters in the same progress table; a period's «minutes» section with the linked activity's total
const ctx = { activities: [{ id: 'A1', title: 'گرده‌ماهی', unit: 'm', itemNo: '1' }], reports, lines, resources: [], stoppages: [], baselines: [], blines: [], baseOf: () => 2000, employer: 'off', maps: [{ id: 'm', projectId: 'p', formKey: 'backfill', metricKey: 'bund', groupValue: '', activityId: 'A1' }] }
const dr = buildReport(ctx, { from: '2026-11-30', to: '2026-11-30', label: '', key: 'd' }, typeOf('daily'), ['dr_progress'])
const titles = dr.tables[0].rows.map((r) => String(r[1].v))
assert.ok(titles.some((t) => t.startsWith('گزارش روزانه عملیات ریسه') || t.includes('ریسه')))
assert.ok(!titles.some((t) => t.includes('گرده‌ماهی') && t.includes('—'))) // linked: shown in its activity's row, not again
const wk = buildReport(ctx, { from: '2026-11-29', to: '2026-12-01', label: '', key: 'w' }, typeOf('weekly'), ['minutes'])
const bund = wk.tables[0].rows.find((r) => String(r[2].v).includes('گرده'))
assert.deepEqual([bund[4].v, bund[6].v, bund[8].v], [2000, 500, '۲۵٪'])
// thicknesses in numeric order
const th = minuteRows([R('t', 'string', '2026-11-30')], [L('1', 't', { lengthM: 1, thkIn: 0.75 }), L('2', 't', { lengthM: 1, thkIn: 0.562 }), L('3', 't', { lengthM: 1, thkIn: 0.688 })], '2026-11-30', '2026-11-30').filter((x) => x.metricKey === 'length')
assert.deepEqual(th.map((x) => x.group), ['0.562', '0.688', '0.75'])
console.log('minuteWork: ok')
