import { useCallback, useMemo, type ReactNode } from 'react'
import { CloudLightning } from 'lucide-react'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Row, type Section, type Todo } from '../../../components/common/works/WorksFrame'
import { fa, faCount } from '../../../lib/faNum'
import type { RiskTab } from '../RiskApp'
import type { RiskTabId } from '../components/RiskDrawer'
import { useRiskData } from '../lib/useRiskData'
import { AREAS, areaOf, type Area } from './areas'

type Info = { marks: { kind: Area; at: Point }[] }
const ORDER: [RiskTab, string][] = [['register', 'شناسایی و ثبت'], ['assessment', 'ارزیابی'], ['quant', 'تحلیل کمی'], ['response', 'پاسخ و اقدام'], ['monitoring', 'پایش'], ['dashboard', 'داشبورد'], ['kpi', 'شاخص‌ها'], ['reports', 'گزارش‌ها'], ['assistant', 'دستیار'], ['integration', 'یکپارچگی'], ['portfolio', 'پورتفولیو'], ['alerts', 'اعلان'], ['settings', 'تنظیمات']]
const CUT = new Set<RiskTab>(['dashboard', 'assistant', 'alerts'])

/** The project's risks on a computer (THE WEATHER): every area of the work under the cloud of its own risks, and the dome of the responses that are done. */
export function RiskDesk({ tab, go, open, label, project, picker, locked, wait, message, actions, children }: {
  tab: RiskTab; go: (t: RiskTab) => void; open: (id: string, tab?: RiskTabId) => void; label: (t: RiskTab) => string; project: string; picker?: ReactNode; locked: boolean; wait: boolean; message: ReactNode; actions: ReactNode; children: ReactNode
}) {
  const d = useRiskData()
  const m = useMemo(() => {
    const st = (id: string) => d.states.get(id)!, acts = d.actions.filter((a) => a.status !== 'cancelled'), by = new Map<string, typeof acts>(); for (const a of acts) by.set(a.riskId, [...(by.get(a.riskId) ?? []), a])
    const areas = AREAS.map(([kind, name]) => {
      const rs = d.active.filter((r) => areaOf(r.category, d.categories) === kind), bad = rs.filter((r) => r.riskType === 'threat'), as = rs.flatMap((r) => by.get(r.id) ?? []), done = as.filter((a) => a.status === 'completed').length
      return { kind, name, count: bad.length, chance: rs.length - bad.length, score: Math.max(0, ...bad.map((r) => st(r.id).current)), critical: bad.filter((r) => st(r.id).level === 'critical').length, late: rs.reduce((n, r) => n + st(r.id).overdueActions, 0), acts: as.length, done }
    })
    const threats = d.active.filter((r) => r.riskType === 'threat'), sum = (f: (id: string) => number) => threats.reduce((n, r) => n + f(r.id), 0)
    return {
      st, areas, threats, open: d.active.reduce((n, r) => n + st(r.id).openActions, 0), late: d.active.reduce((n, r) => n + st(r.id).overdueActions, 0), done: areas.reduce((n, a) => n + a.done, 0),
      critical: threats.filter((r) => st(r.id).level === 'critical').length, high: threats.filter((r) => st(r.id).level === 'high').length, outside: d.active.filter((r) => st(r.id).outsideTolerance).length, review: d.active.filter((r) => st(r.id).reviewOverdue).length, bare: d.active.filter((r) => !st(r.id).hasPlan || !st(r.id).hasOwner).length,
      kri: d.kris.filter((k) => k.active && (k.state === 'warn' || k.state === 'critical')).length, first: sum((i) => st(i).inherent), now: sum((i) => st(i).current), aim: sum((i) => st(i).residual),
    }
  }, [d])
  const data = useMemo(() => ({ areas: m.areas.map((a) => ({ kind: a.kind, count: a.count, score: a.score, critical: a.critical, late: a.late, chance: a.chance, done: a.acts ? a.done / a.acts : 0 })) }), [m])
  const marks = useCallback((info: Info): Mark[] => info.marks.map((x): Mark => {
    const a = m.areas.find((q) => q.kind === x.kind)!, all = a.count + a.chance
    return { key: a.kind, name: `${a.name}، ${a.count || !a.chance ? `${fa(a.count)} ریسک` : `${fa(a.chance)} فرصت`}`, note: a.count && a.chance ? `و ${fa(a.chance)} فرصت` : undefined,
      value: !all ? 'بی‌ابر' : a.critical ? `${fa(a.critical)} بحرانی` : a.late ? `${fa(a.late)} اقدام معوق` : !a.acts ? 'بدون اقدام' : a.done === a.acts ? 'پوشش کامل' : `${fa(a.done)} از ${fa(a.acts)} اقدام`,
      tone: !all ? 'still' : a.critical ? 'bad' : a.late || (!a.acts && a.count) ? 'wait' : 'ok', x: x.at[0], y: x.at[1], go: all ? () => go('register') : undefined }
  }), [m, go])
  const n = d.active.length
  const said = !n ? { first: 'آسمان پروژه بی‌ابر است', strong: 'ریسک فعالی ثبت نشده', note: 'با «ریسک جدید» نخستین ریسک را ثبت کنید تا جای آن در نقشه دیده شود.' } : {
    first: m.critical ? `${faCount(m.critical)} ریسک بحرانی بالای سر پروژه است` : m.high ? `ریسک بحرانی نیست، ${faCount(m.high)} ریسک زیاد هست` : 'هوای پروژه آرام است',
    strong: m.late ? (m.late === m.open && m.open > 1 ? `هر ${faCount(m.open)} اقدام باز از مهلت گذشته` : `${faCount(m.late)} اقدام از مهلت گذشته`) : m.bare ? `${faCount(m.bare)} ریسک مالک یا اقدام ندارد` : m.review ? `${faCount(m.review)} ریسک منتظر بازنگری است` : 'همهٔ اقدام‌ها در مهلت است',
    note: 'هر ابر ریسک‌های یک حوزه است: بزرگ‌تر یعنی بیشتر، تیره‌تر یعنی شدیدتر. صاعقه ریسک بحرانی، باران اقدام عقب‌افتاده، گنبد سبز سهم اقدام‌های انجام‌شده و پرتو آفتاب فرصت است.',
  }
  const note: Partial<Record<RiskTab, [string, ('bad' | 'wait')?]>> = {
    register: [`${fa(n)} ریسک فعال`], assessment: m.review ? [`${fa(m.review)} بازنگری معوق`, 'bad'] : ['بازنگری به‌روز'], quant: ['زمان و هزینه'], response: m.late ? [`${fa(m.late)} اقدام معوق`, 'bad'] : [`${fa(m.open)} اقدام باز`], monitoring: m.kri ? [`${fa(m.kri)} در هشدار`, 'bad'] : ['شاخص هشدار'],
    dashboard: ['مدیر و مدیریت'], kpi: ['با فرمول'], reports: ['اکسل و چاپ'], assistant: ['پرسش و پیشنهاد'], integration: ['موانع و مأموریت'], portfolio: ['همهٔ پروژه‌ها'], alerts: ['تشدید'], settings: ['سیاست ریسک'],
  }
  const sections = ORDER.filter(([id]) => !locked || id !== 'portfolio').map(([id, short]): Section<RiskTab> => ({ id, label: label(id), short, note: note[id]?.[0], tone: note[id]?.[1], cut: CUT.has(id) }))
  const shelter: Row[] = m.areas.filter((a) => a.count + a.chance).map((a) => ({ a, p: a.acts ? (a.done / a.acts) * 100 : 0 })).sort((x, y) => x.p - y.p || y.a.score - x.a.score).slice(0, 5).map(({ a, p }) => ({ key: a.kind, name: a.name, value: p, text: a.acts ? `${fa(a.done)} از ${fa(a.acts)}` : 'بدون اقدام', tone: p >= 99.5 ? 'ok' : p < 34 ? 'bad' : 'wait', go: () => go('response') }))
  const todo: Todo[] = [...d.active].map((r) => ({ r, s: m.st(r.id) })).filter(({ s }) => s.overdueActions || !s.hasPlan || !s.hasOwner || s.reviewOverdue).sort((a, b) => b.s.current - a.s.current || b.s.overdueActions - a.s.overdueActions || a.r.code.localeCompare(b.r.code)).slice(0, 3).map(({ r, s }) => {
    const [why, door, at]: [string, string, RiskTabId] = !s.hasPlan ? ['هنوز اقدامی برای آن تعریف نشده', 'تعریف اقدام', 'response'] : s.overdueActions ? [`${s.overdueActions === s.openActions && s.openActions > 1 ? 'همهٔ اقدام‌هایش' : `${faCount(s.overdueActions)} اقدامش`} از مهلت گذشته`, 'دیدن اقدام‌ها', 'response'] : !s.hasOwner ? ['مالک ندارد', 'تعیین مالک', 'overview'] : [`بازنگری ${fa(-s.reviewDaysLeft)} روز عقب است`, 'بازنگری', 'assessment']
    return { key: r.id, title: `${r.code}: ${r.title}`, note: `امتیاز ${fa(s.current)} از ۲۵؛ ${why}`, door, go: () => open(r.id, at) }
  })
  const less = m.first ? Math.round(((m.first - m.now) / m.first) * 100) : 0, share = (v: number) => (v / Math.max(1, m.first, m.now, m.aim)) * 100
  return (
    <WorksFrame<Info, RiskTab> kind="weather" data={data} marks={marks} word="THE WEATHER" wide={440} label="The Weather، ریسک‌های پروژه" icon={CloudLightning} title="مدیریت ریسک" project={project} picker={picker} sections={sections} tab={tab} home={tab === 'home'} onTab={go} onHome={() => go('home')} back="هوای پروژه"
      said={said} live={!wait && !message} wait={wait} message={message} actions={actions}
      low={n > 0 ? <Low columns={[
        ['کدام حوزه بی‌سرپناه مانده؟', 'اقدام‌های انجام‌شده از کل اقدام‌های پاسخ', <Bars rows={shelter} />],
        ['امروز زیر کدام ابر برویم؟', '', <Todos list={todo} none="همهٔ ریسک‌ها مالک، اقدام در مهلت و بازنگری به‌روز دارند." />],
        ['کار ما هوا را بهتر کرده؟', 'جمع امتیاز تهدیدهای فعال', <><Bars rows={[{ key: 'a', name: 'روز شناسایی', value: share(m.first), text: fa(m.first) }, { key: 'b', name: 'امروز', value: share(m.now), text: fa(m.now), tone: m.now < m.first * .8 ? 'ok' : 'bad' }, { key: 'c', name: 'هدف پاسخ‌ها', value: share(m.aim), text: fa(m.aim), tone: 'ok' }]} />
          <p>{m.done ? `${faCount(m.done)} اقدام انجام شده و امتیاز ${less > 0 ? `${fa(less)}٪ کم شده` : less < 0 ? `${fa(-less)}٪ بیشتر شده` : 'تغییری نکرده'} است.` : 'هنوز اقدامی انجام نشده است.'}{m.review > 0 && ' امتیاز امروز فقط با بازنگری تغییر می‌کند.'}</p></>],
      ]} facts={[['ریسک فعال', fa(n), () => go('register')], ['بحرانی', fa(m.critical), () => go('assessment')], ['خارج از تحمل', fa(m.outside), () => go('dashboard')], ['بازنگری معوق', fa(m.review), () => go('assessment')], ['بدون مالک یا اقدام', fa(m.bare), () => go('response')], ['شاخص در هشدار', fa(m.kri), () => go('monitoring')], ['فرصت', fa(n - m.threats.length), () => go('register')]]} /> : undefined}>
      {children}
    </WorksFrame>
  )
}
