import { Suspense, lazy, useCallback, useMemo, type ReactNode } from 'react'
import { CalendarClock } from 'lucide-react'
import { ErrorBoundary } from '../../../components/common/ErrorBoundary'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Row, type Section, type Todo } from '../../../components/common/works/WorksFrame'
import { EpcGate } from '../../execution/components/epc/EpcBanner'
import { daysBetween, jalaliText } from '../../execution/lib/periods'
import { fa, faCount } from '../../../lib/faNum'
import type { SchTab } from '../SchedulingApp'
import { upcomingMilestones } from '../lib/summary'
import { earnedDate } from '../lib/variance'
import { SchBody, useSchView } from '../pages/SchPage'
import { useDelayAnalysis } from '../store/useDelayAnalysis'
import { useScheduleModel, type LiveModel } from '../store/useScheduleModel'
import { journeyOf } from './journey'

const LifecycleMasterPlan = lazy(() => import('../pages/LifecycleMasterPlan').then((m) => ({ default: m.LifecycleMasterPlan })))
type Info = { marks: { key: string; at: Point; foot: Point }[]; base: Point; end: Point; train: Point; ghost: Point }
const jd = (d: string | null | undefined) => (d ? jalaliText(d.slice(0, 10)) : '—'), p1 = (v: number | null) => (v == null ? '—' : `${fa(v, 1)}٪`)
const SHORT: Partial<Record<SchTab, string>> = { health: 'سلامت و S', lifeplan: 'مستر پلن', import: 'ورود برنامه', versions: 'نسخه‌ها', analysis: 'انحراف', links: 'اتصال‌ها', delay: 'تاخیرات', resources: 'منابع', edit: 'ویرایش', risk: 'ریسک کمی' }
const CUT = new Set<SchTab>(['health', 'links', 'resources'])
const ORDER: SchTab[] = ['gantt', 'versions', 'import', 'edit', 'health', 'analysis', 'delay', 'links', 'lifeplan', 'resources', 'risk']

/** The schedule on a computer (THE TIMETABLE): the project's time as a railway, the train where the work really is, its glass double where the plan says. */
export function SchDesk({ projectId, project, picker, nav, tab, go, actions }: { projectId: string; project: string; picker?: ReactNode; nav: { id: SchTab; label: string }[]; tab: SchTab; go: (t: SchTab) => void; actions: ReactNode }) {
  const v = useSchView(), m = useScheduleModel(projectId, v.view), home = tab === 'dash', reading = m.empty && (m.st.loading || m.st.projectId !== projectId || m.st.versions.length > 0), ready = !m.empty
  const j = useMemo(() => (m.empty ? null : journeyOf(m)), [m])
  const earned = useMemo(() => (m.empty ? null : earnedDate(m.base?.activities ?? m.cur!.activities, m.progress.actual, m.calendar)), [m])
  const data = useMemo(() => {
    if (!j || m.empty) return null
    const t = (d: string | null) => Math.round(Math.max(0, Math.min(1, daysBetween(j.from, d ?? j.from) / Math.max(1, daysBetween(j.from, j.to)))) * 970) / 1000
    return { now: t(earned), plan: t(m.dataDate), base: t(m.finish.baselineFinish ?? j.to), end: t(m.forecast.projectFinish ?? j.to), sidings: [], stops: j.stops.map((s) => ({ key: s.key, t: t(s.date), done: s.done, late: s.late })) }
  }, [j, m, earned])
  const slip = ready ? m.finish.slipDays : null, behind = ready && earned ? daysBetween(earned, m.dataDate) : null
  const marks = useCallback((info: Info): Mark[] => {
    if (!j || m.empty) return []
    const out: Mark[] = info.marks.map((x): Mark => { const s = j.stops.find((q) => q.key === x.key)!; return { key: s.key, name: s.name, value: jd(s.date), tone: s.done ? 'ok' : s.late ? 'bad' : 'wait', x: x.foot[0], y: x.foot[1], go: () => go('gantt') } })
    if (m.progress.actual != null) out.push({ key: 'train', name: 'کار انجام‌شده', value: p1(m.progress.actual), note: m.progress.planned == null ? '' : `از ${p1(m.progress.planned)}`, tone: (behind ?? 0) > 3 ? 'wait' : 'ok', x: info.train[0], y: info.train[1] + .04, go: () => go('health') })
    const same = m.finish.baselineFinish === m.forecast.projectFinish
    if (m.finish.baselineFinish && !same) out.push({ key: 'base', name: 'خط مبنا', value: jd(m.finish.baselineFinish), tone: 'still', x: info.base[0], y: .56, go: () => go('versions') })
    if (m.forecast.projectFinish) out.push({ key: 'end', name: 'پیش‌بینی پایان', value: jd(m.forecast.projectFinish), tone: (slip ?? 0) > 0 ? 'bad' : 'ok', x: info.end[0], y: .57, go: () => go('analysis') })
    return out
  }, [j, m, behind, slip]) // eslint-disable-line react-hooks/exhaustive-deps

  const when = behind == null || behind < 1 ? 'هم‌زمان با جدول است' : `${behind < 12 ? `${fa(behind)} روز` : behind < 60 ? `حدود ${faCount(Math.round(behind / 7))} هفته` : `حدود ${faCount(Math.round(behind / 30))} ماه`} از جدول عقب است`
  const said = !ready ? (reading ? null : { first: 'هنوز برنامه‌ای ثبت نشده است', strong: 'برنامهٔ پروژه را وارد کنید', note: 'از Excel یا Primavera P6؛ پس از بررسی، نسخه را تأیید و به‌عنوان خط مبنا تعیین کنید.' })
    : { first: `کار ${when}`, strong: slip == null ? 'خط مبنا تعیین نشده' : slip > 0 ? `مقصد ${fa(slip)} روز دیرتر` : slip < 0 ? `مقصد ${fa(-slip)} روز زودتر` : 'مقصد، سر موعد', note: `ریل، زمان پروژه است و ایستگاه‌ها مایلستون‌ها. قطار جای واقعی کار و قطار شیشه‌ای جای برنامه‌ای آن را در تاریخ وضعیت ${jalaliText(m.dataDate)} نشان می‌دهد.${m.officialV && m.currentV!.id !== m.officialV.id ? ` در حال دیدن «${m.currentV!.label}» هستید، نه برنامهٔ رسمی.` : ''}` }
  const sections = useMemo((): Section<SchTab>[] => {
    const spi = ready ? m.progress.spi : null
    const note: Partial<Record<SchTab, [string, ('bad' | 'wait')?]>> = !ready ? {} : {
      gantt: [`${fa(m.cur!.activities.filter((a) => a.type === 'task').length)} فعالیت`], versions: [m.officialV ? `${m.officialV.label.split('—')[0].trim()}${m.officialV.status === 'draft' ? '، پیش‌نویس' : ' رسمی'}` : '—', m.officialV?.status === 'draft' ? 'wait' : undefined], import: ['P6 و Excel'], edit: ['فعالیت و رابطه'],
      health: spi == null ? ['—'] : [`SPI ${fa(spi, 2)}`, spi < .9 ? 'bad' : undefined], analysis: m.overdue.length ? [`${fa(m.overdue.length)} عقب‌افتاده`, 'bad'] : ['عقب‌افتاده ندارد'], delay: ['ادعا و تمدید'], links: m.blocked ? [`${fa(m.blocked)} مانع`, 'bad'] : ['مانعی نیست'], lifeplan: ['چرخهٔ عمر'], resources: ['هیستوگرام'], risk: ['مونت‌کارلو'],
    }
    return ORDER.map((id) => ({ id, label: nav.find((n) => n.id === id)!.label, short: SHORT[id], cut: CUT.has(id), note: note[id]?.[0], tone: note[id]?.[1] }))
  }, [m, ready, nav]) // eslint-disable-line react-hooks/exhaustive-deps
  const body = (t: SchTab) => <div className="im-root fn-root mt-root ex-root"><ErrorBoundary area="برنامه‌ریزی و کنترل زمان"><Suspense fallback={<div className="im-skeleton" style={{ height: 240 }} />}>{t === 'lifeplan' ? <LifecycleMasterPlan projectId={projectId} /> : <EpcGate><SchBody projectId={projectId} tab={t} go={go} m={m} {...v} /></EpcGate>}</Suspense></ErrorBoundary></div>
  return (
    <WorksFrame<Info, SchTab> kind="railway" data={data} marks={marks} word="THE TIMETABLE" wide={480} label="The Timetable، برنامهٔ زمان‌بندی" icon={CalendarClock} title="برنامه‌ریزی و کنترل زمان" project={project} picker={picker} sections={sections} tab={tab} home={home} onTab={go} onHome={() => go('dash')} back="کل مسیر زمان"
      said={said} live={ready || !reading} wait={home && reading} actions={actions} charts={body('dash')} low={ready ? <SchLow projectId={projectId} m={m} go={go} /> : undefined}>
      {body(tab)}
    </WorksFrame>
  )
}

function SchLow({ projectId, m, go }: { projectId: string; m: LiveModel; go: (t: SchTab) => void }) {
  const { ds, recon, classified } = useDelayAnalysis(projectId, m), end = m.forecast.projectFinish, start = m.currentV!.projectStart ?? m.cur!.activities.map((a) => a.plannedStart).filter((x): x is string => !!x).sort()[0] ?? m.dataDate
  const dates: [string, string, string | null | undefined, Row['tone']][] = [['base', 'خط مبنا', m.finish.baselineFinish, 'still'], ['contract', 'پایان پیمان', ds.contract.contractFinish, 'still'], ['revised', 'با تمدید مجاز', recon.revisedFinish !== ds.contract.contractFinish ? recon.revisedFinish : null, 'wait'], ['end', 'پیش‌بینی', end, (m.finish.slipDays ?? 0) > 0 ? 'bad' : 'ok']]
  const known = dates.filter((d) => d[2]), far = Math.max(1, ...known.map((d) => daysBetween(start, d[2]!))), mile = upcomingMilestones(m.cur!.activities, m.dataDate, new Set(m.forecast.criticalPath)), waiting = classified.filter((c) => c.cls === 'pending').length, critical = m.overdue.filter((o) => o.critical)
  const draft = m.st.versions.filter((v) => v.status === 'draft' && v.id !== m.currentV!.id), first = [...m.integration.values()].flatMap((i) => i.blockers.filter((b) => b.severity === 'high'))[0]
  const todo: Todo[] = [
    ...(critical.length ? [{ key: 'crit', title: `${fa(critical.length)} فعالیت بحرانی عقب افتاده`, note: critical.slice(0, 3).map((o) => `${o.code} ${o.name}`).join('، '), door: 'تحلیل انحراف', go: () => go('analysis') }] : []),
    ...(m.blocked ? [{ key: 'block', title: `${fa(m.blocked)} فعالیت مانع پیش‌نیاز دارند`, note: first?.text ?? 'مدرک یا کالایی که تا تاریخ نیاز نرسیده است', door: 'دیدن موانع', go: () => go('links') }] : []),
    ...(waiting ? [{ key: 'delay', title: `${fa(waiting)} تأخیر بدون تصمیم`, note: 'تمدید زمان تا تصمیم کارفرما در محاسبه نمی‌آید', door: 'تاخیرات', go: () => go('delay') }] : []),
    ...(m.overdue.length && !critical.length ? [{ key: 'late', title: `${fa(m.overdue.length)} فعالیت از خط مبنا عقب افتاده`, note: 'هیچ‌کدام روی مسیر بحرانی نیست', door: 'تحلیل انحراف', go: () => go('analysis') }] : []),
    ...(mile.length ? [{ key: 'mile', title: `${mile[0].name}، ${jd(mile[0].date)}`, note: mile.length > 1 ? `${fa(mile.length)} مایلستون در ۳۰ روز پس از تاریخ وضعیت` : 'تنها مایلستون ۳۰ روز پس از تاریخ وضعیت', door: 'گانت', go: () => go('gantt') }] : []),
    ...(!m.baselineV ? [{ key: 'base', title: 'خط مبنا تعیین نشده', note: 'انحراف‌ها بر پایهٔ همین نسخه سنجیده می‌شود', door: 'نسخه‌ها', go: () => go('versions') }] : []),
    ...(draft.length ? [{ key: 'draft', title: `«${draft[0].label}» هنوز پیش‌نویس است`, note: 'رادار و گزارش‌ها تا تأیید، برنامهٔ رسمی را نشان می‌دهند', door: 'مقایسه', go: () => go('versions') }] : []),
  ]
  const has = !!ds.contract.contractFinish, days = Math.max(1, recon.contractorDelay ?? 0, recon.approvedExtension)
  return <Low columns={[
    ['پایان پروژه در برابر تاریخ‌های پیمان', 'از شروع پروژه تا هر تاریخ', <Bars rows={known.map(([key, name, d, tone]) => ({ key, name, value: (daysBetween(start, d!) / far) * 100, text: jd(d), tone, go: () => go(key === 'base' ? 'versions' : key === 'end' ? 'analysis' : 'delay') }))} />],
    ['امروز سراغ کدام کار برویم؟', '', <Todos list={todo} none="کار بازی در برنامه نیست." />],
    ['هزینهٔ دیر رسیدن', has ? 'با شرایط پیمان ثبت‌شده' : '', has ? <><Bars rows={[{ key: 'c', name: 'تأخیر پیمانکار', value: ((recon.contractorDelay ?? 0) / days) * 100, text: recon.contractorDelay == null ? '—' : `${fa(Math.max(0, recon.contractorDelay))} روز`, tone: (recon.contractorDelay ?? 0) > 0 ? 'bad' : 'ok', go: () => go('delay') }, { key: 'e', name: 'تمدید مجاز', value: ((recon.approvedExtension) / days) * 100, text: `${fa(recon.approvedExtension)} روز`, tone: 'ok', go: () => go('delay') }]} />{recon.ldAmount > 0 && <p>جریمهٔ تأخیر، اگر پیش‌بینی محقق شود: <b>{fa(recon.ldAmount / 1e9, 1)} میلیارد ریال</b></p>}</> : <><p>شرایط پیمان ثبت نشده است؛ جریمه و تمدید حساب نمی‌شود.</p><button type="button" className="sup-more" onClick={() => go('delay')}>ثبت شرایط پیمان</button></>],
  ]} facts={[['نسخه', m.currentV!.label.split('—')[0].trim(), () => go('versions')], ['تاریخ وضعیت', jd(m.dataDate)], ['پیشرفت برنامه / واقعی', `${p1(m.progress.planned)} / ${p1(m.progress.actual)}`, () => go('health')], ['SPI', m.progress.spi == null ? '—' : fa(m.progress.spi, 2), () => go('health')], ['فعالیت بحرانی', fa(m.forecast.criticalPath.length), () => go('gantt')], ['عقب‌افتاده', fa(m.overdue.length), () => go('analysis')], ['مایلستون ۳۰ روز آینده', fa(mile.length)]]} />
}
