import assert from 'node:assert/strict'
import { aiRows, counterLinks, followLinks, lessonOfLink, lessonsOfWorks, planOf, surchargeLinks } from './plan.ts'
import { linkCoverage } from '../lib/linkCoverage.ts'
const A = (id, title, unit, baseQty, o = {}) => ({ id, itemNo: id, title, unit, baseQty, unitPrice: 10, active: true, approval: 'approved', chapter: '', chapterNo: '1', remark: '', bookId: 'b', parentActivityId: null, ...o })
const acts = [A('510101026', 'ریسه لوله 56 اینچ در کنار کانال', 'متر', 50000), A('510101027', 'اضافه بها به ردیف 510101026 بابت ریسه لوله های عایق شده', 'متر', 50000), A('510101028', 'اضافه بها به ردیف 510101026 بابت شیب بیش از 8 درصد تا 15 درصد', 'متر', 15000),
  A('592231', "نصب گلندها — M20 (3/4'' DIA.)", 'عدد', 12), A('592232', "نصب گلندها — M25 (1'' DIA.)", 'عدد', 4), A('999001', 'فلان ردیف متفرقه', 'عدد', 5), A('x', 'غیرفعال', 'عدد', 5, { active: false })]
const maps = [{ id: 'm', projectId: 'p', formKey: 'string', metricKey: 'length', groupValue: '', activityId: '510101026', factor: 1 }]
const p = planOf(acts, maps, [], [], [])
assert.deepEqual([p.counted.length, p.proposals.map((x) => [x.activity.id, x.work, x.sure]), p.unknown.map((a) => a.id)], [1, [['592231', 'سرسیم‌بندی، گلند و مفصل', true], ['592232', 'سرسیم‌بندی، گلند و مفصل', true]], ['999001']])
assert.deepEqual(p.surcharges.map((s) => [s.activity.id, s.parents.map((x) => x.id), s.hint.mode]), [['510101027', ['510101026'], 'always'], ['510101028', ['510101026'], 'minute']])
assert.equal(p.value.total, 10 * (50000 * 2 + 15000 + 12 + 4 + 5))
assert.deepEqual(surchargeLinks(p.surcharges[0], p.surcharges[0].parents, 1, maps), [{ formKey: 'string', metricKey: 'length', groupValue: '', activityId: '510101027', factor: 1 }])
{ // an «همیشه» surcharge follows its row: a new counter, a new factor, a removed one; a link given to the surcharge itself stays
  const use = { activityId: '510101027', mode: 'always', share: 1, note: '' }, own = { ...maps[0], id: 'own', formKey: 'bend', activityId: '510101027' }, S = (ms) => planOf(acts, ms, [], [use], []).surcharges, m2 = [{ ...maps[0], factor: 2 }, { ...maps[0], id: 's', activityId: '510101027', factor: 1 }, own]
  assert.deepEqual(followLinks(S(maps), [maps[0]], maps).save.map((x) => [x.activityId, x.factor]), [['510101027', 1]])
  assert.deepEqual([followLinks(S(m2), [maps[0]], m2).save.map((x) => x.factor), followLinks(S(m2), [maps[0]], m2).drop], [[2], []])
  assert.deepEqual(followLinks(S(m2.slice(1)), [maps[0]], m2.slice(1)), { save: [], drop: ['s'] })
  assert.deepEqual(followLinks(S(m2), [own], m2), { save: [], drop: [] })
}
// what one contract taught, the next one with other sizes and numbers knows
const lessons = lessonsOfWorks([{ activity: acts[5], work: 'کار ویژه', origin: 'ai' }, { activity: acts[3], work: 'نصب گلند', origin: 'person' }])
const rules = lessons.map((l, i) => ({ id: String(i), ...l, perLine: l.per_line, used: 1 }))
const next = planOf([A('1', "نصب گلندها — M40 (11/2'' DIA.)", 'عدد', 4), A('2', 'فلان ردیف متفرقه', 'عدد', 1)], [], [], [], rules)
assert.deepEqual(next.proposals.map((x) => [x.work, x.origin, x.sure]), [['نصب گلند', 'library', true], ['کار ویژه', 'library', true]])
// the AI: only words leave; it is trusted alone only when it is sure, or with the fixed words
const q = aiRows(p.unknown); assert.deepEqual(q, { rows: [{ i: 0, t: 'فلان ردیف متفرقه', u: 'عدد', c: '' }], ids: [['999001']] })
assert.deepEqual(planOf(acts, maps, [], [], [], { 999001: { work: 'روشنایی', sure: .5 } }).proposals.at(-1).sure, false)
assert.deepEqual(planOf(acts, maps, [], [], [], { 592231: { work: 'سرسیم‌بندی، گلند و مفصل', sure: .4 } }).proposals.find((x) => x.activity.id === '592231').sure, true)
// a counter no fixed rule knows: the pattern of another contract links it, its volume factor worked out from this contract
const reports = [{ id: 'r', formKey: 'geotextile', status: 'approved', reportDate: '2026-01-01', front: '' }], lines = [{ reportId: 'r', status: 'approved', detail: { lengthM: 100 } }], geo = [...acts, A('240311', 'تهیه و اجرای ژئوتکستایل نبافته با مقاومت 7 کیلو نیوتن', 'متر مربع', 2500)]
const cov = linkCoverage({ reports, lines, maps, activities: geo }), metric = cov.rows.find((r) => r.form.key === 'geotextile' && r.metric.key === 'length').metric
assert.equal(counterLinks(cov, geo, maps, []).length, 0)
const l = lessonOfLink({ formKey: 'geotextile', metricKey: 'length', activity: geo.at(-1), metric }, 5); assert.deepEqual([l.per_line, l.factor], [true, 1], 'a contract\'s own factor is not taught')
assert.deepEqual(counterLinks(cov, geo, maps, [{ id: '1', ...l, perLine: l.per_line, used: 2 }]).map((s) => [s.formKey, s.activity.id, s.factor]), [['geotextile', '240311', .05]])
{ const d = planOf(acts, maps, [], [], [], { 592231: { work: 'روشنایی', sure: 1 } }).proposals.find((x) => x.activity.id === '592231'); assert.deepEqual([d.work, d.sure, d.other], ['روشنایی', false, 'سرسیم‌بندی، گلند و مفصل'], 'the AI against the words: a person decides') }
console.log('contract plan: ok')
