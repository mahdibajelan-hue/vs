import test from 'node:test'
import assert from 'node:assert/strict'
import { ACTIONS, levelAllows } from './perms.ts'

test('a level of the table opens its own class of work and no more', () => {
  const of = (l) => ACTIONS.map((a) => a.key).filter((a) => levelAllows(l, a))
  assert.deepEqual(of('v'), [])
  assert.ok(levelAllows('ve', 'record') && !levelAllows('ve', 'review'))
  assert.ok(levelAllows('vr', 'review') && !levelAllows('vr', 'approve_baseline') && !levelAllows('vr', 'record'))
  assert.ok(levelAllows('vrf', 'approve_baseline') && !levelAllows('vrf', 'record') && !levelAllows('vrf', '*'))
  assert.equal(of('verfg').length, ACTIONS.length)
  assert.ok(levelAllows('verfg', 'configure'))
})
