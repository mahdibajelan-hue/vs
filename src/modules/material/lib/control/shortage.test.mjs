import assert from 'node:assert/strict'
import { buildPositions } from './model.ts'
import { shortageByFront } from './shortage.ts'
import { stationShares, supplyByPlace } from './placeSupply.ts'
import { progressBy } from './progress.ts'
import { frontsAtRisk, prioritize } from './priority.ts'
import { orderAllowance } from './allowance.ts'
import { itemProgress, stageBackingLimit } from './progress.ts'

const mat = (o = {}) => ({ id: 'm1', itemUid: 'MT-000001', lineNo: '001', materialCode: 'V-1', description: 'شیر', unit: 'EA', facility: 'ST1', area: 'عبور از جاده', front: 'F1', usageLocation: '', unitPrice: 100, fxRate: 1, mtoQuantity: 10, contractQty: 10, detailQty: null, needDate: '2026-09-01', ...o })
const data = (o = {}) => ({ materials: [mat()], purchaseOrders: [{ id: 'po', status: 'issued' }], poLines: [], manufacturing: [], shipmentLines: [], warehouseLines: [], allocations: [], txns: [], packages: [], packageItems: [], ...o })
const wh = (q) => ({ id: 'w' + q, materialId: 'm1', quantityReceived: q, condition: 'ok', inspectionStatus: 'accepted' })
const cells = (d, uses) => supplyByPlace({ materials: d.materials, positions: buildPositions(d), uses, allocations: d.allocations, txns: d.txns })
const run = (d, by = 'facility', arrival = new Map(), uses = undefined) => shortageByFront({ materials: d.materials, positions: buildPositions(d), cells: cells(d, uses), arrival, by })

// nothing ordered: blocked
let r = run(data())
assert.equal(r[0].verdict, 'blocked'); assert.equal(r[0].lines[0].status, 'not_ordered')
// ordered fully, on time: in transit
r = run(data({ poLines: [{ id: 'l', poId: 'po', materialId: 'm1', quantityOrdered: 10 }] }), 'facility', new Map([['m1', '2026-08-01']]))
assert.equal(r[0].verdict, 'in_transit'); assert.equal(r[0].lines[0].status, 'inbound')
// ordered fully but arrives after the need date: blocked ('late')
r = run(data({ poLines: [{ id: 'l', poId: 'po', materialId: 'm1', quantityOrdered: 10 }] }), 'facility', new Map([['m1', '2026-10-01']]))
assert.equal(r[0].verdict, 'blocked'); assert.equal(r[0].lines[0].status, 'late')
// ordered too little: partial
r = run(data({ poLines: [{ id: 'l', poId: 'po', materialId: 'm1', quantityOrdered: 4 }] }))
assert.equal(r[0].lines[0].status, 'partial')
// everything in the store: ready, and grouped by the chosen dimension
r = run(data({ poLines: [{ id: 'l', poId: 'po', materialId: 'm1', quantityOrdered: 10 }], warehouseLines: [wh(10)] }), 'area')
assert.equal(r[0].verdict, 'ready'); assert.equal(r[0].key, 'عبور از جاده')
// two fronts: the blocked one is listed first
r = run(data({ materials: [mat(), mat({ id: 'm2', facility: 'ST2' })], poLines: [{ id: 'l', poId: 'po', materialId: 'm1', quantityOrdered: 10 }], warehouseLines: [wh(10)] }))
assert.deepEqual(r.map((x) => [x.key, x.verdict]), [['ST2', 'blocked'], ['ST1', 'ready']])

// allowance: open → locked once ordered; shortage re-opens it
const pos = (d) => buildPositions(d).get('m1')
assert.equal(orderAllowance(pos(data()), 'package').state, 'open')
const ordered = data({ poLines: [{ id: 'l', poId: 'po', materialId: 'm1', quantityOrdered: 10 }] })
assert.equal(orderAllowance(pos(ordered), 'order').state, 'locked')
const scrapped = data({ poLines: [{ id: 'l', poId: 'po', materialId: 'm1', quantityOrdered: 10 }], warehouseLines: [wh(10)], txns: [{ id: 't', materialId: 'm1', kind: 'scrap', qty: 3, status: 'posted' }] })
const al = orderAllowance(pos(scrapped), 'order'); assert.equal(al.state, 'shortage'); assert.equal(al.remaining, 3); assert.ok(al.reasonAuto.includes('کسری'))

// progress is capped by the real records: PO stage approved with no order line earns nothing
const item = { id: 'i', packageId: 'p', materialId: 'm1', qty: 10, unitPrice: 100 }
const stage = (key, w, approvedQty = 10) => ({ id: key, itemId: 'i', stageKey: key, applicable: true, weight: w, status: 'approved', approvedQty, approvedAt: '2026-01-01', plannedDate: null })
const stages = [stage('pr_submit', 30), stage('po_issue', 70)]
assert.equal(itemProgress(item, stages, '2026-06-01', 1).actual, 1)
assert.equal(itemProgress(item, stages, '2026-06-01', 1, { ordered: 0, received: 0, shortReceived: 0, accepted: 0 }).actual, 0.3)
assert.equal(itemProgress(item, stages, '2026-06-01', 1, { ordered: 5, received: 0, shortReceived: 0, accepted: 0 }).actual, 0.65)
assert.equal(stageBackingLimit('rfq', { ordered: 0, received: 0, shortReceived: 0, accepted: 0 }), null)
assert.equal(stageBackingLimit('site_receipt', { ordered: 9, received: 4, shortReceived: 1, accepted: 2 }), 3, 'a shortage noted on arrival never came')
assert.equal(stageBackingLimit('entry_inspection', { ordered: 9, received: 4, shortReceived: 1, accepted: 2 }), 2, 'the inspection stage is worth what was accepted')
// what was approved stays earned while the next part waits or is sent back
for (const status of ['submitted', 'reviewed', 'rejected']) assert.equal(itemProgress(item, [{ ...stage('pr_submit', 100, 4), status }], '2026-06-01', 1).actual, 0.4, status)
assert.equal(itemProgress(item, [{ ...stage('pr_submit', 100, 0), status: 'submitted' }], '2026-06-01', 1).actual, 0)

// ---- one item used at several places: every place has its own need, consumption and stock ----
const place = (facility, front, qty) => ({ qty, line: { facility, area: '', front, pipelineNo: '', usageLocation: '' } })
const two = new Map([['m1', [place('ST1', 'F1', 6), place('ST2', 'F2', 4)]]])
const po10 = { poLines: [{ id: 'l', poId: 'po', materialId: 'm1', quantityOrdered: 10 }] }
const tx = (o) => ({ id: 't' + Math.random(), materialId: 'm1', kind: 'issue', status: 'posted', facility: '', front: '', ...o })
const by = (rows) => Object.fromEntries(rows.map((x) => [x.key, x.lines[0]]))
let b = by(run(data(), 'facility', undefined, two))
assert.deepEqual([b.ST1.required, b.ST2.required, b.ST1.gap, b.ST2.gap], [6, 4, 6, 4], 'the need is split, no mixed station')
// what ST1 drew serves ST1 only: the item as a whole has no gap, ST2 has
b = by(run(data({ ...po10, warehouseLines: [wh(10)], txns: [tx({ qty: 9, facility: 'ST1', front: 'F1' })] }), 'facility', undefined, two))
assert.deepEqual([b.ST1.status, b.ST2.status, b.ST2.onHand, b.ST2.gap], ['ready', 'replace', 1, 3])
// a voucher without a place, a return, and one that names a place the design does not know
b = by(run(data({ ...po10, warehouseLines: [wh(10)], txns: [tx({ qty: 3, facility: 'ST1' }), tx({ qty: 1, kind: 'return', facility: 'ST1' }), tx({ qty: 2, facility: 'X' })] }), 'facility', undefined, two))
assert.deepEqual([b.ST1.consumed + b.ST2.consumed, b.ST1.gap, b.ST2.gap], [4, 0, 0])
// allocated stock belongs to its front; free stock too small for all is marked
const al4 = [{ materialId: 'm1', facility: 'ST1', front: 'F1', quantityAllocated: 5, status: 'allocated' }]
b = by(run(data({ ...po10, warehouseLines: [wh(5)], allocations: al4 }), 'front', undefined, two))
assert.deepEqual([b.F1.onHand, b.F2.onHand, b.F1.contested], [5, 0, false]); assert.equal(b.F1.inbound + b.F2.inbound, 5)
b = by(run(data({ ...po10, warehouseLines: [wh(5)] }), 'front', undefined, two))
assert.deepEqual([b.F2.status, b.F1.onHand, b.F1.contested, b.F2.contested], ['ready', 1, true, true])
// at site and waiting for inspection is neither missing nor usable, and is not bought again
const wait = data({ ...po10, warehouseLines: [{ ...wh(10), inspectionStatus: 'pending' }] })
assert.equal(run(wait)[0].verdict, 'in_transit'); assert.equal(run(wait)[0].lines[0].status, 'inspection'); assert.equal(orderAllowance(pos(wait), 'order').state, 'locked')
// ordered in full, part rejected
assert.equal(run(data({ ...po10, warehouseLines: [wh(7), { ...wh(3), inspectionStatus: 'rejected' }] }))[0].lines[0].status, 'replace')
// the sums hold, whatever the dimension; needed beyond what the design places stays visible
const some = data({ ...po10, warehouseLines: [wh(5)], txns: [tx({ qty: 2, facility: 'ST2' })] })
for (const d of ['facility', 'front', 'project', 'pipeline']) { const rows = run(some, d, undefined, two), v = (f) => Math.round(rows.reduce((n, x) => n + x[f], 0)); assert.deepEqual([v('needV'), v('coveredV'), v('arrivedV'), v('laterV')], [1000, 1000, 500, 500], d) }
b = by(run(data({ materials: [mat({ detailQty: 12 })] }), 'facility', undefined, two)); assert.equal(b['—'].required, 2)
// supply progress: the value of shared goods is split over the stations, once
const st2 = progressBy({ items: [item], stages, packages: [{ id: 'p', status: 'active' }], materials: [mat({ facility: 'ST1، ST2' })], asOf: '2026-06-01', by: 'station', shares: stationShares(cells(data(), two)) })
assert.deepEqual(st2.map((x) => [x.key, x.value]), [['ST1', 600], ['ST2', 400]])
// priority: part of it arrives tomorrow, the rest was never ordered — that part still takes the lead time; only the front that lacks it is at risk
const settings = { delayBufferDays: 0, priority: { criticality: 1, urgency: 1, gap: 1, risk: 1 } }
const pr = (d, eta) => prioritize({ materials: d.materials, positions: buildPositions(d), settings, today: '2026-08-01', arrival: new Map([['m1', eta]]) })
const lead = [mat({ needDate: '2026-09-01', leadTimeDays: 60 })]
assert.equal(pr(data({ materials: lead, poLines: [{ id: 'l', poId: 'po', materialId: 'm1', quantityOrdered: 4 }] }), '2026-08-02')[0].stopRisk, true)
assert.equal(pr(data({ materials: lead, ...po10 }), '2026-08-02')[0].stopRisk, false)
assert.equal(pr({ ...wait, materials: lead }, null)[0].stopRisk, false, 'at site')
const d3 = data({ materials: lead, allocations: al4.map((x) => ({ ...x, quantityAllocated: 6 })), warehouseLines: [wh(6)] })
assert.deepEqual(frontsAtRisk(d3.materials, pr(d3, null), cells(d3, two)).map((x) => x.front), ['F2'])
