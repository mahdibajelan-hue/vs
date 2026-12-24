import test from 'node:test'
import assert from 'node:assert/strict'
import { namesOf, partsOf, staleOf } from './releaseCore.ts'

test('file names are safe and never the same', () => {
  assert.deepEqual(namesOf([{ no: 'A/1', rev: '0', disc: 'Piping' }, { no: 'A-1', rev: '0', disc: 'Piping' }, { no: 'B', rev: 'A', disc: '' }, { no: '..x', rev: 'A', disc: '../..' }], 'AFD'),
    ['Documents/Piping/A-1_Rev0_AFD.pdf', 'Documents/Piping/A-1_Rev0_AFD_2.pdf', 'Documents/General/B_RevA_AFD.pdf', 'Documents/General/x_RevA_AFD.pdf'])
})
test('a large package is cut in parts and loses nothing', () => {
  const d = [40, 40, 40, 300, 10].map((size, i) => ({ size, i })), p = partsOf(d, 100)
  assert.deepEqual(p.map((x) => x.map((y) => y.i)), [[0, 1], [2], [3], [4]]); assert.deepEqual(p.flat(), d); assert.deepEqual(partsOf([], 100), [])
})
test('a receiver is owed the new revision until it is sent', () => {
  const docs = [{ state: 'ok', sent: false }, { state: 'old', sent: false }, { state: 'old', sent: true }, { state: 'review', sent: false }, { state: 'void', sent: false }]
  assert.equal(staleOf({ status: 'issued', docs }).length, 2); assert.equal(staleOf({ status: 'void', docs }).length, 0)
})
