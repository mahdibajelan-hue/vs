import assert from 'node:assert/strict'
import { cutter } from './cutter.ts'
/** level by time, every 60 ms; returns the moments and kinds of the cuts */
const run = (level, ms) => { const c = cutter(0), out = []; for (let t = 0; t <= ms; t += 60) { const r = c.feed(level(t), t); if (r) { out.push([r, t]); c.begin(t) } } return { out, c } }
// speech with a breath every four seconds: every cut lies in a breath, and the first words come early
let r = run((t) => (t % 4000 < 3200 ? 0.08 : 0.002), 60000)
assert.ok(r.out.length >= 7 && r.out.every(([k, t]) => k === 'cut' && t % 4000 >= 3200)); assert.ok(r.out[0][1] < 4000)
// no pause at all: cut before it grows too long, so nothing waits for the end
r = run(() => 0.08, 100000); assert.deepEqual(r.out.map(([k]) => k), ['cut', 'cut', 'cut', 'cut']); assert.ok(r.out[0][1] <= 20100)
// fluent speech, a third of a second between phrases and never half a second: the words come within some seconds, and only between phrases
r = run((t) => (t % 2000 < 1680 ? 0.08 : 0.002), 60000); assert.ok(r.out.length >= 7 && r.out.every(([k, t]) => k === 'cut' && t % 2000 >= 1800)); assert.ok(r.out[0][1] < 10000)
// a silent room, also a noisy one, is not sent
assert.ok(run(() => 0.001, 40000).out.every(([k]) => k === 'drop')); assert.equal(run(() => 0.001, 5000).c.voiced(), false)
assert.ok(run((t) => 0.02 + 0.004 * Math.sin(t), 60000).out.slice(1).every(([k]) => k === 'drop'))
// loudness unknown: everything is sent, in pieces
r = run(() => null, 60000); assert.ok(r.out.length === 5 && r.out.every(([k]) => k === 'cut')); assert.equal(r.c.voiced(), true)
console.log('voice cutter ok')
