import assert from 'node:assert/strict'
import { personIn, pick } from './pick.ts'
import { ABILITIES } from './guide.ts'
import { planOf } from './plan.ts'
import { PROJECTS } from './questionBank.mjs'
const C = [
  { label: 'وضعیت', options: ['فعال (باز)', 'همهٔ وضعیت‌ها', 'در حال پایش', 'بسته شده'] }, { label: 'سطح', options: ['همهٔ سطوح', 'بحرانی', 'زیاد', 'متوسط', 'کم'] },
  { label: 'مالک', options: ['همهٔ مالکان', 'بدون مالک', 'رضا احمدی', 'سارا احمدی', 'علی کاظمی · مدیر پروژه'] }, { label: '', options: ['بازنگری معوق'] }, { label: '', options: ['نیازمند توجه'] },
]
const said = (w) => { const r = pick(w, C); return [r.choices.map((c) => C[c.control].options[c.option]).sort().join('|'), r.left.join(' '), r.many.join(' ')] }
assert.deepEqual(said('بحرانی بدون مسئول'), ['بحرانی|بدون مالک', '', ''])
assert.deepEqual(said('بحرانی‌ها'), ['بحرانی', '', ''])
assert.deepEqual(said('مهم که مسئولش کاظمی است'), ['زیاد|علی کاظمی · مدیر پروژه', '', ''])
assert.deepEqual(said('مسئولش احمدی'), ['', '', 'احمدی'])
assert.deepEqual(said('مسئولش رضا احمدی'), ['رضا احمدی', '', ''])
assert.deepEqual(said('بسته شده'), ['بسته شده', '', ''])
assert.deepEqual(said('نیازمند توجه متوسط'), ['متوسط|نیازمند توجه', '', ''])
assert.deepEqual(said('بنفش'), ['', 'بنفش', ''])
const people = [{ n: 'رضا احمدی' }, { n: 'سارا احمدی' }, { n: 'علی کاظمی' }], who = (s) => personIn(s, people, (p) => p.n)?.n ?? null
assert.equal(who('کاظمی'), 'علی کاظمی'); assert.equal(who('احمدی'), null); assert.equal(who('سارا احمدی'), 'سارا احمدی'); assert.equal(who('نوری'), null)
// every sentence of the guide is understood as it stands
for (const q of ABILITIES.flatMap((a) => a.tries)) { const p = planOf(q.replace('پروژهٔ …', 'پروژهٔ کویر ساحل').replace('نامهٔ …', 'نامهٔ گمرک').replace('ثبت کن: …', 'ثبت کن: لوله دیر می‌رسد').replace('مسئولش …', 'مسئولش کاظمی').replace('دنبال … بگرد', 'دنبال لوله بگرد'), PROJECTS, null, { module: 'risk', project: null }); assert.ok(p.sure && !['unknown', 'cannot'].includes(p.tool), `${q} → ${p.tool}`) }
console.log('pick ok')
