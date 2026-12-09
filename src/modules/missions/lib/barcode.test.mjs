import assert from 'node:assert/strict'
import { CODE128_PATTERNS, code128Values, code128Widths } from './barcode.ts'

assert.equal(CODE128_PATTERNS.length, 107)
CODE128_PATTERNS.forEach((p, i) => assert.equal([...p].reduce((s, d) => s + Number(d), 0), i === 106 ? 13 : 11, `pattern ${i}`))
assert.equal(new Set(CODE128_PATTERNS).size, 107)
// «PJJ123C»: 104 + 48·1 + 42·2 + 42·3 + 17·4 + 18·5 + 19·6 + 35·7 = 879, and 879 mod 103 = 55
assert.deepEqual(code128Values('PJJ123C'), [104, 48, 42, 42, 17, 18, 19, 35, 55, 106])
const w = code128Widths('MIS-01032')
assert.equal(w.reduce((s, x) => s + x, 0), 11 * (9 + 2) + 13)
assert.equal(w.length, 6 * 11 + 7)
console.log('barcode tests ok')
