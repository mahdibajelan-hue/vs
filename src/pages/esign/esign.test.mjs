import assert from 'node:assert/strict'
import { canonical, sha256Hex } from '../../../supabase/functions/esign/seal.ts'

// canonical JSON: keys sorted at every level, no spaces, undefined dropped — the text the seal signs
assert.equal(canonical({ b: 1, a: { d: [2, { z: 'ی', y: null }], c: true } }), '{"a":{"c":true,"d":[2,{"y":null,"z":"ی"}]},"b":1}')
assert.equal(canonical({ x: undefined, y: 1 }), '{"y":1}')
assert.equal(canonical([]), '[]')
assert.equal(canonical('سند'), '"سند"')
// the same data in another key order gives the same text
assert.equal(canonical({ a: 1, b: 2 }), canonical({ b: 2, a: 1 }))
// SHA-256 (the test vector of FIPS 180-2)
assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
assert.notEqual(await sha256Hex('abc'), await sha256Hex('abd'))
console.log('esign: ok')
