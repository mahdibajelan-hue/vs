import assert from 'node:assert/strict'
import { checkPlan, daysOf, matchProjects, planOf } from './plan.ts'
import { normalise } from '../../reporting/lib/assistantCore.ts'
import { BANK, PROJECTS } from './questionBank.mjs'

const wrong = []
for (const b of BANK) {
  const p = planOf(b.q, PROJECTS, b.ctx), bad = []
  if (p.tool !== b.tool) bad.push(`tool ${p.tool}`)
  if (b.tool !== 'unknown' && b.tool !== 'cannot' && b.tool !== 'find' && b.tool !== 'help' && b.tool !== 'inbox') {
    if ([...p.projects].sort().join() !== b.projects.join()) bad.push(`projects ${p.projects}`)
    if ((p.choices ?? []).join() !== b.choices.join()) bad.push(`choices ${p.choices}`)
    if (p.all !== b.all) bad.push(`all ${p.all}`)
  }
  for (const k of ['metric', 'days', 'order', 'n']) if (b[k] !== undefined && p[k] !== b[k]) bad.push(`${k} ${p[k]}`)
  if (b.words && p.words !== normalise(b.words)) bad.push(`words ${p.words}`)
  if (b.tool === 'unknown' && p.sure) bad.push('sure')
  if (bad.length) wrong.push(`${b.tool}: ${b.q}  →  ${bad.join(', ')}`)
}
const share = 1 - wrong.length / BANK.length
if (process.env.BANK || share < 0.95) console.log(`${BANK.length} questions, ${(share * 100).toFixed(1)}% right\n${wrong.join('\n')}`)
assert.ok(BANK.length >= 140, `${BANK.length} questions`)
assert.ok(share >= 0.95, `only ${(share * 100).toFixed(1)}% right`)
// a question it must refuse is never answered, whatever the share above
for (const b of BANK.filter((x) => x.tool === 'cannot')) assert.equal(planOf(b.q, PROJECTS).tool, 'cannot', b.q)

assert.deepEqual(matchProjects('خط مروارید', PROJECTS), ['C', 'D'])
assert.deepEqual(matchProjects('سه پروژه', PROJECTS), []) // a count is not a pipe size
assert.equal(daysOf('دو هفته پیش'), 14)
// a model's plan: only what is known and allowed passes
assert.equal(checkPlan({ tool: 'delete_all' }, PROJECTS), null)
assert.equal(checkPlan({ tool: 'figure', metric: 'salary' }, PROJECTS), null)
assert.deepEqual(checkPlan({ tool: 'project', projects: ['A', 'Z'] }, PROJECTS), { tool: 'project', projects: ['A'], all: false, sure: true })
assert.equal(checkPlan({ tool: 'change', days: 9999, projects: [] }, PROJECTS).days, 365)

for (const [q, prep, when] of [['برای جلسهٔ فردا آماده‌ام کن', true, 'tomorrow'], ['جلسه‌های امروز من چیست؟', undefined, 'today'], ['جلسات این هفته را بگو', undefined, 'week']]) { const p = planOf(q, PROJECTS); assert.equal(p.tool, 'meeting', q); assert.equal(p.prep, prep, q); assert.equal(p.when, when, q) }
assert.deepEqual(checkPlan({ tool: 'claim', projects: ['A'], words: 'لوله‌گذاری', claimed: 70 }, PROJECTS), { tool: 'claim', projects: ['A'], all: false, sure: true, words: 'لوله‌گذاری', claimed: 70, work: 'lower' })
assert.equal(checkPlan({ tool: 'claim', words: 'جوش', claimed: 700 }, PROJECTS), null); assert.equal(checkPlan({ tool: 'contract', projects: ['A'] }, PROJECTS), null)
// the curve of a project, as it is written and as the microphone hears it; the page of that name can still be opened
{
  const N = [{ id: 'k', name: 'خط انتقال گاز ۴۸ اینچ کوهدشت–سرخس' }, { id: 'a', name: 'خط لوله عجب شیر تبریز' }], t = (q) => { const p = planOf(q, N); return [p.tool, p.projects.join()] }
  for (const q of ['منحنی S پروژه کوهدشت را نشان بده', 'منحنی اس پروژه کوهدشت', 'اس کرو پروژه کوهدشت رو نشون بده', 'اسکرب پروژه کوهدشت', 'S-Curve پروژه کوهدشت', 'نمودار پیشرفت پروژه کوهدشت', 'وضعیت پروژه کوهدشت چطور است؟']) assert.deepEqual(t(q), ['project', 'k'], q)
  assert.deepEqual(t('منحنی S پروژه کوهدشت را باز کن'), ['project', 'k']); assert.equal(t('سلامت و منحنی S در زمان‌بندی پروژه کوهدشت را باز کن')[0], 'command')
}
