import assert from 'node:assert/strict'
import { tieBoundaries, tieInRow } from './tieIn.ts'

const P = (raw, km) => ({ key: raw, raw, km, lengthM: 12, thkIn: 0.562, odIn: 30 })
const view = (sec, pipes) => ({ sec, fromKm: 0, toKm: 0, pipes, slots: [], stats: {} })
const sections = [view(1, [P('P1', 0.988)]), view(2, [P('P2', 1.0), P('P3', 1.012)]), view(4, [P('P9', 3.0)])]
// sections 1 → 2 meet; 2 and 4 are not neighbours (section 3 has no pipe yet)
const reports = [{ id: 'T', formKey: 'tie_in', reportDate: '2026-12-01', status: 'draft', reportNo: 'TI-1' }]
const none = tieBoundaries(sections, [], reports)
assert.equal(none.length, 1)
assert.deepEqual([none[0].from, none[0].to, none[0].last.raw, none[0].first.raw, none[0].done], [1, 2, 'P1', 'P2', undefined])
const done = tieBoundaries(sections, [{ id: 'l', reportId: 'T', status: 'pending', detail: { sec: '1-2', weldNo: 'TI1' } }], reports)
assert.deepEqual(done[0].done, { weldNo: 'TI1', reportNo: 'TI-1', reportId: 'T', approved: false, date: '2026-12-01' })

const { row, data } = tieInRow(none[0], { weldNo: 'TI1', pipeNo: '', lengthM: 12, cutM: 3.5, thkIn: 0.562, bend: '', rootR: 'A1', rootL: 'B4', capR: 'A1, C2', capL: 'B4', routeN: null, canalN: 2 })
assert.deepEqual(row, { sec: '1-2', weldNo: 'TI1', pipeNo: 'P2', tieFrom: 1, tieTo: 2, km: 1.0, lengthM: 12, thkIn: 0.562, cutM: 3.5 })
assert.deepEqual(data, { km: 1.0, workPlace: 'Sec: 1-2', workType: 'TIE IN-CONNECTION', tieSecFrom: '1', tieSecTo: '2', wid1: 'A1', wid2: 'B4', wid3: 'A1, C2', wid4: 'B4', weldersCount: 3, canalN: 2 })
console.log('execution/tieIn: all assertions passed')
