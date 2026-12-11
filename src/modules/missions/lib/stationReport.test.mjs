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

// ---- into the final report
{
  const { stationPrefill } = await import('./stationReport.ts')
  const items = [
    { title: 'جلسهٔ شروع', status: 'done', checklist: [], report: { kind: 'meeting', answers: { outcome: 'برنامهٔ جبرانی خواسته شد' }, actions: [{ what: 'ارسال برنامهٔ جبرانی', who: 'پیمانکار', due: '۲۰ آذر' }, { what: 'تسریع شیرآلات', who: 'خرید', due: '' }] } },
    { title: 'مرور برنامه و پیشرفت', status: 'done', checklist: [], report: { kind: 'docs', answers: { actual: '42', planned: '50', deviation: 'جوشکاری ۸٪ عقب' } } },
    { title: 'بازدید جبهه‌ها', status: 'partial', checklist: [{ text: 'حفاظ ترانشه', result: 'issue', note: '' }], report: { kind: 'field', issues: [{ text: 'نشتی شیر', severity: 'high' }], reason: 'باران' } },
    { title: 'انبار', status: 'skipped', checklist: [], report: {} },
  ]
  const ov = stationPrefill('overview', 'ارزیابی کلی از وضعیت پروژه: \nمهم‌ترین نکته مثبت: ', items)
  assert.ok(ov.startsWith('ارزیابی کلی از وضعیت پروژه: ۲ از ۳ ایستگاه برنامه انجام شد؛ برنامهٔ جبرانی خواسته شد'), ov)
  const pr = stationPrefill('progress', 'پیشرفت واقعی (درصد): \nپیشرفت برنامه‌ای در همین زمان (درصد): \nفعالیت‌ها یا بخش‌های عقب‌تر از برنامه (به همراه میزان انحراف): ', items)
  assert.ok(pr.includes('پیشرفت واقعی (درصد): 42')); assert.ok(pr.includes('(درصد): 50')); assert.ok(pr.includes('انحراف): جوشکاری ۸٪ عقب'))
  const ir = stationPrefill('issues_risks', 'نگرانی، مانع یا ریسکی که دیدید (اثر بر زمان، هزینه، کیفیت یا قرارداد): ', items)
  assert.ok(ir.includes('نشتی شیر (شدت زیاد — بازدید جبهه‌ها)')); assert.ok(ir.includes('حفاظ ترانشه (شدت متوسط')); assert.ok(ir.includes('«بازدید جبهه‌ها» ناقص ماند: باران'))
  const ac = stationPrefill('actions', 'اقدام ۱: \nمسئول: \nمهلت (تاریخ): \n\nاقدام ۲: \nمسئول: \nمهلت (تاریخ): \n\nپیشنهاد: ', items)
  assert.equal(ac.split('\n').slice(0, 7).join('|'), 'اقدام ۱: ارسال برنامهٔ جبرانی|مسئول: پیمانکار|مهلت (تاریخ): ۲۰ آذر||اقدام ۲: تسریع شیرآلات|مسئول: خرید|مهلت (تاریخ): ')
  // nothing reported yet: the template is left alone
  assert.equal(stationPrefill('overview', 'ارزیابی کلی: ', [{ title: 'x', status: 'planned', checklist: [] }]), 'ارزیابی کلی: ')
  console.log('station prefill ok')
}
