import type { ProjectMetrics, WeekPoint } from '../projectMetricsCore'

/** The project's climb: the plan's S-curve is a mountain, the work done the part of it already walked. Pure. */
export type Metrics = Pick<ProjectMetrics, 'asOf' | 'planned' | 'earned' | 'costPct' | 'curve' | 'weekly' | 'epc' | 'evm'>
const time = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)
type Pt = [number, number]

/** a smooth curve through the points that never rises above or falls below them (monotone cubic) */
export function smooth(p: Pt[]): (t: number) => number {
  if (!p.length) return () => 0
  const n = p.length, slope = p.slice(1).map((b, i) => (b[1] - p[i][1]) / Math.max(1, b[0] - p[i][0]))
  const m = p.map((_, i) => (i === 0 ? slope[0] ?? 0 : i === n - 1 ? slope[n - 2] : slope[i - 1] * slope[i] <= 0 ? 0 : (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i])))
  return (t) => {
    if (t <= p[0][0]) return p[0][1]
    if (t >= p[n - 1][0]) return p[n - 1][1]
    const i = p.findIndex((x) => x[0] > t) - 1, h = p[i + 1][0] - p[i][0], u = (t - p[i][0]) / h, a = u * u, b = a * u
    return (2 * b - 3 * a + 1) * p[i][1] + (b - 2 * a + u) * h * m[i] + (-2 * b + 3 * a) * p[i + 1][1] + (b - a) * h * m[i + 1]
  }
}
export interface Climb { from: number; now: number; to: number; plan: (t: number) => number; done: (t: number) => number; cost: ((t: number) => number) | null }
/** null when the modules have no dated plan to draw */
export function climbOf(m: Metrics): Climb | null {
  const c = m.curve; if (c.length < 2) return null
  const pts = (v: (x: (typeof c)[number]) => number | null) => c.flatMap((x): Pt[] => { const y = v(x); return y == null ? [] : [[time(x.date), y]] })
  const cost = pts((x) => x.cost), from = time(c[0].date), to = time(c[c.length - 1].date)
  return { from, to, now: Math.max(from, Math.min(to, time(m.asOf))), plan: smooth(pts((x) => x.planned)), done: smooth(pts((x) => x.earned)), cost: cost.length > 1 ? smooth(cost) : null }
}

/** what each discipline adds to the distance from the plan: its weight × its own distance, largest first */
export interface Part { key: 'eng' | 'proc' | 'cons'; name: string; actual: number; planned: number; points: number }
export function gapParts(m: Metrics): Part[] {
  const w = m.epc.weights, l = ([['eng', 'مهندسی', m.epc.eng, w.e], ['proc', 'کالا', m.epc.proc, w.p], ['cons', 'اجرا', m.epc.cons, w.c]] as const).flatMap(([key, name, d, weight]) => (d ? [{ key, name, d, weight }] : [])), total = l.reduce((s, x) => s + x.weight, 0) || 1
  return l.map(({ key, name, d, weight }) => ({ key, name, actual: d.actual, planned: d.planned ?? d.actual, points: ((d.planned ?? d.actual) - d.actual) * weight / total })).sort((a, b) => b.points - a.points)
}

/** how many of the last weeks brought almost nothing (under a tenth of what was planned, and under one point), or 0 */
export function stalled(weekly: WeekPoint[]): { weeks: number; planned: number; earned: number } | null {
  let best = null, planned = 0, earned = 0
  for (let i = weekly.length - 1, n = 1; i >= 0; i--, n++) { planned += weekly[i].planned; earned += weekly[i].earned; if (n >= 3 && planned >= 2 && earned < 1 && earned < planned / 10) best = { weeks: n, planned, earned } }
  return best
}

const fa = (v: number, d = 0) => v.toLocaleString('fa-IR', { maximumFractionDigits: d })
export interface Said { strong: string; rest: string; detail: string; tone: 'bad' | 'warn' | 'ok' | 'none' }
/** The sentence the page opens with, by fixed rules: a standstill first, then the distance from the plan, then money. */
export function saidOf(m: Metrics): Said {
  const gap = m.planned - m.earned, st = stalled(m.weekly), parts = gapParts(m), cpi = m.evm.cpi
  if (!climbOf(m) && !m.earned) return { strong: '', rest: 'هنوز مسیری برای صعود ثبت نشده است', detail: 'با ثبت برنامه در ماژول‌های مهندسی، کالا یا اجرا، کوه پروژه اینجا شکل می‌گیرد.', tone: 'none' }
  const below = gap >= 1 ? ` اکنون ${fa(gap)} واحد پایین‌تر از برنامه هستیم.` : ''
  if (st) return { strong: `${fa(st.weeks)} هفته`, rest: 'است که پروژه تقریباً بالا نرفته', detail: `در این مدت برنامه ${fa(st.planned)} واحد صعود داشت و کار انجام‌شده کمتر از یک واحد.${below}`, tone: 'bad' }
  if (gap >= 5) return { strong: `${fa(gap)} واحد`, rest: 'پایین‌تر از برنامه هستیم', detail: `تا امروز ${fa(m.earned, 1)}٪ کار انجام شده و برنامه ${fa(m.planned, 1)}٪ بود.${parts[0]?.points > 0 ? ` بیشترین سهم از ${parts[0].name} است.` : ''}`, tone: gap >= 10 ? 'bad' : 'warn' }
  if (cpi != null && cpi < .9) return { strong: 'پول', rest: 'تندتر از کار پیش می‌رود', detail: `هر ریال هزینه، ${fa(cpi, 2)} ریال ارزش ساخته است.`, tone: 'bad' }
  if (gap <= -1) return { strong: `${fa(-gap)} واحد`, rest: 'بالاتر از برنامه هستیم', detail: `${fa(m.earned, 1)}٪ کار انجام شده و برنامه ${fa(m.planned, 1)}٪ بود.`, tone: 'ok' }
  return { strong: 'طبق برنامه', rest: 'بالا می‌رویم', detail: `${fa(m.earned, 1)}٪ کار انجام شده است.`, tone: 'ok' }
}

/** the purse on one scale (rial): spent, the value of the work done, the budget, and where it ends at today's efficiency */
export function purseOf(m: Metrics): { spent: number; earned: number; budget: number; end: number | null; scale: number; over: number } | null {
  const e = m.evm; if (!(e.bac > 0) || !(e.ac > 0)) return null
  const end = e.eac ?? null; return { spent: e.ac, earned: e.ev, budget: e.bac, end, scale: Math.max(e.bac, e.ac, end ?? 0), over: end == null ? 0 : end - e.bac }
}

/** at most `max` dates for the axis, evenly spread, the first and the last among them */
export function ticks(c: Climb, max = 9): number[] { const n = Math.max(2, Math.min(max, Math.round((c.to - c.from) / (30.44 * 864e5)) + 1)); return Array.from({ length: n }, (_, i) => c.from + ((c.to - c.from) * i) / (n - 1)) }
