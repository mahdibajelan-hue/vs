import assert from 'node:assert/strict'
import { designerHas, discsFor, ownerOf, stageOf, unmanned } from './routeCore.ts'
const pid = { id: 'd1', docNo: 'KS42-BD-PR-PID-001', title: 'P&ID', discipline: 'Process' }, bod = { id: 'd2', docNo: 'KS42-BD-PR-BOD-001', title: 'Basis', discipline: 'Process' }
const ex = (side, discipline, userId, lead = false, ok = true) => ({ side, discipline, userId, name: userId, lead, ok })
const r = { routes: { PID: ['Instrument', 'Process', 'Piping'], GEN: [] }, owners: new Map([['d2', { userId: 'z', name: 'z' }]]), experts: [ex('employer', 'Process', 'a', true), ex('employer', 'Instrument', 'b', false, false), ex('designer', 'Process', 'x'), ex('designer', 'Process', 'y', true), ex('designer', 'Piping', 'p')] }
assert.deepEqual(discsFor(pid, r.routes), ['Process', 'Instrument', 'Piping']); assert.deepEqual(discsFor(bod, r.routes), ['Process'])
assert.deepEqual(unmanned(pid, r), ['Instrument', 'Piping'], 'one has left the team, one was never named')
assert.equal(ownerOf(pid, r).userId, 'y'); assert.equal(ownerOf(bod, r).userId, 'z')
const c = (status, discipline) => ({ status, discipline })
assert.equal(designerHas('p', pid, [c('open', 'Piping')], r), true); assert.equal(designerHas('p', pid, [c('answered', 'Piping'), c('open', 'Civil')], r), false); assert.equal(designerHas('y', pid, [], r), true)
const T = '2026-12-23', m = (lead, doneAt, dueOn = '2026-12-30') => ({ lead, doneAt, dueOn }), at = (team, o = {}) => stageOf({ result: 'pending', received: true, today: T, team, ...o })
assert.equal(at([], { received: false }), 'receive'); assert.equal(at([]), 'decide'); assert.equal(at([m(true, null), m(false, null)]), 'review'); assert.equal(at([m(true, null), m(false, 'x')]), 'merge')
assert.equal(at([m(true, null), m(false, null, '2026-12-01')]), 'merge', 'an expert past the date holds nobody'); assert.equal(at([m(true, 'x'), m(false, null)]), 'decide'); assert.equal(at([m(false, 'x')]), 'decide'); assert.equal(at([], { result: 'commented' }), 'done')
console.log('routeCore ok')
