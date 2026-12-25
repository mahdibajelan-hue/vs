import assert from 'node:assert/strict'
import { mrsState, mrsTurn } from './mrs.ts'
const l = (condition, inspectionStatus) => ({ condition, inspectionStatus })
assert.equal(mrsState([l('ok', 'accepted'), l('ok', 'pending')], null, 0), 'inspecting')
assert.equal(mrsState([l('ok', 'accepted'), l('ok', 'quarantine')], null, 0), 'inspecting')
assert.equal(mrsState([l('ok', 'accepted'), l('damaged', 'pending'), l('ok', 'rejected')], null, 0), 'ready')
assert.equal(mrsState([l('ok', 'rejected')], null, 0), 'nothing')
assert.equal(mrsState([l('ok', 'accepted')], null, 2), 'signing')
assert.equal(mrsState([l('ok', 'accepted')], '2026-10-01', 3), 'signed')
const people = [{ role: 'storekeeper', userId: 'u' }, { role: 'site_head', userId: 'u' }, { role: 'supervisor', userId: 'x' }]
assert.equal(mrsTurn([], 'z', people), null)
assert.equal(mrsTurn([], null, people), null)
assert.equal(mrsTurn([], 'u', people), 'storekeeper')
assert.equal(mrsTurn([], 'x', people), null, 'not before the ones ahead')
assert.equal(mrsTurn([{ role: 'storekeeper' }], 'u', people), 'site_head', 'the second position of the same person')
assert.equal(mrsTurn([{ role: 'site_head' }], 'u', people), 'storekeeper', 'a receipt signed before the order was fixed')
assert.equal(mrsTurn([{ role: 'storekeeper' }, { role: 'site_head' }], 'x', people), 'supervisor')
assert.equal(mrsTurn([{ role: 'site_head' }, { role: 'storekeeper' }], 'u', people), null)
console.log('material mrs: ok')
