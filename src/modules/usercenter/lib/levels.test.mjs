import test from 'node:test'
import assert from 'node:assert/strict'
import { LEVELS, levelIn, moduleNote } from './levels.ts'

test('a level that decides nothing in a module says so', () => {
  assert.equal(levelIn('scheduling', 'manage').plain, false)
  assert.equal(levelIn('execution', 'manage').plain, true)
  assert.equal(levelIn('testing', 'view').plain, false)
  assert.equal(levelIn('weldqc', 'approve').plain, true)
  for (const l of LEVELS) assert.ok(levelIn('risk', l).does)
})
test('the note names the inner role, or that there is none', () => {
  assert.match(moduleNote('scheduling', 'تأییدکننده'), /«تأییدکننده»/)
  assert.match(moduleNote('risk', null), /هنوز نقشی ندارد/)
  assert.equal(moduleNote('weldqc', null), '')
})
