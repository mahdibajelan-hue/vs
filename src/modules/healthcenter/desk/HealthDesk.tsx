import { useCallback, useMemo, type ReactNode } from 'react'
import { HeartPulse } from 'lucide-react'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Section, type Todo, type Tone } from '../../../components/common/works/WorksFrame'
import { fa, faCount } from '../../../lib/faNum'
import { DEF, DOMAIN_FA, INDEX_FA, INDICATORS, type DomainKey, type HealthResult } from '../lib/healthCore'
import type { Snapshot } from '../lib/healthLoader'
import { valueText } from '../components/parts'
import { doorOf } from './doors'

export type HealthTab = 'home' | 'vital' | 'organs' | 'lab' | 'immune' | 'imaging' | 'trend' | 'rx' | 'catalog' | 'projects'
type Info = { marks: { key: DomainKey; at: Point }[]; heart: Point }
const WORK: Record<HealthResult['organs'][number]['key'], string> = { brain: 'مغز: تصمیم', heart: 'قلب: برنامه', lungs: 'ریه: تأمین', muscles: 'عضله: اجرا', skeleton: 'اسکلت: قرارداد', nerves: 'عصب: اطلاعات', immune: 'ایمنی: ریسک' }
const toneOf = (v: number | null): Tone => (v == null ? 'still' : v >= 80 ? 'ok' : v >= 45 ? 'wait' : 'bad')

/** The health of a project on a computer (THE PULSE): the heart filled to the index, a sample for each of the six areas, and a beat for each of the last measurements. */
export function HealthDesk({ projectId, project, r, history, tab, go, pick, wait, message, actions, charts, children }: {
  projectId: string | null; project: string; r: HealthResult | null; history: Snapshot[]; tab: HealthTab; go: (t: HealthTab) => void; /** opens the sheet of an indicator, an organ or an area */ pick: (s: { kind: 'ind'; id: string } | { kind: 'organ'; key: HealthResult['organs'][number]['key'] } | { kind: 'domain'; key: DomainKey }) => void; wait: boolean; message: ReactNode; actions: ReactNode; charts: ReactNode; children: ReactNode
}) {
  // the last five measured days; today's own is the last beat even when this person's reading is not stored
  const beats = useMemo(() => { if (!r) return []; const h = history.filter((x) => x.date < r.asOf).slice(-4).map((x) => x.index); return [...h, r.index] }, [history, r])
  const data = useMemo(() => (r ? { index: r.index, history: beats, domains: r.domains.map((d) => ({ key: d.key, score: d.score })) } : null), [r, beats])
  const marks = useCallback((info: Info): Mark[] => (!r ? [] : [
    ...info.marks.map((x): Mark => { const d = r.domains.find((q) => q.key === x.key)!; return { key: d.key, name: DOMAIN_FA[d.key], value: d.coverage ? fa(d.score) : 'بدون داده', note: d.prev != null && d.prev !== d.score ? (d.score > d.prev ? `${fa(d.score - d.prev)} بهتر` : `${fa(d.prev - d.score)} کمتر`) : undefined, tone: d.coverage ? toneOf(d.score) : 'still', x: x.at[0], y: x.at[1], go: () => pick({ kind: 'domain', key: d.key }) } }),
    { key: 'index', name: 'شاخص سلامت', value: `${fa(r.index)} از ۱۰۰`, tone: toneOf(r.index), x: info.heart[0], y: info.heart[1], go: () => go('rx') },
  ]), [r, pick, go])
  const I = r?.indicators ?? {}, organs = [...(r?.organs ?? [])].filter((o) => o.score != null).sort((a, b) => a.score! - b.score!), sick = organs.filter((o) => o.status === 'critical').length
  const low = r ? [...r.domains].filter((d) => d.coverage).sort((a, b) => a.score - b.score) : [], worst = low.filter((d) => d.score < 30)
  const said = r && {
    first: `شاخص سلامت پروژه ${fa(r.index)} از ۱۰۰ است`,
    strong: worst.length >= 2 ? `${DOMAIN_FA[worst[0].key]} و ${DOMAIN_FA[worst[1].key]} به کف رسیده‌اند` : worst.length ? `${DOMAIN_FA[worst[0].key]} به کف رسیده است` : r.status === 'good' ? 'همهٔ حوزه‌ها سرپا هستند' : low[0] ? `ضعیف‌ترین حوزه: ${DOMAIN_FA[low[0].key]}` : INDEX_FA[r.status],
    note: `قلب تا اندازهٔ شاخص سلامت پر است و هر لولهٔ آزمایش تا امتیاز یکی از شش حوزه. خط سبز روی لوله مرز مطلوب است. ${beats.length > 1 ? `نبض پایین ${faCount(beats.length)} اندازه‌گیری آخر است و تپش سمت چپ امروز است.` : 'نبض پایین نخستین اندازه‌گیری پروژه است.'}`,
  }
  const note: Partial<Record<HealthTab, [string, ('bad' | 'wait')?]>> = r ? {
    vital: [`${fa(5)} علامت`], organs: sick ? [`${fa(sick)} بحرانی`, 'bad'] : [`${fa(organs.length)} اندام`], lab: ['۱۰ آزمایش'], immune: I.resilience?.score != null ? [`تاب‌آوری ${fa(I.resilience.score)}`, I.resilience.score < 45 ? 'bad' : undefined] : ['داده ناقص'], imaging: ['۵ نما'], trend: [`${fa(history.length)} اندازه‌گیری`],
    rx: r.status === 'critical' ? [INDEX_FA[r.status], 'bad'] : [INDEX_FA[r.status]], catalog: [`${fa(INDICATORS.length)} شاخص`], projects: ['بر پایهٔ سلامت'],
  } : {}
  const sections: Section<HealthTab>[] = ([['vital', 'علائم حیاتی'], ['organs', 'اندام‌های پروژه'], ['lab', 'آزمایش خون'], ['immune', 'سیستم ایمنی'], ['imaging', 'تصویربرداری'], ['trend', 'روند سلامت'], ['rx', 'تشخیص و نسخه'], ['catalog', 'شناسنامهٔ شاخص‌ها'], ['projects', 'همهٔ پروژه‌ها']] as [HealthTab, string][]).map(([id, label]) => ({ id, label, note: note[id]?.[0], tone: note[id]?.[1], cut: id === 'trend' || id === 'catalog' }))
  // what a day's work can change most: the weight of the indicator in the index, and the ceilings it holds down
  const todo: Todo[] = !r ? [] : INDICATORS.filter((d) => d.domain && I[d.id].score != null && I[d.id].score! < 55).map((d) => {
    const dom = r.domains.find((x) => x.key === d.domain)!, all = INDICATORS.filter((x) => x.domain === d.domain).length, cap = r.caps.find((c) => c.id === d.id)
    return { d, cap, gain: ((100 - I[d.id].score!) * dom.weight) / all / 100, door: doorOf(d.id, projectId) }
  }).filter((x) => x.door).sort((a, b) => Number(!!b.cap) - Number(!!a.cap) || b.gain - a.gain).filter((x, i, xs) => xs.findIndex((y) => y.door!.text === x.door!.text) === i).slice(0, 3)
    .map(({ d, cap, gain, door }) => ({ key: d.id, title: `${d.label}: ${valueText(d.id, I[d.id].value)}${d.unit && d.unit !== 'نسبت' ? ` ${d.unit}` : ''}`, note: `${I[d.id].note ? `${I[d.id].note}؛ ` : ''}${cap ? `تا رفع نشود شاخص از ${fa(cap.cap)} بالاتر نمی‌رود` : `تا ${fa(Math.max(1, Math.round(gain)))} امتیاز از شاخص کل`}`, door: door!.text, go: door!.go }))
  return (
    <WorksFrame<Info, HealthTab> kind="pulse" data={data} marks={marks} word="THE PULSE" wide={360} label="The Pulse، سلامت پروژه" icon={HeartPulse} title="مرکز سلامت پروژه" project={project} sections={sections} tab={tab} home={tab === 'home'} onTab={go} onHome={() => go('home')} back="نبض پروژه"
      said={said} live={!!r && !message} wait={wait} message={message} actions={actions} charts={charts}
      low={r ? <Low columns={[
        ['کدام اندام درد دارد؟', 'امتیاز هر اندام از ۱۰۰', <Bars rows={organs.slice(0, 5).map((o) => ({ key: o.key, name: WORK[o.key], value: o.score!, text: fa(o.score!), tone: toneOf(o.score), go: () => pick({ kind: 'organ', key: o.key }) }))} />],
        ['نسخهٔ امروز چیست؟', '', <Todos list={todo} none="شاخص نامطلوبی که در اختیار شما باشد نیست." />],
        ['چه چیزی سقف گذاشته؟', r.caps.length ? 'بالاترین شاخص ممکن تا رفع هر مورد' : '', r.caps.length ? <Bars rows={[...[...r.caps].sort((a, b) => a.cap - b.cap).slice(0, 4).map((c) => ({ key: c.id, name: c.id === 'gate' ? c.label : `${DEF[c.id]?.label.match(/\((.+)\)/)?.[1] ?? c.label} ${valueText(c.id, I[c.id]?.value ?? null)}`, value: c.cap, text: `سقف ${fa(c.cap)}`, tone: (c.cap < 60 ? 'bad' : 'wait') as Tone, go: c.id === 'gate' ? undefined : () => pick({ kind: 'ind', id: c.id }) })), { key: 'now', name: 'شاخص امروز', value: r.index, text: fa(r.index), tone: 'run' as Tone }]} /> : <p>هیچ شاخص بحرانی جلوی بالا رفتن امتیاز را نگرفته است.</p>],
      ]} facts={[['ضربان: سرعت پیشرفت', I.velocity.value == null ? '—' : `${fa(I.velocity.value * 100)}٪ برنامه`, () => pick({ kind: 'ind', id: 'velocity' })], ['فشار خون: CPI', valueText('cpi', I.cpi.value), () => pick({ kind: 'ind', id: 'cpi' })], ['SpO₂: کفایت منابع', I.spo2.value == null ? '—' : `${fa(I.spo2.value)}٪`, () => pick({ kind: 'ind', id: 'spo2' })], ['دمای بدن: شدت ریسک', I.risk_temp.value == null ? '—' : `${fa(36.5 + (I.risk_temp.value / 100) * 4.5, 1)}°`, () => pick({ kind: 'ind', id: 'risk_temp' })], ['پوشش داده', `${fa(Math.round(r.coverage * 100))}٪`, () => go('catalog')], ['نسبت به اندازه‌گیری قبل', r.prevIndex == null ? 'نخستین' : r.index === r.prevIndex ? 'بدون تغییر' : `${fa(Math.abs(r.index - r.prevIndex))} امتیاز ${r.index > r.prevIndex ? 'بهتر' : 'کمتر'}`, () => go('trend')]]} /> : undefined}>
      {children}
    </WorksFrame>
  )
}
