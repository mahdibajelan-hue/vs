import assert from 'node:assert/strict'
import { analyze } from '../lib/kpis.ts'
import { crossingState } from '../lib/facilities.ts'
import { heirOf, outsideRoute } from '../lib/extent.ts'
import { withLedger } from '../lib/ledger.ts'
import { makeStages, REGULAR_ORDER } from '../lib/workflow.ts'
import { conflictsOf, frontsOf } from '../lib/plan.ts'
import { activityName, freeUntil, headline, pins, reasonOf, standingOf, stepsOf, todos } from './corridorModel.ts'

const T = '2026-12-26', owner = (o = {}) => ({ id: 'o', parcelId: '', name: 'الف', contact: '', sharePct: 100, agreement: 'agreed', estAmount: null, finalAmount: 100, payment: 'unpaid', released: false, notes: '', ...o })
const mk = (code, a, b, o = {}, done = []) => ({ id: code, code, title: '', kind: 'route', stationType: '', kmStart: a, kmEnd: b, landType: 'agricultural', ownershipClass: 'private', ownerCountEst: 1, ownerKnown: true, custodian: '', disputeProbability: 0, complexity: 1, estDurationDays: null, flags: {}, acquisitionRoute: 'normal', legal: {}, priceException: null, owners: [], docs: [], plots: [], ...o, stages: makeStages().map((s) => (done.includes(s.key) ? { ...s, status: 'done', actualDate: '2026-06-01' } : s)) })
const ALL = REGULAR_ORDER, A9 = ['art9_necessity', 'art9_minutes', 'art9_possession'], act = [{ id: 'c', key: 'clearing', name: 'Clearing', kmStart: 0, kmEnd: 10, startDate: '2026-12-01', endDate: '2027-02-01', sequence: 1 }]
const P = [
  mk('A', 0, 2, {}, ALL),
  mk('B', 2, 3, { owners: [owner()] }, ALL.slice(0, 10)),
  mk('C', 3, 4, { acquisitionRoute: 'art9', owners: [owner()], legal: { stayOrderDate: '2026-10-23' } }, A9),
  mk('D', 4, 5, { landType: 'unknown', ownershipClass: 'unknown', ownerCountEst: 0, ownerKnown: false }),
  mk('E', 5, 10, {}, ALL),
]
const pay = [{ parcelId: 'B', category: 'owner', payee: 'الف', amount: 100, paidDate: '2026-11-01' }]
const rows = analyze(withLedger(P, pay), act, T, { bufferDays: 30, horizonDays: 90 }), by = Object.fromEntries(rows.map((r) => [r.parcel.code, r]))

// 1. every owner paid, last steps not recorded: said, and what recording them would open
assert.equal(by.B.paidClosed, true); assert.equal(by.A.paidClosed, false)
assert.equal(analyze(P, act, T, { bufferDays: 30, horizonDays: 90 })[1].paidClosed, false, 'an unpaid owner')
assert.equal(freeUntil(rows, 0), 2); assert.equal(freeUntil(rows, 0, new Set(['B'])), 3)
assert.equal(freeUntil([by.E], 0), 0, 'a gap in the parcels is not free land')
const L = todos({ rows, crossings: [], startKm: 0, today: T })
assert.equal(L[0].key, 'paid'); assert.match(L[0].note, /کیلومتر ۳ آزاد/)
// 2. a court stay: not free, no date, a conflict with the programme
assert.equal(by.C.early.state, 'stopped'); assert.equal(by.C.released, false); assert.equal(standingOf(by.C), 'stuck')
assert.ok(conflictsOf(rows).some((c) => c.a.parcel.code === 'C' && c.stopped)); assert.ok(frontsOf(rows, T).some((f) => f.stopped)); assert.equal(by.C.forecast.probability, 100)
assert.deepEqual(stepsOf(by.C.parcel, false).steps.map((s) => s.key), [...A9, 'payment']); assert.match(reasonOf(by.C, T), /دادگاه/)
// 3. recorded beyond the ends of the route, and payments that follow a new cut
const route = { startKm: 0, totalKm: 6 }, cross = [{ id: 'x', code: 'X', name: 'جاده', km: 7.5 }, { id: 'y', code: 'Y', name: 'رود', km: 6 }]
assert.deepEqual(outsideRoute({ route, parcels: P, crossings: cross, activities: act }).map((x) => x.id), ['E', 'x', 'c'])
assert.deepEqual(outsideRoute({ route: { startKm: 0, totalKm: 10 }, parcels: P, crossings: cross, activities: act }), [])
assert.equal(heirOf({ kmStart: 2, kmEnd: 3 }, P).code, 'B'); assert.equal(heirOf({ kmStart: 40, kmEnd: 41 }, P).code, 'E'); assert.equal(heirOf({ kmStart: 0, kmEnd: 1 }, []), null)
// 4. unknown land is not «of low importance», least of all when it should have begun
assert.equal(by.D.assessed, false); assert.equal(by.D.early.state, 'action_required'); assert.ok(['high', 'critical'].includes(by.D.crit.level)); assert.equal(by.D.crit.factors[0].key, 'late_start')
assert.equal(by.A.crit.score, 0, 'free land carries no late start')
// the page's words
const say = (r, a = act) => { const h = headline({ rows: r, startKm: 0, endKm: 10, activities: a, crossings: [], today: T }); return h.before + h.strong + h.after }
assert.match(say(rows), /^زمین تا کیلومتر ۲ آزاد است؛ طبق برنامه، پاک‌سازی مسیر باید امروز در کیلومتر/); assert.match(say([]), /تقسیم نشده/); assert.match(say(rows.filter((r) => r.parcel.code === 'D')), /^هیچ زمینی/)
assert.equal(say([{ ...by.A, parcel: { ...by.A.parcel, kmEnd: 10 } }]), 'همهٔ زمین‌های مسیر آزاد است'); assert.equal(say(rows, []), 'زمین تا کیلومتر ۲ آزاد است')
assert.equal(activityName({ name: 'جوشکاری (Welding)' }), 'جوشکاری'); assert.equal(activityName({ name: 'Welding' }), 'جوشکاری')
const X = pins(rows, 0, 10); assert.deepEqual(X.map((p) => p.parcelId), ['C', 'D']); assert.notEqual(X[0].below, X[1].below, 'neighbours stand on two sides')
assert.ok(new Set(L.map((t) => t.key)).size === L.length && typeof crossingState === 'function')
console.log('landacq/corridor ok')
