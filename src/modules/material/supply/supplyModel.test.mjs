import assert from 'node:assert/strict'
import { AHEAD, headline, lateFronts, ordersAt, pipesAt, pipeWorth, PLACES, ROOM, supplyOf, todos, whereIs } from './supplyModel.ts'

const pos = (o = {}) => ({ requiredQty: 100, orderGap: 0, employerWaiting: 0, inbound: 0, inTransit: 0, quarantine: 0, onHand: 0, netConsumed: 0, rejected: 0, ...o })
// 100 needed: 10 not ordered, 90 ordered, 50 shipped, 30 came (5 waiting, 2 rejected, 23 good, 8 of them used)
const p = pos({ orderGap: 10, inbound: 60, inTransit: 20, quarantine: 5, rejected: 2, onHand: 15, netConsumed: 8 })
const w = whereIs(p)
assert.deepEqual(w, { none: 10, mill: 40, road: 20, wait: 5, store: 15, used: 8 })
assert.equal(PLACES.reduce((s, k) => s + w[k], 0) + p.rejected, 100, 'every piece is at one place only')
// received without a shipment record is not on the road, and not at the mill either
assert.deepEqual(whereIs(pos({ inbound: 40, inTransit: 0 })).mill, 40)
assert.equal(whereIs(pos({ inbound: 5, inTransit: 9 })).road, 5)

const it = (id, unitPrice, fxRate = 1) => ({ id, unitPrice, fxRate })
const s = supplyOf([it('a', 2), it('b', 10, 3)], new Map([['a', p], ['b', pos({ requiredQty: 10, onHand: 12, inbound: 0 })]]))
assert.equal(s.money, true)
assert.equal(s.places.mill.total, 80)
assert.equal(s.places.store.total, 30 + 360)
assert.equal(s.places.store.rows[0].materialId, 'b')
assert.equal(s.need, 200 + 300)
assert.equal(s.arrived, 46 + 300, 'more in the store than needed does not count twice')
assert.equal(s.rejected, 4)
// no prices at all: items are counted
const c = supplyOf([it('a', 0), it('b', 0)], new Map([['a', p], ['b', pos({ orderGap: 100 })]]))
assert.equal(c.money, false)
assert.equal(c.places.none.total, 2)
assert.equal(pipeWorth(c), 1)

const B = 1e9, demo = { money: true, need: 7242 * B, arrived: 2480 * B, rejected: 0, places: Object.fromEntries(Object.entries({ none: 1309, mill: 2804, road: 444, wait: 178, store: 1736, used: 898 }).map(([k, v]) => [k, { total: v * B, rows: [] }])) }
assert.equal(pipeWorth(demo), 25 * B)
assert.deepEqual(pipesAt(demo), { none: 52, mill: 112, road: 18, wait: 7, store: 69, used: 1 })
for (const k of [1, 7, 33, 1e3, 12345, 9e6]) { const x = { ...demo, places: Object.fromEntries(Object.entries(demo.places).map(([n, v]) => [n, { total: v.total * k / 77, rows: [] }])) }, n = pipesAt(x), one = pipeWorth(x); for (const q in ROOM) { assert.ok(n[q] <= ROOM[q] && x.places[q].total / one <= ROOM[q] + 1e-6); assert.ok(n[q] >= 1) } }
const empty = supplyOf([], new Map())
assert.deepEqual(pipesAt(empty), { none: 0, mill: 0, road: 0, wait: 0, store: 0, used: 0 })
assert.match(headline(empty).strong, /ثبت نشده/)

const say = (x) => { const h = headline(x); return h.before + h.strong + h.rest }
assert.equal(say(demo), 'بیشترین کالا در کارخانه مانده؛ ۳۴٪ نیاز به کارگاه رسیده')
const stocked = { ...demo, places: { ...demo.places, store: { total: 5000 * B, rows: [] } } }
assert.match(say(stocked), /^بیشترین کالای نرسیده در کارخانه مانده/)
assert.match(say({ ...demo, arrived: demo.need }), /^۱۰۰٪ نیاز به کارگاه رسیده است/)
assert.ok(!AHEAD.includes('store'))

const need = { mrs: true }, line = (d) => ({ materialId: 'a', ordered: 10, need, delivery: null, done: { manufacturing: 0, inspection: 0, release: 0, shipping: 0, site_receipt: 0, entry_inspection: 0, mrs: 0, ...d } })
const o = (id, late, d, more = {}) => ({ po: { id, status: 'issued' }, late, closed: false, lines: [line(d)], ...more })
const orders = [o('a', 3, {}), o('b', 9, { shipping: 5 }), o('c', 0, { shipping: 10, site_receipt: 10, entry_inspection: 4 }), o('d', 20, {}, { closed: true }), o('e', 0, {}, { po: { id: 'e', status: 'draft' } })]
const at = (k) => ordersAt(orders, k).map((x) => x.po.id).join('')
assert.equal(at('mill'), 'ba'); assert.equal(at('road'), 'b'); assert.equal(at('wait'), 'c'); assert.equal(at('store'), 'c'); assert.equal(at('none'), 'e'); assert.equal(at('used'), '')

assert.deepEqual(lateFronts([{ front: 'x', worstSlack: -5 }, { front: 'y', worstSlack: -50 }, { front: 'z', worstSlack: 4 }, { front: 'q', worstSlack: null }]).map((f) => f.front), ['y', 'x'])
assert.deepEqual(todos({ priorities: [{ materialId: 'm1', stopRisk: false }, { materialId: 'm2', stopRisk: true }], orders, waiting: 2, discrepancies: 4 }).map((t) => t.id ?? t.kind), ['m2', 'b', 'inspect'])
assert.deepEqual(todos({ priorities: [], orders: [], waiting: 0, discrepancies: 0 }), [])
console.log('supply page: ok')
