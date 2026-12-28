import test from 'node:test'
import assert from 'node:assert/strict'
import { cellOf, gapText, realText } from './truthText.ts'

const it = (project, real, table, ok = real === table) => ({ project, name: project && `پ${project}`, real, table, ok })
const m = (items) => ({ key: 'risk', ok: items.every((i) => i.ok), real: 'view', table: 'view', items })

test('the sentence names the strongest level first and the projects of each', () => {
  assert.equal(realText({ ...m([it('1', 'view', 'view'), it('2', 'entry', 'entry')]), real: 'entry' }), 'ثبت در «پ2»؛ مشاهده در «پ1»')
  assert.equal(realText({ ...m([it(null, 'own', 'entry', true)]), real: 'own' }), 'فقط خودش')
  assert.equal(realText(undefined), 'بسته')
})
test('a gap says in which direction and where', () => {
  assert.deepEqual(gapText(m([it('1', 'entry', 'view'), it('2', 'view', 'view')])), ['بیش از جدول: جدول «مشاهده» می‌دهد، در عمل «ثبت» است در «پ1».'])
  assert.deepEqual(gapText(m([it('1', 'none', 'approve')])), ['کمتر از جدول: جدول «تأیید» می‌دهد، در عمل «بسته» است در «پ1».'])
})
test('a cell of the map: the strongest over all projects, or the chosen one; access beyond the table wins the mark', () => {
  const t = m([it('1', 'view', 'view'), it('2', 'manage', 'none'), it('3', 'none', 'view')])
  assert.deepEqual(cellOf(t, ''), { real: 'manage', table: 'view', ok: false, gap: 'more' })
  assert.deepEqual(cellOf(t, '1'), { real: 'view', table: 'view', ok: true, gap: null })
  assert.deepEqual(cellOf(t, '3'), { real: 'none', table: 'view', ok: false, gap: 'less' })
})
