import assert from 'node:assert/strict'
import { liveBoundary, tieBoundaries, tieInRow, tieTitle } from './tieIn.ts'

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
assert.deepEqual(row, { sec: '1-2', kind: 'connection', weldNo: 'TI1', pipeNo: 'P2', tieFrom: 1, tieTo: 2, km: 1.0, lengthM: 12, thkIn: 0.562, cutM: 3.5 })
assert.deepEqual(data, { km: 1.0, workPlace: 'Sec: 1-2', workType: 'CONNECTION', tieSecFrom: '1', tieSecTo: '2', wid1: 'A1', wid2: 'B4', wid3: 'A1, C2', wid4: 'B4', weldersCount: 3, canalN: 2 })
// a connection joins two sections; a tie-in joins the line to the gas-filled line (section 0 on that side)
assert.equal(tieTitle(none[0], String), 'کانکشن سکشن 1 به سکشن 2')
const live = liveBoundary(sections, 1, 'start')
assert.deepEqual([live.from, live.to, live.km, live.live], [0, 1, 0.988, 'start'])
const end = liveBoundary(sections, 4, 'end')
assert.deepEqual([end.from, end.to, Math.round(end.km * 1000) / 1000], [4, 0, 3.012])
const lt = tieInRow(live, { weldNo: 'TI-1', pipeNo: '', lengthM: null, cutM: null, thkIn: null, bend: '', rootR: '', rootL: '', capR: '', capL: '', routeN: null, canalN: null })
assert.deepEqual([lt.row.sec, lt.row.kind, lt.row.tieFrom, lt.row.tieTo, lt.data.workType, lt.data.tieSecFrom, lt.data.tieSecTo], ['LIVE-1', 'tiein', 0, 1, 'TIE-IN', 'LIVE', '1'])
// a tie-in recorded is listed with the joins (done)
const withLive = tieBoundaries(sections, [{ id: 'm', reportId: 'T', status: 'pending', detail: lt.row }], reports)
assert.deepEqual(withLive.filter((b) => b.live).map((b) => [b.live, b.to, b.done.weldNo]), [['start', 1, 'TI-1']])
assert.equal(tieTitle(withLive.find((b) => b.live), String), 'تای‌این خط گازدار به سکشن 1')
console.log('execution/tieIn: all assertions passed')
