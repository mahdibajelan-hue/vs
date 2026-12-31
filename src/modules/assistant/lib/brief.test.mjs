import assert from 'node:assert/strict'
import { computeHealth, DEFAULT_SETTINGS } from '../../healthcenter/lib/healthCore.ts'
import { today, facts } from '../../reporting/lib/analyticsFixture.mjs'
import { answer } from './answer.ts'
import { questionsFor } from './brief.ts'
import { partsOf, spoken } from './speech.ts'
import { sheetsOf } from './sheets.ts'

const f = facts('a', 'پروژه الف'), h = computeHealth({ today, facts: f, site: null, extra: { punchA: 1, htFailed: 0, capaLate: 0, firstRt: null } }, DEFAULT_SETTINGS, null)
const A = { id: 'a', name: 'پروژه الف', day: today, sheets: Object.fromEntries(sheetsOf(f, h).map((s) => [s.domain, s.facts])) }, names = [{ id: 'a', name: A.name }, { id: 'b', name: 'پروژه ب' }]
const day = (n) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10), plan = (tool, o = {}) => ({ tool, projects: ['a'], all: false, sure: true, ...o }), run = (p, o = {}) => answer(p, { today, names, pages: [A], ...o })
const text = (r) => JSON.stringify(r), res = (o = {}) => ({ id: 'r', minutesId: 'm', code: '', text: 'ارسال برنامهٔ جبرانی', owner: 'کارشناس نمونه', due: day(-5), late: 5, done: false, projectId: 'a', minutes: 'جلسهٔ پیگیری', day: day(-20), ...o })

const q = questionsFor(A); assert.ok(q.length >= 3 && q.length <= 5); assert.ok(q.every((x) => x.sub && x.text.endsWith('؟')))
const m = { id: '1', title: 'پیگیری پیمانکار', day: day(1), time: '۱۰:۰۰', place: 'دفتر مرکزی', people: 'پیمانکار', agenda: '', confidential: false, projectId: 'a', waiting: ['نفر یک'], declined: [] }
const r = run(plan('meeting', { projects: [], prep: true, when: 'tomorrow' }), { meetings: [m], meeting: m, resolutions: [res(), res({ id: 'r2', late: -3 })] })
assert.match(r.lead, /فردا ساعت ۱۰:۰۰ در دفتر مرکزی است؛ ۲ مصوبهٔ باز دارد که ۱ مورد از مهلت گذشته/); assert.ok(r.lines.some((l) => l.head === 'مصوبه‌های باز')); assert.deepEqual(r.context.projects, ['a'])
// a confidential meeting is not named aloud
const c = run(plan('meeting', { projects: [], prep: true }), { meetings: [m], meeting: { ...m, confidential: true } }); assert.ok(![c.say, c.understood, ...partsOf(c)].join(' ').includes('پیگیری پیمانکار') && !partsOf(c).join(' ').includes('دستور جلسه')); assert.ok(!run(plan('meeting', { projects: [], when: 'today' }), { pages: [], meetings: [{ ...m, confidential: true }] }).lead.includes('پیگیری'))
assert.match(run(plan('meeting', { projects: [], when: 'today' }), { pages: [], meetings: [] }).lead, /جلسه‌ای برای امروز/)

const v = run(plan('visit'), { visit: null }); assert.match(v.lead, /برای بازدید «پروژه الف»/); assert.equal(v.lines[0].head, 'در محل بپرسید'); assert.match(run(plan('visit', { projects: [] }), { pages: [], visit: null }).lead, /نام پروژه را بگویید/)
const talk = partsOf(v).map(spoken).join(' '); assert.ok(!/[«»\d۰-۹]/.test(talk), talk)

const rows = [{ title: 'لوله و قراردادن آن در کانال', unit: 'متر', base: 1000, weight: 1, done: 400, entered: 500 }]
const cl = run(plan('claim', { claimed: 70, work: 'lower' }), { rows, approvedOn: day(-3), enteredOn: day(-1) }); assert.match(cl.lead, /۴۰ درصد است \(۴۰۰ از ۱٬۰۰۰ متر\)؛ ۳۰ واحد درصد کمتر از ۷۰ درصد/); assert.match(text(cl), /منتظر تأیید: ۵۰ درصد/); assert.match(text(cl), /ثابت نمی‌کند/)
assert.match(run(plan('claim', { claimed: 70, work: 'actual' })).lead, /پیشرفت ثبت‌شدهٔ کل پروژه .* درصد است؛ .* از ۷۰ درصدِ گفته‌شده/); assert.match(run(plan('claim', { claimed: 70, work: 'weld' }), { rows }).lead, /پیدا نشد/); assert.match(run(plan('claim', { claimed: 70, work: 'weld' }), { rows: [] }).lead, /ثبت نشده/)

const k = { docId: 'd', doc: 'شرایط عمومی', no: '', article: 'ماده ۱۲ تأخیر', heading: '', text: 'پیمانکار برای هر روز تأخیر جریمه می‌پردازد.', projectId: 'a' }
const kr = run(plan('contract', { words: 'جریمه' }), { docs: 1, clauses: [k, { ...k, text: 'بند دیگر' }] }); assert.match(kr.lead, /ماده ۱۲ تأخیر: پیمانکار/); assert.match(text(kr), /تفسیر حقوقی نیست/)
assert.match(run(plan('contract', { words: 'جریمه' }), { docs: 0 }).lead, /بارگذاری نشده/); assert.match(run(plan('contract', { words: 'جریمه' }), { docs: 1, clauses: [] }).lead, /پیدا نشد/)
// closed, and not empty, for the one who may not see it; a question without a project offers them
for (const [tool, shut] of [['contract', 'بخش مالی و قرارداد'], ['meeting', 'بخش دفتر و مصوبه‌ها'], ['claim', 'بخش اجرا']]) assert.match(run(plan(tool), { pages: [], shut }).lead, /باز نیست/)
assert.equal(run(plan('claim', { projects: [], all: true }), { pages: [], ask: names }).choices.length, 2)
assert.match(run(plan('resolutions', { late: true }), { resolutions: [res(), res({ late: null })] }).lead, /۱ مصوبه از مهلت گذشته/); assert.match(run(plan('resolutions', { words: 'لوله' }), { resolutions: [] }).lead, /پیدا نشد/)
