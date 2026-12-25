import assert from 'node:assert/strict'
import { decisions, landOf, measured, oldestSource, verdictOf } from './landModel.ts'

const sg = (id, category, severity, due = null) => ({ id, category, severity, due, title: id, subject: '' })
const today = '2026-12-25'
// domains fill the circle once; every hill stays inside its own slice and on the table
const many = [...Array.from({ length: 70 }, (_, i) => sg('r' + i, 'risk', i < 6 ? 'critical' : 'medium')), sg('g', 'gate', 'critical'), sg('m', 'milestone', 'low')]
const land = landOf(many)
assert.deepEqual(land.map((d) => [d.key, d.count, d.critical]), [['risk', 70, 6], ['gate', 1, 1], ['milestone', 1, 0]])
land.forEach((d, i) => { const to = land[i + 1]?.from ?? Math.PI * 2; for (const h of d.hills) { const a = (Math.atan2(h.y, h.x) + Math.PI * 2) % (Math.PI * 2); assert.ok(a >= d.from && a <= to, d.key); assert.ok(Math.hypot(h.x, h.y) < .85) } })
assert.deepEqual(landOf([]), [])
// severity first, then missed deadlines, then what has happened before what may happen
assert.deepEqual(decisions([sg('risk', 'risk', 'critical'), sg('high-late', 'issue', 'high', '2026-01-01'), sg('gate', 'gate', 'critical'), sg('late', 'issue', 'critical', '2026-12-01'), sg('later', 'change', 'critical', '2026-10-01'), sg('mile', 'milestone', 'low', '2026-01-01')], today).map((s) => s.id), ['later', 'late', 'gate', 'risk', 'high-late', 'mile'])

const data = (o = {}) => ({ live: true, availability: 'ready', signals: [], epc: null, schedule: null, costIndex: null, hasPlan: false, kpi: { progressActual: 0, progressPlanned: 0 }, ...o })
const epc = (e, p, c) => [{ key: 'engineering', pct: e[0], plannedPct: e[1] }, { key: 'procurement', pct: p[0], plannedPct: p[1] }, { key: 'construction', pct: c[0], plannedPct: c[1] }]
const v = verdictOf(data({ epc: epc([70, 87], [60, 71], [8, 62]) }))
assert.equal(`${v.strong} ${v.rest}`, 'ساخت پروژه را عقب نگه داشته است')
assert.match(v.detail, /۸٪.*۶۲٪.*مهندسی و کالا فاصلهٔ کمتری دارند/)
assert.equal(verdictOf(data({ epc: epc([80, 87], [70, 71], [60, 62]), schedule: { contractorDelay: null, baselineSlip: 28 } })).strong, '۲۸ روز')
assert.equal(verdictOf(data({ costIndex: .5 })).strong, 'هزینه')
assert.equal(verdictOf(data({ signals: [sg('a', 'risk', 'critical')] })).strong, '۱ مورد بحرانی')
assert.equal(verdictOf(data({ hasPlan: true, contract: {} })).tone, 'ok')
// an empty project is not called healthy
assert.match(verdictOf(data({ hasPlan: true })).rest, /هنوز داده‌ای/)
assert.equal(measured(data()), false)
// nothing reassuring is said about data that could not be read
assert.equal(verdictOf(data({ availability: 'error' })).tone, 'none')
assert.equal(verdictOf(data({ availability: 'partial', hasPlan: true })).tone, 'warn')
assert.deepEqual(oldestSource({ metrics: { a: { source: 'برنامه', state: 'ready', asOf: '2026-10-16' }, b: { source: 'سلامت · بُعد', state: 'ready', asOf: '2026-12-20' }, c: { source: 'x', state: 'error', asOf: '2020-01-01' } } }, today), { source: 'برنامه', days: 70 })
assert.equal(oldestSource({ metrics: undefined }, today), null)
