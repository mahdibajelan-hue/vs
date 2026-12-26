import assert from 'node:assert/strict'
import { buildLine, crewsAt, dayOf, frontsAt, isoOfDay, kmByLayer, lastMoves, layerAt, runsAt, withHints } from './lineModel.ts'
import { geodesicDistance } from '../lib/chainage.ts'

const D = (n) => dayOf('2026-05-01') + n, today = D(100)
const joint = (no, o) => { const f = [['weldingStatus', 'w', 'welded', 'not_started'], ['loweringStatus', 'l', 'completed', 'pending'], ['backfillStatus', 'b', 'completed', 'pending']], j = { id: `j-${no}`, chainageMeters: no * 12, ndtStatus: 'pending', coatingStatus: 'pending', history: [] }; for (const [k, s, yes, no2] of f) { j[k] = o[s] != null ? yes : no2; if (o[s] != null) j.history.push({ field: k, toValue: yes, at: `${isoOfDay(o[s])}T09:00:00Z` }) } return j }
// ten km: welded to 6 (a km every ten days), lowered to 4, backfilled to 2
const joints = Array.from({ length: 833 }, (_, i) => { const km = (i + 1) * .012; return joint(i + 1, { w: km <= 6 ? D(Math.floor(km * 10)) : null, l: km <= 4 ? D(Math.floor(km * 10) + 15) : null, b: km <= 2 ? D(Math.floor(km * 10) + 30) : null }) })
const l = buildLine(10, joints, {}, today)
assert.equal(l.bins, 200)
let k = kmByLayer(runsAt(l, today))
assert.ok(Math.abs(k[8] - 2) < .11 && Math.abs(k[6] - 2) < .11 && Math.abs(k[3] - 2) < .11 && Math.abs(k[0] - 4) < .11, JSON.stringify(k))
// a past day: only what had been done by then
k = kmByLayer(runsAt(l, D(20))); assert.ok(Math.abs(k[3] + k[6] - 2) < .16 && k[8] === 0, JSON.stringify(k))
assert.equal(kmByLayer(runsAt(l, D(-1)))[0], 10)

let f = frontsAt(l, today)
assert.deepEqual(f.map((x) => [x.work, Math.round(x.km)]), [['welded', 6], ['lowered', 4], ['bund', 2]]) // earth and bund together: one front
assert.equal(lastMoves(l).find((x) => x.work === 'welded').day, D(59))

// the crews: several sidebooms at the lowering, diggers ahead of it, dozers ahead of the welding, loaders at the bund
let c = crewsAt(l, f, today, .01)
const n = (m) => c.machines.filter((x) => x.m === m).length
assert.equal(n('side'), 6); assert.equal(n('exc'), 2); assert.equal(n('pick'), 2); assert.equal(n('dozer'), 3); assert.equal(n('loader'), 3); assert.equal(n('weld'), 3)
assert.deepEqual(c.hints.map((h) => h.layer).sort(), [1, 5])
assert.equal(new Set(c.machines.map((m) => m.key)).size, c.machines.length)
// hints are drawn over the record, never counted in it, and never hide a later work
const drawn = withHints(runsAt(l, today), c.hints)
assert.ok(drawn.some((r) => r.layer === 5) && drawn.some((r) => r.layer === 1)); assert.ok(Math.abs(drawn.reduce((s, r) => s + r.to - r.from, 0) - 10) < 1e-6)
assert.equal(kmByLayer(runsAt(l, today))[1], 0)

// the site minutes: a second spread from km 7, with its own bund; a minute dated later than today is not there yet
const m = buildLine(10, joints, { graded: [{ from: 6, to: 10, day: D(5) }], strung: [{ from: 7, to: 9.5, day: D(50) }], dug: [{ from: 7, to: 8.5, day: D(60) }], lowered: [{ from: 7, to: 8, day: D(70) }], filled: [{ from: 7, to: 7.6, day: D(80) }], bund: [{ from: 7, to: 7.3, day: D(90) }, { from: 7.3, to: 7.6, day: D(140) }] }, today)
const at = (km) => layerAt(m, Math.floor(km / m.step), today)
assert.deepEqual([at(7.1), at(7.5), at(7.8), at(8.3), at(9), at(9.8), at(6.5)], [8, 7, 6, 4, 2, 1, 1])
f = frontsAt(m, today); assert.equal(f.filter((x) => x.work === 'lowered').length, 2); assert.ok(f.some((x) => x.work === 'filled' && Math.abs(x.km - 7.6) < .06)); assert.ok(!f.some((x) => x.work === 'graded')) // the route is ready to its end
c = crewsAt(m, f, today, .01); assert.ok(c.machines.some((x) => x.m === 'pick' && x.km > 8)); assert.ok(!c.hints.some((h) => h.layer === 1 && h.from > 5.9)) // no hint where the minutes speak
// in soft ground no breaker
assert.equal(crewsAt({ ...m, soft: [{ from: 7, to: 9 }] }, f.filter((x) => x.work === 'dug'), today, .01).machines.filter((x) => x.m === 'pick').length, 0)

// a hole of half a kilometre in the record is not a second crew, one of two is
const holes = (gap) => frontsAt(buildLine(20, [], { strung: [{ from: 2, to: 5, day: D(1) }, { from: 5 + gap, to: 9, day: D(2) }] }, today), today).length
assert.equal(holes(.5), 1); assert.equal(holes(2), 2)

// nothing recorded at all
const e = buildLine(60, [], {}, today); assert.equal(e.first, null); assert.deepEqual(frontsAt(e, today), []); assert.deepEqual(runsAt(e, today), [{ layer: 0, from: 0, to: runsAt(e, today)[0].to }])
// done but undated: shown, but it makes no history
const u = buildLine(1, [{ ...joint(1, { w: D(1) }), history: [] }], {}, today); assert.equal(layerAt(u, 0, D(-500)), 3); assert.equal(u.first, null)

// the distances the kilometres rest on: one degree north and east at 35° (WGS84)
const p = (lon, lat) => ({ lon, lat, elevation: null })
assert.ok(Math.abs(geodesicDistance(p(51, 35), p(51, 36)) - 110949.7688) < .001); assert.ok(Math.abs(geodesicDistance(p(51, 35), p(52, 35)) - 91287.7884) < .001); assert.equal(geodesicDistance(p(51, 35), p(51, 35)), 0)
