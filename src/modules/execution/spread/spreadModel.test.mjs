import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CREWS, crewLine, crewOf, DAY_STEPS, headline, jointFacts, minuteFacts, sectionRows, STEPS } from './spreadModel.ts'
// no step of the workbench is lost: each of the 23 belongs to one crew, or to the day, exactly once — and the page has the same list
const under = [...DAY_STEPS, ...CREWS.flatMap((c) => c.steps)]
assert.equal(STEPS.length, 23); assert.deepEqual([...under].sort(), [...STEPS].sort()); assert.equal(CREWS.length, 9)
const page = readFileSync(new URL('../pages/LineWorkspace.tsx', import.meta.url), 'utf8')
assert.deepEqual([...page.slice(page.indexOf('const MODES'), page.indexOf('const TARGET')).matchAll(/\{ id: '(\w+)', form/g)].map((m) => m[1]), [...STEPS])
assert.equal(crewOf('rtrep'), 'rt'); assert.equal(crewOf('site'), null)

const P = (i) => ({ key: `P${i}`, raw: `P${i}`, km: i * .012, lengthM: 12 }), J = (no, o) => ({ sec: '1', no, before: 'a', after: 'b', welded: false, requested: false, rtOk: false, rtRep: false, repaired: false, coated: false, ...o })
const js = [J('W1', { welded: true, requested: true, rtOk: true, coated: true }), J('W2', { welded: true, requested: true, rtRep: true }), J('W3'), J('W4')], lost = J('W9')
const v = { sec: 1, fromKm: 0, toKm: 1, pipes: [0, 1, 2, 3, 4].map(P), slots: js.map((joint, i) => ({ before: P(i), after: P(i + 1), km: (i + 1) * .012, sec: 1, kind: 'done', joint })), stats: { slots: 4, fitted: 4, welded: 2, rtOk: 1, coated: 1 } }
const low = [{ from: 0, to: .03 }], f = jointFacts([v], [...js, lost, lost], low)
assert.deepEqual([f.toWeld, f.repair, f.buried, f.lost], [2, 1, 1, ['W9']]); assert.deepEqual(f.weldIn, [{ sec: 1, n: 2, from: 'W3', to: 'W4' }])
const [row] = sectionRows([v, { ...v, sec: 2, pipes: [] }], low, [{ layer: 'sand', from: 0, to: .06, rejected: false }, { layer: 'backfill', from: 0, to: .06, rejected: true }])
assert.deepEqual(row.cells.map((c) => Math.round(c.v * 100)), [100, 100, 50, 25, 25, 50, 100, 0]); assert.equal(row.cells[2].n, 2); assert.equal(row.cells[3].bad, true); assert.equal(row.cells[3].step, 'repair')
const R = (id, status, d, formKey = 'welding') => ({ id, status, formKey, reportNo: id, reportDate: d, front: '' })
const m = minuteFacts([R('b', 'draft', '2026-05-02'), R('a', 'returned', '2026-05-01'), R('e', 'draft', '2026-05-01'), R('s', 'submitted', '2026-05-01'), R('k', 'approved', '2026-05-01'), R('x', 'draft', '2026-05-01', 'pqr')], (id) => (id === 'a' || id === 'b' ? [1] : []), () => false, new Set(['welding']))
assert.deepEqual([m.unsent.map((x) => x.id), m.empty, m.waiting], [['a', 'b'], 1, 1])
assert.equal(crewLine('weld', { weld: 10 }, 0, null).text, '۱۰ منتظر جوش'); assert.equal(crewLine('weld', { weld: 8 }, 2, null).text, '۲ ردیف امروز، ۸ مانده'); assert.equal(crewLine('route', {}, 0, '۱۲ آذر').text, 'آخرین ثبت: ۱۲ آذر'); assert.equal(crewLine('coat', {}, 0, null).text, 'هنوز ثبتی ندارد')
assert.match(headline(f, 0, true).rest, /چرخهٔ تعمیر/); assert.match(headline({ toWeld: 0, repair: 0 }, 0, false).strong, /هنوز/)
console.log('spread: ok')
