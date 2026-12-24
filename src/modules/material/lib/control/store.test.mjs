import assert from 'node:assert/strict'
import { reservations, reservedForOthers, reservedTotal } from './reserve.ts'
import { takeable } from './available.ts'
import { openQuantities, overReceipt } from './receiving.ts'
import { stockByLocation } from './locations.ts'
import { buildPositions } from './model.ts'

const al = (facility, front, quantityAllocated, status = 'allocated') => ({ materialId: 'm', facility, front, quantityAllocated, status })
const tx = (kind, qty, o = {}) => ({ id: Math.random(), materialId: 'm', kind, qty, adjustSign: null, status: 'posted', txnDate: '2026-01-01', facility: '', front: '', fromLoc: '', toLoc: '', ...o })

// reservations: the same place is one reservation, what it drew is no longer reserved, others may not touch it
let r = reservations([al('S1', 'F1', 60), al('S1', 'F1', 40), al('S2', '', 10, 'returned')], [tx('issue', 30, { facility: 'S1', front: 'F1' }), tx('issue', 9, { facility: 'S2' }), tx('issue', 5, { status: 'pending' })])
assert.deepEqual(r, [{ facility: 'S1', front: 'F1', open: 70 }])
assert.equal(reservedForOthers(r, 'S1', 'F1'), 0); assert.equal(reservedForOthers(r, 'S1', ''), 70); assert.equal(reservedForOthers(r, 'S2', ''), 70)
assert.equal(reservedTotal(reservations([al('S1', '', 10)], [tx('issue', 25, { facility: 'S1', front: 'F3' })])), 0, 'drawing more than the reservation does not go below zero')

// the numbers of supabase/tests/warehouse_controls_flow.sql
const receipts = [{ id: 'a', warehouseLocation: 'A' }, { id: 'b', warehouseLocation: 'B' }]
const line = (receiptId, q, o = {}) => ({ id: receiptId + q, receiptId, materialId: 'm', quantityReceived: q, condition: 'ok', inspectionStatus: 'accepted', ...o })
const world = (txns, allocations = [al('S1', 'F1', 100)]) => {
  const data = { materials: [{ id: 'm', unit: 'm', contractQty: 200, detailQty: null, mtoQuantity: 200, unitPrice: 1, fxRate: 1 }], purchaseOrders: [], poLines: [], manufacturing: [], shipmentLines: [], warehouseLines: [line('a', 80), line('b', 50), line('a', 7, { condition: 'shortage' })], allocations, txns }
  return takeable({ data, positions: buildPositions(data), receipts })
}
const t = [tx('transfer', 30, { fromLoc: 'A', toLoc: 'B' })]
const at = { op: 'issue', fromLoc: '', facility: 'S2', front: '' }
assert.equal(world(t).qty('m', at), 30, 'only what is not reserved')
assert.equal(world(t).qty('m', { ...at, facility: 'S1', front: 'F1' }), 130)
assert.equal(world(t).qty('m', { ...at, facility: 'S1', front: 'F1', fromLoc: 'A' }), 50, 'only what is in the store')
assert.equal(world(t).qty('m', { ...at, op: 'transfer', fromLoc: 'B' }), 80, 'moving between stores leaves the reservation alone')
assert.deepEqual(world(t).stores('m').sort(), ['A', 'B'])

// a correction upwards that names its store under «from» goes to that store
assert.deepEqual(stockByLocation({ receipts, lines: [line('a', 80), line('b', 5)], txns: [tx('adjust', 3, { adjustSign: 1, fromLoc: 'B' })] }).map((x) => [x.location, x.qty]), [['A', 80], ['B', 8]])

// receiving: what is still expected, and more than the order
assert.deepEqual(openQuantities([{ materialId: 'm', qty: 10 }, { materialId: 'm', qty: 5 }, { materialId: 'n', qty: 2 }], [line('a', 6), line('a', 3, { condition: 'shortage' }), { ...line('a', 2), materialId: 'n' }]), [{ materialId: 'm', qty: 9 }])
assert.deepEqual(openQuantities([{ materialId: 'm', qty: 10 }], [], new Map([['m', { ordered: 10, received: 6, shortReceived: 1, rejected: 1 }]])), [{ materialId: 'm', qty: 6 }], 'receipts without an order count too')
const pos = new Map([['m', { ordered: 10, received: 9, shortReceived: 1, rejected: 2 }]])
assert.deepEqual(overReceipt([{ materialId: 'm', qty: 4, condition: 'ok' }], pos), [], 'rejected goods are replaced')
assert.deepEqual(overReceipt([{ materialId: 'm', qty: 5, condition: 'ok' }, { materialId: 'x', qty: 1, condition: 'ok' }], pos), [{ materialId: 'm', ordered: 10, over: 1 }, { materialId: 'x', ordered: 0, over: 1 }])
console.log('material store ok')
