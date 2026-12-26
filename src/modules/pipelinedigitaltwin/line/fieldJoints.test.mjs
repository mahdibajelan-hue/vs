import assert from 'node:assert/strict'
import { placeJoints, weldedSpans } from './fieldJoints.ts'
import { countJoints } from './counted.ts'
import { buildLine, dayOf, kmByLayer, runsAt } from './lineModel.ts'
import { buildJoints, kmByStage } from '../lib/twinCore.ts'
import { jointStageStateAsOf } from '../lib/jointHistory.ts'

const D = (n) => `2026-06-${String(n).padStart(2, '0')}`, day = (n) => dayOf(D(n)), today = day(30)
// 21 pipes of about 12 m from km 40 (the route starts at 40): 20 joints
let at = 40
const strings = Array.from({ length: 21 }, (_, i) => { const lengthM = 11.8 + (i % 5) * .1, r = { pipeNo: `P${i + 1}`, km: Math.round(at * 1000) / 1000, lengthM }; at += lengthM / 1000; return r })
const row = (form, date, detail) => ({ form, date, detail: { sec: '3', ...detail } })
const rows = []
for (let i = 1; i <= 20; i++) {
  rows.push(row('fitup', D(1), { jointNo: `W${i}`, pipeNo2: `P${i}`, pipeNo: `P${i + 1}` }))
  if (i <= 16) rows.push(row('welding', D(2), { weldNo: ` w${i} `, pipeNo: `P${i + 1}` })) // typed in small letters with spaces: the same joint
  if (i <= 12) rows.push(row('rt_report', D(4), { weldNo: `W${i}`, result: i === 5 || i === 7 ? 'rep' : 'acc' }))
  if (i <= 8 && i !== 5 && i !== 7) rows.push(row('fj_coating', D(6), { weldNo: `W${i}`, result: 'acc' }))
}
rows.push(row('weld_repair', D(7), { weldNo: 'W7', repairDone: 'done' }), row('welding', D(3), { weldNo: 'X9', pipeNo: 'NOT-STRUNG' }), row('fitup', D(3), { jointNo: 'X10', pipeNo: 'NOT-STRUNG' }), row('tie_in', D(9), { sec: '3-4', weldNo: 'TI-3', km: 40.48 }))
const f = placeJoints(rows, strings, 40)
assert.equal(f.unplaced, 1) // only the one with work on it
assert.equal(f.joints.length, 17)
assert.ok(Math.abs(f.joints[0].km - .0118) < .0011 && Math.abs(f.joints[0].from) < 1e-9)
for (let i = 1; i < 16; i++) assert.equal(f.joints[i].from, f.joints[i - 1].km) // no holes between neighbours
assert.equal(f.joints.at(-1).no, 'TI-3')

// counted on the twin's own grid of joints
const own = buildJoints(1200, 12, []), field = { welded: weldedSpans(f.joints), joints: f.joints }, c = countJoints(own, field, today), k = kmByStage(c, 12)
assert.ok(Math.abs(k.welding - 17 * .012) <= .0121, String(k.welding)); assert.equal(k.lowering, 0)
assert.equal(c.filter((j) => j.ndtStatus === 'repair_required').length, 1) // W5; W7 is repaired and waits for its film
assert.equal(c.filter((j) => j.weldingStatus === 'repaired').length, 1)
assert.match(c[4].site, /W5/); assert.equal(c[60], own[60]); assert.equal(own[4].weldingStatus, 'not_started')
// before the repair both had to be sent back; before the films none
const back = (d) => c.filter((j) => jointStageStateAsOf(j, `${D(d)}T23:00:00Z`).ndtStatus === 'repair_required').length
assert.equal(back(5), 2); assert.equal(back(3), 0)
// a minute dated later than today says nothing yet
assert.equal(kmByStage(countJoints(own, field, day(1)), 12).welding, 0)
// where both have a word on the same joint, the execution module has the last one; the rest of the old record stays
const old = buildJoints(1200, 12, [{ joint_no: 3, welding: 'accepted', welding_at: '2026-05-01T08:00:00Z', ndt: 'failed', ndt_at: '2026-05-02T08:00:00Z', coating: 'pending', coating_at: null, lowering: 'completed', lowering_at: '2026-05-09T08:00:00Z', backfill: 'pending', backfill_at: null, welders: [], weld_ref: '', notes: '' }])
const o = countJoints(old, field, today)[2]
assert.equal(o.ndtStatus, 'passed'); assert.equal(o.weldingStatus, 'welded'); assert.equal(o.loweringStatus, 'completed'); assert.equal(o.history.filter((h) => h.field === 'ndtStatus').length, 1)
// the picture of the line is welded where the joints are
const w = kmByLayer(runsAt(buildLine(1.2, own, field, today), today)); assert.ok(Math.abs(w[3] - .204) <= .051, JSON.stringify(w))
// lowered without a film on record: accepted before it went down, but a joint sent back stays so
const l = countJoints(own, { ...field, lowered: [{ from: 0, to: .24, day: day(20) }] }, today); assert.equal(l[4].ndtStatus, 'repair_required'); assert.equal(l[18].ndtStatus, 'passed')
console.log('fieldJoints ok')
