import assert from 'node:assert/strict'
import { decisionOptions, contractMove, decisionState, needsReason } from './decisions.ts'

const v = (d, x, can = true) => decisionOptions(d, x, can).map((o) => o.value)
// design needs less than the contract: deduct comes first; more: extra work
assert.deepEqual(v({ kind: 'qty_diff', diffQty: -20 }, { contractQty: 100, detailQty: 80 }), ['deduct', 'keep', 'fix_design', 'review'])
assert.equal(v({ kind: 'qty_diff', diffQty: 5 }, { contractQty: 100, detailQty: 105 })[0], 'extra')
assert.ok(!v({ kind: 'qty_diff', diffQty: 5 }, { contractQty: 100, detailQty: 105 }).includes('deduct'))
assert.deepEqual(v({ kind: 'not_in_contract', diffQty: 6 }, { contractQty: null, detailQty: 6 }), ['quote', 'employer_supply', 'reject', 'review'])
// the employer gives a part of goods outside the contract: a price can still be asked for the rest
assert.equal(v({ kind: 'qty_diff', diffQty: 2 }, { contractQty: null, detailQty: 6 })[0], 'quote')
assert.ok(!v({ kind: 'qty_diff', diffQty: 2 }, { contractQty: 4, detailQty: 6 }).includes('quote'))
assert.ok(v({ kind: 'not_in_contract', diffQty: 6 }, { contractQty: null, detailQty: 6, unitPrice: 5 }).includes('extra'), 'a known price can be bought at')
// no order: a deduction only helps when the design does not ask for the goods
assert.ok(v({ kind: 'no_order', diffQty: 18 }, { contractQty: 18, detailQty: null }).includes('deduct'))
const inDesign = v({ kind: 'no_order', diffQty: 18 }, { contractQty: 18, detailQty: 18 })
assert.ok(!inDesign.includes('deduct') && inDesign.includes('fix_design'))
assert.deepEqual(v({ kind: 'qty_diff', diffQty: -20 }, undefined, false), ['review'])
assert.deepEqual(v({ kind: 'no_order', diffQty: 1 }, undefined, false), ['order', 'review'])
assert.ok(needsReason('deduct') && !needsReason('review') && !needsReason('order'))

assert.ok(contractMove('deduct', 18, 0, 'EA').ok && !contractMove('deduct', 18, 18, 'EA').ok && !contractMove('deduct', 18, -1, 'EA').ok)
assert.ok(contractMove('extra', 0, 6, 'EA').ok && !contractMove('extra', 6, 6, 'EA').ok)

const s = (status, decision, change) => decisionState({ status, decision }, change && { status: change }, 'S')
assert.deepEqual(s('accepted', 'deduct', 'requested'), { label: 'کسر کار', tone: 'warn', note: 'منتظر تأیید تغییر پیمان' })
assert.deepEqual(s('accepted', 'deduct', 'approved'), { label: 'کسر کار', tone: 'good', note: 'تأیید شد؛ قابل ابلاغ' })
assert.equal(s('open', 'deduct', 'rejected').label, 'S')
assert.match(s('open', 'deduct', 'rejected').note, /رد شد/)
assert.deepEqual(s('accepted', null), { label: 'S', tone: 'good', note: '' })
