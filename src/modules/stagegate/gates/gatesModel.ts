/** What the legacy lifecycle engine tells the road page at every render (engine.ts → onView). */
export interface GateKey { title: string; status: string }
export interface GatePhase {
  code: string; title: string; gateName: string
  /** stored status of the gate: not_ready | ready_for_review | conditional | passed | blocked */
  gate: string
  /** every mandatory criterion is verified, the gate only waits for the decision */
  ready: boolean
  /** null = the module has no figure for this phase (no schedule, no report): never read as «nothing done» */
  actual: number | null; planned: number | null
  plannedFinish: string | null; passedOn: string | null
  /** the most overdue open activity of the phase */
  late: { title: string; days: number } | null
  /** mandatory criteria open the gate; outputs are only the papers of the phase */
  criteria: GateKey[]; outputs: GateKey[]
}
export interface GateView {
  project: string; selected: string | null; select: (code: string) => void
  overall: { actual: number; planned: number }
  plan: { ordered: string | null; start: string | null; finish: string | null; forecast: string | null }
  phases: GatePhase[]
}

export type GateState = 'passed' | 'current' | 'next'
export interface RoadGate extends GatePhase { n: number; state: GateState; /** percent of the work left behind a passed gate, 0 = none */ left: number; /** days the gate opened after its planned date, negative = early */ delay: number | null }
export interface Road { gates: RoadGate[]; current: RoadGate | null; passed: RoadGate[]; behind: RoadGate[]; /** passed gates whose work has no figure: nothing may be said about them */ unknown: number }

const DONE = 99.5
const days = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86400000)

/** The current gate is the first one without a final pass, as in the engine: a conditional pass is still open. */
export function roadOf(v: Pick<GateView, 'phases'>): Road {
  const cur = v.phases.findIndex((p) => p.gate !== 'passed')
  const gates = v.phases.map((p, i): RoadGate => {
    const state: GateState = p.gate === 'passed' ? 'passed' : i === cur ? 'current' : 'next'
    return { ...p, n: i + 1, state, left: state === 'passed' && p.actual != null && p.actual < DONE ? 100 - p.actual : 0, delay: state === 'passed' && p.plannedFinish && p.passedOn ? days(p.plannedFinish, p.passedOn) : null }
  })
  const passed = gates.filter((g) => g.state === 'passed')
  return { gates, passed, unknown: passed.filter((g) => g.actual == null).length, current: gates[cur] ?? null, behind: passed.filter((g) => g.left > 0).sort((a, b) => (b.late?.days ?? -1) - (a.late?.days ?? -1)) }
}

const fa = (n: number) => Math.round(n).toLocaleString('fa-IR')
export interface Said { strong: string; rest: string; detail: string; tone: 'bad' | 'warn' | 'ok' }

/** The headline: fixed rules, only what the figures say. */
export function saidOf(r: Road, name: (g: RoadGate) => string): Said {
  const n = r.passed.length, u = r.behind.length, c = r.current
  const at = !c ? '' : c.gate === 'blocked' ? `گیت «${name(c)}» مسدود است.` : c.gate === 'conditional' ? `گیت «${name(c)}» مشروط باز شده و شرط آن هنوز بسته نشده است.` : c.ready ? `گیت «${name(c)}» آمادهٔ تصمیم است.` : `اکنون پشت گیت «${name(c)}» هستیم.`
  if (!n) return { strong: 'هنوز از هیچ گیتی', rest: 'رد نشده‌ایم', detail: at, tone: 'warn' }
  const head = c ? `${fa(n)} گیت` : 'همهٔ گیت‌ها'
  // without figures it is not known whether something was left behind
  if (!u && r.unknown) return { strong: head, rest: 'را رد کرده‌ایم', detail: `درصد کار ${r.unknown === n ? 'مراحل ردشده' : `${fa(r.unknown)} مرحله از آن‌ها`} ثبت نشده است. ${at}`.trim(), tone: 'ok' }
  if (!u) return { strong: head, rest: c ? 'را رد کرده‌ایم و کاری پشت سر جا نمانده' : 'را رد کرده‌ایم', detail: at || 'چرخهٔ عمر پروژه کامل شده است.', tone: 'ok' }
  const done = r.behind.map((g) => Math.round(g.actual ?? 0)), lo = Math.min(...done), hi = Math.max(...done)
  const share = lo === hi ? `${fa(lo)}٪` : `بین ${fa(lo)} تا ${fa(hi)}٪`
  return { strong: head, rest: `را رد کرده‌ایم، ولی کار ${u < n ? (u === 1 ? 'یکی از آن‌ها' : `${fa(u)} مرحله`) : n === 1 ? 'آن' : 'هیچ‌کدام'} کامل نشده`, detail: `${share} کار ${u === 1 ? 'آن مرحله' : 'این مراحل'} انجام شده است. ${at}`.trim(), tone: 'bad' }
}

const OK = new Set(['verified', 'waived', 'completed'])
/** How a criterion or an output stands. For a criterion «completed» still waits for its check, so it does not open the gate. */
export function keyState(kind: 'criterion' | 'output', status: string): 'ok' | 'wait' | 'bad' | 'open' {
  if (status === 'failed' || status === 'rejected') return 'bad'
  if (status === 'submitted' || (kind === 'criterion' && status === 'completed')) return 'wait'
  return OK.has(status) ? 'ok' : 'open'
}

/** Days to the planned date of a gate; negative = already past. */
export const daysTo = (g: GatePhase, today: string): number | null => (g.plannedFinish ? days(today, g.plannedFinish) : null)
export const between = (a: string | null, b: string | null): number | null => (a && b ? days(a, b) : null)

type P = [number, number]
/** The road between two shares of its length (0…1), as an SVG path in a w×h drawing. */
export function pointAt(road: P[], s: number): P {
  const x = Math.max(0, Math.min(1, s)) * (road.length - 1), i = Math.min(road.length - 2, Math.floor(x)), f = x - i, a = road[i], b = road[i + 1]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
}
export function roadPath(road: P[], from: number, to: number, w: number, h: number): string {
  const xy = (p: P) => `${(p[0] * w).toFixed(1)} ${(p[1] * h).toFixed(1)}`, n = road.length - 1
  let d = `M${xy(pointAt(road, from))}`
  for (let i = Math.floor(from * n) + 1; i < to * n; i++) d += `L${xy(road[i])}`
  return `${d}L${xy(pointAt(road, to))}`
}
