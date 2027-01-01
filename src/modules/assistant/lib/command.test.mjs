import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { commandIn, pieces } from './command.ts'
import { PLACES } from './places.ts'
import { planOf } from './plan.ts'
import { PROJECTS } from './questionBank.mjs'

const today = '2026-12-31', home = { module: null, project: null }
const code = (c) => c && c.steps.map((s) => s.do === 'open' ? `${s.module}${s.tab ? `/${s.tab}` : ''}${s.project ? `@${s.project}` : ''}` : s.do === 'project' ? `@${s.project}` : s.do === 'form' ? `form:${s.draft.kind}@${s.project}[${s.draft.title}|${s.draft.owner ?? ''}|${s.draft.due ?? ''}|${s.draft.level ?? ''}]` : 'words' in s ? `${s.do}:${s.words}` : s.do).join(' > ')
let bad = 0
const is = (q, want, at = home) => { const got = code(commandIn(q, PROJECTS, at, today)); if (got !== want) { bad++; console.log(`✗ ${q}\n   want ${want}\n   got  ${got}`) } }
const inRisk = { module: 'risk', project: 'A' }, inIssues = { module: 'taskissue', project: null }

// going
is('برو پروژه کویر ساحل، بعد برو مدیریت ریسک رو باز کن', 'risk@A')
is('برو پروژهٔ کویر ساحل مدیریت ریسک را باز کن', 'risk@A')
is('مدیریت ریسک کویر ساحل را باز کن', 'risk@A')
is('برو به پروژه کویر ساحل', '@A')
is('ماژول مدیریت تغییرات رو باز کن', 'change')
is('برو ریسک', 'risk')
is('برو تحلیل کمی ریسک', 'risk/quant')
is('گانت پروژه کویر ساحل را باز کن', 'scheduling/gantt@A')
is('گانت را باز کن', 'scheduling/gantt@?')
is('برج کنترل رو باز کن', 'taskissue/tower', inIssues)
is('داشبورد را باز کن', 'risk/dashboard', inRisk)
is('داشبورد پروژه کویر ساحل را باز کن', 'projectdashboard@A')
is('برو داشبورد ریسک', 'risk/dashboard')
is('صورت جلسات رو باز کن', 'office/minutes')
is('جلسات من را باز کن', 'office/mine')
is('قراردادهای کویر ساحل رو باز کن', 'finance/contracts:list@A')
is('ضمانت نامه ها را باز کن', 'finance/contracts:guarantees')
is('هیدروتست ایستگاه دشت سبز را باز کن', 'testing@B')
is('برو مروارید و مدیریت ریسک را باز کن', 'risk@?')
is('برو صفحه اول', 'home')
is('برگرد', 'back')
is('کارتابل رو باز کن', 'inbox')
is('برو پروژه کویر ساحل، مدیریت ریسک رو باز کن، بعدش برو مسائل', 'risk@A > taskissue@A')
is('وارد مدیریت اجرای پروژه کویر ساحل شو', 'execution@A')
is('موجودی انبار کویر ساحل را باز کن', 'material/stock:stock@A')
is('لطفا ماژول کنترل کیفیت ایستگاه دشت سبز رو برام باز کن', 'weldqc@B')
is('برو پروژه فلانی', '@?')
// the rows of a page
is('برو کویر ساحل، مدیریت ریسک رو باز کن و ریسک‌های بحرانی بدون مسئول رو نشون بده', 'risk/register@A > filter:بحرانی بدون مسئول')
is('ریسک‌های بحرانی بدون مسئول را نشان بده', 'risk/register > filter:بحرانی بدون مسئول')
is('ریسک های بحرانی را فیلتر کن', 'risk/register > filter:بحرانی')
is('فقط بحرانی‌ها را نشان بده', 'filter:بحرانی', inRisk)
is('بحرانی ها رو فیلتر کن', 'filter:بحرانی', inRisk)
is('فیلترها را پاک کن', 'clear', inRisk)
is('توی این صفحه دنبال لوله بگرد', 'search:لوله', inRisk)
is('مکاتبات را باز کن، دنبال گمرک بگرد', 'correspondence/letters > search:گمرک')
// forms
is('برو مدیریت ریسک کویر ساحل، یک ریسک تازه ثبت کن، مسئولش رضا احمدی، مهلت تا آخر ماه', 'risk@A > form:risk@A[|رضا احمدی|2027-01-20|]')
// never by voice
is('برو صورت وضعیت کویر ساحل و بعد تاییدش کن', 'statements@A > refuse:تاییدش کن')
is('صورت وضعیت را تایید کن', null); is('این ریسک را حذف کن', null, inRisk); is('ریسک را باز کن، بعد حذفش کن', 'risk > refuse:حذفش کن')
// questions stay questions
for (const q of ['دفتر قول‌ها را باز کن', 'ریسک‌های بحرانی کویر ساحل چیست؟', 'ریسک‌ها را نشان بده', 'وضعیت کویر ساحل چطور است؟', 'مسائل باز کویر ساحل را بگو', 'برو ببین وضعیت کویر ساحل چطوره', 'دنبال نامهٔ گمرک بگرد', 'خلاصهٔ صبح را باز کن', 'سلام آوید', 'دیده‌بان‌های من را نشان بده', 'یک مسئله برای کویر ساحل ثبت کن: لوله نرسیده', 'مهم‌ترین ریسک‌های کویر ساحل را نشان بده']) is(q, null)

assert.deepEqual(pieces('برو پروژه کویر بعد ریسک را باز کن'), ['برو پروژه کویر', 'بعد ریسک را باز کن'])
const p = planOf('یک ریسک بحرانی برای کویر ساحل ثبت کن: تأخیر گمرک در ترخیص شیرآلات، مسئولش خانم کاظمی', PROJECTS)
assert.equal(p.tool, 'draft'); assert.deepEqual(p.projects, ['A']); assert.deepEqual(p.draft, { kind: 'risk', title: 'تأخیر گمرک در ترخیص شیرآلات', due: null, owner: 'کاظمی', level: 'critical' })
assert.equal(planOf('مدیریت ریسک کویر ساحل را باز کن', PROJECTS).tool, 'command')

// every tab that can be named still exists in its module
const FILES = { taskissue: 'issues/IssuesApp', risk: 'risk/RiskApp', change: 'changeManagement/ChangeApp', finance: 'finance/FinanceApp', statements: 'statements/StatementsApp', execution: 'execution/ExecutionApp', weldqc: 'weldqc/WeldQcApp', testing: 'testing/TestingApp', stationpiping: 'stationpiping/StationPipingApp', pssr: 'pssr/PssrApp', scheduling: 'scheduling/SchedulingApp', basicdesign: 'engineering/EngineeringApp', engineering: 'engineering/EngineeringApp', material: 'material/lib/control/nav', landacq: 'landacq/LandAcqApp', stakeholders: 'stakeholders/StakeholdersApp', delivery: 'delivery/DeliveryApp', correspondence: 'correspondence/CorApp', supervision: 'supervision/SupervisionApp', missions: 'missions/MissionsApp', office: 'office/OfficeApp', executive: 'executive/ExecutiveApp', reporting: 'reporting/ReportingApp', estimator: 'estimator/EstimatorApp', routeplanner: 'routeplanner/RoutePlannerApp', competency: 'competency/CompetencyApp' }
const src = (f) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8'), keys = /MODULE_KEYS = \[(.*?)\]/s.exec(src('../../../store/useModuleStore.ts'))[1]
for (const pl of PLACES) {
  if (!keys.includes(`'${pl.module}'`)) { bad++; console.log('no module', pl.module) }
  if (pl.list && !pl.tabs.some((t) => t[0] === pl.list)) { bad++; console.log('no list', pl.module) }
  if (!pl.tabs.length) continue
  const f = FILES[pl.module], text = pl.module === 'admin' ? src('../../../pages/AdminApp.tsx') + src('../../masterdata/MasterDataApp.tsx') : src(`../../${f}.ts${f.endsWith('nav') ? '' : 'x'}`)
  for (const [id] of pl.tabs) for (const part of id.split(':')) if (!text.includes(`'${part}'`)) { bad++; console.log(`no tab ${pl.module}/${id}`) }
}
assert.equal(bad, 0, `${bad} commands misread`)
console.log('command ok')
{
  // a size is a name too, and a project nobody knows is asked for, never passed over
  const N = [['k', 'پروژهٔ فرضی: خط انتقال گاز ۴۸ اینچ کوهدشت–سرخس'], ['d', 'پروژهٔ فرضی: خط انتقال گاز ۴۲ اینچ سرخس–مشهد']].map(([id, name]) => ({ id, name })), on = (q) => commandIn(q, N, { module: null, project: null }, '2026-10-01')
  assert.equal(on('برو پروژه ۴۸ اینچ، مدیریت ریسک رو باز کن و فقط بحرانی‌ها رو نشون بده').steps[0].project, 'k')
  assert.deepEqual(on('برو پروژه ۴۸ اینچ').steps, [{ do: 'project', project: 'k' }])
  for (const q of ['مدیریت ریسک پروژه آبادان را باز کن', 'برو پروژه آبادان و مدیریت ریسک را باز کن', 'برو پروژه آبادان، بعد مدیریت ریسک را باز کن']) { const c = on(q); assert.deepEqual([c.steps.length, c.steps[0].module, c.steps[0].project, c.choices], [1, 'risk', '?', ['k', 'd']], q) }
}

// every page of every module, by its own name, alone and for two projects, from a page that has tabs of the same names
{
  const N = [['k', 'پروژهٔ فرضی: خط انتقال گاز ۴۸ اینچ کوهدشت–سرخس'], ['ham', 'پروژهٔ آزمایشی: احداث ایستگاه تقویت فشار گاز همدان']].map(([id, name]) => ({ id, name })), bad = []
  for (const p of PLACES) for (const t of p.tabs) for (const [said, id] of [['', ''], [' پروژه ۴۸ اینچ', 'k'], [' پروژه همدان', 'ham']]) {
    const q = `${t[1]} در ${p.fa}${said} را باز کن`, c = commandIn(q, N, { module: 'risk', project: 'k' }, '2026-10-01'), s = c?.steps[0]
    if (!(c?.steps.length === 1 && s.module === p.module && s.tab === t[0] && s.project === id)) bad.push(`${q} → ${JSON.stringify(c?.steps)}`)
  }
  assert.deepEqual(bad, [])
}

{
  const N = [{ id: 'k', name: 'پروژهٔ فرضی: خط انتقال گاز ۴۸ اینچ کوهدشت–سرخس (آزمایش ماژول تأمین کالا)' }]
  assert.deepEqual(commandIn('کارهای من در کنترل و تأمین کالا را باز کن', N, { module: null, project: null }, '2026-10-01').steps.map((s) => [s.module, s.tab, s.project]), [['material', 'myTasks:mine', N[0] && '?']])
  const d = commandIn('برو پروژه کوهدشت، یک مسئله ثبت کن: نشتی شیر در ایستگاه ۳، مسئولش کاظمی، بحرانی', N, { module: null, project: null }, '2026-10-01').steps.find((s) => s.do === 'form').draft
  assert.deepEqual([d.title, d.owner, d.level], ['نشتی شیر در ایستگاه ۳', 'کاظمی', 'critical'])
}
{
  // a word of the text is no project
  const N = [{ id: 'k', name: 'خط انتقال گاز ۴۸ اینچ کوهدشت–سرخس' }, { id: 'a', name: 'خط لوله نهم سراسری حدفاصل عجب شیر/تبریز' }], on = (q, project = 'k') => { const p = planOf(q, N, null, { module: 'issues', project }); return [p.tool, p.projects, p.choices] }
  assert.deepEqual(on('یک مسئله ثبت کن: نشتی شیر ایستگاه، مسئولش باجلان، بحرانی'), ['draft', ['k'], undefined])
  assert.deepEqual(on('یک مسئله ثبت کن که شیر خط تبریز نشتی دارد'), ['draft', ['k'], undefined])
  assert.deepEqual(on('یک ریسک نشتی شیر ثبت کن', null), ['draft', [], undefined])
  assert.deepEqual(on('یک ریسک برای پروژه عجب شیر ثبت کن: تأخیر لوله'), ['draft', ['a'], undefined])
  assert.deepEqual(on('یک مسئله ثبت کن: نشتی در پروژه تبریز، مسئولش کاظمی'), ['draft', ['a'], undefined])
  assert.deepEqual(on('یک مسئله برای پروژه آبادان ثبت کن: نشتی'), ['draft', [], ['k', 'a']])
  assert.deepEqual(on('یک مسئله برای همین پروژه ثبت کن: نشتی شیر'), ['draft', ['k'], undefined])
  assert.deepEqual(on('یک ریسک ثبت کن برای پروژه عجب شیر: تأخیر لوله'), ['draft', ['a'], undefined])
}
