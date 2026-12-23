import assert from 'node:assert/strict'
import { DEFAULT_RULE, dayCounter, forLens, ruleOf, timeReport, turnsOf, workRows } from './turnCore.ts'

const cal = dayCounter({ ...DEFAULT_RULE, mode: 'calendar' }), work = dayCounter(DEFAULT_RULE)
// 2026-12-19 is a Saturday: a week later five working days have passed
assert.equal(cal('2026-12-19', '2026-12-26'), 7); assert.equal(work('2026-12-19', '2026-12-26'), 5)
assert.equal(work('2026-12-23', '2026-12-26'), 1, 'Wednesday to Saturday'); assert.equal(work('2026-12-23', '2026-12-23'), 0)
// Nowruz: 1–4 and 12–13 Farvardin do not count; a day the project entered does not either
assert.equal(work('2026-03-20', '2026-03-25'), 1, '1405/01/05 is a Wednesday'); assert.equal(dayCounter({ ...DEFAULT_RULE, off: ['2026-12-20'] })('2026-12-19', '2026-12-26'), 4)

let n = 0
const cyc = (seq, on, result = 'pending', back = null, rev = 'ABCD'[seq - 1]) => ({ id: `c${++n}`, seq, rev, purpose: 'IFA', submittedOn: on, result, resultOn: back })
const doc = (id, cycles, o = {}) => ({ id, projectId: 'p', docNo: id, title: id, discipline: 'Piping', status: cycles.length ? 'pending_approval' : 'required', weight: 1, cycles, plannedPrepared: null, ...o })
const T = '2026-12-31', lim = { employer: 15, designer: 15 }
const a = doc('a', [cyc(1, '2026-11-01', 'commented', '2026-11-11'), cyc(2, '2026-12-01', 'approved', '2026-12-06')]) // 10 · 20 · 5
const b = doc('b', [cyc(1, '2026-12-01', 'rejected', '2026-12-05')]) // 4 · open 26
const c = doc('c', [cyc(1, '2026-12-20')]), w = doc('w', [cyc(1, '2026-12-01', 'withdrawn')], { status: 'in_preparation', plannedPrepared: '2026-12-26' }), z = doc('z', [], { plannedPrepared: '2027-01-10' }), y = doc('y', [])
assert.deepEqual(turnsOf(a, T).map((t) => [t.party, t.rev, t.round, cal(t.from, t.to)]), [['employer', 'A', 1, 10], ['designer', 'A', 1, 20], ['employer', 'B', 2, 5]])
// on an earlier day the later answer is not known
assert.deepEqual(turnsOf(a, '2026-11-20').map((t) => [t.party, t.to]), [['employer', '2026-11-11'], ['designer', null]])

const rows = workRows([a, b, c, w, z, y], T, cal, lim, () => '2026-12-01')
assert.deepEqual(rows.map((r) => [r.doc.id, r.list, r.days, r.left]), [['b', 'designer', 26, -11], ['w', 'todo', 30, -5], ['c', 'employer', 11, 4], ['z', 'todo', 30, 10], ['y', 'todo', 30, null]], 'the least time left first, no deadline last; an approved document is in no list')

assert.deepEqual(workRows([a], T, cal, lim, () => null, new Map([['a', '2026-12-21']])).map((r) => [r.list, r.days, r.left]), [['designer', 10, 5]], 'an approved document reopened by a changed source')
assert.deepEqual(['contractor', 'consultant', 'manager', 'employer'].map((l) => forLens(rows, l).map((r) => r.doc.id).join('')), ['bwz', 'c', 'bw', ''])
assert.deepEqual(ruleOf({ bdReplyDays: 10, bdDayMode: 'calendar' }), { rule: { mode: 'calendar', week: [0, 1, 2, 3, 4], off: [] }, lim: { employer: 15, designer: 10 } })

const r = timeReport([a, b, c, w, z], null, T, cal, lim, (d) => d.discipline)
assert.equal(r.employer.closed, 3); assert.equal(Math.round(r.employer.mean * 100), 633); assert.equal(r.employer.inTime, 1); assert.equal(r.employer.total, 10 + 5 + 4 + 11); assert.equal(r.employer.open, 1)
assert.equal(r.designer.closed, 1); assert.equal(r.designer.mean, 20); assert.equal(r.designer.inTime, 0); assert.equal(r.designer.total, 46); assert.equal(r.designer.perDoc, 23); assert.equal(r.designer.openLate, 1); assert.equal(r.designer.over, 5 + 11); assert.equal(r.employer.over, 0)
assert.deepEqual(r.late.map((x) => [x.turn.doc.id, x.over]), [['b', 11]]); assert.deepEqual(r.docs.map((x) => [x.doc.id, x.employer, x.designer, x.now]), [['a', 15, 20, 'done'], ['b', 4, 26, 'designer'], ['c', 11, 0, 'employer']])
assert.deepEqual(r.approved, { n: 1, submissions: 2, days: 35, first: 0 })
// a period: only the turns that ended in it make the mean, and only the days inside it are added up
const p = timeReport([a, b, c], '2026-12-01', T, cal, lim, (d) => d.discipline)
assert.equal(p.employer.closed, 2); assert.equal(p.employer.mean, 4.5); assert.equal(p.designer.closed, 1); assert.equal(p.designer.total, 0 + 26); assert.equal(p.byRound.length, 2); assert.deepEqual(p.byMonth.map((m) => [m.nE, m.nD]), [[2, 1]])
console.log('turnCore ok')
