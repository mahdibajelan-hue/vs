import test from 'node:test'
import assert from 'node:assert/strict'
import { busyPoints, canAskWith, joinPlans, lookOf, nextStep, planDiff, planErrors, stageLook, stagesOf, visitMoves } from './model.ts'

const P = (no, stage, rule, x = {}) => ({ id: no, no, stage, stageTitle: `S${stage}`, title: `T${no}`, procedure: '', reference: '', criteria: '', frequency: '', remarks: '', m: 'H', c: '', t: rule, papers: [], release: false, rule, status: 'open', done_at: null, done_name: '', blockers: [], ...x })
test('a station is ready, locked, busy or done; the stage shows the worst of it', () => {
  const busy = new Set(['1.2'])
  const all = [P('1.1', '1', 'R', { status: 'passed' }), P('1.2', '1', 'H'), P('2.1', '2', 'W', { blockers: ['1.2'] }), P('2.2', '2', ''), P('3.1', '3', 'H', { release: true })]
  assert.deepEqual(all.map((p) => lookOf(p, busy)), ['passed', 'busy', 'locked', 'free', 'release'])
  assert.deepEqual(stagesOf(all).map((s) => [s.title, stageLook(s.points, busy)]), [['S1', 'busy'], ['S2', 'locked'], ['S3', 'release']])
  assert.equal(stageLook([P('9', '9', '')], busy), 'free')
})
test('a locked station joins a request only together with everything before it', () => {
  const a = P('1', '1', 'H'), b = P('2', '2', 'H', { blockers: ['1'] }), c = P('3', '3', 'H', { blockers: ['1', '2'] }), none = new Set()
  assert.equal(canAskWith(b, [], [a, b, c], none), false)
  assert.equal(canAskWith(b, [a], [a, b, c], none), true)
  assert.equal(canAskWith(c, [a], [a, b, c], none), false)
  assert.equal(canAskWith(b, [a], [a, b, c], new Set(['1'])), false)
})
test('each side is offered its own step', () => {
  const v = (status, x = {}) => ({ status, mode: 'visit', point: 'hold', analysed_by: 'u2', wanted_on: '2026-01-10', ...x }), t = '2026-01-20'
  assert.deepEqual(visitMoves(v('requested'), ['consultant'], 'u', t), ['assign', 'return', 'cancel']) // a Hold has no shortcut, however late
  assert.equal(visitMoves(v('requested', { point: 'witness' }), ['consultant'], 'u', '2026-01-05').includes('review'), false)
  assert.equal(visitMoves(v('assigned', { point: 'witness' }), ['consultant'], 'u', t)[0], 'review')
  assert.equal(visitMoves(v('requested', { mode: 'docs', point: 'review' }), ['consultant'], 'u', t)[0], 'review')
  // the contractor calls the inspector: the consultant has a copy to answer and nothing to send back
  const own = { arranger: 'contractor', attend: null }
  assert.deepEqual(visitMoves(v('requested', own), ['consultant'], 'u', t), ['cancel'])
  assert.deepEqual(visitMoves(v('requested', own), ['contractor'], 'u', t), ['assign', 'fix', 'cancel'])
  assert.deepEqual(visitMoves(v('assigned', own), ['consultant'], 'u', t), ['attend'])
  assert.deepEqual(visitMoves(v('assigned', own), ['contractor'], 'u', t), ['assign', 'cancel'])
  assert.deepEqual(visitMoves(v('reported', own), ['consultant'], 'u', t), ['analyse', 'back'])
  assert.deepEqual(visitMoves(v('requested', { ...own, mode: 'docs', point: 'review' }), ['consultant'], 'u', t), ['review', 'return', 'cancel'])
  assert.deepEqual(visitMoves(v('analysed'), ['employer'], 'u2', t), [])
  assert.deepEqual(visitMoves(v('analysed'), ['employer'], 'u3', t), ['decide'])
  assert.deepEqual(visitMoves(v('assigned'), ['contractor'], 'u', t), [])
})
test('open visits and waivers keep their stations busy', () => {
  assert.deepEqual([...busyPoints({ visits: [{ status: 'closed', point_ids: ['a'] }, { status: 'reported', point_ids: ['b'] }], waivers: [{ status: 'supported', point_id: 'c' }, { status: 'refused', point_id: 'd' }] })], ['b', 'c'])
})
test('two revisions are compared station by station, and a bad plan is told where', () => {
  assert.deepEqual(planDiff([P('1', '1', 'H'), P('2', '2', 'W')], [P('1', '1', 'H', { criteria: 'x' }), P('3', '3', 'R')]).map((d) => [d.no, d.what, d.fields]), [['1', 'changed', ['معیار پذیرش']], ['3', 'new', []], ['2', 'gone', []]])
  assert.deepEqual(planErrors([P('1', '1', 'H'), P('1', '', 'H', { title: ' ' })]).map(([r]) => r), [1, 1, 1])
})
test('the file says what comes next and whose turn it is', () => {
  const plan = (points) => ({ id: 'i', rev: 0, status: 'approved', points })
  const d = (x) => ({ status: 'open', itps: [plan([P('1', '1', 'H')])], visits: [], waivers: [], remarks: [], releases: [], gaps: [], released: 0, qty: 1, percent: 40, book_locked: false, ...x })
  const who = (x) => nextStep(d(x)).who, passed = [plan([P('1', '1', 'H', { status: 'passed' })])]
  assert.equal(who({ itps: [] }), 'پیمانکار')
  assert.equal(who({ itps: [{ id: 'x', rev: 0, status: 'reviewed', points: [] }] }), 'کارفرما')
  assert.equal(who({}), 'پیمانکار')
  assert.equal(who({ visits: [{ req_no: 'R', status: 'assigned', point_ids: [] }] }), 'بازرس')
  assert.equal(who({ waivers: [{ status: 'supported', item_no: '1' }] }), 'مدیر پروژهٔ کارفرما')
  assert.equal(who({ itps: passed, remarks: [{ status: 'answered', kind: 'comment' }] }), 'مشاور')
  assert.equal(who({ itps: passed }), 'بازرس')
  assert.equal(nextStep(d({ itps: passed, released: 1, percent: 100 })).tab, 'book')
})
test('the plan of the coating goes after the plan of the pipe without mixing their numbers', () => {
  const both = joinPlans(joinPlans([P('1', '1', 'H')], [P('1', '1', 'W'), P('2.1', '2', 'R')]), [P('1', '1', 'R')])
  assert.deepEqual(both.map((p) => [p.stage, p.no]), [['1', '1'], ['B1', 'B1'], ['B2', 'B2.1'], ['C1', 'C1']])
  assert.deepEqual(planErrors(both), [])
})
