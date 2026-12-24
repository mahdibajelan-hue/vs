import assert from 'node:assert/strict'
import { mrsState, mrsTurn } from './mrs.ts'
const l = (condition, inspectionStatus) => ({ condition, inspectionStatus })
assert.equal(mrsState([l('ok', 'accepted'), l('ok', 'pending')], null, 0), 'inspecting')
assert.equal(mrsState([l('ok', 'accepted'), l('ok', 'quarantine')], null, 0), 'inspecting')
assert.equal(mrsState([l('ok', 'accepted'), l('damaged', 'pending'), l('ok', 'rejected')], null, 0), 'ready')
assert.equal(mrsState([l('ok', 'rejected')], null, 0), 'nothing')
assert.equal(mrsState([l('ok', 'accepted')], null, 2), 'signing')
assert.equal(mrsState([l('ok', 'accepted')], '2026-10-01', 3), 'signed')
assert.equal(mrsTurn([], 'u', ['contractor']), null)
assert.equal(mrsTurn([{ role: 'storekeeper', userId: 'x' }], 'u', ['storekeeper', 'inspector']), 'inspector')
assert.equal(mrsTurn([{ role: 'storekeeper', userId: 'u' }], 'u', ['inspector']), null, 'one signature per person')
console.log('material mrs: ok')
