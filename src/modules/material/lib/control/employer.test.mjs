import assert from 'node:assert/strict'
import { buildPositions } from './model.ts'
import { employerPayload, employerRows, readSource, readTestNeed } from './employer.ts'
import { arrivalDate, detectDiscrepancies } from './discrepancies.ts'
import { orderAllowance } from './allowance.ts'
import { overReceipt } from './receiving.ts'
import { shortageByFront } from './shortage.ts'
import { supplyByPlace } from './placeSupply.ts'
import { unexplained } from './balance.ts'
import { stageBackingLimit } from './progress.ts'
import { decisionOptions } from './decisions.ts'
import { buildRegister } from './register.ts'
import { guessColumns, readMto } from './mto.ts'

// contract 10, employer 6, design 18: two are still nobody's
const mat = (o = {}) => ({ id: 'm', unit: 'EA', itemUid: '', lineNo: '', materialCode: 'V', description: 'valve', contractQty: 10, detailQty: 18, mtoQuantity: 10, unitPrice: 2, fxRate: 1, facility: 'S', usageLocation: '', needDate: '2026-06-01', leadTimeDays: 0, ...o })
const item = (o = {}) => ({ id: 'e', masterProjectId: 'p', materialId: 'm', lineNo: '', qty: 6, source: 'store', place: '', deliveryDate: '2026-05-01', testNeed: 'required', testNote: '', clearedQty: 0, note: '', fileName: '', discrepancyId: null, createdAt: '', ...o })
const po = { purchaseOrders: [{ id: 'o', status: 'issued' }], poLines: [{ id: 'l', poId: 'o', materialId: 'm', quantityOrdered: 10, plannedDeliveryDate: '2026-04-01' }] }
const world = (o = {}) => ({ materials: [mat()], manufacturing: [], shipmentLines: [], warehouseLines: [], allocations: [], txns: [], employerItems: [item()], ...po, ...o })
const wl = (q, o = {}) => ({ id: Math.random(), receiptId: 'r', materialId: 'm', quantityReceived: q, condition: 'ok', inspectionStatus: 'accepted', ...o })
const settings = { qtyTolerancePct: 0, delayBufferDays: 0 }
const find = (d, tests = [], testLines = []) => { const positions = buildPositions(d); return { p: positions.get('m'), positions, disc: detectDiscrepancies({ materials: d.materials, positions, poLines: d.poLines, purchaseOrders: d.purchaseOrders, settings, today: '2026-04-10', employer: employerRows({ items: d.employerItems, tests, testLines, shipmentLines: d.shipmentLines, warehouseLines: d.warehouseLines }) }) } }

let x = find(world())
assert.deepEqual([x.p.requiredQty, x.p.contractorRequired, x.p.diffQty, x.p.orderGap, x.p.employerWaiting, x.p.uncoveredGap], [18, 12, 2, 2, 6, 8])
assert.deepEqual(x.disc.map((d) => [d.kind, d.diffQty]), [['qty_diff', 2], ['employer_open', 6], ['under_ordered', 2]])
assert.match(x.disc[1].probableCause, /درخواست تست/)
// nothing in the design yet: the employer's goods are added to the contract, the contractor still buys only its own
x = find(world({ materials: [mat({ detailQty: null })] }))
assert.deepEqual([x.p.requiredQty, x.p.contractorRequired, x.p.orderGap], [16, 10, 0])
assert.equal(orderAllowance(x.p, 'order').state, 'locked', 'what the employer owes is not ordered')
// only the employer gives it: not «outside the contract», no order wanted
x = find(world({ materials: [mat({ contractQty: null, detailQty: 6, mtoQuantity: 6 })], poLines: [] }))
assert.deepEqual(x.disc.map((d) => d.kind), ['employer_open'])
assert.deepEqual([x.p.baseValue, x.p.requiredQty], [0, 6])
const front = (y, d) => shortageByFront({ materials: d.materials, positions: y.positions, cells: supplyByPlace({ materials: d.materials, positions: y.positions, allocations: d.allocations ?? [], txns: d.txns ?? [] }), arrival: new Map([['m', arrivalDate(d.materials[0], d, y.p)]]), by: 'facility' })[0].lines[0].status
assert.equal(front(x, world()), 'employer')

// 4 sent, 3 came (1 rejected there): stock grows, the contractor earns nothing with it
const mine = { employerItemId: 'e' }
const d = world({ materials: [mat({ detailQty: 16 })], shipmentLines: [{ id: 's', shipmentId: 'x', materialId: 'm', quantityShipped: 4, ...mine }], warehouseLines: [wl(10), wl(2, mine), wl(1, { ...mine, inspectionStatus: 'rejected' })] })
x = find(d)
assert.deepEqual([x.p.onHand, x.p.orderReceived, x.p.employerArrived, x.p.inbound, x.p.employerWaiting, x.p.uncoveredGap, x.p.receivedValue], [12, 10, 2, 1, 3, 3, 20])
assert.deepEqual(unexplained(x.p), [], 'more goods than the order, but not of the order')
assert.deepEqual([stageBackingLimit('site_receipt', x.p), stageBackingLimit('entry_inspection', x.p)], [10, 10])
assert.deepEqual(overReceipt([{ materialId: 'm', qty: 1, condition: 'ok' }], x.positions), [{ materialId: 'm', ordered: 10, over: 1 }])
const tests = [{ id: 't', status: 'closed' }, { id: 'u', status: 'taken' }], lines = [{ testId: 't', employerItemId: 'e', qty: 5, released: 4 }, { testId: 'u', employerItemId: 'e', qty: 1, released: 0 }]
const row = (it, ts = tests, tl = lines, w = d) => employerRows({ items: [it], tests: ts, testLines: tl, shipmentLines: w.shipmentLines, warehouseLines: w.warehouseLines })[0]
assert.deepEqual((({ waiting, shippable, testable, stage }) => ({ waiting, shippable, testable, stage }))(row(item())), { waiting: 3, shippable: 0, testable: 1, stage: 'in_test' })
assert.equal(row(item({ testNeed: 'unknown' }), [], []).stage, 'ask_test')
assert.equal(row(item({ testNeed: 'none' }), [], []).shippable, 3)
assert.equal(row(item({ qty: 3 })).stage, 'on_way')
assert.equal(row(item({ testNeed: 'none', qty: 2 }), [], [], world({ warehouseLines: [wl(2, mine)] })).stage, 'arrived')

// decisions and the register
assert.deepEqual(decisionOptions({ kind: 'qty_diff', diffQty: -2 }, { contractQty: 0, detailQty: 4 }, true).map((o) => o.value), ['keep', 'fix_design', 'review'])
assert.deepEqual(decisionOptions({ kind: 'employer_open', diffQty: 2 }, undefined, true).map((o) => o.value), ['keep', 'review'])
const reg = buildRegister({ materials: [mat()], changes: [], quotes: [], letters: [], discrepancies: [{ id: 'd', materialId: 'm', decision: 'employer_supply', status: 'accepted', resolution: '' }], employerItems: [item({ discrepancyId: 'd', qty: 2 })] })[0]
// what the employer gives of new goods is not bought: the price is asked for the rest
assert.equal(buildRegister({ materials: [mat({ contractQty: null, detailQty: 8 })], changes: [], quotes: [], letters: [], discrepancies: [{ id: 'd', materialId: 'm', decision: 'quote', status: 'in_review', resolution: '' }], employerItems: [{ materialId: 'm', qty: 5, discrepancyId: null }] })[0].qty, 3)
assert.deepEqual([reg.from, reg.to, reg.qty, reg.byEmployer], [10, 12, 2, true])

// the file
const head = ['ردیف', 'شرح', 'مقدار', 'واحد', 'روش تأمین', 'انبار', 'تاریخ تحویل', 'نیاز به تست']
const cols = guessColumns(head, true)
assert.deepEqual(cols, ['lineNo', 'description', 'qty', 'unit', 'supplySource', 'supplyPlace', 'deliveryDate', 'needsTest'])
assert.deepEqual(guessColumns(head).slice(4), [null, null, null, null], 'the other two lists do not know these columns')
const got = readMto([head, ['1', 'ball valve', '2', 'EA', 'از انبار', 'تهران', '1405/03/01', 'دارد']], 0, cols).rows[0]
assert.deepEqual([got.supplySource, got.supplyPlace, got.deliveryDate, got.needsTest], ['از انبار', 'تهران', '2026-05-22', 'دارد'])
assert.deepEqual([readSource('خرید کارفرما'), readSource('انبار تهران'), readSource('', 'اهواز')], [{ source: 'purchase', place: '' }, { source: 'store', place: 'انبار تهران' }, { source: 'store', place: 'اهواز' }])
assert.deepEqual(['', 'دارد', 'ندارد', 'خیر', 'بله', 'تست هیدرو', 'No'].map(readTestNeed), ['unknown', 'required', 'none', 'none', 'required', 'required', 'none'])
const pick = (o, materialId = null, factor = 1) => ({ row: { materialCode: '', description: 'gate valve', unit: 'EA', qty: 1, supplySource: 'انبار', supplyPlace: 'A', ...o }, materialId, factor, groupId: null, commodity: 'valve' })
const sent = employerPayload([pick({ qty: 2, needsTest: '' }, 'm'), pick({ qty: 3, needsTest: 'دارد', deliveryDate: '2026-02-01' }, 'm'), pick({ qty: 1, supplyPlace: 'B' }, 'm'), pick({}), pick({ supplyPlace: 'B' }), pick({ qty: 2 }, 'n', 6)])
assert.deepEqual(sent.map((p) => [p.material_id ?? 'new', p.qty, p.place, p.test_need, p.delivery_date]), [['m', 5, 'A', 'required', '2026-02-01'], ['m', 1, 'B', 'unknown', undefined], ['new', 1, 'A', 'unknown', undefined], ['new', 1, 'B', 'unknown', undefined], ['n', 12, 'A', 'unknown', undefined]])
assert.equal(sent[2].new_key, sent[3].new_key, 'one new item of the bank for the same goods')
console.log('employer goods ok')
