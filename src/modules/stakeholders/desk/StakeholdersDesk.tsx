import { useCallback, useMemo, type ReactNode } from 'react'
import { Handshake } from 'lucide-react'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Row, type Todo } from '../../../components/common/works/WorksFrame'
import { fa, faCount } from '../../../lib/faNum'
import { isOpenConcern, isOverdueConcern, isOverdueFollowUp, type StakeholderView, type Summary } from '../lib/stakeholderCore'
import { useStakeholderStore } from '../store/useStakeholderStore'
import { ENGAGEMENT_FA, ENGAGEMENT_ORDER, PRIORITY_FA } from '../types'
import { seats } from './seats'

export type ShTab = 'dash' | 'register' | 'grid' | 'engagement' | 'log' | 'concerns'
type Info = { marks: { key: string; at: Point }[] }
const SHOWN = 22, level = (e: StakeholderView['s']['current']) => ENGAGEMENT_ORDER.indexOf(e)
const short = (s: string) => (s.length > 17 ? `${s.slice(0, 16).trim()}…` : s)

/** The stakeholders on a computer (THE BRIDGES): each an island, its bridge to the project built as far as its engagement has come. */
export function StakeholdersDesk({ tab, record, go, open, contact, views, summary, today, project, wait, message, actions, charts, children }: {
  tab: ShTab; record: boolean; go: (t: ShTab) => void; open: (id: string) => void; contact: (id: string) => void; views: StakeholderView[]; summary: Summary; today: string; project: string; wait: boolean; message: ReactNode; actions: ReactNode; charts: ReactNode; children: ReactNode
}) {
  const { concerns, logs } = useStakeholderStore()
  const act = useMemo(() => views.filter((v) => v.s.active).sort((a, b) => b.attention - a.attention || b.weight - a.weight || a.s.code.localeCompare(b.s.code)), [views])
  // those who need attention stand in front, where the labels are
  const drawn = useMemo(() => seats(act.slice(0, SHOWN)), [act])
  const data = useMemo(() => ({ people: drawn.map((v) => ({ key: v.s.id, power: v.s.power, level: level(v.s.current), want: level(v.s.desired), attitude: v.s.attitude, fresh: !!v.lastContact && !v.contactDue, concerns: v.openConcerns })) }), [drawn])
  const named = useMemo(() => new Set(act.slice(0, SHOWN).filter((v) => v.alerts.length || v.gap > 0).slice(0, Math.min(6, Math.floor(drawn.length / 2))).map((v) => v.s.id)), [act, drawn])
  const marks = useCallback((info: Info): Mark[] => info.marks.filter((x) => named.has(x.key)).map((x): Mark => {
    const v = act.find((q) => q.s.id === x.key)!, bad = v.s.current === 'resistant' || v.s.attitude === 'blocker'
    return { key: x.key, name: short(v.s.name), value: v.criticalConcerns || (v.openConcerns && !bad) ? 'نگرانی باز' : ENGAGEMENT_FA[v.s.current], tone: bad ? 'bad' : v.openConcerns || v.gap > 1 ? 'wait' : v.gap > 0 ? 'run' : 'ok', x: x.at[0], y: x.at[1], go: () => open(x.key) }
  }), [act, named]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = act.length, lit = act.filter((v) => v.lastContact && !v.contactDue).length, never = act.filter((v) => !v.lastContact), half = summary.belowDesired
  const said = !n ? { first: 'هنوز ذی‌نفعی ثبت نشده است', strong: 'نخستین پل را بسازید', note: 'کارفرما، نهادهای صدور مجوز، مالکان و جامعهٔ محلی را با قدرت، علاقه و سطح تعامل ثبت کنید.' } : {
    first: half ? `از ${faCount(n)} پل، ${faCount(half)} پل نیمه‌کاره است` : `هر ${faCount(n)} پل کامل است`, strong: !lit ? 'چراغ هیچ پلی روشن نیست' : lit < n ? `چراغ ${faCount(n - lit)} پل خاموش است` : 'چراغ همهٔ پل‌ها روشن است',
    note: `هر جزیره یک ذی‌نفع است: بزرگ‌تر یعنی پرقدرت‌تر، نزدیک‌تر یعنی همراه‌تر. بخش شیشه‌ای پل فاصله تا سطح تعامل مطلوب است؛ چراغ با تماسِ به‌موقع روشن می‌ماند و گوی سرخ نگرانی باز است.${n > SHOWN ? ` ${fa(SHOWN)} نفرِ نیازمند توجه‌تر دیده می‌شوند.` : ''}`,
  }
  const gaps: Row[] = act.filter((v) => v.gap > 0).sort((a, b) => b.gap - a.gap || b.s.power - a.s.power || b.weight - a.weight).slice(0, 5).map((v) => ({ key: v.s.id, name: v.s.name, value: (level(v.s.current) / level(v.s.desired)) * 100, text: `${ENGAGEMENT_FA[v.s.current]} ← ${ENGAGEMENT_FA[v.s.desired]}`, tone: v.gap > 1 ? 'bad' : 'wait', go: () => open(v.s.id) }))
  const silent: Row[] = [...(never.length ? [{ key: 'never', name: 'بدون هیچ تماس', value: 100, text: `${fa(never.length)} ذی‌نفع`, tone: 'bad' as const, go: () => go('register') }] : []),
    ...act.filter((v) => v.sinceContact != null).sort((a, b) => b.sinceContact! - a.sinceContact!).slice(0, never.length ? 4 : 5).map((v, _, all): Row => ({ key: v.s.id, name: v.s.name, value: (v.sinceContact! / Math.max(1, all[0].sinceContact!)) * 100, text: `${fa(v.sinceContact!)} روز`, tone: v.contactDue ? (v.sinceContact! > 2 * (v.s.frequencyDays ?? 1e9) ? 'bad' : 'wait') : 'ok', go: () => open(v.s.id) }))]
  const rank = { critical: 0, high: 1, medium: 2, low: 3 }
  const todo: Todo[] = act.flatMap((v): Todo[] => {
    const c = concerns.filter((q) => q.stakeholderId === v.s.id && isOpenConcern(q)).sort((a, b) => rank[a.priority] - rank[b.priority])[0], f = logs.find((l) => l.stakeholderId === v.s.id && isOverdueFollowUp(l, today))
    if (c) return [{ key: c.id, title: `${v.s.name}: ${c.title}`, note: `نگرانی با اولویت ${PRIORITY_FA[c.priority]}${isOverdueConcern(c, today) ? '، از مهلت گذشته' : ''}؛ ${c.work.some((w) => !w.done) ? `در پیگیری با ${c.work.filter((w) => !w.done).map((w) => w.code).join('، ')}` : 'هنوز به مانع یا ریسک تبدیل نشده'}`, door: 'پرونده', go: () => open(v.s.id) }]
    if (f) return [{ key: f.id, title: `${v.s.name}: ${f.nextAction}`, note: `قول «${f.subject}» که انجام نشده`, door: 'پیگیری‌ها', go: () => go('log') }]
    return v.contactDue ? [{ key: v.s.id, title: `تماس با ${v.s.name}`, note: v.sinceContact == null ? 'هنوز هیچ تماسی ثبت نشده' : `${fa(v.sinceContact)} روز از آخرین تماس گذشته`, door: 'ثبت تعامل', go: () => contact(v.s.id) }] : []
  }).slice(0, 3)
  return (
    <WorksFrame<Info, ShTab> kind="bridges" data={data} marks={marks} word="THE BRIDGES" wide={410} label="The Bridges، ذی‌نفعان پروژه" icon={Handshake} title="مدیریت ذی‌نفعان" project={project} tab={tab} home={tab === 'dash' && !record} onTab={go} onHome={() => go('dash')} back="همهٔ ذی‌نفعان"
      sections={[
        { id: 'register', label: 'شناسنامهٔ ذی‌نفعان', note: `${fa(n)} ذی‌نفع فعال` }, { id: 'grid', label: 'ماتریس قدرت و علاقه', note: `${fa(summary.byQuadrant.manage)} نفر: مدیریت نزدیک` },
        { id: 'engagement', label: 'ماتریس سطح تعامل', note: half ? `${fa(half)} فاصله تا سطح مطلوب` : 'همه در سطح مطلوب', tone: half ? 'bad' : undefined }, { id: 'log', label: 'تعاملات و پیگیری‌ها', note: summary.overdueFollowUps ? `${fa(summary.overdueFollowUps)} پیگیری معوق` : 'پیگیری معوق ندارد', tone: summary.overdueFollowUps ? 'bad' : undefined },
        { id: 'concerns', label: 'نگرانی‌ها و انتظارات', note: summary.openConcerns ? `${fa(summary.openConcerns)} باز${summary.overdueConcerns ? `، ${fa(summary.overdueConcerns)} از مهلت گذشته` : ''}` : 'نگرانی بازی نیست', tone: summary.overdueConcerns ? 'bad' : undefined },
      ]}
      said={said} live={!wait && !message} wait={wait} message={message} actions={actions} charts={n ? charts : undefined}
      low={n ? <Low columns={[
        ['کدام پل را تمام کنیم؟', gaps.length ? 'سطح تعامل امروز از سطح مطلوب' : '', gaps.length ? <Bars rows={gaps} /> : <p>همهٔ ذی‌نفعان در سطح مطلوب یا بالاتر از آن‌اند.</p>],
        ['امروز با چه کسی حرف بزنیم؟', '', <Todos list={todo} none="نگرانی، پیگیری یا تماس عقب‌افتاده‌ای نیست." />],
        ['چه کسی از ما خبر ندارد؟', 'روز از آخرین تماس', <Bars rows={silent} />],
      ]} facts={[['ذی‌نفع فعال', fa(n), () => go('register')], ['هم‌راستایی تعامل', summary.alignment == null ? '—' : `${fa(summary.alignment)}٪`, () => go('engagement')], ['حمایت‌گر یا پیشرو', fa(summary.supportive)], ['مقاوم یا مخالف جدی', fa(summary.resistant)], ['نگرانی باز', fa(summary.openConcerns), () => go('concerns')], ['پیگیری معوق', fa(summary.overdueFollowUps), () => go('log')], ['موعد تماس گذشته', fa(summary.contactDue), () => go('register')]]} /> : undefined}>
      {children}
    </WorksFrame>
  )
}
