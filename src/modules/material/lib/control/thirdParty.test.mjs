import assert from 'node:assert/strict'
import { inspectionCost, inspectionMoves, nextNo, payerTotals } from './thirdParty.ts'
const roles = { contractor: ['submit_stage', 'edit_packages'], consultant: ['decide_discrepancy', 'review_stage'], inspector: ['inspect'], employer: ['decide_discrepancy', 'approve_stage'] }
const moves = (status, role, o = {}) => inspectionMoves({ status, requestedBy: 'c', analysedBy: 'a', ...o }, (a) => roles[role].includes(a), role[0] === 'c' && role === 'contractor' ? 'c' : role)
assert.deepEqual(moves('requested', 'contractor'), ['edit', 'cancel'])
assert.deepEqual(moves('requested', 'consultant'), ['assign', 'return', 'cancel'])
assert.deepEqual(moves('assigned', 'inspector'), ['report'])
assert.equal(moves('reported', 'consultant')[0], 'analyse')
assert.equal(moves('analysed', 'employer')[0], 'decide')
assert.ok(!moves('analysed', 'employer', { analysedBy: 'employer' }).includes('decide'), 'nobody decides on their own analysis')
assert.deepEqual(moves('closed', 'contractor'), [])
// the contractor calls: no decision of the consultant before the visit, only an answer to the copy
const own = { arranger: 'contractor' }
assert.deepEqual(moves('requested', 'contractor', own), ['assign', 'edit', 'cancel'])
assert.deepEqual(moves('requested', 'consultant', own), ['cancel'])
assert.deepEqual(moves('assigned', 'consultant', own).slice(0, 2), ['attend', 'report'])
assert.deepEqual(moves('assigned', 'contractor', own), ['report', 'assign', 'cancel'])
assert.equal(moves('reported', 'consultant', own)[0], 'analyse')
const v = (o) => ({ status: 'closed', result: 'accepted', payer: 'employer', manDays: 2, dayRate: 100, expenses: 50, paidOn: null, ...o })
assert.equal(inspectionCost(v()), 250); assert.equal(inspectionCost(v({ payer: 'contractor' })), null); assert.equal(inspectionCost(v({ dayRate: null, expenses: null })), null)
assert.deepEqual(payerTotals([v(), v({ paidOn: '2026-01-01' }), v({ dayRate: null, expenses: null }), v({ result: 'not_done' }), v({ status: 'assigned' }), v({ payer: 'contractor', manDays: null })]), [
  { payer: 'employer', visits: 3, manDays: 6, cost: 500, unpaid: 250, unpriced: 1 }, { payer: 'contractor', visits: 1, manDays: 0, cost: 0, unpaid: 0, unpriced: 0 }])
assert.equal(nextNo('TPI', ['TPI-001', 'TPI-009', 'X-20']), 'TPI-010')
console.log('third-party inspection ok')
