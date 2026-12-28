import test from 'node:test'
import assert from 'node:assert/strict'
import { change, lines } from './ruleText.ts'

test('a change says what is lost and what is gained', () => {
  assert.deepEqual(change('ve', 'v'), { lose: 'ثبت', gain: '' })
  assert.deepEqual(change('ve', ''), { lose: 'همهٔ دسترسی', gain: '' })
  assert.deepEqual(change('ve', 'veag'), { lose: '', gain: 'مدیریت کامل' })
  assert.deepEqual(change('ve', 'va'), { lose: 'ثبت', gain: 'تأیید' })
  assert.deepEqual(change('vew', 've'), { lose: 'ویرایش مسئلهٔ دیگران', gain: '' })
  assert.deepEqual(change('ve', 'vewa'), { lose: '', gain: 'ویرایش مسئلهٔ دیگران، تأیید' })
  assert.deepEqual(change('', 'v'), { lose: '', gain: 'دیدن' })
})
test('modules listed together keep their own lines', () => {
  const l = lines([{ module: 'execution', project: 'الف', before: 'verag', after: 'vra' }, { module: 'scheduling', project: 'الف', before: 'verag', after: 'vra' }])
  assert.equal(l.length, 2)
  assert.equal(l[0].module, 'execution')
  assert.equal(l[0].lose, 'ثبت، مدیریت')
})
test('the same change in several projects is one line', () => {
  const l = lines([{ project: 'الف', before: 've', after: 'v' }, { project: 'ب', before: 've', after: 'v' }, { project: 'ج', before: 've', after: '' }])
  assert.equal(l.length, 2)
  assert.deepEqual(l[0].projects, ['الف', 'ب'])
})
