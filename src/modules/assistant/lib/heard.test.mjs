import test from 'node:test'
import assert from 'node:assert/strict'
import { heard, hears, voiceGate } from './heard.ts'

const run = (gate, from, ms, rms) => { let v = 0; for (let t = from; t < from + ms; t += 45) v = gate(typeof rms === 'function' ? rms(t) : rms, t); return v }
test('the medallion is dark in silence, lights with a voice, goes out in a pause and lights again', () => {
  const g = voiceGate()
  assert.equal(run(g, 0, 1000, .004), 0)
  assert.ok(run(g, 1000, 900, .08) > .5)
  assert.ok(run(g, 1900, 180, .004) > 0, 'a gap between two words is no pause')
  assert.equal(run(g, 2080, 700, .004), 0)
  assert.ok(run(g, 2800, 200, .05) > .4)
})
test('the steady noise of a room or a car does not keep it lit', () => {
  const g = voiceGate(); run(g, 0, 4000, .022); assert.equal(run(g, 4000, 1500, .022), 0); assert.ok(run(g, 5500, 200, .12) > .5)
})
test('a long speech stays lit', () => { const g = voiceGate(); run(g, 0, 500, .004); assert.ok(run(g, 500, 20000, (t) => .05 + .03 * Math.sin(t / 90)) > .25) })
test('nobody listens: nothing is heard', () => { assert.equal(heard(), null); hears(.4); assert.equal(heard(), .4); hears(null); assert.equal(heard(), null) })
