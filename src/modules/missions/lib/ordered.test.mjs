import assert from 'node:assert/strict'
import { ordered } from './ordered.ts'
const put = ordered(2), out = []; let live = 0, most = 0
const job = (ms, x) => async () => { live++; most = Math.max(most, live); await new Promise((r) => setTimeout(r, ms)); live--; return x }
const began = Date.now()
await Promise.all([[60, 'a'], [5, 'b'], [30, 'c'], [5, 'd']].map(([ms, x]) => put(job(ms, x), (y) => out.push(y))))
assert.deepEqual(out, ['a', 'b', 'c', 'd']); assert.equal(most, 2); assert.ok(Date.now() - began < 95)
console.log('ordered ok')
