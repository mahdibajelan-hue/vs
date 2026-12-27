import assert from 'node:assert/strict'
import { docDue, docOverdue } from './docDue.ts'
import { nonconformities } from './nonconformity.ts'
import { firstRtOf } from '../../weldqc/lib/analytics.ts'
const d = (status, x = {}) => ({ status, plannedPrepared: '2026-10-01', plannedApproved: '2026-10-20', actualPrepared: null, actualApproved: null, ...x })
// whoever holds the document answers for its own date
assert.equal(docOverdue(d('in_preparation'), '2026-10-11'), 10)
assert.equal(docOverdue(d('pending_approval', { actualPrepared: '2026-10-02' }), '2026-10-11'), 0)
assert.equal(docOverdue(d('pending_approval', { actualPrepared: '2026-10-02' }), '2026-10-25'), 5)
assert.equal(docOverdue(d('approved', { actualApproved: '2026-10-30' }), '2026-11-25'), 0)
assert.equal(docOverdue(d('in_preparation'), '2026-10-01'), 0) // the day itself is not late
assert.equal(docDue(d('superseded')), null)
// a past day is judged by the recorded dates, not by today's status
assert.equal(docOverdue(d('approved', { actualPrepared: '2026-10-05', actualApproved: '2026-10-30' }), '2026-10-25', '2026-12-01'), 5)
assert.equal(docOverdue(d('approved', { actualPrepared: '2026-10-05', actualApproved: '2026-10-30' }), '2026-10-03', '2026-12-01'), 2)
// a finding with an NCR is one matter; a void NCR leaves the finding on its own
const ncr = (code, findingId, status) => ({ code, findingId, kind: 'defect', severity: 'high', status, description: '', createdAt: '2026-10-01', closedAt: null })
const f = (id, status = 'open') => ({ id, kind: 'defect', severity: 'low', status, note: '', createdAt: '2026-10-01', closedAt: null })
const list = nonconformities([ncr('N1', 'a', 'open'), ncr('N2', 'b', 'void'), ncr('N3', null, 'closed')], [f('a', 'closed'), f('b'), f('c', 'closed')])
assert.equal(list.length, 4)
assert.deepEqual(list.filter((x) => !x.closedAt).map((x) => x.source), ['ncr', 'finding'])
// first radiography: a weld repaired and then accepted still failed the first time; films and minutes count alike
const row = (weldId, date, result, reportId) => ({ weldId, formKey: 'rt_report', row: { date, reportId, reportNo: '', approved: true, detail: { result } } })
const r = firstRtOf([row('w1', '2026-10-01', 'acc', 'r1'), row('w2', '2026-10-01', 'rep', 'r1'), row('w2', '2026-10-05', 'acc', 'r2')], [{ weldId: 'w3', round: 0, overall: 'repair', at: '2026-10-02', signed: true }, { weldId: 'w3', round: 1, overall: 'accept', at: '2026-10-09', signed: true }, { weldId: 'w4', round: 0, overall: 'accept', at: '2026-10-02', signed: true }])
assert.deepEqual(r, { tested: 4, failed: 2, pct: 50 })
assert.equal(firstRtOf([], []).pct, null)
console.log('docDue, nonconformity, firstRt ok')
