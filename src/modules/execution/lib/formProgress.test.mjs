import assert from 'node:assert/strict'
import { formWorkRows } from './formProgress.ts'

const R = (id, formKey, status) => ({ id, formKey, status, reportNo: id.toUpperCase(), reportDate: '2026-11-20', front: 'F', completionOf: null, data: {} })
const L = (id, reportId, status, detail) => ({ id, reportId, lineNo: 1, activityId: null, qty: 0, kmFrom: null, kmTo: null, location: '', note: '', detail, status, approvedQty: null, reviewNote: '', sourceReportId: null })
const maps = [{ id: 'm1', projectId: 'p', formKey: 'string', metricKey: 'length', groupValue: '', activityId: 'act-string' }]
const reports = [R('s1', 'string', 'partially_approved'), R('s2', 'string', 'approved'), R('b1', 'bend', 'approved'), { ...R('w1', 'work', 'approved'), reportDate: '2026-11-18' }]
const lines = [
  L('a', 's1', 'approved', { pipeNo: 'P1', lengthM: 12 }), L('b', 's1', 'pending', { pipeNo: 'P2', lengthM: 11.5 }), L('c', 's1', 'rejected', { pipeNo: 'P3', lengthM: 12 }),
  L('d', 's2', 'approved', { pipeNo: 'P4', lengthM: 12 }),
  L('e', 'b1', 'approved', { pipeNo: 'P1' }),
  // an older work report copied s2's figures in: s2 must not count twice
  { ...L('w', 'w1', 'approved', {}), activityId: 'act-string', qty: 12, approvedQty: 12, sourceReportId: 's2' },
]
const out = formWorkRows(reports, lines, maps)
assert.deepEqual(out.reports.map((r) => [r.id, r.formKey]), [['form:s1', 'work']])
const byStatus = Object.fromEntries(out.lines.map((l) => [l.status, l]))
assert.equal(byStatus.approved.qty, 12); assert.equal(byStatus.approved.approvedQty, 12); assert.equal(byStatus.approved.activityId, 'act-string')
assert.equal(byStatus.pending.qty, 11.5); assert.equal(byStatus.pending.approvedQty, null)
assert.equal(out.lines.length, 2) // the rejected row counts for nothing; bend has no map
// the same day/front/activity already typed into a work report: the minute is not counted again
const typedWork = [...reports, R('s3', 'string', 'approved'), { ...R('w2', 'work', 'approved'), reportDate: '2026-11-20', front: 'F' }]
const typedLines = [...lines, L('f', 's3', 'approved', { lengthM: 9 }), { ...L('g', 'w2', 'approved', {}), activityId: 'act-string', qty: 9 }]
assert.equal(formWorkRows(typedWork, typedLines, maps).lines.length, 0)
console.log('execution/lib/formProgress: all assertions passed')
// ── links by group and factor: a link made for one thickness beats the general one (whichever is first), one counter can feed two rows, and a factor turns metres into m³
{
  const mp = (id, metricKey, groupValue, activityId, factor) => ({ id, projectId: 'p', formKey: 'string', metricKey, groupValue, activityId, factor })
  const rs = [R('g1', 'string', 'approved')], ls = [L('1', 'g1', 'approved', { lengthM: 10, thkIn: 0.75 }), L('2', 'g1', 'approved', { lengthM: 5, thkIn: '0.562' })]
  const o = formWorkRows(rs, ls, [mp('a', 'length', '', 'all'), mp('b', 'length', '', 'surcharge', 2), mp('c', 'length', '0.750', 'thick', 0.5)])
  const q = {}; for (const l of o.lines) q[l.activityId] = (q[l.activityId] ?? 0) + l.qty
  assert.deepEqual(q, { thick: 5, all: 5, surcharge: 10 })
  // a DRAFT work report of the same day hides nothing; a sent one does
  const w = (st) => [{ ...R('w9', 'work', st) }], typed = { ...L('t', 'w9', 'pending', {}), activityId: 'all', qty: 1 }
  assert.ok(formWorkRows([...rs, ...w('draft')], [...ls, typed], [mp('a', 'length', '', 'all')]).lines.length)
  assert.equal(formWorkRows([...rs, ...w('submitted')], [...ls, typed], [mp('a', 'length', '', 'all')]).lines.length, 0)
  // the employer's decision goes with the row
  const e = formWorkRows(rs, [{ ...ls[0], employerStatus: 'approved', employerQty: 0 }, { ...ls[1], employerStatus: 'rejected', employerQty: 0 }], [mp('a', 'length', '', 'all')])
  const { cumulative } = await import('./progress.ts')
  assert.equal(cumulative(e.reports, e.lines, { mode: 'approved', employer: 'binding' }).get('all'), 10)
  assert.equal(cumulative(e.reports, e.lines, { mode: 'approved' }).get('all'), 15)
}
// ── a completion report never counts beside its source
{
  const { countedReports } = await import('./formLinks.ts')
  const src = R('s', 'string', 'approved'), c = (st) => ({ ...R('c', 'string', st), completionOf: 's' })
  assert.deepEqual(countedReports([src, c('submitted')]).map((r) => r.id), ['s'])
  assert.deepEqual(countedReports([src, c('approved')]).map((r) => [r.id, r.completionOf]), [['c', null]])
}
console.log('links, factor, employer, completion: ok')
