import assert from 'node:assert/strict'
import { endAfterPipes, endRoom, planImpact, sectionEnd, sectionOf, snapToPipe, withEnd } from './sections.ts'
import { recordedItems } from './groundWork.ts'

const plan = { startKm: 0, lengthM: 1000, maxJoints: 100 }
// 83 pipes of about 11.57 m strung from km 1+000: the section ends at 1+960, not at the grid's 2+000
const pipes = Array.from({ length: 90 }, (_, i) => ({ key: `P${i + 1}`, raw: `P${i + 1}`, km: 1 + i * 0.01157, lengthM: 11.57, thkIn: 0.562, odIn: 42 }))
const end = endAfterPipes(pipes, 1, 83)
assert.ok(Math.abs(end - (1 + 83 * 0.01157)) < 1e-9)
assert.equal(endAfterPipes(pipes, 1, 200), 1 + 89 * 0.01157 + 0.01157)
assert.equal(endAfterPipes(pipes, 1, 0), null)
const moved = { ...plan, bounds: { 2: end } }
assert.equal(sectionOf(pipes[82].km, moved), 2); assert.equal(sectionOf(pipes[83].km, moved), 3)
// a typed end snaps onto the nearest pipe edge
assert.equal(snapToPipe(pipes, 1.5003), Math.round((1 + 43 * 0.01157) * 1e6) / 1e6)
assert.equal(snapToPipe(pipes, 5), 5)

// the records: a joint of section 2 near its end, a range of section 3, a tie-in, and an old row of another grid
const joints = [{ before: 'P80', after: 'P81', sec: '2', no: 'W80' }, { before: 'P86', after: 'P87', sec: '3', no: 'W1' }]
const R = (id, formKey) => ({ id, formKey, reportDate: '2026-12-01', status: 'approved', reportNo: id })
const items = recordedItems(joints, pipes, [
  { id: 'a', reportId: 'SAND-1', status: 'pending', detail: { sec: '3', kmFrom: 2.0, kmTo: 2.4 } },
  { id: 'b', reportId: 'TIE-1', status: 'pending', detail: { tieFrom: 2, tieTo: 3, km: 2.0, weldNo: 'TI-2' } },
  { id: 'c', reportId: 'LOW-1', status: 'pending', detail: { kind: 'main', lineSec: '7', kmFrom: 1, kmTo: 1.5 } },
], [R('SAND-1', 'sand'), R('TIE-1', 'tie_in'), R('LOW-1', 'lowering')])
assert.equal(items.length, 5)
// the section shortened to 83 pipes: nothing recorded moves (W1 is written «3» but lies in section 2 by the grid: not
// this plan's, left alone; the range and the tie-in at 2+000 stay in section 3)
assert.deepEqual(planImpact(items, plan, moved).map((x) => x.no), [])
// made longer, to 2+100: the range of section 3 is cut and the tie-in falls in section 2
assert.deepEqual(planImpact(items, plan, { ...plan, bounds: { 2: 2.1 } }).map((x) => x.no), ['SAND-1', 'TI-2'])
// a new grid length moves the recorded joint of section 2 too
assert.ok(planImpact(items, plan, { ...plan, lengthM: 900 }).some((x) => x.no === 'W80'))
// shortening past a recorded joint is refused; the room of the end is after the last record of the section
const tooShort = { ...plan, bounds: { 2: pipes[79].km } }
assert.ok(planImpact(items, plan, tooShort).some((x) => x.no === 'W80'))
const room = endRoom(items, plan, 2)
assert.equal(room.lo, pipes[80].km); assert.equal(room.hi, 2.0)
// the sections after the last end set follow it; a section under way keeps its end
const p2 = withEnd(plan, 2, 1.96, false)
assert.equal(sectionEnd(3, p2), 2.96); assert.equal(sectionEnd(5, p2), 4.96); assert.equal(sectionEnd(1, p2), 1)
const p3 = withEnd(plan, 2, 1.96, true)
assert.equal(sectionEnd(3, p3), 3); assert.equal(sectionEnd(4, p3), 4)
assert.equal(sectionOf(2.97, p2), 4); assert.equal(sectionOf(2.95, p2), 3)
// clearing an end brings the grid back
assert.equal(sectionEnd(3, withEnd(p2, 2, null, false)), 3)
console.log('sectionPlan: ok')
