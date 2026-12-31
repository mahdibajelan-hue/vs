import test from 'node:test'
import assert from 'node:assert/strict'
import { LEVELS, levelIn, moduleLevels, moduleNote } from './levels.ts'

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

test('a module that follows the table has a word for each of its levels', () => {
  for (const m of ['statements', 'change', 'material', 'landacq', 'pssr', 'testing', 'stagegate', 'stakeholders', 'pipelinedigitaltwin', 'stationpiping']) { const x = moduleLevels(m, true, null); assert.ok(x.levels.length >= 5); for (const l of x.levels) assert.ok(x.does(l).does, `${m} ${l}`) }
  assert.equal(moduleLevels('material', true, null).shown('review'), 'review'); assert.equal(moduleLevels('stakeholders', true, null).shown('submit'), 'entry')
  assert.match(levelIn('estimator', 'manage').does, /برآوردهای خودش/); assert.equal(levelIn('missions', 'none').plain, true)
})
