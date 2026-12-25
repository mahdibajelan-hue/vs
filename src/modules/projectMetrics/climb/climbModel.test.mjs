import assert from 'node:assert/strict'
import { climbOf, gapParts, purseOf, saidOf, smooth, stalled, ticks } from './climbModel.ts'

const f = smooth([[0, 0], [10, 0], [20, 50], [30, 50]])
for (let t = 0; t <= 30; t += .5) assert.ok(f(t) >= -1e-9 && f(t) <= 50 + 1e-9) // no overshoot around a jump
assert.equal(f(20), 50); assert.equal(f(5), 0); assert.equal(f(99), 50)

const wk = (l) => l.map(([planned, earned]) => ({ from: '', planned, earned }))
assert.deepEqual(stalled(wk([[3, 3], [3, .1], [2, 0], [2, .1]])), { weeks: 3, planned: 7, earned: .2 })
assert.equal(stalled(wk([[3, 0], [3, 0], [3, 2]])), null)
assert.equal(stalled(wk([[.1, 0], [.1, 0], [.1, 0]])), null) // nothing was planned either

const m = (o = {}) => ({ asOf: '2026-06-01', planned: 68.5, earned: 47.5, costPct: 92, weekly: [], curve: [{ date: '2026-01-01', planned: 0, earned: 0, cost: 0 }, { date: '2026-06-01', planned: 68.5, earned: 47.5, cost: 92 }, { date: '2026-12-01', planned: 100, earned: null, cost: null }],
  epc: { eng: { actual: 70.2, planned: 86.6 }, proc: { actual: 59.7, planned: 70.5 }, cons: { actual: 7.9, planned: 61.5 }, weights: { e: .8, p: 75.2, c: 24 } }, evm: { bac: 3510, ac: 3242, ev: 1668, eac: 6819, cpi: .51 }, ...o })
const c = climbOf(m())
assert.equal(c.plan(c.now), 68.5); assert.equal(c.done(c.to), 47.5); assert.equal(climbOf(m({ curve: [] })), null)
assert.equal(ticks(c).length, 9)
// the parts add up to the whole distance, the largest first
const parts = gapParts(m())
assert.deepEqual(parts.map((x) => x.name), ['اجرا', 'کالا', 'مهندسی'])
assert.ok(Math.abs(parts.reduce((s, x) => s + x.points, 0) - 21.1) < .1)
assert.equal(saidOf(m()).strong, '۲۱ واحد')
assert.equal(saidOf(m({ weekly: wk([[3, 0], [3, 0], [3, 0]]) })).strong, '۳ هفته')
assert.equal(saidOf(m({ planned: 48 })).strong, 'پول')
assert.equal(saidOf(m({ planned: 48, evm: { cpi: 1 } })).tone, 'ok')
assert.equal(saidOf(m({ planned: 40, evm: { cpi: null } })).rest, 'بالاتر از برنامه هستیم')
assert.equal(saidOf(m({ curve: [], planned: 0, earned: 0 })).tone, 'none')
assert.deepEqual(purseOf(m()), { spent: 3242, earned: 1668, budget: 3510, end: 6819, scale: 6819, over: 3309 })
assert.equal(purseOf(m({ evm: { bac: 0, ac: 0 } })), null)
