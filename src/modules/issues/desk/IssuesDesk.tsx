import { useCallback, useMemo, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Row, type Section, type Todo } from '../../../components/common/works/WorksFrame'
import { fa, faCount } from '../../../lib/faNum'
import { todayTehran } from '../../../lib/today'
import { useAuthStore } from '../../../store/useAuthStore'
import type { Tab } from '../IssuesApp'
import type { IssueFilter } from '../lib/imRegister'
import { IM_CATEGORY_FA, priorityRank } from '../lib/imModel'
import { useScoped } from '../lib/useScoped'
import { lateness, roadOf, type Stone } from './road'

type Info = { marks: { key: string; at: Point }[] }
const DRAWN = 14, sev = (s: Stone) => s.i.severity ?? s.i.priority
const SHORT: Partial<Record<Tab, string>> = { notifications: 'اعلان' }, CUT = new Set<Tab>(['decisions', 'notifications'])

/** The obstacles of the project on a computer (THE ROCKFALL): the road from registering an issue to closing it, the open ones as rocks on it. */
export function IssuesDesk({ tab, go, open, register, nav, project, picker, wait, actions, children }: {
  tab: Tab; go: (t: Tab) => void; open: (id: string, tab?: 'overview' | 'tasks') => void; register: (f?: Partial<IssueFilter>) => void; nav: { id: Tab; label: string }[]; project: string; picker?: ReactNode; wait: boolean; actions: ReactNode; children: ReactNode
}) {
  const d = useScoped(), me = useAuthStore((s) => s.profile?.id), today = todayTehran()
  const m = useMemo(() => {
    const r = roadOf(d.issues, d.tasks, today), late = r.stones.filter((s) => s.days > 0), cats = new Map<string, Stone[]>(); for (const s of r.stones) { const k = s.i.category || 'other'; cats.set(k, [...(cats.get(k) ?? []), s]) }
    return { ...r, late, bare: r.stones.filter((s) => !s.tasks.length), critical: r.stones.filter((s) => sev(s) === 'critical').length, high: r.stones.filter((s) => sev(s) === 'high').length, mine: r.stones.filter((s) => s.i.approverId === me && (s.i.stage === 'resolution_review' || s.i.stage === 'effectiveness_check')), mean: late.length ? late.reduce((n, s) => n + s.days, 0) / late.length : 0, cats: [...cats].sort((a, b) => b[1].length - a[1].length) }
  }, [d.issues, d.tasks, today, me])
  const data = useMemo(() => ({ cleared: m.cleared, steps: m.steps.map((s) => ({ key: s.key, machine: (s.key === 'action_plan' || s.key === 'in_progress') && s.stones.length ? (s.busy ? 1 : 0) : null, rocks: s.stones.slice(0, DRAWN).map((x) => ({ size: sev(x), late: lateness(x.days) })) })) }), [m])
  const marks = useCallback((info: Info): Mark[] => info.marks.map((x): Mark => {
    const s = m.steps.find((q) => q.key === x.key)!, n = s.stones.length, mine = s.stones.filter((q) => m.mine.includes(q)).length
    return { key: s.key, name: s.name, value: !n ? 'باز' : `${fa(n)} مانع`, note: mine ? (mine === n ? 'منتظر شما' : `${fa(mine)} منتظر شما`) : s.critical ? `${fa(s.critical)} بحرانی` : n && s.key === 'in_progress' && !s.busy ? 'بی‌اقدام' : undefined, tone: !n ? 'ok' : s.critical || s.stones.some((q) => lateness(q.days) > 2) ? 'bad' : s.late ? 'wait' : 'run', x: x.at[0], y: x.at[1], go: n ? () => register({ stage: s.key }) : undefined }
  }), [m, register])
  const n = m.stones.length
  const said = !n ? { first: 'راه باز است', strong: 'مانع بازی ثبت نشده', note: 'با «مسئلهٔ جدید» هر چیزی را که جلوی کار را گرفته ثبت کنید.' } : {
    first: `${faCount(n)} مانع راه را بسته${m.late.length === n && n > 1 ? ' و همه دیر شده‌اند' : m.late.length ? `، ${faCount(m.late.length)} مانع دیر شده` : ' و همه در مهلت‌اند'}`,
    strong: m.bare.length === n && n > 1 ? 'برای هیچ‌کدام اقدامی تعریف نشده' : m.bare.length ? `${faCount(m.bare.length)} مانع اقدام ندارد` : 'همه اقدام و مسئول دارند',
    note: 'جاده، راه حل مسئله از ثبت تا بستن است و هر سنگ یک مانع باز: بزرگ‌تر یعنی شدیدتر، سرخ‌تر یعنی دیرتر. بیل شیشه‌ای جای خالی کسی است که باید مشغول باشد؛ سنگ‌های حل‌شده ته دره‌اند.',
  }
  const note: Partial<Record<Tab, [string, ('bad' | 'wait')?]>> = { mywork: m.mine.length ? [`${fa(m.mine.length)} منتظر تأیید شما`, 'bad'] : ['کارتابل من'], issues: [`${fa(n)} باز، ${fa(m.cleared)} بسته`], tracking: m.late.length ? [`${fa(m.late.length)} دیرکرد`, 'bad'] : ['بدون دیرکرد'], calendar: ['مهلت‌ها'], decisions: ['مصوبه و گزینه'], tower: ['نمای مدیر'], knowledge: ['درس‌آموخته'], notifications: ['و تشدید'], settings: ['گردش و دسته‌ها'] }
  const most = m.cats[0]?.[1].length ?? 1
  const from: Row[] = m.cats.slice(0, 5).map(([k, s]) => ({ key: k, name: IM_CATEGORY_FA[k] ?? k, value: (s.length / most) * 100, text: `${fa(s.length)} مانع`, tone: s.some((x) => sev(x) === 'critical') ? 'bad' : s.some((x) => x.days > 0) ? 'wait' : 'run', go: () => register({ category: k }) }))
  const buckets = ([['بیش از ۶۰ روز', 3, 'bad'], ['۳۱ تا ۶۰ روز', 2, 'wait'], ['تا ۳۰ روز', 1, 'run'], ['در مهلت', 0, 'ok']] as const).map(([name, k, tone]): Row => { const c = m.stones.filter((s) => lateness(s.days) === k).length; return { key: `${k}`, name, value: (c / Math.max(1, n)) * 100, text: `${fa(c)} مانع`, tone, go: c ? () => register({ overdueOnly: k > 0 }) : undefined } })
  const todo: Todo[] = [...m.stones].sort((a, b) => priorityRank(sev(b)) * 30 + b.days - priorityRank(sev(a)) * 30 - a.days).slice(0, 3).map((s) => {
    const wait = m.mine.includes(s), days = s.days ? `${fa(s.days)} روز دیرکرد` : 'در مهلت'
    return { key: s.i.id, title: s.i.title, note: `${s.i.code ? `${s.i.code}، ` : ''}${days}؛ ${wait ? 'منتظر تأیید شماست' : !s.tasks.length ? 'اقدامی ندارد' : `${fa(s.tasks.filter((t) => t.status === 'done').length)} از ${fa(s.tasks.length)} اقدام انجام شده`}`, door: wait ? 'تأیید رفع' : !s.tasks.length ? 'تعریف اقدام' : 'پرونده', go: () => open(s.i.id, wait ? 'overview' : 'tasks') }
  })
  return (
    <WorksFrame<Info, Tab> kind="rockfall" data={data} marks={marks} word="THE ROCKFALL" wide={450} label="The Rockfall، موانع و اقدامات" icon={TriangleAlert} title="موانع و اقدامات" project={project} picker={picker} sections={nav.map((s): Section<Tab> => ({ id: s.id, label: s.label, short: SHORT[s.id], note: note[s.id]?.[0], tone: note[s.id]?.[1], cut: CUT.has(s.id) }))} tab={tab} home={tab === 'home'} onTab={go} onHome={() => go('home')} back="راه پروژه"
      said={said} live={!wait} wait={wait} actions={actions}
      low={n > 0 ? <Low columns={[
        ['سنگ‌ها از کجا می‌ریزند؟', 'موانع باز بر پایهٔ حوزه', <Bars rows={from} />],
        ['امروز کدام سنگ را برداریم؟', '', <Todos list={todo} none="" />],
        ['راه چند روز بسته است؟', 'دیرکرد نسبت به مهلت رفع', <Bars rows={buckets} />],
      ]} facts={[['مانع باز', fa(n), () => register()], ['بحرانی / زیاد', `${fa(m.critical)} / ${fa(m.high)}`, () => register({ severity: m.critical ? 'critical' : 'high' })], ['میانگین دیرکرد', m.late.length ? `${fa(Math.round(m.mean))} روز` : '—', () => go('tracking')], ['بدون اقدام', fa(m.bare.length)], ['بدون پیگیر', fa(m.stones.filter((s) => !s.i.pursuerId).length)], ['متوقف', fa(m.stones.filter((s) => s.i.blockedSince).length), () => register({ blockedOnly: true })], ['حل‌شده', fa(m.cleared), () => register({ stage: 'closed' })]]} /> : undefined}>
      {children}
    </WorksFrame>
  )
}
