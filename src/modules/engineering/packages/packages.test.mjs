import assert from 'node:assert/strict'
import { packOfRow, packsOfDoc, isOffice, isMinor, planPackages, NO_LEARNED } from './catalog.ts'
import { packViews, packLinks, blockers } from '../../execution/lib/engine/packages.ts'

const R = (chapter, title, book = 'خطوط لوله ۱۴۰۲', o = {}) => ({ id: title, itemNo: '1', title, chapter, book, parentId: null, ...o })
// ── rows
for (const [k, r] of [
  ['string', R('فصل اول - عملیات ریسه', 'ریسه لوله 56 اینچ در کنار کانال')],
  ['weld', R('فصل دوم - آماده سازی و جوشکاری خط لوله', 'خم زدن و جوشکاری لوله')], ['weld', R('فصل نهم - برش و پخ زنی', 'برش و پخ سرلوله')],
  ['ndt', R('فصل سوم - آزمایش های کنترل کیفیت جوش', 'پرتونگاری از جوش لوله')], ['coat', R('فصل چهارم - عایقکاری و لوله گذاری', 'تکمیل عایق کاری')],
  ['valve', R('فصل پنجم - نصب شیر آلات و دستگاه پرتاب و دریافت توپک', 'نصب شیرهای میان مسیری جوشی')], ['trap', R('فصل پنجم - نصب شیر آلات و دستگاه پرتاب و دریافت توپک', 'نصب دستگاه پرتاب / دریافت توپک')],
  ['trench', R('فصل سیزدهم - عملیات خاکی', 'حفاری کانال در زمین غیر سنگی')], ['backfill', R('فصل سیزدهم - عملیات خاکی', 'پرکردن کانال ( خاکریز خاک سرندی )')],
  ['row', R('فصل سوم -عملیات خاکی با ماشین', 'خاکبرداری در زمین نوع I', 'راه و باند ۱۴۰۳')], ['site', R('3- عملیات خاکی با ماشین', 'کندن زمین', 'ابنیه ۱۴۰۳')],
  ['concrete', R('6- قالب بندی فولادی', 'قالبندی', 'ابنیه')], ['steel', R('9- کارهای فولادی سنگین', 'تهیه ، ساخت و نصب ستون', 'ابنیه')], ['elec', R('فصل بیست و دوم - کارهای برق - سر سیمبندی', 'نصب گلندها', 'ایستگاه تراکم و برق')],
  ['cp', R('فصل بیست و ششم - کارهای برق - نصب سیستم اتصال زمین، برقگیر و حفاظت کاتدی', 'نصب الکترود', 'برق')], [null, R('8- حمل', 'حمل سیمان پاکتی')], [undefined, R('متفرقه', 'کار نامشخص', '')],
]) assert.equal(packOfRow(r), k, `${r.chapter} | ${r.title}`)
assert.ok(isMinor(R('', 'اضافه بها به ردیف 5')) && isMinor(R('', 'اضافه‌بها بابت شیب')) && isMinor(R('', 'x', '', { parentId: 'p' })) && !isMinor(R('', 'ریسه')))

// ── documents
const D = (title, discipline = 'Pipeline', category = '', docNo = title) => ({ id: title, docNo, title, discipline, category })
for (const t of ['Technical Bid Evalution for Pipeline Pipe', 'Material Requisition for Barred Tee', 'MTO for Pipe Casing', 'Data Sheets for Hot Induction Bend', 'Pipeline Design Criteria', 'Specification for Ball Valves', 'Final Data Book']) assert.ok(isOffice(D(t)), t)
assert.ok(isOffice(D('Pipe', 'Pipeline', '', '791355-PP1-PLN-PL-VDR-0001')) && !isOffice(D('Specification for Concrete Works', 'Civil', 'SPC')))
assert.deepEqual(packsOfDoc(D('Welding Procedure Specification (WPS)', 'Pipeline', 'SPC')), ['weld'])
assert.ok(packsOfDoc(D('Pipeline Crossing Drawings')).includes('cross')); assert.deepEqual(packsOfDoc(D('Typical Drawing for Marker Plate at Cased Crossings')), ['backfill'])
assert.deepEqual(packsOfDoc(D('L.B.V.s Area Electrical Cable Route Layout', 'Electrical', 'LAY')), ['elec']) // the trade, not the place
assert.deepEqual(packsOfDoc(D('Launcher Area Piping Plan', 'Piping', 'DWG')), ['trap']); assert.deepEqual(packsOfDoc(D('Pipeline Hydraulic Simulation Report', 'Process', 'REP')), [])

// ── the plan, and what earlier projects taught
const acts = [R('فصل اول - عملیات ریسه', 'ریسه'), R('فصل دوم - آماده سازی و جوشکاری خط لوله', 'جوشکاری'), R('متفرقه', 'کار ویژه', ''), R('8- حمل', 'حمل سیمان')], docs = [D('Specification for pipeline Welding', 'Pipeline', 'SPC'), D('Lifting Plan'), D('Hot Bend Handling')]
const p0 = planPackages(acts, docs)
assert.deepEqual(p0.packs.map((p) => p.key), ['string', 'weld']); assert.deepEqual(p0.unknown, ['کار ویژه']); assert.equal(p0.acts.find((a) => a.id === 'حمل سیمان').key, null); assert.deepEqual(p0.docs.map((d) => `${d.key}:${d.id}`), ['weld:Specification for pipeline Welding', 'weld:Hot Bend Handling'])
const L = { projects: [], packs: [{ p: 'A', k: 'x-1', t: 'کار ویژه', l: 7, s: 90 }, { p: 'A', k: 'weld', t: 'جوش', l: 40, s: 4 }], rows: [{ p: 'A', k: 'x-1', i: '1', t: 'کار ویژه' }],
  docs: [{ p: 'A', k: 'string', t: 'LIFTING  plan-791355', y: true }, { p: 'A', k: 'weld', t: 'hot bend handling', y: false }, { p: 'B', k: 'weld', t: 'hot bend handling', y: false }] }
const p1 = planPackages(acts, docs, L)
assert.deepEqual(p1.packs.map((p) => `${p.key}/${p.lead}`), ['string/14', 'weld/40', 'x-1/7']); assert.deepEqual(p1.unknown, [])
assert.deepEqual(p1.docs.map((d) => `${d.key}:${d.src}`), ['weld:rule', 'string:learned']) // confirmed before: suggested; removed before: not again
assert.deepEqual(planPackages(acts, docs, L, 'none').docs, p0.docs); assert.equal(planPackages(acts, docs, L, 'B').docs.length, 1)
assert.equal(planPackages([], docs, NO_LEARNED, null, [{ key: 'weld', title: 'x', lead: 1 }]).docs.length, 2) // a package made by hand gets its documents

// ── the light
const today = '2026-06-01', act = (id, o = {}) => [id, { id, title: id, parentActivityId: null, plannedStart: '2026-06-20', plannedEnd: '2026-07-20', weight: 1, base: 10, cum: 0, ...o }]
const doc = (id, status, o = {}) => [id, { id, code: id, title: id, status, actualPrepared: null, actualApproved: null, plannedPrepared: null, plannedApproved: null, ...o }]
const run = (o = {}) => packViews({ packs: [{ id: 'P', projectId: 'x', key: 'weld', title: 'جوش', sort: 1, lead: 14, startOn: null, active: true, reviewedAt: 'y', ...o.pack }], acts: (o.acts ?? [act('a')]).map(([id]) => ({ id, projectId: 'x', packageId: 'P', byHand: false })),
  docs: (o.docs ?? []).map(([id, , mark]) => ({ id: `r${id}`, projectId: 'x', packageId: 'P', docId: id, state: mark ?? 'confirmed', source: 'rule' })), act: new Map(o.acts ?? [act('a')]), doc: new Map((o.docs ?? []).map(([id, d]) => [id, d])), fc: new Map(Object.entries(o.fc ?? {}).map(([k, v]) => [k, { expectedApproval: v }])), issueOf: (id) => (id === 'ifi' ? 'IFI' : 'IFA'), noStamp: (id) => id === 'afc', today })[0]
assert.equal(run().light, 'nodocs'); assert.equal(run({ acts: [act('a', { plannedStart: null })] }).light, 'nodate')
let v = run({ docs: [doc('d', 'in_preparation')] }); assert.equal(v.light, 'amber'); assert.equal(v.start, '2026-06-20'); assert.equal(v.needs[0].due, '2026-06-06'); assert.equal(v.startDelay, null)
v = run({ docs: [doc('d', 'in_preparation')], fc: { d: '2026-06-30' } }); assert.equal(v.light, 'red'); assert.equal(v.startDelay, 10)
assert.equal(run({ docs: [doc('d', 'in_preparation')], pack: { lead: 25 } }).light, 'red') // its time is over
assert.equal(run({ docs: [doc('d', 'in_preparation')], acts: [act('a', { cum: 3 })] }).light, 'red'); assert.equal(run({ docs: [doc('d', 'approved')] }).light, 'green'); assert.equal(run({ docs: [doc('afc', 'approved')] }).light, 'amber')
assert.equal(run({ docs: [doc('d', 'restricted')] }).light, 'amber'); assert.equal(run({ docs: [doc('ifi', 'issued')] }).light, 'green') // for information: its issue is enough
assert.equal(run({ docs: [[...doc('d', 'required'), 'removed']] }).light, 'nodocs'); assert.equal(run({ docs: [doc('d', 'superseded')] }).light, 'nodocs')
assert.equal(run({ docs: [doc('d', 'required')], acts: [act('a', { cum: 10 })] }).light, 'done')
// a surcharge does not move the start; a date written by hand wins
v = run({ acts: [act('a'), act('اضافه بها به ردیف', { plannedStart: '2026-05-01' })] }); assert.equal(v.start, '2026-06-20'); assert.equal(run({ pack: { startOn: '2026-07-01' } }).start, '2026-07-01')
assert.equal(Math.round(run({ acts: [act('a', { weight: 3, cum: 5 }), act('b', { weight: 1 })] }).pct * 1000), 375)

// ── what the packages ask of the rows
const typed = [{ id: 'old', docId: 'd', activityId: 'a' }, { id: 'free', docId: 'd', activityId: 'z' }]
v = run({ acts: [act('a'), act('اضافه بها', {})], docs: [doc('d', 'required'), [...doc('s', 'required'), 'suggested']] })
let ls = packLinks([v], typed, () => ''); assert.deepEqual(ls.map((l) => l.id), ['free', 'P:d:a']); assert.equal(ls[1].needDate, '2026-06-20') // only the confirmed; the typed link of a packed row gives way
assert.deepEqual([...blockers([v], today).keys()], ['d']); assert.equal(blockers([v], today, 10).size, 0)
assert.equal(blockers([{ ...v, begun: true }], today, 10).size, 1) // work that has begun waits now, whatever its date
const v2 = { ...v, pack: { ...v.pack, id: 'Q', title: 'زودتر' }, start: '2026-06-05' }; assert.equal(blockers([v, v2], today).get('d').title, 'زودتر')
console.log('work packages: all assertions passed')
