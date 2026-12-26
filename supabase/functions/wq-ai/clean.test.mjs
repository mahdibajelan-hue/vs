import assert from 'node:assert/strict'
import { cleanReport, pagesOf } from './clean.ts'
const r = cleanReport({ rows: [{ code: 'IP', cm: '۳۱', length_mm: '19 mm', result: 'Reject' }, { code: 'slag', cm: 88.5, length_mm: 23, result: 'ACC' }, { code: 'XX', cm: 9999, note: '<b>x</b>' }, 'junk', { code: 'UC(E)', clock: 3, result: 'r' }, { code: 'ZZ', cm: 12 }] })
assert.deepEqual(r.rows.map((x) => [x.code, x.cm, x.clock, x.length_mm, x.result]), [['IP', 31, null, 19, 'reject'], ['ESI', 88.5, null, 23, 'accept'], ['EU', null, 3, null, 'reject'], ['', 12, null, null, '']]); assert.equal(r.rows[3].note, 'ZZ')
assert.equal(cleanReport({ rows: [], clean: true }).clean, true); assert.equal(cleanReport({ rows: [{ code: 'P', cm: 1 }], clean: true }).clean, false)
assert.equal(pagesOf(['http://x/y.png']), null); assert.equal(pagesOf(Array(5).fill('data:image/png;base64,AA')), null); assert.equal(pagesOf(['data:image/png;base64,AA=='])?.length, 1)
console.log('report reading: ok')
