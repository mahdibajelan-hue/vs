import assert from 'node:assert/strict'
import { breakdown, creditsError, stepShares, totalRows, DEFAULT_CREDITS } from './bdCore.ts'

const doc = (id, docNo, weight, status = 'required') => ({ id, docNo, weight, status })
// the amounts add up to the contract to the rial, superseded and weightless documents take no share, order does not matter.
// 1 000 000 001 over 3+3+1 is what ex_bd_compute answered on the database for the same documents.
const list = [doc('c', 'ZT-3', 1), doc('a', 'ZT-1', 3), doc('x', 'ZT-0', 9, 'superseded'), doc('b', 'ZT-2', 3), doc('z', 'ZT-9', 0)]
const s = breakdown(list, 1_000_000_001)
assert.deepEqual(s.map((x) => [x.doc.docNo, x.amount]), [['ZT-1', 428571429], ['ZT-2', 428571429], ['ZT-3', 142857143]])
for (const amount of [7, 999_999_999_999, 123_456_789_013]) {
  const r = breakdown(Array.from({ length: 97 }, (_, i) => doc(String(i), `D-${i}`, 0.1 + (i % 7) * 0.37)), amount)
  assert.equal(r.reduce((a, x) => a + x.amount, 0), amount)
}
assert.deepEqual(breakdown([], 100), [])

assert.deepEqual(stepShares(DEFAULT_CREDITS).map((x) => x.add), [60, 10, 10, 20])
assert.equal(creditsError(DEFAULT_CREDITS), '')
assert.ok(creditsError({ first: 60, later: 50, noted: 80, approved: 100 })); assert.ok(creditsError({ first: 60, later: 70, noted: 80, approved: 90 })); assert.ok(creditsError({ first: NaN, later: 70, noted: 80, approved: 100 }))

// the printed summary adds up to the payable
const t = { cum: 557142857, prev: 0, this: 557142857, advance: 60000000, retention: 55714286, insurance: 0, tax: 27857143, vat: 55714286, payable: 469285714 }
const rows = totalRows(t, { advPct: 20, retPct: 10, insPct: 0, taxPct: 5, vatPct: 10 })
assert.equal(rows.filter((r) => !r.kind).slice(2).reduce((a, r) => a + r.value, t.this), t.payable)
assert.ok(!rows.some((r) => r.label.includes('بیمه')))
console.log('basic design contract: ok')
