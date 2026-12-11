import assert from 'node:assert/strict'
import { collect, digest, prefillTemplate, sentences, tripDays, usable, tehranToday } from './dailyLogs.ts'

const logs = [
  { day: '2026-12-11', done: 'بازدید از کارگاه ایستگاه. بررسی جوشکاری خط', meetings: 'جلسه با مهندس رضایی از پیمانکار', issues: 'تأخیر در رسیدن شیرآلات ۳۶ اینچ؛ کمبود جوشکار', decisions: 'مقرر شد پیمانکار تا ۲۰ آذر برنامهٔ جبرانی بدهد', tomorrow: 'بازدید از انبار' },
  { day: '2026-12-10', done: 'رسیدن به اهواز و هماهنگی اولیه', meetings: 'جلسه‌ای نبود', issues: 'موردی نبود', decisions: '', tomorrow: 'بازدید کارگاه' },
  { day: '2026-12-12', done: '', meetings: '', issues: '', decisions: '', tomorrow: '' },
]

// sentences split on Persian punctuation and new lines, «nothing» answers are dropped
assert.deepEqual(sentences('تأخیر در رسیدن شیرآلات؛ کمبود جوشکار\nموردی نبود'), ['تأخیر در رسیدن شیرآلات', 'کمبود جوشکار'])
assert.equal(usable(logs).length, 2, 'the empty night is dropped')
assert.equal(usable(logs)[0].day, '2026-12-10', 'sorted by day')
assert.deepEqual(collect(logs, 'meetings'), ['جلسه با مهندس رضایی از پیمانکار'])

// the overview template takes the work done; the issues template the issues
const ov = prefillTemplate('overview', 'ارزیابی کلی از وضعیت پروژه: \nمهم‌ترین نکته مثبت: ', logs)
assert.ok(ov.startsWith('ارزیابی کلی از وضعیت پروژه: رسیدن به اهواز'), ov)
assert.ok(ov.includes('\nمهم‌ترین نکته مثبت: '), 'other lines stay empty for the visitor')
const ir = prefillTemplate('issues_risks', 'مانع یا مشکل مهم که در گزارش‌های رسمی نیست: \nریسک یا نگرانی تازه: ', logs)
assert.ok(ir.includes('تأخیر در رسیدن شیرآلات ۳۶ اینچ؛ کمبود جوشکار'), ir)

// the merged concerns box takes the nightly issues
const ir2 = prefillTemplate('issues_risks', 'نگرانی، مانع یا ریسکی که دیدید (اثر بر زمان، هزینه، کیفیت یا قرارداد): ', logs)
assert.ok(ir2.includes('تأخیر در رسیدن شیرآلات'), ir2)
// decisions of the nights fill the merged actions table
const act = prefillTemplate('actions', 'اقدام ۱: \nمسئول: \nمهلت (تاریخ): ', logs)
assert.ok(act.startsWith('اقدام ۱: مقرر شد'), act)
// decisions become numbered entries; owner and due stay for the gap round
const dec = prefillTemplate('decisions', 'مصوبه ۱: \nمسئول اقدام: \nمهلت اجرا (تاریخ): \n\nمصوبه ۲: \nمسئول اقدام: ', logs)
assert.ok(dec.startsWith('مصوبه ۱: مقرر شد پیمانکار تا ۲۰ آذر برنامهٔ جبرانی بدهد\nمسئول اقدام: \n'), dec)

// another topic gets only the sentences that use its words, under the template
const pr = prefillTemplate('construction', 'پیشرفت اجرا: ', logs, ['جوش', 'کارگاه'])
assert.ok(pr.includes('از گزارش‌های شبانه') && pr.includes('- بازدید از کارگاه ایستگاه') && pr.includes('- بررسی جوشکاری خط'), pr)
// nothing related → the template is untouched
assert.equal(prefillTemplate('legal', 'نکتهٔ قراردادی: ', logs, ['قرارداد', 'حقوقی']), 'نکتهٔ قراردادی: ')
assert.equal(prefillTemplate('overview', 'ارزیابی کلی: ', []), 'ارزیابی کلی: ')

// the digest lists every reported night
const dg = digest(logs, (d) => d)
assert.ok(dg.includes('۲ گزارش شبانهٔ') || dg.includes('2 گزارش') || dg.includes('گزارش شبانهٔ'), dg)
assert.ok(dg.includes('2026-12-10 — کارها: رسیدن به اهواز و هماهنگی اولیه') && dg.includes('مسائل: تأخیر'), dg)

assert.deepEqual(tripDays('2026-12-30', '2027-01-01'), ['2026-12-30', '2026-12-31', '2027-01-01'])
assert.deepEqual(tripDays('2026-12-10', '2026-12-09'), ['2026-12-10'])
// 21:00 UTC on 9 Dec is 00:30 on 10 Dec in Tehran
assert.equal(tehranToday(new Date('2026-12-09T21:00:00Z')), '2026-12-10')

console.log('missions daily logs: all assertions passed')
