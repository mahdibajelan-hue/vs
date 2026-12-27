import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Section, type Todo } from '../../../components/common/works/WorksFrame'
import type { LucideIcon } from 'lucide-react'
import { fa, faCount } from '../../../lib/faNum'
import { focusRow } from '../../../lib/openRecord'
import { useBdStore } from '../../basicdesign/useBdStore'
import { DEFAULT_CREDITS } from '../../basicdesign/bdCore'
import { forecastEngCurve } from '../../execution/lib/engine/engineering'
import { jalaliText } from '../../execution/lib/periods'
import { docOverdue } from '../../execution/lib/docDue'
import { useEpcModel } from '../../execution/lib/useEpcModel'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { needsAfd, officialDocs, type EngStream } from '../../execution/epcTypes'
import { COURT_LABEL_FA, courtCounts, courtOf, say, type Court } from '../lib/roles'
import { MODELS, tableOf, type Model } from './table'

type Info = { marks: { key: Model; at: Point }[] }
const pct = (v: number) => `${fa(Math.round(v * 1000) / 10, 1)}٪`, bn = (v: number) => `${fa(v / 1e9, 2)} میلیارد`

/**
 * The design documents of a project on a computer: a drawing on the table with a model on it for every discipline, built as far
 * as its documents are approved. Detailed design is THE BLUEPRINT, basic design THE FIRST LINES — one desk, two sheets of paper.
 */
export function DesignDesk<T extends string>({ stream, projectId, project, picker, icon, title, nav, tab, my, go, wait, message, actions, charts, children }: {
  stream: EngStream; projectId: string; project: string; picker?: ReactNode; icon: LucideIcon; title: string; nav: { id: T; label: string }[]; tab: T; /** how many documents wait for the reader */ my: number; go: (t: T) => void; wait: boolean; message: ReactNode; actions: ReactNode; charts: ReactNode; children: ReactNode
}) {
  const basic = stream === 'basic', bd = useBdStore(), loaded = useEpcStore((s) => s.loaded)
  // the first page stands on the register, the lists and the contract; the sections read the same stores
  useEffect(() => { if (wait || !projectId) return; void useBdStore.getState().load(projectId); if (!useEpcStore.getState().loaded) void useEpcStore.getState().fetchAll() }, [wait, projectId, stream])
  const ready = !wait && loaded && bd.projectId === projectId && bd.stream === stream && bd.loaded
  const e = useEpcModel(projectId, stream, basic ? (ready && bd.contract?.credits) || DEFAULT_CREDITS : undefined), today = e.today
  const src = useEpcStore((s) => (basic ? s.basicDocs : s.engDocs))
  const docs = useMemo(() => officialDocs(src).filter((d) => d.projectId === projectId && d.status !== 'superseded'), [src, projectId])
  const places = useMemo(() => tableOf(docs, today), [docs, today])
  const most = Math.max(basic ? 8 : 20, ...places.map((p) => p.late))
  const data = useMemo(() => (places.length ? { stream, areas: places.map((p) => ({ key: p.key, share: Math.round((p.done / p.n) * 100) / 100, pile: Math.round((p.late / most) * 100) / 100 })) } : { stream, areas: MODELS.map(([key]) => ({ key, share: 0, pile: 0 })) }), [places, stream, most])
  const marks = useCallback((info: Info): Mark[] => info.marks.flatMap((x): Mark[] => {
    const p = places.find((q) => q.key === x.key); if (!p) return []
    const share = p.done / p.n
    return [{ key: p.key, name: `${p.name}، ${fa(p.done)} از ${fa(p.n)}`, value: basic && p.critical ? `${fa(p.critical)} بحرانی باز` : p.late ? `${fa(p.late)} معوق` : share >= 1 ? 'کامل' : 'در موعد', tone: share >= .8 ? 'ok' : share < .5 && (p.late || p.critical) ? 'bad' : p.late ? 'wait' : 'run', x: x.at[0], y: x.at[1], go: () => go('register' as T) }]
  }), [places, basic, go])

  const pr = e.eng.progress, done = docs.filter((d) => courtOf(d.status) === 'done').length, late = places.reduce((n, p) => n + p.late, 0), crit = docs.filter((d) => d.critical && courtOf(d.status) !== 'done').length
  const w = (t: string) => say(stream, t), court = courtCounts(docs), N = Math.max(1, docs.length), red = e.packs.filter((v) => v.light === 'red').length
  const fc = useMemo(() => forecastEngCurve(e.engDocs, today, e.rules), [e.engDocs, today, e.rules]), end = 'reason' in fc ? null : fc
  const blocking = useMemo(() => new Set(e.impacts.filter((i) => i.state !== 'ok' && i.state !== 'restricted').map((i) => i.docId)), [e.impacts])
  const said = !docs.length ? { first: 'میز نقشه هنوز خالی است', strong: 'فهرست مدارک ثبت نشده', note: 'در «فهرست مدارک» فهرست MDL را از اکسل وارد کنید یا مدارک را دستی ثبت کنید تا ماکت هر رشته روی نقشه ساخته شود.' } : {
    first: basic ? `${faCount(done)} مدرک از ${fa(docs.length)} مدرک به تأیید نهایی رسیده` : `${faCount(done)} مدرک از ${fa(docs.length)} مدرک ساخته‌شدنی است`,
    strong: basic && crit ? `${faCount(crit)} مدرک بحرانی هنوز باز است` : late ? `${faCount(late)} مدرک از موعد گذشته` : done === docs.length ? 'طراحی کامل است' : 'همهٔ مدارک باز در موعد است',
    note: basic ? 'هر رشته تا اندازه‌ای روی کاغذ ساخته شده که مدارکش تأیید نهایی دارد و باقی هنوز طرح مدادی است. دستهٔ کاغذ کنار هر ماکت، مدارک معوق همان رشته است.' : 'هر رشته یک ماکت روی نقشه است. بخشی که مدارکش تأیید شده ساخته‌شده است و بخش تأییدنشده فقط خط نقشه است. دستهٔ کاغذ کنار هر ماکت، مدارک معوق همان رشته است.',
  }
  const st = bd.statements, paid = st.find((x) => x.status === 'approved')?.totals.cum ?? 0, due = bd.contract?.amount ? bd.contract.amount * pr.actualScore - paid : null
  const okDocs = docs.filter((d) => d.status === 'approved'), noAfd = okDocs.filter(needsAfd).length
  const note: Record<string, [string, ('bad' | 'wait')?]> = {
    my: my ? [`${fa(my)} کار`, 'bad'] : ['کاری نیست'], register: noAfd ? [`${fa(noAfd)} بدون نسخهٔ ${basic ? 'AFD' : 'AFC'}`, 'wait'] : [`${fa(docs.length)} مدرک`], links: red ? [`${fa(red)} بستهٔ قرمز`, 'bad'] : e.packs.length ? [`${fa(e.packs.length)} بسته`] : ['پیوند با فعالیت'], impact: ['آمادگی اجرا'], transmittals: ['ارسال و دریافت'], validity: ['بازبینی اعتبار'], freeze: ['مرجع‌های ثابت'],
    contract: bd.contract?.amount ? [`${bn(bd.contract.amount)} ریال`] : ['ثبت نشده', 'wait'], statements: due != null && due > 0 ? [`${bn(due)} آماده`] : [`${fa(st.length)} صورت‌وضعیت`], reports: ['اکسل و چاپ'], settings: ['وزن و مراحل'],
  }
  const home = 'dash' as T, sections = nav.filter((n) => n.id !== home).map((n): Section<T> => ({ id: n.id, label: n.label, note: note[n.id]?.[0], tone: note[n.id]?.[1], cut: n.id === 'transmittals' || n.id === 'contract' || n.id === 'reports' }))
  const todo: Todo[] = docs.map((d) => ({ d, days: docOverdue(d, today) })).filter((x) => x.days > 0 || (x.d.critical && courtOf(x.d.status) !== 'done')).sort((a, b) => Number(b.d.critical) - Number(a.d.critical) || Number(blocking.has(b.d.id)) - Number(blocking.has(a.d.id)) || b.days - a.days || a.d.docNo.localeCompare(b.d.docNo)).slice(0, 3)
    .map(({ d, days }) => ({ key: d.id, title: d.title || d.docNo, note: `${[d.critical && 'بحرانی', blocking.has(d.id) && 'مانع اجرا', days > 0 && `${fa(days)} روز دیرکرد`].filter(Boolean).join('، ')}؛ ${courtOf(d.status) === 'consultant' ? `منتظر بررسی ${w('مشاور')}` : `نزد ${w('پیمانکار')}`}`, door: 'باز کردن مدرک', go: () => { go('register' as T); focusRow(d.id) } }))
  const COURT: [Court, 'bad' | 'wait' | 'ok'][] = [['contractor', 'bad'], ['consultant', 'wait'], ['done', 'ok']]
  const prog = (key: string, name: string, a: number, p: number) => ({ key, name, value: a * 100, text: pct(a), plan: p * 100, tone: (a + .03 >= p ? 'ok' : a + .2 >= p ? 'wait' : 'bad') as 'ok' | 'wait' | 'bad' })
  return (
    <WorksFrame<Info, T> kind={basic ? 'sketch' : 'blueprint'} data={data} marks={marks} word={basic ? 'THE FIRST LINES' : 'THE BLUEPRINT'} wide={basic ? 500 : 480} label={basic ? 'The First Lines، طراحی پایه' : 'The Blueprint، طراحی تفصیلی'} icon={icon} title={title} project={project} picker={picker} sections={sections} tab={tab} home={tab === home} onTab={go} onHome={() => go(home)} back="میز نقشه"
      said={said} live={ready && !message} wait={(wait || (tab === home && !ready)) && !message} message={message} actions={actions} charts={charts}
      low={docs.length > 0 ? <Low columns={[
        ['توپ دست کیست؟', 'شمار مدارک نزد هر طرف', <Bars rows={COURT.map(([c, tone]) => ({ key: c, name: c === 'done' ? 'تأییدشده' : w(COURT_LABEL_FA[c]), value: (court[c].n / N) * 100, text: `${fa(court[c].n)} مدرک`, tone: court[c].n ? tone : 'ok', go: () => go((c === 'done' ? 'register' : 'my') as T) }))} />],
        ['امروز کدام مدرک را جلو ببریم؟', '', <Todos list={todo} none="مدرک معوق یا بحرانی باز نیست." />],
        ['به برنامه می‌رسیم؟', 'پیشرفت وزنی؛ خط عمودی برنامهٔ امروز است', <Bars rows={[prog('s', 'امتیاز کل', pr.actualScore, pr.plannedScore), prog('p', 'تهیه', pr.actualPrepared, pr.plannedPrepared), prog('a', 'تأیید', pr.actualApproved, pr.plannedApproved)]} />],
      ]} facts={basic
        ? [['نسخهٔ AFD', `${fa(okDocs.length - noAfd)} از ${fa(okDocs.length)}`, () => go('register' as T)], ['صورت‌وضعیت بعدی', due == null ? '—' : `${bn(due)} ریال`], ['تأییدشدهٔ قبلی', `${bn(paid)} ریال`], ['مدرک معوق', fa(late), () => go('my' as T)], ['پایان پیش‌بینی', end ? jalaliText(end.endDate) : '—'], ['دیرکرد پایان', end?.slipDays == null ? '—' : end.slipDays > 0 ? `${fa(end.slipDays)} روز` : 'ندارد']]
        : [['آمادهٔ اجرا', pct(pr.ready), () => go('impact' as T)], ['بستهٔ کاری قرمز', fa(red), () => go('links' as T)], ['بیشترین اثر بر تکمیل', e.eng.slipMax == null ? 'نامشخص' : `${fa(e.eng.slipMax)} روز`], ['مدرک بحرانی باز', fa(crit), () => go('register' as T)], ['پایان پیش‌بینی', end ? jalaliText(end.endDate) : '—'], ['منتظر مهر AFC', fa(noAfd), () => go('register' as T)]]} /> : undefined}>
      {children}
    </WorksFrame>
  )
}
