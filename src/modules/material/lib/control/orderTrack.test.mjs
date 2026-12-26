import assert from 'node:assert/strict'
import { buildTrack, free, skips, TRACK_STEPS } from './orderTrack.ts'
import { resolvePlace } from './nav.ts'

// ---- places that moved ----
assert.deepEqual(resolvePlace('packages', 'factory'), { tab: 'packages', sub: 'files' })
assert.deepEqual(resolvePlace('stock', 'receiving'), { tab: 'receive', sub: 'receiving' })
assert.deepEqual(resolvePlace('consumption'), { tab: 'use', sub: 'usage' }); assert.deepEqual(resolvePlace('balance'), { tab: 'use', sub: 'balance' })
assert.deepEqual(resolvePlace('packages', 'orders'), { tab: 'packages', sub: 'orders' }); assert.deepEqual(resolvePlace('stock'), { tab: 'stock' })

const base = (o = {}) => ({
  purchaseOrders: [{ id: 'P', poNumber: 'PO-1', poDate: '2026-01-01', status: 'issued', packageId: 'k1' }],
  poLines: [{ id: 'l1', poId: 'P', materialId: 'm', quantityOrdered: 100, plannedDeliveryDate: '2026-05-01' }],
  manufacturing: [], inspections: [], releaseNotes: [], releaseLines: [], shipments: [], shipmentLines: [], warehouseReceipts: [], warehouseLines: [],
  items: [{ id: 'i1', packageId: 'k0', materialId: 'm' }, { id: 'i2', packageId: 'k1', materialId: 'm' }], stages: [], today: '2026-05-11', ...o,
})
const one = (o) => { const t = buildTrack(base(o)); return { t, o: t.orders[0], l: t.orders[0].lines[0] } }

let r = one({})
assert.equal(r.o.step, 'manufacturing'); assert.equal(r.o.late, 10); assert.equal(r.o.lateWhat, 'تحویل')
// 80 of 100 made: part of the step, and only that much is free for the next one
const made = { manufacturing: [{ poLineId: 'l1', status: 'in_progress', readyQty: 80, plannedReadyDate: '2026-04-01' }] }
r = one(made)
assert.deepEqual([r.o.step, r.o.steps[0].share, free(r.l, 'inspection')], ['manufacturing', 0.8, 80]); assert.equal(r.o.lateWhat, 'ساخت')
assert.equal(skips(r.l, 'inspection', 81), 'manufacturing'); assert.equal(skips(r.l, 'inspection', 80), null)
assert.equal(r.t.stageReal({ id: 'i2', materialId: 'm' }, 'manufacturing'), 80); assert.equal(r.t.stageReal({ id: 'i1', materialId: 'm' }, 'manufacturing'), 0, 'the item of its own package'); assert.equal(r.t.stageReal({ id: 'i2', materialId: 'm' }, 'rfq'), null)
// two kinds of visit to the same goods are not twice the goods; an open request is no result
const ins = (point, qty, x = {}) => ({ id: point + qty, poId: 'P', point, status: 'closed', decision: 'release', items: [{ materialId: 'm', qty }], ...x })
r = one({ inspections: [ins('witness', 50), ins('final', 60), ins('final', 20), ins('final', 9, { status: 'requested', decision: null })] })
assert.equal(r.l.done.inspection, 80)
// the visits of a goods' file are many for the same goods: they count once, with the release note that came out of the file
r = one({ inspections: [ins('hold', 40, { dossierId: 'd' }), ins('witness', 40, { dossierId: 'd' })], releaseNotes: [{ id: 'n', poId: 'P', dossierId: 'd' }], releaseLines: [{ releaseId: 'n', materialId: 'm', quantityReleased: 30 }] })
assert.deepEqual([r.l.done.inspection, r.l.done.release], [30, 30])
// a planned shipment has not left; goods that went on leave the step that nobody recorded marked, not blocking
const ship = (status, qty, x = {}) => ({ shipments: [{ id: 's', status, eta: '2026-05-05', ata: null }], shipmentLines: [{ id: 'sl', shipmentId: 's', materialId: 'm', quantityShipped: qty, poId: 'P', ...x }] })
r = one(ship('planned', 100)); assert.equal(r.l.done.shipping, 0); assert.equal(r.o.step, 'manufacturing')
r = one(ship('in_transit', 100)); assert.equal(r.o.step, 'site_receipt'); assert.ok(r.o.steps[0].skipped && r.o.steps[0].state === 'done'); assert.equal(r.o.late, 10)
r = one(ship('in_transit', 100, { poId: null })); assert.equal(r.t.unlinked.length, 1); assert.equal(r.l.done.shipping, 0)
r = one(ship('in_transit', 100, { poId: null, employerItemId: 'e' })); assert.equal(r.t.unlinked.length, 0)
// the receipt of a shipment finds its order; a shortage never came, damaged goods came but were not accepted
const wh = (qty, o = {}) => ({ id: 'w' + qty, receiptId: 'r', materialId: 'm', quantityReceived: qty, condition: 'ok', inspectionStatus: 'accepted', ...o })
const got = { ...ship('delivered', 100), warehouseReceipts: [{ id: 'r', shipmentId: 's', poId: null, mrsDate: null }], warehouseLines: [wh(90), wh(5, { condition: 'damaged' }), wh(5, { condition: 'shortage' })] }
r = one(got); assert.deepEqual([r.l.done.site_receipt, r.l.done.entry_inspection, r.l.done.mrs, r.o.step], [95, 90, 0, 'site_receipt'])
r = one({ ...got, warehouseLines: [wh(100)] }); assert.equal(r.o.step, 'mrs'); assert.equal(r.o.late, 0)
r = one({ ...got, warehouseLines: [wh(100)], warehouseReceipts: [{ id: 'r', shipmentId: 's', poId: null, mrsDate: '2026-05-10' }] }); assert.equal(r.o.step, null); assert.ok(r.o.closed)
// a step that does not apply to the goods is not on the way
const off = ['inspection', 'release'].map((k) => ({ itemId: 'i2', stageKey: k, applicable: false, weight: 5 }))
r = one({ stages: off, manufacturing: [{ poLineId: 'l1', status: 'fat_passed', readyQty: null }] })
assert.equal(r.o.steps[1].state, 'na'); assert.equal(r.o.step, 'shipping'); assert.equal(skips(r.l, 'shipping', 100), null)
// drafts wait, cancelled orders are gone
assert.equal(one({ purchaseOrders: [{ id: 'P', status: 'draft' }] }).o.step, null); assert.equal(buildTrack(base({ purchaseOrders: [{ id: 'P', status: 'cancelled' }] })).orders.length, 0)
assert.equal(TRACK_STEPS.length, 7)
console.log('order track ok')
