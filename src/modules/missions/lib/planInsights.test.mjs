import assert from 'node:assert/strict'
import { planAdherence } from './planInsights.ts'

const row = (o) => ({ missionId: 'm1', title: 'x', status: 'planned', checklist: [], note: '', addedOnTrip: false, templateKey: 'hse', report: {}, ...o })
const a = planAdherence([
  row({ title: 'جلسهٔ شروع', status: 'done' }),
  row({ title: 'انبار', status: 'done', report: { issues: [{ text: 'کپسول شارژ نیست', severity: 'high' }] } }),
  row({ title: 'انبار', missionId: 'm2', status: 'partial', report: { reason: 'کلید نبود', issues: [{ text: 'برچسب ندارد', severity: 'medium' }] }, checklist: [{ text: 'MSDS', result: 'issue' }] }),
  row({ title: 'کمپ', status: 'skipped', note: 'حذف از برنامه — کلید نبود' }),
  row({ title: 'آشپزخانه', status: 'not_done', note: 'جابجایی از یکشنبه 10:00 به یکشنبه 14:00 — دیر رسیدیم', report: { reason: 'وقت نشد' } }),
  row({ title: 'بازدید تازه', status: 'done', addedOnTrip: true }),
  row({ title: 'جمع‌بندی', status: 'planned', missionId: 'm2' }),
])
assert.equal(a.missions, 2); assert.equal(a.stations, 7)
assert.deepEqual([a.done, a.partial, a.notDone, a.skipped, a.open], [3, 1, 1, 1, 1])
assert.equal(a.moved, 1); assert.equal(a.added, 1); assert.equal(a.reported, 5)
assert.deepEqual(a.issues, { low: 0, medium: 2, high: 1, critical: 0 })
assert.equal(a.adherence, 33, '2 of the 6 planned stations done (the added one does not count)')
assert.deepEqual(a.reasons[0], { text: 'کلید نبود', count: 2 })
assert.deepEqual(a.hot[0], { title: 'انبار', issues: 3, missions: 2 })
assert.equal(planAdherence([]).adherence, 0)
console.log('plan insights ok')
