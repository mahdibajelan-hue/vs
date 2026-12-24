import assert from 'node:assert/strict'
import { reachP, scopeP, rateTo } from './materialSource.ts'

const to = '2026-10-22'
const mat = (id, x = {}) => ({ id, code: id, title: id, unit: 'EA', groupId: null, groupTitle: '', qty: 100, unitPrice: 7, currency: 'IRR', fxRate: 1, ...x })
const src = (x) => ({ materials: [mat('m')], orders: [], shipments: [], receipts: [], stages: [], ...x })
const line = (qty, condition = 'ok', inspection = 'accepted') => ({ materialId: 'm', qty, condition, inspection })
const order = (x = {}, l = {}) => ({ status: 'issued', date: '2026-01-01', currency: 'IRR', lines: [{ materialId: 'm', qty: 100, unitPrice: 10, ...l }], ...x })
const at = (r, k, id = 'm') => r.qtyAt.get(id)?.[k] ?? 0

// goods at site: only a signed MRS pays, and only its sound, accepted lines
const lines = [line(60), line(10, 'damaged'), line(5, 'shortage', 'pending'), line(8, 'ok', 'rejected'), line(4, 'ok', 'quarantine'), line(3, 'ok', 'pending')]
const signed = reachP(src({ receipts: [{ date: '2026-10-01', mrsDate: '2026-10-10', lines }] }), to, 'IRR')
assert.equal(at(signed, 'site_receipt'), 60); assert.equal(at(signed, 'entry_inspection'), 60); assert.equal(signed.warnings.length, 0)
const unsigned = reachP(src({ receipts: [{ date: '2026-10-01', mrsDate: null, lines }] }), to, 'IRR')
assert.equal(at(unsigned, 'site_receipt'), 0); assert.equal(at(unsigned, 'entry_inspection'), 0); assert.equal(unsigned.warnings.length, 1)
// signed after the period: next month's money
assert.equal(at(reachP(src({ receipts: [{ date: '2026-10-01', mrsDate: '2026-10-25', lines }] }), to, 'IRR'), 'site_receipt'), 0)
// an approved package stage does not stand in for the MRS
const st = (stage, qty = 100) => ({ materialId: 'm', stage, status: 'approved', approvedAt: '2026-10-05T10:00:00Z', qty })
const viaStage = reachP(src({ orders: [order()], stages: [st('site_receipt'), st('entry_inspection'), st('manufacturing', 40)] }), to, 'IRR')
assert.equal(at(viaStage, 'site_receipt'), 0); assert.equal(at(viaStage, 'entry_inspection'), 0); assert.equal(at(viaStage, 'manufacturing'), 40)

// drafts and cancelled orders: no quantity, no price, no backing for a stage approved earlier
for (const status of ['draft', 'cancelled']) {
  const r = reachP(src({ orders: [order({ status }, { unitPrice: 999 })], stages: [st('po_issue'), st('manufacturing')] }), to, 'IRR')
  assert.equal(at(r, 'po_issue'), 0, status); assert.equal(at(r, 'manufacturing'), 0, status); assert.equal(r.items[0].unitPrice, 7, status)
}
assert.equal(reachP(src({ orders: [order(), order({ status: 'cancelled' }, { unitPrice: 999 })] }), to, 'IRR').items[0].unitPrice, 10)

// currency: a euro order becomes rials with the item's rate; without a rate it is left out and reported
const eur = (fxRate) => [mat('m', { currency: 'EUR', fxRate })]
assert.equal(reachP(src({ materials: eur(500000), orders: [order({ currency: 'EUR' })] }), to, 'IRR').items[0].unitPrice, 5000000)
assert.equal(reachP(src({ materials: eur(500000) }), to, 'IRR').items[0].unitPrice, 3500000, 'item price, no order')
const bad = reachP(src({ materials: eur(1), orders: [order({ currency: 'EUR' })] }), to, 'IRR')
assert.equal(bad.items[0].unitPrice, 0); assert.equal(bad.warnings.length, 1)
assert.equal(reachP(src({ materials: eur(500000), orders: [order({ currency: 'EUR' })] }), to, 'EUR').items[0].unitPrice, 10, 'euro contract')
assert.equal(rateTo('USD', { currency: 'EUR', fxRate: 500000 }, 'IRR'), null)
assert.equal(reachP(src({ materials: eur(500000), orders: [order()] }), to, 'IRR').warnings.length, 1, 'foreign item ordered in rials is reported')

// scope: what another contract chose is not billed twice
const pk = [{ id: 'A', materialIds: ['m1', 'm2'] }, { id: 'B', materialIds: ['m2', 'm3'] }]
const cs = (a, b) => [{ id: 'c1', no: '1', packages: a }, { id: 'c2', no: '2', packages: b }]
const open = scopeP('c1', cs(null, ['B']), pk)
assert.deepEqual(['m1', 'm2', 'm3', 'm9'].filter(open.has), ['m1', 'm9']); assert.equal(open.warnings.length, 1)
const own = scopeP('c1', cs(['A'], ['B']), pk)
assert.deepEqual(['m1', 'm2', 'm3'].filter(own.has), ['m1', 'm2']); assert.equal(own.warnings.length, 1)
assert.equal(scopeP('c1', [{ id: 'c1', no: '1', packages: null }], pk).warnings.length, 0, 'the only contract bills everything')
console.log('statements/material source: ok')
