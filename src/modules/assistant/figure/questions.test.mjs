import assert from 'node:assert/strict'
import { planOf } from '../lib/plan.ts'
import { FIRST } from '../lib/first.ts'
import { ALL_OFFERED, industrialQuestions } from './questions.ts'

// a question he offers himself is never answered with «نفهمیدم»: the rules know it, without a model and inside the project one stands in
const here = { projects: ['p1'], tool: null }, list = [{ id: 'p1', name: 'خط انتقال نمونه' }, { id: 'p2', name: 'ایستگاه آزمایشی' }], bad = []
for (const q of ALL_OFFERED) { const p = planOf(q, list, here); if (!p.sure || ['unknown', 'cannot', 'help'].includes(p.tool)) bad.push(`${q} → ${p.tool}${p.sure ? '' : ' (unsure)'}`); else if (/چقدر|چند/.test(q) && p.tool !== 'figure') bad.push(`${q} → ${p.tool}`) }
assert.deepEqual(bad, [])
for (const q of FIRST) assert.notEqual(planOf(q, list, null).tool, 'unknown', q)
assert.equal(industrialQuestions(null).length, 3); assert.equal(industrialQuestions('office').length, 3)
