import assert from 'node:assert/strict'
import { lateness, roadOf } from './road.ts'
import { areaOf } from '../../risk/desk/areas.ts'
import { seats } from '../../stakeholders/desk/seats.ts'
const i = (id, stage, severity, due, o = {}) => ({ id, stage, severity, priority: 'low', status: 'open', deadlineDate: due, resolveDueDate: null, ...o })
const r = roadOf([i('a', 'registered', 'low', '2026-11-20'), i('b', 'returned', 'critical', '2026-09-01'), i('c', 'reopened', 'high', '2026-12-30'), i('d', 'closed', 'high', '2026-01-01'), i('e', 'cancelled', 'high', '2026-01-01')],
  [{ id: 't', issueId: 'b', status: 'in_progress', executorId: 'u' }, { id: 'u', issueId: 'a', status: 'cancelled', executorId: 'u' }], '2026-12-01')
const step = (k) => r.steps.find((s) => s.key === k)
assert.equal(r.stones.length, 3); assert.equal(r.cleared, 1); assert.equal(r.stones[0].i.id, 'b', 'the most serious first')
assert.equal(step('in_progress').stones.length, 1, 'sent back = being worked on'); assert.equal(step('in_progress').busy, true); assert.equal(step('in_progress').critical, 1); assert.equal(step('in_progress').stones[0].days, 91)
assert.equal(step('analysis').stones[0].i.id, 'c'); assert.equal(step('analysis').late, 0); assert.equal(step('registered').stones[0].tasks.length, 0, 'a cancelled action is none')
assert.equal(r.steps.reduce((n, s) => n + s.stones.length, 0), r.stones.length, 'every open issue stands somewhere')
assert.deepEqual([0, 1, 30, 31, 60, 61].map(lateness), [0, 1, 1, 2, 2, 3])
const cats = [{ key: 'proc_longlead', parentKey: 'procurement' }, { key: 'x', parentKey: 'x' }]
assert.equal(areaOf('proc_longlead', cats), 'supply'); assert.equal(areaOf('cost', cats), 'money'); assert.equal(areaOf('hse', cats), 'build'); assert.equal(areaOf('x', cats), 'build', 'a circle in the categories ends')
for (const n of [0, 1, 2, 5, 16, 22]) { const l = Array.from({ length: n }, (_, k) => k), s = seats(l); assert.deepEqual([...s].sort((a, b) => a - b), l, `everyone has one seat (${n})`); assert.ok(s.slice(n - Math.ceil(n / 2)).every((x) => x < Math.ceil(n / 2)), 'the first ones in front') }
console.log('risk, stakeholders and issues desks: ok')
