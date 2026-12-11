import assert from 'node:assert/strict'
import { stationKind, questionsFor, stationIssues, reportProblems, stationLine, isReported, asksActions } from './stationReport.ts'

assert.equal(stationKind('جلسهٔ شروع با مدیر پروژهٔ پیمانکار', 'kickoff'), 'meeting')
assert.equal(stationKind('جلسهٔ جمع‌بندی و صورتجلسه'), 'meeting')
assert.equal(stationKind('مرور برنامه و پیشرفت'), 'docs')
assert.equal(stationKind('بازدید جبهه‌های کاری'), 'field')
assert.equal(stationKind('انبار و مواد خطرناک'), 'field')
assert.equal(stationKind('ناهار'), 'other')
assert.ok(asksActions('meeting')); assert.ok(!asksActions('field'))
const q = questionsFor('docs', 'مرور برنامه و پیشرفت')
assert.deepEqual(q.map((x) => x.key), ['actual', 'planned', 'deviation']); assert.ok(q[0].numeric)
assert.deepEqual(questionsFor('docs', 'بررسی صورت‌وضعیت').map((x) => x.key), ['outcome', 'deviation'])

const item = { title: 'بازدید جبهه‌های کاری', status: 'partial', checklist: [{ text: 'حفاظ ترانشه', result: 'issue', note: 'نصب نشده' }, { text: 'PPE', result: 'ok' }],
  report: { kind: 'field', answers: { observation: 'جوشکار کم است' }, issues: [{ text: 'نشتی شیر', severity: 'high' }, { text: ' ', severity: 'low' }], reason: 'باران' } }
const iss = stationIssues(item)
assert.equal(iss.length, 2); assert.equal(iss[0].severity, 'high'); assert.equal(iss[1].text, 'حفاظ ترانشه: نصب نشده')
assert.deepEqual(reportProblems('planned', {}), ['نتیجهٔ ایستگاه را انتخاب کنید.'])
assert.equal(reportProblems('partial', {}).length, 1)
assert.equal(reportProblems('partial', { reason: 'باران' }).length, 0)
assert.equal(reportProblems('done', {}).length, 0)
assert.equal(stationLine(item), 'بازدید جبهه‌های کاری (ناقص): جوشکار کم است — دلیل: باران — 2 مشکل')
assert.ok(isReported(item)); assert.ok(!isReported({ status: 'planned', report: {} })); assert.ok(isReported({ status: 'planned', report: { reportedAt: 'x' } }))
console.log('station report ok')
