import assert from 'node:assert/strict'
import { worksOf } from './works.ts'
import { integrateActivity, emptySources } from './integration.ts'
import { applyLiveStatus } from './live.ts'
import { earnedDate } from './variance.ts'

const none = { stations: [], items: [], logs: [], welds: [], sections: [], systems: [], checks: [], meetings: [], punches: [], signers: [], signoffs: [], permits: [] }
const sec = (id, a, b, stage, failed = false) => ({ id, code: id, km_from: a, km_to: b, stage, failed, first: '2026-05-01T08:00:00Z', last: '2026-05-09T08:00:00Z' })
const w = worksOf({ ...none,
  stations: [{ id: 'st', code: 'MLV', name: '', kind: 'valve', km: 5, planned_start: '2026-01-01', planned_finish: '2026-12-01', weights: { civil: 100 } }],
  items: [{ id: 'i', station_id: 'st', discipline: 'civil', title: 'پی', unit: 'm3', qty: 200, weight: 1, planned_start: null, planned_finish: null }],
  logs: [{ station_id: 'st', item_id: 'i', qty: 50, first: '2026-02-01', at: '2026-03-01' }],
  sections: [sec('H1', 0, 30, 'accepted'), sec('H2', 30, 40, 'planned'), sec('H3', 40, 50, 'strength', true)],
  systems: [{ id: 'sys', code: 'SYS', name: 'قطعه', kind: 'pipeline', km_from: 0, km_to: 50, summary: {}, hydro: 2 }],
  checks: [{ id: 1, system_id: 'sys', mandatory: true, status: 'ok', priority: '' }], meetings: [{ id: 'm', system_id: 'sys', held_on: '2026-04-01' }],
}, '2026-06-01')
const of = (id) => w.find((x) => x.id === id)
assert.equal(of('st').approvedPct, 25); assert.deepEqual([of('st').firstDate, of('st').lastDate], ['2026-02-01', '2026-03-01'])
assert.equal(of('H1').approvedPct, 100); assert.equal(of('H2').approvedPct, 0); assert.equal(of('H2').firstDate, null); assert.ok(of('H3').approvedPct < 15)
// the system has all but its hydrotests: it is not ready, and never 100 without the certificate
assert.ok(of('sys').approvedPct > 0 && of('sys').approvedPct < 100)

const L = (targetType, targetId, x = {}) => ({ id: targetId, projectId: 'p', activityUid: 'u', targetType, targetId, needKind: 'start', needDate: null, note: '', share: null, ...x })
const src = { ...emptySources(), works: new Map(w.map((x) => [x.id, x])) }, act = (links) => integrateActivity('u', links, src, { today: '2026-06-01', forecastStart: null }).execApproved
// sections weigh by their length: 30 of 40 km accepted
assert.equal(act([L('ht_section', 'H1'), L('ht_section', 'H2')]), 75)
assert.equal(act([L('ht_section', 'H1', { share: 1 }), L('ht_section', 'H2', { share: 3 })]), 25 * 100 / 100)
assert.equal(act([L('sp_station', 'st')]), 25)
// live status takes them like approved work
const task = { id: 'a', uid: 'u', type: 'task', code: 'A', origDuration: 10, remDuration: null, plannedStart: '2026-05-01', plannedFinish: '2026-05-10', actualStart: null, actualFinish: null, pctComplete: null, budgetCost: 0 }
const live = applyLiveStatus([task], [L('ht_section', 'H1')], new Map([...src.works].map(([id, e]) => [id, e])), null).activities[0]
assert.equal(live.pctComplete, 100); assert.equal(live.actualFinish, '2026-05-09')
// the day the plan had as much done as is done now
const cal = { workDays: [0, 1, 2, 3, 4, 5, 6], holidays: [], exceptions: [] }, two = [task, { ...task, id: 'b', uid: 'v', plannedStart: '2026-05-11', plannedFinish: '2026-05-20' }]
assert.equal(earnedDate(two, 50, cal), '2026-05-10'); assert.equal(earnedDate(two, 100, cal), '2026-05-20'); assert.equal(earnedDate(two, null, cal), null)
console.log('schedule works: ok')
