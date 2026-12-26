import assert from 'node:assert/strict'
import { daysTo, keyState, pointAt, roadOf, roadPath, saidOf } from './gatesModel.ts'

const ph = (code, o = {}) => ({ code, title: code, gateName: '', gate: 'not_ready', ready: false, actual: 0, planned: 0, plannedFinish: null, passedOn: null, late: null, criteria: [], outputs: [], ...o })
const name = (g) => g.code
const pass = (code, actual, o = {}) => ph(code, { gate: 'passed', actual, ...o })

// two passed gates with work left, the third is the current one; the oldest open work comes first
let r = roadOf({ phases: [pass('G1', 80, { plannedFinish: '2025-01-29', passedOn: '2025-02-03', late: { title: 'x', days: 10 } }), pass('G2', 72, { late: { title: 'y', days: 40 } }), ph('G3', { actual: 48 }), ph('G4')] })
assert.deepEqual(r.gates.map((g) => g.state), ['passed', 'passed', 'current', 'next'])
assert.equal(r.gates[0].delay, 5); assert.equal(r.gates[1].delay, null)
assert.deepEqual(r.behind.map((g) => g.code), ['G2', 'G1'])
let s = saidOf(r, name)
assert.equal(s.tone, 'bad'); assert.match(s.rest, /هیچ‌کدام/); assert.match(s.detail, /بین ۷۲ تا ۸۰٪/); assert.match(s.detail, /پشت گیت «G3»/)

// a passed gate without any figure is not «unfinished»
r = roadOf({ phases: [pass('G1', null), pass('G2', 100), ph('G3', { ready: true })] })
assert.equal(r.behind.length, 0); assert.equal(r.unknown, 1); assert.doesNotMatch(saidOf(r, name).rest, /جا نمانده/); assert.match(saidOf(r, name).detail, /ثبت نشده/)
assert.match(saidOf(roadOf({ phases: [pass('G1', 100), ph('G2')] }), name).rest, /جا نمانده/)
assert.equal(saidOf(r, name).tone, 'ok'); assert.match(saidOf(r, name).detail, /آمادهٔ تصمیم/)
// only one of several
r = roadOf({ phases: [pass('G1', 90), pass('G2', 100), ph('G3')] })
assert.match(saidOf(r, name).rest, /یکی از آن‌ها/)
// a conditional pass is still the current gate
r = roadOf({ phases: [pass('G1', 100), ph('G2', { gate: 'conditional' }), ph('G3')] })
assert.equal(r.current.code, 'G2'); assert.match(saidOf(r, name).detail, /مشروط/)
// the start and the end of the road
assert.match(saidOf(roadOf({ phases: [ph('G1')] }), name).strong, /هیچ گیتی/)
r = roadOf({ phases: [pass('G1', 100)] }); assert.equal(r.current, null); assert.match(saidOf(r, name).strong, /همهٔ گیت‌ها/)
assert.equal(roadOf({ phases: [] }).current, null)

// a criterion that is only «done» still waits for its check
assert.equal(keyState('criterion', 'completed'), 'wait'); assert.equal(keyState('output', 'completed'), 'ok'); assert.equal(keyState('criterion', 'waived'), 'ok'); assert.equal(keyState('output', 'rejected'), 'bad'); assert.equal(keyState('output', 'pending'), 'open')

assert.equal(daysTo(ph('G1', { plannedFinish: '2026-01-10' }), '2026-01-01'), 9); assert.equal(daysTo(ph('G1', { plannedFinish: '2026-01-10' }), '2026-01-12'), -2); assert.equal(daysTo(ph('G1'), '2026-01-01'), null)

const road = [[0, 0], [.5, 0], [1, 1]]
assert.deepEqual(pointAt(road, .75), [.75, .5]); assert.deepEqual(pointAt(road, 1), [1, 1])
assert.equal(roadPath(road, 0, 1, 100, 10), 'M0.0 0.0L50.0 0.0L100.0 10.0'); assert.equal(roadPath(road, .5, .75, 100, 10), 'M50.0 0.0L75.0 5.0')
