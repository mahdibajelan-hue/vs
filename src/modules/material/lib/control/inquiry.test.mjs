import assert from 'node:assert/strict'
import { answerError, fillAnswer, inquiryRows, readReply, suggestInquiry } from './inquiry.ts'
import { packageOrderLines } from './orderLines.ts'

// ── the list: what the comparison of the three lists leaves to buy, and how far each has come
const mats = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }))
const need = (id, q, kind = 'qty_diff') => ({ kind, materialId: id, diffQty: q, fingerprint: `${kind}:${id}` })
const inq = (id, status, at) => ({ id, status, issuedAt: at })
const line = (inquiryId, materialId, qty, accepted = 0) => ({ id: inquiryId + materialId, inquiryId, materialId, qty, accepted, available: accepted, employerItemId: accepted ? 'x' : null })
const run = (x) => inquiryRows({ materials: mats, detected: [], discrepancies: [], inquiries: [], lines: [], register: [], ...x })
const at = (rows) => rows.map((r) => r.material.id + ':' + r.stage).join(' ')

assert.equal(at(run({ detected: [need('a', 5), need('b', -5), need('c', 3, 'not_in_contract'), need('d', 4, 'no_order')] })), 'a:ask c:ask', 'only goods beyond the contract')
const asked = { inquiries: [inq('q', 'answered', '2'), inq('old', 'cancelled', '1'), inq('new', 'draft', null)], lines: [line('q', 'a', 5, 5), line('q', 'b', 8, 5), line('q', 'c', 3), line('old', 'd', 4), line('new', 'd', 4)] }
let r = run({ ...asked, detected: [need('b', 3), need('c', 3, 'not_in_contract'), need('d', 4)] })
assert.equal(at(r), 'a:employer b:rest c:rest d:ask', 'a cancelled letter or a draft asks nothing')
assert.equal(r[1].byEmployer, 5); assert.equal(r[1].byContractor, 3)
r = run({ inquiries: [inq('q', 'sent', '2')], lines: [line('q', 'a', 5)], detected: [need('a', 5)] }); assert.equal(at(r), 'a:wait')
// the design grew after the answer: that part was never asked
assert.equal(at(run({ ...asked, detected: [need('b', 9)] })), 'a:employer b:ask c:other')
// handed to the contractor, bought already, settled some other way, and never asked but decided
r = run({ ...asked, detected: [need('b', 3), need('e', 2), need('f', 2)], discrepancies: [{ fingerprint: 'qty_diff:b', status: 'in_review', decision: 'quote' }, { fingerprint: 'qty_diff:e', status: 'accepted', decision: 'extra' }, { fingerprint: 'qty_diff:f', status: 'accepted', decision: 'keep' }], register: [{ type: 'new', byEmployer: false, qty: 3, material: { id: 'c' } }] })
assert.equal(at(r), 'a:employer b:contractor c:contractor e:contractor')
// a cleared or merely assigned discrepancy is not a decision
assert.equal(at(run({ detected: [need('a', 5)], discrepancies: [{ fingerprint: 'qty_diff:a', status: 'cleared', decision: 'extra' }] })), 'a:ask')
assert.equal(at(run({ detected: [need('a', 5)], discrepancies: [{ fingerprint: 'qty_diff:a', status: 'in_review', decision: null }] })), 'a:ask')

// ── the answer
const L = { id: '1', available: null, suitable: null, accepted: 0, place: '', testNeed: 'unknown', note: '' }
assert.ok(answerError(L, 5)); assert.equal(answerError({ ...L, available: 0 }, 5), '')
let x = fillAnswer(L, { available: 9 }, 5); assert.ok(answerError(x, 5)); x = fillAnswer(x, { suitable: true }, 5); assert.equal(x.accepted, 5); assert.equal(answerError(x, 5), '')
assert.ok(answerError(fillAnswer(x, { accepted: 6 }, 5), 5)); x = fillAnswer(x, { suitable: false }, 5); assert.equal(x.accepted, 0); assert.ok(answerError(x, 5)); assert.equal(answerError({ ...x, note: 'rust' }, 5), '')
assert.equal(fillAnswer(x, { available: 0 }, 5).suitable, null)
// the form the store filled in
const row = (uid, av, ok, more = {}) => ({ 'کد یکتا': uid, 'موجودی قابل واگذاری': av, 'مناسب است؟': ok, ...more })
const rr = readReply([row('MT-1', '۱۲', 'بله', { 'انبار': 'اهواز', 'تست، اورهال یا تعمیر': 'ندارد' }), row('MT-2', 3, 'خیر', { 'توضیح': 'زنگ‌زده' }), row('MT-3', '', ''), row('MT-9', 1, 'بله')], ['1', '2', '3'].map((id) => ({ ...L, id })), (id) => `MT-${id}`, () => 10)
assert.equal(rr.found, 2); assert.equal(rr.unknown, 1)
assert.deepEqual(rr.lines.map((l) => [l.available, l.suitable, l.accepted, l.place, l.testNeed]), [[12, true, 10, 'اهواز', 'none'], [3, false, 0, '', 'unknown'], [null, null, 0, '', 'unknown']])
assert.ok(suggestInquiry({ project: 'P', replyBy: '1405/10/20' }).body.includes('1405/10/20'))

// ── an order made from its package
const pos = (required, ordered) => ({ contractorRequired: required, ordered, packaged: 0, uncoveredGap: 0, employerWaiting: 0, unit: 'EA' })
const o = packageOrderLines({ packageId: 'p', needDate: () => '2027-01-01', purchaseOrders: [{ id: 'o1', packageId: 'p', status: 'issued' }, { id: 'o2', packageId: 'p', status: 'cancelled' }, { id: 'o3', packageId: 'z', status: 'issued' }],
  poLines: [{ poId: 'o1', materialId: 'a', quantityOrdered: 4 }, { poId: 'o2', materialId: 'a', quantityOrdered: 5 }, { poId: 'o3', materialId: 'b', quantityOrdered: 6 }],
  items: [{ packageId: 'p', materialId: 'a', qty: 10, unitPrice: 7, currency: 'IRR', plannedDelivery: null, exceptionReason: '' }, { packageId: 'p', materialId: 'b', qty: 8, unitPrice: 1, currency: 'IRR', plannedDelivery: null, exceptionReason: '' }, { packageId: 'p', materialId: 'c', qty: 2, unitPrice: 1, currency: 'IRR', plannedDelivery: null, exceptionReason: 'spare' }, { packageId: 'z', materialId: 'd', qty: 2, unitPrice: 1, currency: 'IRR', plannedDelivery: null, exceptionReason: '' }],
  positions: new Map([['a', pos(10, 4)], ['b', pos(8, 6)], ['c', pos(5, 5)]]) })
assert.deepEqual(o.map((l) => [l.materialId, l.ordered, l.qty, l.on]), [['a', 4, 6, true], ['b', 6, 2, true], ['c', 5, 2, true]], 'the rest of the package, never beyond the need unless a reason was written')
assert.equal(o[0].delivery, '2027-01-01')
