import assert from 'node:assert/strict'
import { buildRegister, registerTotals, waitsForLetter, fitsLetter, letterItem } from './register.ts'
import { suggestLetter } from './letterText.ts'
import { mtoSteps, undecided } from './mtoSteps.ts'
import { buildMyTasks } from './myTasks.ts'

const mat = (id, contractQty, detailQty, unitPrice, fxRate = 1) => ({ id, itemUid: `MT-${id}`, materialCode: id, description: id, size: '2"', rating: '', spec: '', unit: 'EA', contractQty, detailQty, unitPrice, fxRate })
const ch = (id, materialId, oldValue, newValue, status = 'approved', field = 'contract_qty') => ({ id, materialId, field, oldValue, newValue, status, reason: 'کسر کار — مازاد', docRef: '' })
const di = (id, materialId, decision, status) => ({ id, materialId, decision, status, resolution: '' })
const q = (id, discrepancyId, materialId, unitPrice, status = 'submitted') => ({ id, discrepancyId, materialId, unitPrice, status, letterNo: '', submittedBy: 'c' })
const le = (kind, status, refs) => ({ id: kind + status, kind, status, letterNo: '1', items: refs.map((ref) => ({ ref })) })
const base = { quotes: [], letters: [], discrepancies: [], changes: [] }
const mats = [mat('a', 80, 80, 10), mat('b', 12, 12, 5, 2), mat('n', 6, 6, 100), mat('o', null, 4, 0), mat('e', null, 3, 0), mat('w', 50, 40, 1)]
const input = { ...base, materials: mats,
  changes: [ch('1', 'a', '100', '80'), ch('2', 'b', '10', '12'), ch('3', 'n', '0', '6'), ch('4', 'w', '50', '40', 'requested'), ch('5', 'a', '80', '70', 'rejected'), ch('6', 'a', 'x', 'y', 'approved', 'spec')],
  discrepancies: [di('o1', 'o', 'quote', 'in_review'), di('e1', 'e', 'employer_supply', 'accepted'), di('x', 'o', 'quote', 'cleared')] }
let r = buildRegister(input)
assert.deepEqual(r.map((x) => [x.ref, x.type, x.stage, x.qty]), [['c:1', 'deduct', 'ready', 20], ['c:2', 'extra', 'ready', 2], ['c:3', 'new', 'ready', 6], ['c:4', 'deduct', 'change_wait', 10], ['d:o1', 'new', 'ask_price', 4], ['d:e1', 'new', 'ready', 3]])
assert.equal(r[0].reason, 'مازاد', 'the reason without the word already shown as type')
// only what is approved counts; foreign prices are turned into rial; original = before the changes
const t = registerTotals(r, mats)
assert.deepEqual([t.deduct, t.extra, t.new, t.net], [200, 20, 600, 420])
assert.equal(t.original, 800 + 120 + 600 + 50 - 420)
// letters move the rows on; a draft does not
r = buildRegister({ ...input, letters: [le('notice', 'draft', ['c:1']), le('notice', 'issued', ['c:2']), le('price_request', 'issued', ['d:o1'])] })
assert.deepEqual(r.map((x) => x.stage), ['ready', 'announced', 'ready', 'change_wait', 'price_wait', 'ready'])
assert.equal(r[0].letters.length, 1)
r = buildRegister({ ...input, quotes: [q('q0', 'o1', 'o', 9, 'rejected'), q('q1', 'o1', 'o', 7)] })
const w = r.find((x) => x.ref === 'd:o1'); assert.equal(w.stage, 'quote_wait'); assert.equal(w.price, 7); assert.ok(!waitsForLetter(w, 'price_request') && fitsLetter(w, 'price_request') && !fitsLetter(w, 'notice'))
assert.ok(!waitsForLetter(r[0], 'record') && waitsForLetter(r[0], 'notice'))

// the letter speaks only of what is in it
const items = buildRegister(input).map(letterItem)
let l = suggestLetter('notice', items.slice(0, 1), { project: 'P', replyBy: '' })
assert.ok(l.subject.includes('کسر کار') && !l.subject.includes('خرید جدید') && !l.terms.includes('MRS') && l.terms.includes('سفارش قطعی'))
l = suggestLetter('notice', items.slice(0, 3), { project: 'P', replyBy: '' })
assert.ok(l.subject.includes('کسر کار، اضافه کار و خرید جدید') && l.terms.includes('MRS') && l.terms.includes('تعدیل'))
l = suggestLetter('price_request', items.slice(4, 5), { project: '', replyBy: '۱۴۰۵/۱۰/۲۰' })
assert.ok(l.body.includes('۱۴۰۵/۱۰/۲۰') && l.terms.includes('مجوز خرید نیست'))

// the steps: one next step at a time, and nothing after it counts as done
const st = (a) => mtoSteps({ contractItems: 0, revisions: [], undecided: 0, pendingChanges: 0, register: [], ...a }).map((x) => x.state).join(' ')
assert.equal(st({}), 'current todo todo todo todo todo todo todo')
assert.equal(st({ contractItems: 5 }), 'done done current todo todo todo todo todo')
assert.equal(st({ contractItems: 5, revisions: [{ status: 'draft' }] }), 'done done done current todo todo todo todo')
assert.equal(st({ contractItems: 5, revisions: [{ status: 'current' }], undecided: 2 }), 'done done done done done current todo todo')
assert.equal(st({ contractItems: 5, revisions: [{ status: 'current' }], undecided: 2, toAsk: 1 }), 'done done done done current todo todo todo')
assert.equal(st({ contractItems: 5, revisions: [{ status: 'current' }], asked: 1 }), 'done done done done current todo todo todo')
assert.equal(st({ contractItems: 5, revisions: [{ status: 'current' }], register: [{ stage: 'ready' }] }), 'done done done done done done done current')
assert.equal(st({ contractItems: 5, revisions: [{ status: 'current' }], register: [{ stage: 'announced' }] }), 'done done done done done done done done')
const det = [{ kind: 'qty_diff', fingerprint: 'a' }, { kind: 'not_in_contract', fingerprint: 'b' }, { kind: 'no_order', fingerprint: 'c' }]
assert.equal(undecided(det, []), 2, 'found but not stored yet')
assert.equal(undecided(det, [{ fingerprint: 'a', status: 'accepted', decision: 'deduct' }, { fingerprint: 'b', status: 'in_review', decision: 'quote' }]), 0)
assert.equal(undecided(det, [{ fingerprint: 'a', status: 'open', decision: 'deduct' }, { fingerprint: 'b', status: 'in_review', decision: null }]), 2)

// a waiting price is work of the employer, not of the one who entered it
const tb = { today: '2026-10-01', stages: [], defs: new Map(), discrepancies: [], changes: [], txns: [], requisitions: [], signers: [], records: [], quotes: [q('q1', 'o1', 'o', 7)], quoteLabel: () => 'قیمت' }
assert.equal(buildMyTasks({ ...tb, uid: 'boss', can: (x) => x === 'approve_change' }).length, 1)
assert.equal(buildMyTasks({ ...tb, uid: 'c', can: () => true }).length, 0)
