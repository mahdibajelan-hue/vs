import assert from 'node:assert/strict'
import { matchRows, placeOf, samplesOf } from './teachFilm.ts'
const f = { zeroPx: 100, pxPerMm: 5, beltFrom: 0, odMm: 1422.4 }, find = (cm, len, code, extra = {}) => ({ x: 100 + cm * 50 - len * 2.5, y: 200, w: len * 5, h: 10, code, also: [], stray: false, usual: true, confidence: 0.8, lengthPx: len * 5, widthPx: 5, axis: [0, 0, 1, 1], m: { z: 8, lenMm: len, widMm: 1, elong: len, angle: 0, pos: 0.5, fill: 0.5, through: 0 }, ...extra })
const finds = [find(31, 19, 'IP'), find(64, 7, 'C'), find(120, 3, 'P'), find(31.5, 40, 'C', { stray: true })], row = (id, cm, lengthMm, code) => ({ id, cm, clock: null, lengthMm, code, result: 'reject', note: '', box: null, byEngine: false })
const m = matchRows([row('a', 30, 20, 'IP'), row('b', 64.5, 8, 'C'), row('c', 180, 15, 'ESI')], finds, f)
assert.deepEqual(m.map((r) => !!r.box), [true, true, false]); assert.equal(m[0].box.x, finds[0].x)
assert.equal(Math.round(placeOf({ ...row('d', null, 5, 'P'), clock: 3 }, f)), Math.round(100 + (Math.PI * 1422.4 * 5) / 4)); assert.equal(placeOf(row('e', null, 5, 'P'), f), null)
const g = { w: 12000, h: 400, d: new Uint8Array(12000 * 400).fill(90) }, plan = { bead: { width: 100, block: 100, top: [150], bottom: [250] }, pxPerMm: 5 }, base = { film: 'x', g, plan, finds, drawn: new Map() }
assert.deepEqual(samplesOf({ ...base, rows: m.slice(0, 2), complete: true }).map((s) => s.real), [true, true, false]) // the pore nobody named is a false alarm; the scratch teaches nothing
assert.equal(samplesOf({ ...base, rows: m.slice(0, 2), complete: false }).length, 2); assert.equal(samplesOf({ ...base, rows: m, complete: true }).length, 2) // a row without a place: nothing is called false
console.log('teaching a film: ok')
