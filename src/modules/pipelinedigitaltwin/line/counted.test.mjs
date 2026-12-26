import assert from 'node:assert/strict'
import { countJoints } from './counted.ts'
import { dayOf } from './lineModel.ts'
import { buildJoints, kmByStage, physicalProgress } from '../lib/twinCore.ts'
import { jointStageStateAsOf } from '../lib/jointHistory.ts'

const row = (joint_no, o) => ({ joint_no, welding: 'not_started', welding_at: null, ndt: 'pending', ndt_at: null, coating: 'pending', coating_at: null, lowering: 'pending', lowering_at: null, backfill: 'pending', backfill_at: null, welders: [], weld_ref: '', notes: '', ...o })
const own = buildJoints(1200, 12, [row(60, { welding: 'welded', welding_at: '2026-05-01T08:00:00Z', ndt: 'failed', ndt_at: '2026-05-02T08:00:00Z' }), row(1, { welding: 'accepted', welding_at: '2026-05-01T08:00:00Z' })]), today = dayOf('2026-08-01')
// lowered from km 0.6 to 0.9, backfilled to 0.72, its bund to 0.78 later; another lowering is dated after today
const c = countJoints(own, { lowered: [{ from: .6, to: .9, day: dayOf('2026-06-01') }, { from: .9, to: 1.2, day: dayOf('2026-09-01') }], filled: [{ from: .6, to: .72, day: dayOf('2026-06-10') }], bund: [{ from: .6, to: .78, day: dayOf('2026-06-20') }] }, today), k = kmByStage(c, 12), at = (no) => c[no - 1]
assert.deepEqual([k.lowering, k.backfill], [26 * 12 / 1000, 16 * 12 / 1000]) // joints 50…75 and 50…65
assert.equal(at(70).weldingStatus, 'welded'); assert.equal(at(70).ndtStatus, 'passed'); assert.equal(at(70).backfillStatus, 'pending'); assert.equal(at(55).finalStatus, 'completed')
assert.equal(at(60).ndtStatus, 'failed'); assert.equal(at(60).finalStatus, 'ncr') // a rejected weld is not washed away
assert.equal(at(1), own[0]); assert.equal(at(80), own[79]) // untouched joints are the same objects
assert.equal(own[54].loweringStatus, 'pending') // the records themselves never change
assert.ok(physicalProgress(c) > physicalProgress(own))
// a past day: lowered but not yet filled
const s = jointStageStateAsOf(at(55), '2026-06-05T00:00:00Z'); assert.equal(s.loweringStatus, 'completed'); assert.equal(s.backfillStatus, 'pending')
assert.equal(countJoints(own, null, today), own); assert.equal(countJoints(own, {}, today), own); assert.deepEqual(countJoints([], { lowered: [{ from: 0, to: 1, day: 1 }] }, today), [])
