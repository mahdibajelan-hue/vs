import { daysOverdue } from '../radarBrief'
import { SIGNAL_CATEGORY_LABEL_FA, type EpcDimension, type RadarData, type RadarSignal, type SignalCategory, type SignalSeverity } from '../radarTypes'

/** The land of problems: every kind of signal is a mountain on a round table; a signal is a hill as high as it is severe.
 * Where a mountain stands says only which kind it is (it is not a place on the project's route). */
export interface Hill { signal: RadarSignal; domain: number; x: number; y: number; height: number; width: number }
export interface Domain { key: SignalCategory; label: string; from: number; mid: number; count: number; critical: number; hills: Hill[] }

const TAU = Math.PI * 2
export const DOMAINS: SignalCategory[] = ['risk', 'delay', 'issue', 'change', 'contract', 'gate', 'milestone']
const RANK: Record<SignalSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 }
const HEIGHT: Record<SignalSeverity, number> = { critical: 1, high: .58, medium: .26, low: .12 }
const WIDTH: Record<SignalSeverity, number> = { critical: .17, high: .15, medium: .13, low: .12 }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export function landOf(signals: RadarSignal[]): Domain[] {
  const by = DOMAINS.map((key) => ({ key, l: signals.filter((s) => s.category === key).sort((a, b) => RANK[a.severity] - RANK[b.severity]) })).filter((d) => d.l.length)
  const room = (n: number) => Math.sqrt(n) + .9, total = by.reduce((s, d) => s + room(d.l.length), 0)
  let from = 0
  return by.map(({ key, l }, domain) => {
    const w = (room(l.length) / total) * TAU, start = from, mid = start + w / 2; from += w
    // the most severe in the middle, the others in a spiral around it that always fits the domain's slice
    const step = Math.min(.082, .34 / Math.sqrt(l.length))
    const hills = l.map((signal, i): Hill => {
      const r = step * Math.sqrt(i), a = i * 2.4, rad = clamp(.53 + r * Math.cos(a) * .95, .2, .84), an = mid + clamp((r * Math.sin(a) * Math.min(1.5, w)) / .5, -w * .36, w * .36)
      return { signal, domain, x: Math.cos(an) * rad, y: Math.sin(an) * rad, height: HEIGHT[signal.severity], width: WIDTH[signal.severity] }
    })
    return { key, label: SIGNAL_CATEGORY_LABEL_FA[key], from: start, mid, count: l.length, critical: l.filter((s) => s.severity === 'critical').length, hills }
  })
}

/** what has already happened (a missed deadline, an issue, a blocked gate) comes before what may still happen (a risk) */
const REAL: Record<SignalCategory, number> = { issue: 0, gate: 1, change: 2, delay: 3, contract: 4, risk: 5, milestone: 6 }
export function decisions(signals: RadarSignal[], today: string): RadarSignal[] {
  const late = (s: RadarSignal) => (s.category === 'milestone' ? 0 : Math.max(0, daysOverdue(s.due, today) ?? 0))
  return signals.map((s, i) => ({ s, i, late: late(s) })).sort((a, b) => RANK[a.s.severity] - RANK[b.s.severity] || Number(b.late > 0) - Number(a.late > 0) || b.late - a.late || REAL[a.s.category] - REAL[b.s.category] || a.i - b.i).map((x) => x.s)
}

const fa = (v: number) => Math.round(v).toLocaleString('fa-IR')
export const EPC_FA: Record<EpcDimension['key'], string> = { engineering: 'مهندسی', procurement: 'کالا', construction: 'ساخت' }
export interface Verdict { strong: string; rest: string; detail: string; tone: 'bad' | 'warn' | 'ok' | 'none' }

/** false when no module has recorded anything to judge the project by: a full health score then means nothing */
export const measured = (d: RadarData) => d.costIndex != null || d.scheduleIndex != null || !!d.schedule || !!d.contract || !!d.epc?.some((e) => e.pct > 0 || (e.plannedPct ?? 0) > 0) || d.signals.length > 0 || d.kpi.progressActual > 0

/** The one sentence the page opens with, by fixed rules: the discipline furthest behind its plan, else a late finish, else
 * cost, else what is waiting for a decision. Nothing is claimed when the data could not be read. */
export function verdictOf(d: RadarData): Verdict {
  if (!d.live || d.availability === 'unconfigured' || d.availability === 'error' || d.availability === 'empty') return { strong: '', rest: 'وضعیت پروژه قابل تأیید نیست', detail: 'ماژول‌ها هنوز داده‌ای برای این پروژه نداده‌اند.', tone: 'none' }
  const gaps = (d.epc ?? []).flatMap((e) => (e.plannedPct == null ? [] : [{ e, gap: e.plannedPct - e.pct }])).sort((a, b) => b.gap - a.gap), worst = gaps[0]
  if (worst && worst.gap >= 10) {
    const rest = gaps.slice(1), name = EPC_FA[worst.e.key], near = rest.filter((x) => x.gap < worst.gap / 2)
    return { strong: name, rest: 'پروژه را عقب نگه داشته است', tone: 'bad', detail: `${name} به ${fa(worst.e.pct)}٪ رسیده، در حالی که برنامه ${fa(worst.e.plannedPct!)}٪ بود.${near.length && near.length === rest.length ? ` ${near.map((x) => EPC_FA[x.e.key]).join(' و ')} فاصلهٔ کمتری ${near.length > 1 ? 'دارند' : 'دارد'}.` : ''}` }
  }
  const late = d.schedule ? d.schedule.contractorDelay ?? d.schedule.baselineSlip ?? 0 : 0, crit = d.signals.filter((s) => s.severity === 'critical').length
  if (late > 0) return { strong: `${fa(late)} روز`, rest: 'دیرتر تمام می‌شود', tone: late > 30 ? 'bad' : 'warn', detail: `پیش‌بینی برنامهٔ زمانی نسبت به ${d.schedule?.contractorDelay != null ? 'تاریخ قرارداد' : 'خط مبنا'}.` }
  if (d.costIndex != null && d.costIndex < .9) return { strong: 'هزینه', rest: 'از ارزش کار جلو زده است', tone: 'bad', detail: `هر ریال هزینه، ${d.costIndex.toLocaleString('fa-IR', { maximumFractionDigits: 2 })} ریال ارزش ساخته است.` }
  if (d.hasPlan && d.kpi.progressPlanned - d.kpi.progressActual >= 10) return { strong: `${fa(d.kpi.progressPlanned - d.kpi.progressActual)} واحد`, rest: 'عقب از برنامهٔ کل چرخه', tone: 'bad', detail: `پیشرفت ${fa(d.kpi.progressActual)}٪ است و برنامه ${fa(d.kpi.progressPlanned)}٪ بود.` }
  if (crit) return { strong: `${fa(crit)} مورد بحرانی`, rest: 'منتظر تصمیم است', tone: 'bad', detail: 'از فهرست کناری شروع کنید.' }
  if (d.availability === 'partial') return { strong: '', rest: 'بخشی از داده‌ها خوانده نشد', detail: 'تا خواندن کامل ماژول‌ها دربارهٔ وضعیت پروژه نمی‌توان مطمئن بود.', tone: 'warn' }
  if (!measured(d)) return { strong: '', rest: 'هنوز داده‌ای برای سنجش ثبت نشده است', detail: 'با ثبت برنامه، قرارداد، ریسک یا کارکرد در ماژول‌ها، این صفحه پر می‌شود.', tone: 'none' }
  return d.hasPlan ? { strong: 'طبق برنامه', rest: 'پیش می‌رود', tone: 'ok', detail: 'انحراف بزرگ یا مورد بحرانی ثبت نشده است.' } : { strong: '', rest: 'مورد بحرانی ثبت نشده است', tone: 'none', detail: 'برنامهٔ زمانی برای مقایسه در دسترس نیست.' }
}

/** the oldest data behind the page, when it is more than a month old */
export function oldestSource(d: RadarData, today: string): { source: string; days: number } | null {
  const l = Object.values(d.metrics ?? {}).flatMap((m) => { const days = m?.state === 'ready' ? daysOverdue(m.asOf, today) : null; return m && days != null && days > 30 ? [{ source: m.source.split(' · ')[0], days }] : [] })
  return l.sort((a, b) => b.days - a.days)[0] ?? null
}
