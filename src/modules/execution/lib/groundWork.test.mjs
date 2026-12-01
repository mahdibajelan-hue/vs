import assert from 'node:assert/strict'
import { covered, dueSpans, laidExtent, loweredByKm, loweringSpans, sectionsLeft, gaps, groundDone, groundRow, isDone, metres } from './groundWork.ts'

const R = (id, formKey, status = 'draft') => ({ id, formKey, reportDate: '2026-12-01', status, reportNo: id.toUpperCase() })
const L = (id, reportId, detail, status = 'pending') => ({ id, reportId, status, detail })
const done = groundDone([
  L('a', 's1', { sec: '3', kmFrom: 1.2, kmTo: 1.5, result: 'acc' }), L('b', 'b1', { sec: '3', kind: 'bund', kmFrom: 1.3, kmTo: 1.2 }),
  L('c', 'r1', { sec: '3', kmFrom: 1.25, kmTo: 1.3 }), L('d', 'x', { kmFrom: 1, kmTo: 2 }), L('e', 's1', { kmFrom: 1, kmTo: 1 }),
], [R('s1', 'sand'), R('b1', 'backfill', 'approved'), R('r1', 'rock_shield'), R('x', 'welding')])
assert.deepEqual(done.map((d) => [d.layer, d.from, d.to, d.approved]), [['sand', 1.2, 1.5, false], ['bund', 1.2, 1.3, true], ['rock', 1.25, 1.3, false]])

// coverage: merged, clipped; the open parts of a section; metres
const sp = [{ from: 1.0, to: 1.1 }, { from: 1.05, to: 1.2 }, { from: 1.3, to: 1.6 }]
assert.deepEqual(covered(sp, 1.0, 1.5), [{ from: 1.0, to: 1.2 }, { from: 1.3, to: 1.5 }])
assert.deepEqual(gaps(sp, 0.9, 1.5).map((g) => [g.from, Math.round(g.to * 1000) / 1000]), [[0.9, 1.0], [1.2, 1.3]])
assert.equal(Math.round(metres(gaps(sp, 0.9, 1.5))), 200)
assert.equal(isDone(gaps(sp, 1.0, 1.2)), true)

// rock shield is due only where a section meets a rock zone
assert.deepEqual(dueSpans('rock', { fromKm: 1, toKm: 2 }, [{ id: 'z', fromKm: 2.4, toKm: 1.8, note: '' }, { id: 'y', fromKm: 0.5, toKm: 1.1, note: '' }]), [{ from: 1, to: 1.1 }, { from: 1.8, to: 2 }])
assert.deepEqual(dueSpans('sand', { fromKm: 1, toKm: 2 }, []), [{ from: 1, to: 2 }])

// the row: joints inside the range, length in metres, the layer's own fields
const v = { sec: 3, fromKm: 1, toKm: 2, pipes: [], stats: {}, slots: [{ km: 1.012, joint: { no: 'W1' } }, { km: 1.5, joint: { no: 'W2' } }, { km: 1.9, joint: { no: 'W3' } }, { km: 1.3 }] }
assert.deepEqual(groundRow('bund', v, { fromKm: 1.6, toKm: 1.0, result: 'acc', remark: ' ok ', sheetNo: null }), { sec: '3', kmFrom: 1, kmTo: 1.6, lengthM: 600, jointFrom: 'W1', jointTo: 'W2', kind: 'bund', result: 'acc', remark: 'ok' })
assert.deepEqual(groundRow('rock', v, { fromKm: 1.85, toKm: 1.95, result: 'acc', remark: '', sheetNo: 12 }), { sec: '3', kmFrom: 1.85, kmTo: 1.95, lengthM: 100, jointFrom: 'W3', jointTo: 'W3', sheetNo: 12 })
// the work is due only where the pipe lies; a section's open work counts while any of its layers is open
assert.deepEqual(laidExtent({ fromKm: 1, toKm: 2, pipes: [{ km: 1.4, lengthM: 12 }, { km: 1.1, lengthM: 12 }] }), { fromKm: 1.1, toKm: 1.412 })
assert.equal(laidExtent({ fromKm: 1, toKm: 2, pipes: [] }), null)
const secs = [{ sec: 1, fromKm: 0, toKm: 1, pipes: [{ km: 0.5, lengthM: 100 }] }, { sec: 2, fromKm: 1, toKm: 2, pipes: [{ km: 1, lengthM: 100 }] }]
const laid = [{ layer: 'sand', from: 0.5, to: 0.6, rejected: false }, { layer: 'sand', from: 1, to: 1.05, rejected: false }]
assert.equal(sectionsLeft(['sand'], secs, new Set(['1', '2']), laid, []), 1)
assert.equal(sectionsLeft(['sand'], secs, new Set(['1']), laid, []), 0)
// lowering read from the chainage: another section grid in the minute, a few metres open at the tie-in ends
const spans = loweringSpans([L('m', 'lo1', { kind: 'main', lineSec: '3', kmFrom: 40, kmTo: 41.227 }), L('n', 'lo2', { kind: 'main', kmFrom: 41.235, kmTo: 42.5 }), L('c', 'lo2', { kind: 'crossing', kmFrom: 45, kmTo: 46 })],
  [{ ...R('lo1', 'lowering', 'approved') }, { ...R('lo2', 'lowering'), reportDate: '2026-12-02' }])
assert.equal(spans.length, 2)
assert.equal(loweredByKm({ fromKm: 40, toKm: 41, pipes: [{ km: 40, lengthM: 12 }, { km: 40.988, lengthM: 12 }] }, spans)?.reportNo, 'LO1')
assert.equal(loweredByKm({ fromKm: 41, toKm: 42, pipes: [{ km: 41.0, lengthM: 12 }, { km: 41.988, lengthM: 12 }] }, spans)?.reportNo, 'LO2')
assert.equal(loweredByKm({ fromKm: 42, toKm: 43, pipes: [{ km: 42.0, lengthM: 12 }, { km: 42.988, lengthM: 12 }] }, spans), null)
assert.equal(loweredByKm({ fromKm: 45, toKm: 46, pipes: [{ km: 45.0, lengthM: 12 }] }, spans), null)
// bed zones: geotextile and geogrid are due by the zone's method (both → each); their rows carry rolls and the material's facts
const bed = [{ id: 'a', fromKm: 1.0, toKm: 1.2, note: '', method: 'geotex' }, { id: 'b', fromKm: 1.5, toKm: 1.6, note: '', method: 'both' }, { id: 'c', fromKm: 1.8, toKm: 1.9, note: '', method: 'geogrid' }]
assert.deepEqual(dueSpans('geotex', { fromKm: 1, toKm: 2 }, bed), [{ from: 1, to: 1.2 }, { from: 1.5, to: 1.6 }])
assert.deepEqual(dueSpans('geogrid', { fromKm: 1, toKm: 2 }, bed), [{ from: 1.5, to: 1.6 }, { from: 1.8, to: 1.9 }])
assert.deepEqual(groundRow('geotex', v, { fromKm: 1.0, toKm: 1.2, result: 'acc', remark: '', sheetNo: 4, extra: { gsm: 300, product: ' PP ' } }), { sec: '3', kmFrom: 1, kmTo: 1.2, lengthM: 200, jointFrom: 'W1', jointTo: 'W1', rollNo: 4, gsm: 300, product: 'PP' })
assert.deepEqual(groundRow('geogrid', v, { fromKm: 1.5, toKm: 1.6, result: 'acc', remark: '', sheetNo: null, extra: { tensileMd: 40, tensileCd: 40 } }).tensileCd, 40)
const g2 = groundDone([L('g', 'gx', { kmFrom: 1, kmTo: 1.2 }), L('h', 'gg', { kmFrom: 1.5, kmTo: 1.6 })], [R('gx', 'geotextile'), R('gg', 'geogrid')])
assert.deepEqual(g2.map((d) => d.layer), ['geotex', 'geogrid'])
console.log('groundWork: ok')
