import assert from 'node:assert/strict'
import { STORE_RULES, binMap, findScan, isStainless, kitFor, labelCode, ruleOf, storeRows } from './storage.ts'
import { countTurn, diffOf, lastCounts, lineState, partiesOf, pickItems, readyToSubmit } from './counts.ts'

// storage
assert.equal(ruleOf('pipe').cls, 'yard'); assert.equal(ruleOf(undefined).cls, 'covered')
for (const r of Object.values(STORE_RULES)) assert.ok(r.how.length)
const mat = (description, spec = '') => ({ description, spec })
assert.ok(isStainless(mat('Elbow 90', 'ASTM A403 WP316L'))); assert.ok(isStainless(mat('PIPE TP304 2"'))); assert.ok(isStainless(mat('Stainless tube')))
assert.ok(!isStainless(mat('Flange A105 300#'))); assert.ok(!isStainless(mat('Pipe A106 Gr.B 316 m'.replace('316', '3160'))))
const rows = storeRows([{ location: 'A', materialId: 'm', qty: 5 }], [{ receiptId: 'r', materialId: 'm', quantityReceived: 3, condition: 'ok', inspectionStatus: 'pending' }, { receiptId: 'q', materialId: 'n', quantityReceived: 2, condition: 'ok', inspectionStatus: 'accepted' }], (id) => (id === 'r' ? 'A' : ''))
assert.deepEqual(rows, [{ store: 'A', materialId: 'm', qty: 5, waiting: 3 }])

// a station's goods, in the order of the shelves
const cell = (materialId, facility, front, need, consumed, ready) => ({ materialId, facility, front, need, consumed, ready })
const kit = kitFor({ facility: 'S2', front: '', bins: binMap([{ store: 'A', materialId: 'v', address: 'B-10' }, { store: 'A', materialId: 'f', address: 'B-2' }]),
  stock: [{ location: 'A', materialId: 'v', qty: 1 }, { location: 'A', materialId: 'f', qty: 9 }, { location: 'A', materialId: 'x', qty: 9 }],
  cells: [cell('v', 'S2', 'F1', 2, 0, 1), cell('f', 'S2', 'F1', 4, 1, 3), cell('f', 'S2', 'F2', 2, 0, 2), cell('x', 'S1', '', 9, 0, 9), cell('g', 'S2', '', 3, 0, 0), cell('d', 'S2', '', 3, 3, 0)] })
assert.deepEqual(kit.map((k) => [k.materialId, k.need, k.pick, k.short]), [['f', 5, 5, 0], ['v', 2, 1, 1], ['g', 3, 0, 3]])
assert.equal(kit[0].stores[0].address, 'B-2')
assert.deepEqual(kitFor({ facility: 'S2', front: 'F2', bins: new Map(), stock: [], cells: [cell('f', 'S2', 'F1', 4, 1, 3), cell('f', 'S2', 'F2', 2, 0, 2)] }).map((k) => k.need), [2])

// what a scan finds
const ms = [{ id: '1', itemUid: 'MT-000123', materialCode: 'V-10', tagNumber: 'XV-1' }, { id: '2', itemUid: 'MT-000124', materialCode: 'DUP', tagNumber: '' }, { id: '3', itemUid: 'MT-000125', materialCode: 'DUP', tagNumber: '' }]
const ln = [{ id: '1a2b3c4d-0000-0000-0000-000000000000', materialId: '1' }]
assert.equal(labelCode(ms[0], ln[0]), 'MT-000123.1a2b3c4d')
for (const t of ['MT-000123', 'mt-123', '۱۲۳', '123', 'xv-1', 'https://x.ir/material/stock/storage?p=a&r=MT-000123']) assert.equal(findScan(t, ms, ln)?.material.id, '1', t)
assert.equal(findScan('https://x.ir/?r=MT-000123.1a2b3c4d', ms, ln).line.id, ln[0].id)
assert.equal(findScan('MT-000124.1a2b3c4d', ms, ln).line, undefined, 'a receipt of another item')
assert.equal(findScan('DUP', ms, ln), null, 'two items with one code'); assert.equal(findScan('', ms, ln), null); assert.equal(findScan('MT-999', ms, ln), null)

// counting
assert.deepEqual(partiesOf(['storekeeper']), ['contractor']); assert.deepEqual(partiesOf(['manager']), ['contractor', 'consultant', 'employer'])
const c = { status: 'counting', party: 'consultant', keeperId: null }
assert.equal(countTurn(c, ['inspector'], 'u'), 'count'); assert.equal(countTurn(c, ['storekeeper'], 'u'), null)
const s = { ...c, status: 'signing' }
assert.equal(countTurn(s, ['storekeeper'], 'u'), 'keeper'); assert.equal(countTurn(s, ['consultant'], 'u'), null)
assert.equal(countTurn({ ...s, keeperId: 'k' }, ['consultant'], 'u'), 'review'); assert.equal(countTurn({ ...s, keeperId: 'k' }, ['employer'], 'u'), null)
assert.equal(countTurn({ ...s, party: 'contractor', keeperId: 'k' }, ['employer'], 'u'), 'review'); assert.equal(countTurn({ ...s, keeperId: 'u' }, ['manager'], 'u'), null)
const l = (o) => ({ bookQty: 10, countedQty: 9, tries: 1, reason: '', ...o })
assert.equal(lineState(l({ countedQty: null })), 'open'); assert.equal(lineState(l({ countedQty: 10 })), 'ok'); assert.equal(lineState(l({})), 'again'); assert.equal(lineState(l({ tries: 2 })), 'reason'); assert.equal(lineState(l({ tries: 2, reason: 'x' })), 'explained')
assert.equal(diffOf(l({ bookQty: 0.3, countedQty: 0.1 + 0.2 })), 0)
assert.ok(!readyToSubmit([])); assert.ok(readyToSubmit([l({ countedQty: 10 }), l({ tries: 2, reason: 'x' })])); assert.ok(!readyToSubmit([l({})]))
const v = [{ materialId: 'a', value: 70 }, { materialId: 'b', value: 20 }, { materialId: 'c', value: 10 }, { materialId: 'n', value: 0 }]
assert.deepEqual(pickItems(v, 'value'), ['n', 'a', 'b']); assert.equal(pickItems(v, 'all').length, 4)
assert.equal(new Set(pickItems(Array.from({ length: 30 }, (_, i) => ({ materialId: String(i), value: 1 })), 'sample')).size, 10)
const done = (store, closedAt) => ({ store, status: 'closed', closedAt })
assert.deepEqual(lastCounts(['A', 'B'], [done('A', '2026-01-01T00:00:00Z'), done('A', '2026-01-05T00:00:00Z')], '2026-01-10').map((x) => [x.store, x.days]), [['B', null], ['A', 5]])
console.log('material store care: ok')
