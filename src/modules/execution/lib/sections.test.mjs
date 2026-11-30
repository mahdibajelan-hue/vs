import assert from 'node:assert/strict'
import { DEFAULT_SECTION_PLAN, allSections, moveSectionEnd, sectionRange, WALL_STEP_MAX_IN, fitupRows, wallStep, lineSections, nextJointNos, sectionOf, sectionOfJoint } from './sections.ts'

const plan = { ...DEFAULT_SECTION_PLAN, startKm: 38 }
assert.equal(sectionOf(38, plan), 1)
assert.equal(sectionOf(40.109, plan), 3)
assert.equal(sectionOf(40.999, plan), 3)
assert.equal(sectionOf(41, plan), 4)
assert.equal(sectionOf(10, plan), 1) // before the start: the first section

// five pipes end to end around the km 41 boundary, then a gap
const P = (k, km, len = 12) => ({ key: k, raw: k, km, lengthM: len, thkIn: 0.562, odIn: 42 })
const pipes = [P('A', 40.964), P('B', 40.976), P('C', 40.988), P('D', 41.0), P('E', 41.012), P('F', 41.060)]
const joints = [{ before: 'A', after: 'B', sec: '3', no: 'J-0007', welded: true, rtOk: true, coated: true }]
const secs = lineSections(pipes, joints, plan)
assert.deepEqual(secs.map((s) => s.sec), [3, 4])
assert.deepEqual(secs[0].slots.map((s) => s.kind), ['done', 'free', 'boundary']) // A|B made, B|C free, C|D crosses into section 4
assert.equal(secs[0].slots[1].suggested, true) // next to the joint already made
assert.deepEqual(secs[1].slots.map((s) => s.kind), ['free', 'gap']) // D|E free, E|F 36 m apart
assert.equal(secs[1].slots[0].suggested, true) // no joint yet in the section: its first free slot
assert.deepEqual(secs[0].stats, { slots: 2, fitted: 1, welded: 1, rtOk: 1, repairs: 0, coated: 1, ready: false, unsigned: [], cleared: false })
// a pipe end used elsewhere blocks the slot
assert.equal(lineSections(pipes, [...joints, { before: 'B', after: 'X', sec: '3', no: 'J-9' }], plan)[0].slots[1].kind, 'blocked')
// ready: every inner joint made and accepted
assert.equal(lineSections(pipes.slice(0, 3), [...joints, { before: 'B', after: 'C', sec: '3', no: 'J-8', welded: true, rtOk: true, coated: true }], plan)[0].stats.cleared, true) // done, and no minute is waiting for approval

// joint numbers in the project's style, per section
assert.deepEqual(nextJointNos('3', 2, [{ sec: '3', no: 'J-0007' }, { sec: '3', no: 'J-0002' }]), ['J-0008', 'J-0009'])
assert.deepEqual(nextJointNos('4', 1, [{ sec: '3', no: 'J-0007' }]), ['J-0001'])
assert.deepEqual(nextJointNos('1', 2, []), ['W1', 'W2']) // a project without joints: W = weld
assert.deepEqual(nextJointNos('9', 1, [{ sec: '9', no: 'W566' }]), ['W567'])
assert.deepEqual(nextJointNos('2', 1, [{ sec: '2', no: '11' }]), ['12'])

// rows: section, number, pipes before/after, facts of the pipe after
const rows = fitupRows([secs[1].slots[0], secs[0].slots[1]], [{ sec: '3', no: 'J-0007' }])
assert.deepEqual(rows, [
  { sec: '3', jointNo: 'J-0008', pipeNo2: 'B', pipeNo: 'C', lengthM: 12, thkIn: 0.562, sizeIn: 42 },
  { sec: '4', jointNo: 'J-0001', pipeNo2: 'D', pipeNo: 'E', lengthM: 12, thkIn: 0.562, sizeIn: 42 },
])

// a later form: the section of a typed joint number
assert.equal(sectionOfJoint('j-0007', [{ sec: '3', no: 'J-0007' }]), '3')
assert.equal(sectionOfJoint('J-0001', [{ sec: '3', no: 'J-0001' }, { sec: '4', no: 'J-0001' }]), null)
console.log('sections ok')

// ASME B31.8 App. I-1.2: at most 3/32 in between the two walls welded together
assert.equal(WALL_STEP_MAX_IN, 0.09375)
assert.deepEqual(wallStep({ thkIn: 0.562 }, { thkIn: 0.688 }), { diffIn: 0.126, diffMm: 3.2, over: true })
assert.equal(wallStep({ thkIn: 0.594 }, { thkIn: 0.688 }).over, false) // exactly 3/32″ (0.094″ rounded) is allowed
assert.equal(wallStep({ thkIn: 0.5 }, { thkIn: 0.59375 }).over, false)
assert.equal(wallStep({ thkIn: null }, { thkIn: 0.688 }), null)
{
  const Q = (k, km, thk) => ({ key: k, raw: k, km, lengthM: 12, thkIn: thk, odIn: 42 })
  const v = lineSections([Q('A', 40.0, 0.562), Q('B', 40.012, 0.688), Q('C', 40.024, 0.688)], [], { ...DEFAULT_SECTION_PLAN, startKm: 38 })[0]
  const rows = fitupRows(v.slots, [])
  assert.match(rows[0].wallNote, /3\/32″ \(ASME B31.8 App. I-1.2\).*Fig. I-5/)
  assert.equal(rows[0].remark, undefined) // not printed
  assert.equal(rows[1].wallNote, undefined)
}

// the whole line from section 1: the empty sections before (and up to) the strung stretch are there too
{
  const plan0 = { ...DEFAULT_SECTION_PLAN, startKm: 0 }
  const strungAt40 = lineSections([{ key: 'A', raw: 'A', km: 40.2, lengthM: 12, thkIn: 0.562, odIn: 42 }], [], plan0)
  const all = allSections(strungAt40, plan0)
  assert.deepEqual([all.length, all[0].sec, all[0].fromKm, all[0].pipes.length, all[40].pipes.length], [41, 1, 0, 0, 1])
  assert.equal(allSections([], plan0, 5).length, 5)
}

// a section made longer or shorter on site by a few pipes: the end moves to a pipe's start, the pipes change section
{
  const plan0 = { ...DEFAULT_SECTION_PLAN, startKm: 0 }
  const P2 = (k, km) => ({ key: k, raw: k, km, lengthM: 12, thkIn: 0.562, odIn: 42 })
  const pipes = [P2('A', 0.964), P2('B', 0.976), P2('C', 0.988), P2('D', 1.0), P2('E', 1.012), P2('F', 1.024), P2('G', 1.036)]
  const v0 = lineSections(pipes, [{ before: 'D', after: 'E', sec: '2', no: 'W1' }], plan0)
  assert.deepEqual(v0.map((v) => v.pipes.map((p) => p.key).join('')), ['ABC', 'DEFG'])
  const longer = moveSectionEnd(plan0, v0, 1, 2) // take D and E into section 1
  assert.equal(longer.plan.bounds['1'], 1.024)
  assert.deepEqual(longer.moved.map((p) => p.key), ['D', 'E'])
  assert.deepEqual(longer.recorded.map((j) => j.no), ['W1']) // the fit-up between D and E was recorded in section 2
  const v1 = lineSections(pipes, [], longer.plan)
  assert.deepEqual(v1.map((v) => v.pipes.map((p) => p.key).join('')), ['ABCDE', 'FG'])
  assert.deepEqual(sectionRange(2, longer.plan), { fromKm: 1.024, toKm: 2 })
  const shorter = moveSectionEnd(longer.plan, v1, 1, -3) // give C, D, E back
  assert.deepEqual(lineSections(pipes, [], shorter.plan).map((v) => v.pipes.map((p) => p.key).join('')), ['AB', 'CDEFG'])
  assert.match(moveSectionEnd(plan0, v0, 1, 4).error, /دست‌کم یک لوله/)
  assert.match(moveSectionEnd(plan0, v0, 1, -3).error, /دست‌کم یک لوله/)
}
