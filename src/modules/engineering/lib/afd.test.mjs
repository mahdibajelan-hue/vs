import assert from 'node:assert/strict'
import { creditAt, DEFAULT_ENG_CREDITS as C } from '../../execution/lib/engine/engineering.ts'
import { needsAfd, currentAfd } from '../../execution/epcTypes.ts'
import { buildEngTasks } from './roles.ts'

// an Approved basic-design document earns full credit only from the day its AFD copy is uploaded
const cyc = [{ seq: 1, rev: 'A', purpose: 'IFA', submittedOn: '2026-01-01', result: 'approved', resultOn: '2026-02-01' }]
const base = { id: 'd', code: 'B-1', title: 't', discipline: 'Process', contract: '', weight: 1, critical: false, plannedPrepared: null, plannedApproved: null, actualPrepared: '2026-01-01', actualApproved: '2026-02-01', status: 'approved', cycles: cyc }
assert.equal(creditAt(base, '2026-03-01', C), 1) // detailed engineering: unchanged
assert.equal(creditAt({ ...base, afdRequired: true, afdOn: null }, '2026-03-01', C), C.noted)
assert.equal(creditAt({ ...base, afdRequired: true, afdOn: '2026-02-20' }, '2026-02-10', C), C.noted)
assert.equal(creditAt({ ...base, afdRequired: true, afdOn: '2026-02-20' }, '2026-03-01', C), 1)
// a lower step is never lifted by the rule
assert.equal(creditAt({ ...base, afdRequired: true, afdOn: null, status: 'issued', cycles: [{ ...cyc[0], result: 'pending', resultOn: null }] }, '2026-03-01', C), C.first)

// the copy in force skips voided ones; the AFD task shows for the contractor and the manager
const a = (id, voidedAt = null) => ({ id, docId: 'd', projectId: 'p', rev: 'A', filePath: id, fileName: id, sizeBytes: 1, sha256: '', stampedOn: null, note: '', uploadedBy: null, uploadedAt: '2026-02-20T10:00:00Z', voidedAt, voidReason: voidedAt ? 'x' : null })
const row = { id: 'd', projectId: 'p', docNo: 'B-1', title: 't', discipline: 'Process', rev: 'A', contract: '', preparer: '', approver: '', weight: 1, critical: false, status: 'approved', restrictionNote: '', dueDate: null, issuedDate: null, plannedPrepared: null, plannedApproved: null, actualPrepared: '2026-01-01', actualApproved: '2026-02-01', note: '', category: '', phase: '', targetIssue: 'IFA', price: 0, cycles: [], stream: 'basic', afd: [] }
assert.equal(needsAfd(row), true)
assert.equal(currentAfd({ afd: [a('1'), a('2', '2026-03-01')] }).id, '1')
assert.equal(needsAfd({ ...row, afd: [a('1', '2026-03-01')] }), true)
assert.equal(needsAfd({ ...row, afd: [a('1')] }), false)
assert.equal(needsAfd({ ...row, stream: 'detail', cycles: [{ result: 'approved', transmittalId: null }] }), false) // approved before the transmittals
assert.equal(needsAfd({ ...row, stream: 'detail', cycles: [{ result: 'approved', transmittalId: 't' }] }), true)
assert.equal(buildEngTasks([row], 'contractor', '2026-03-01')[0].kind, 'afd')
assert.equal(buildEngTasks([row], 'consultant', '2026-03-01').length, 0)
// detailed design: the settings say what a final approval is worth before its AFC copy; `noted` until they do
{
  const { creditAt, engRulesOf } = await import('../../execution/lib/engine/engineering.ts'), { engDocsOf } = await import('../../execution/lib/engCore.ts')
  const cyc = (transmittalId) => [{ id: 'c', seq: 1, rev: 'A', purpose: 'IFA', submittedOn: '2026-01-01', result: 'approved', resultOn: '2026-01-10', transmittalId, receivedOn: '2026-01-01' }]
  const at = (o, engCredits) => creditAt(engDocsOf([{ ...row, stream: 'detail', cycles: cyc('t'), afd: [], ...o }], 'p')[0], '2026-12-01', engRulesOf({ engCredits }).credits)
  assert.equal(at({}, { noAfd: 90 }), 0.9); assert.equal(at({}, {}), 0.8); assert.equal(at({ afd: [a('1')] }, { noAfd: 90 }), 1); assert.equal(at({ cycles: cyc(null) }, { noAfd: 90 }), 1)
}
console.log('basic design AFD: ok')
