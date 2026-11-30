import assert from 'node:assert/strict'
import { deliveryRows, knownPipes, parsePipeList, trucksOf } from './delivery.ts'

assert.deepEqual(parsePipeList('P1201-P1204'), ['P1201', 'P1202', 'P1203', 'P1204'])
assert.deepEqual(parsePipeList('p0098-0101, P2000\nP2001 P2000'), ['P0098', 'P0099', 'P0100', 'P0101', 'P2000', 'P2001'])
assert.deepEqual(parsePipeList('P5-P3'), ['P5-P3']) // a range backwards is kept as typed
assert.equal(parsePipeList('P1-P500').length, 1) // not a load: kept as typed
assert.deepEqual([...knownPipes(['P1', 'P2'], ['p2', 'X'])], ['P2'])
const t = { truckNo: '12ع345', billNo: 'B-77', wayBill: 'WB-9', origin: 'کارخانهٔ پوشش اهواز', depot: 'دپوی کیلومتر ۴۰', loadDate: '2026-11-28', unloadDate: '2026-11-30', sizeIn: 42 }
assert.deepEqual(deliveryRows(t, [{ no: 'P1', lengthM: 11.9, thkIn: 0.562 }]), [{ pipeNo: 'P1', status: 'سالم', lengthM: 11.9, thkIn: 0.562, sizeIn: 42, wayBill: 'WB-9', billNo: 'B-77', truckNo: '12ع345', loadDate: '2026-11-28', unloadDate: '2026-11-30', depot: 'دپوی کیلومتر ۴۰', origin: 'کارخانهٔ پوشش اهواز' }])
const tv = trucksOf([{ detail: { truckNo: 'A', billNo: '1', pipeNo: 'P1', thkIn: 0.5 } }, { detail: { truckNo: 'A', billNo: '1', pipeNo: 'P2' } }, { detail: { truckNo: 'B', billNo: '2', pipeNo: 'P3', depot: 'D2' } }], 'D1')
assert.deepEqual(tv.map((x) => [x.truckNo, x.depot, x.pipes.length]), [['A', 'D1', 2], ['B', 'D2', 1]])
console.log('delivery ok')
