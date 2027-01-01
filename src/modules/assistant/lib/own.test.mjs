import assert from 'node:assert/strict'
import { answer } from './answer.ts'
import { dueIn, draftIn, TOPICS, topicIn, watchIn } from './asks.ts'
import { kept } from './own.ts'
import { planOf } from './plan.ts'
import { topicSay } from './topics.ts'

const today = '2026-12-22', names = [{ id: 'a', name: 'کویر ساحل' }, { id: 'b', name: 'دشت سبز' }]
const say = (plan, more = {}) => answer({ projects: [], all: true, sure: true, ...plan }, { today, names, pages: [], ...more }), all = (r) => JSON.stringify([r.lead, r.lines, r.notes])
const hit = (o = {}) => ({ kind: 'letter', ref: 'l1', page: 0, project_id: 'a', title: 'تمدید پیمان', piece: 'درخواست تمدید پیمان به مدت سه ماه', day: '2026-12-01', place: { module: 'correspondence', deep: 'correspondence' }, score: 3, share: 1, ...o })

// nothing found is said so, and an answer is offered all the same; a find in part is not called a full one
assert.match(say({ tool: 'unknown', words: 'نشست خاک' }, { hits: [] }).lead, /پیدا نکردم و حدس هم نمی‌زنم/); assert.equal(say({ tool: 'unknown', words: 'نشست خاک' }, { hits: [] }).deep, 'نشست خاک')
assert.match(say({ tool: 'find', words: 'تمدید پیمان' }, { hits: [hit({ share: 0.5 })] }).lead, /بخشی از آن را دارند/); assert.match(say({ tool: 'find', words: 'تمدید پیمان' }, { hits: [hit()] }).lead, /۱ مورد پیدا شد/)
// a quotation, its page and its record
const f = say({ tool: 'find', words: 'تمدید', deep: true }, { hits: [hit({ kind: 'file_letter', page: 3 })], cover: { at: '2026-12-22T00:00:00Z', files: 10, text: 6, waiting: 1 } })
assert.match(f.lines[0].sub, /صفحهٔ ۳.*«درخواست تمدید پیمان/); assert.equal(f.lines[0].go.record, 'l1'); assert.match(f.notes.join(' '), /۶ فایل از ۱۰ فایل.*۳ فایل متن قابل‌خواندن ندارد/); assert.equal(f.deep, undefined)
assert.match(say({ tool: 'find', words: 'تمدید' }, { hits: [], nolib: true }).notes.join(' '), /هنوز روی سرور آماده نشده/)
// a subject inside a part: its finds, or an honest word that there is none
assert.match(say({ tool: 'topic', topic: 'letters', words: 'تمدید' }, { topicData: { rows: { letters: [{ id: 'x', dir: 'in', subject: 'الف', letter_date: '2026-12-10' }] } }, hits: [hit()] }).lead, /۱ مورد دربارهٔ «تمدید»/)
assert.match(say({ tool: 'topic', topic: 'letters', words: 'زلزله' }, { topicData: { rows: { letters: [{ id: 'x', dir: 'in', subject: 'الف', letter_date: '2026-12-10' }] } }, hits: [] }).notes.join(' '), /دربارهٔ «زلزله».*پیدا نشد/)
assert.match(say({ tool: 'topic', topic: 'letters' }, { shut: 'بخش «نامه‌ها»' }).lead, /باز نیست/)

// every part: an empty one never becomes «zero», a full one has no hole in its sentences
const R = {
  people: { team: [{ project_id: 'a', person_name: 'سارا احمدی', position_title: 'مدیر پروژهٔ کارفرما', phone: '0912' }, { project_id: 'a', person_name: 'رضا کریمی', position_title: 'سرپرست کارگاه', phone: null, end_date: '2026-01-01' }] },
  firms: { contracts: [{ master_project_id: 'a', contract_role: 'main_epc', firm: 'شرکت نمونه', title: 'پیمان', status: 'active', start_date: '2026-01-01', planned_completion_date: '2027-06-01' }] },
  guarantees: { guarantees: [{ master_project_id: 'a', number: '12', guarantee_type: 'bank_guarantee', amount: 5e10, currency: 'IRR', expiry_date: '2027-01-10', status: 'active' }, { number: '13', guarantee_type: 'bank_guarantee', amount: 1, expiry_date: '2026-12-01', status: 'active' }] },
  letters: { letters: [{ id: 'x', project_id: 'a', dir: 'in', subject: 'الف', letter_date: '2026-12-10', reply_by: '2026-12-15', from_org: 'سازمان' }, { id: 'y', dir: 'out', subject: 'ب', letter_date: '2026-12-01', reply_to: 'z' }] },
  statements: { statements: [{ master_project_id: 'a', no: 4, period_to: '2026-11-21', status: 'submitted', this_amount: 2e10, payable: 1e10 }] },
  land: { parcels: [{ master_project_id: 'a', code: 'P1', title: 'زمین', next_deadline: '2026-12-01', next_deadline_label: 'استعلام' }], crossings: [{ master_project_id: 'a', code: 'C1', name: 'راه', custodian: 'راهداری', permit_status: 'requested' }], stages: [{ stage_key: 'payment', status: 'done' }] },
  daily: { reports: [{ id: 'r1', project_id: 'a', report_no: '77', report_date: '2026-12-21', status: 'approved', notes: 'حفاری' }], resources: [{ report_id: 'r1', kind: 'man', name: 'جوشکار', active_qty: 7 }, { report_id: 'r1', kind: 'equip', name: 'بیل', active_qty: 2, idle_qty: 1 }], stoppages: [{ report_id: 'r1', category: 'weather', hours: 3, description: 'باد' }] },
  orders: { orders: [{ master_project_id: 'a', po_number: 'PO-1', po_date: '2026-10-01', status: 'issued', firm: 'سازنده' }], shipments: [{ master_project_id: 'a', shipment_number: 'S1', status: 'in_transit', eta: '2026-12-01' }] },
  docs: { docs: [{ project_id: 'a', doc_no: 'D1', title: 'نقشه', discipline: 'PIPING', status: 'issued', due_date: '2026-12-01' }, { project_id: 'a', doc_no: 'D2', title: 'نقشه', status: 'required', due_date: '2026-12-01', critical: true }] },
  tests: { sections: [{ master_project_id: 'a', code: 'T1', stage: 'strength', failed: false, planned_date: '2026-12-20' }], packs: [{ master_project_id: 'a', code: 'T2', stage: 'leak', failed: true, failed_note: 'افت فشار' }] },
  locals: { concerns: [{ master_project_id: 'a', title: 'گرد و خاک', status: 'open', owner: '', due_date: '2026-12-01' }], talks: [{ master_project_id: 'a', next_action: 'بازدید', next_due: '2026-12-10', next_owner: 'کریمی', next_done: false }] },
  milestones: { milestones: [{ project_id: 'a', title: 'شروع جوش', contract_date: '2027-01-20' }], contracts: [] },
  ncr: { ncr: [{ project_id: 'a', code: 'N1', description: 'ترک', severity: 'high', status: 'open', due_date: null }], capa: [] },
}
for (const topic of Object.keys(TOPICS)) {
  const ask = { topic, today, about: '«کویر ساحل»', of: () => 'کویر ساحل' }, full = topicSay(ask, { rows: R[topic] }), none = topicSay(ask, { rows: {} })
  assert.ok(full.lead && full.lines.length, topic); assert.ok(!/undefined|NaN|null|\[object/.test(JSON.stringify(full).replace(/"projectId":null/g, '')), `${topic}: ${JSON.stringify(full)}`)
  assert.match(none.lead, /پیدا نشد\.$/, topic); assert.match(none.notes.join(), /باز نباشد/, topic)
}
const T = (topic, more = {}) => topicSay({ topic, today, about: 'x', of: () => '', ...more }, { rows: R[topic] })
assert.match(T('people', { words: 'مدیر پروژه' }).lead, /سارا احمدی است/); assert.match(T('people', { words: 'سرپرست کارگاه' }).lead, /ثبت نشده است/) // who has left is not named
assert.match(T('guarantees').lead, /۲ ضمانت‌نامه فعال است؛ تاریخ ۱ مورد گذشته و ۱ مورد تا دو ماه/); assert.match(T('letters', { late: true }).lead, /۱ نامهٔ رسیده.*مهلت ۱ مورد گذشته/)
assert.match(T('daily').lead, /دیروز است: ۷ نفر و ۲ دستگاه/); assert.match(T('docs').lead, /از ۲ مدرک مهندسی، ۰ مورد تأیید شده و ۱ مورد از موعد/)

// promises: judged by the first date that was given
const P = (o) => ({ what: 'کار', who: 'احمدی', project: 'a', due: '2026-12-01', first: null, done: null, open: true, kind: 'اقدام', ...o })
const rows = [P({}), P({ open: false, done: '2026-11-30' }), P({ open: false, done: '2026-12-10', due: '2026-12-15', first: '2026-12-05' }), P({ due: '2026-12-25', who: 'کریمی' })], k = kept(rows, today)
assert.deepEqual([k.onTime.length, k.late.length, k.overdue.length, k.open.length, k.moved.length], [1, 1, 1, 2, 1])
const pr = say({ tool: 'promises' }, { promises: rows }); assert.match(pr.lead, /از ۲ قولِ انجام‌شده، ۱ مورد سر وقت بود؛ ۱ قول از مهلت گذشته/); assert.ok(!/undefined|NaN/.test(all(pr)))

// asked to keep something: nothing is written by the answer itself, it only offers
const w = planOf('اگر پیشرفت کویر ساحل زیر ۴۰ درصد رفت خبرم کن', names); assert.deepEqual([w.tool, w.metric, w.watch], ['watch', 'actual', { op: 'below', value: 40 }])
const wr = answer(w, { today, names, pages: [] }); assert.equal(wr.offer.kind, 'watch'); assert.match(wr.lead, /پیشرفت واقعی کمتر از ۴۰٪? ?(درصد)? ?باشد؟/)
assert.deepEqual(watchIn('اگر 5 روز گزارشی نیامد', undefined), { op: 'silent', value: 5 }); assert.equal(watchIn('حواست به کارها باشد', undefined), null)
assert.deepEqual(draftIn('یک اقدام ثبت کن که نقشه پیگیری شود تا ده روز دیگر', today), { kind: 'action', title: 'نقشه پیگیری شود', due: '2027-01-01' })
assert.equal(dueIn('تا 15 بهمن', today), '2027-02-04'); assert.equal(dueIn('تا اخر ماه', today), '2027-01-20'); assert.equal(draftIn('یک اقدام ثبت کن', today).title, '')
const d = answer(planOf('یک اقدام برای کویر ساحل ثبت کن: پیگیری لوله', names), { today, names, pages: [] }); assert.deepEqual([d.offer.kind, d.offer.projectId, d.offer.draft.title], ['draft', 'a', 'پیگیری لوله'])
for (const q of ['این اقدام را تأیید کن', 'همین مسئله را حذف کن']) assert.equal(planOf(q, names).tool, 'cannot', q)
// the five never come by themselves
for (const q of ['سلام', 'وضعیت همهٔ پروژه‌ها چطور است؟', 'چه چیزی منتظر من است؟']) assert.ok(!['promises', 'morning', 'watch', 'report', 'draft'].includes(planOf(q, names).tool), q)
for (const q of ['ضمانت نامه ها', 'موافقت نامه', 'اساس نامه']) assert.notEqual(topicIn(q), 'letters', q)
const mo = say({ tool: 'morning', all: false }, { work: [{ title: 'امضا', project: 'کویر ساحل', due: '2026-12-22', urgent: false, key: 'k' }], meetings: [], promises: rows, watches: [] }); assert.match(mo.lead, /جلسه‌ای در تقویم شما نیست و ۱ کار منتظر شماست که ۱ مورد/)

// the project's own number is never the bound of a watch, nor «کدام‌اند» a subject
const P2 = [{ id: 'p48', name: 'خط انتقال گاز ۴۸ اینچ کوهدشت–سرخس' }]
assert.deepEqual(planOf('حواست باشه اگر پیشرفت خط ۴۸ اینچ زیر ۹۰ درصد رفت', P2).watch, { op: 'below', value: 90 }); assert.deepEqual(planOf('حواست باشه اگر پیشرفت خط چهل و هشت اینچ زیر نود درصد رفت', P2).watch, { op: 'below', value: 90 })
assert.deepEqual(planOf('اگر برای خط ۴۸ اینچ ۵ روز گزارشی نیامد خبرم کن', P2).watch, { op: 'silent', value: 5 }); assert.equal(planOf('نقاط عطف خط ۴۸ اینچ کدام‌اند؟', P2).words, undefined); assert.equal(planOf('حواست به خط ۴۸ اینچ باشد', P2).watch, undefined)
assert.equal(planOf('چرا لولهٔ روکش‌دار دیر رسید و مقصرش گمرک بود؟', P2).tool, 'find'); assert.equal(planOf('چرا خط ۴۸ اینچ عقب است؟', P2).tool, 'causes')
// what could not be read is not called «nothing»
assert.match(topicSay({ topic: 'letters', today: '2026-12-22', of: () => '', about: 'پروژه' }, { rows: { letters: [] }, shut: true }).lead, /نتوانستم بخوانم/)
assert.match(topicSay({ topic: 'firms', words: 'پیمانکار', today: '2026-12-22', of: () => '', about: 'پروژه' }, { rows: { contracts: [{ contract_role: 'main_epc', status: 'active', title: 'قرارداد EPC', firm: '' }, { contract_role: 'tpi', status: 'active', title: 'بازرسی', firm: 'ب' }] } }).lead, /قرارداد EPC.*نوشته نشده/)
assert.equal(planOf('دنبال روکش لولهٔ خط ۴۸ اینچ بگرد', P2).words, 'روکش لولهٔ')
