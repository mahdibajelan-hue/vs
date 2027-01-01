/** Reading the fact sheets: one figure with its date, source and formula, and how it is written. «Not recorded» and «closed» are kept apart. Pure. */
import { formatJalaliFa } from '../../../lib/jalali'
import type { ModuleKey } from '../../../store/useModuleStore'
import { METRICS, type SheetDomain } from './metrics'
import type { Fact, Item, SheetFacts } from './sheets'

export interface Page { id: string; name: string; /** the day the figures were counted */ day: string; /** counted just now */ live?: boolean; sheets: Partial<Record<SheetDomain, SheetFacts>> }
export interface Go { module: ModuleKey; tab?: string; sub?: string; projectId?: string | null; /** the record to open there */ record?: string; deep?: 'issues' | 'risk' | 'change' | 'office' | 'missions' | 'correspondence' }
export interface Evidence { label: string; value: string; asOf: string | null; source: string; formula: string }
export interface Line { /** a watch of the person, to be judged or removed */ watch?: string; text: string; /** the heading this line begins */ /** of a confidential meeting: shown, never read aloud */ quiet?: boolean; head?: string; tone?: 'good' | 'warn' | 'bad'; sub?: string; evidence?: Evidence[]; go?: Go }

export const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d, minimumFractionDigits: 0 })
const BARE = new Set(['نسبت', 'نسبت به برنامه', 'امتیاز'])
export function say(id: string, v: number): string {
  const m = METRICS[id]
  if (id === 'gap' || id === 'proc_gap') return Math.abs(v) < 0.05 ? 'هم‌گام با برنامه' : `${fa(Math.abs(v), 1)} واحد درصد ${v < 0 ? 'عقب‌تر از' : 'جلوتر از'} برنامه`
  if (m.unit === 'ریال') { const a = Math.abs(v); return a >= 1e9 ? `${fa(v / 1e9, a >= 1e11 ? 0 : 1)} میلیارد ریال` : a >= 1e6 ? `${fa(v / 1e6, 1)} میلیون ریال` : `${fa(v)} ریال` }
  return BARE.has(m.unit) ? fa(v, m.digits) : `${fa(v, m.digits)} ${m.unit}`
}
export const nice = (id: string) => METRICS[id].label.replace(/ \(.*\)$/, '')
export const quoted = (name: string) => `«${name}»`
export const isoIn = (t: string) => t.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => formatJalaliFa(d))

export type Got = { state: 'ok'; fact: Fact; value: number } | { state: 'none' | 'closed' }
export function read(p: Page, id: string): Got {
  const s = p.sheets[METRICS[id].domain]
  if (!s) return { state: 'closed' }
  const f = s.values.find((x) => x.id === id)
  return f?.value == null ? { state: 'none' } : { state: 'ok', fact: f, value: f.value }
}
export const proof = (id: string, f: Fact): Evidence => ({ label: METRICS[id].label, value: say(id, f.value as number), asOf: f.asOf, source: METRICS[id].source, formula: METRICS[id].formula })
export const TONE: Record<string, Line['tone']> = { good: 'good', watch: 'warn', bad: 'bad', critical: 'bad' }
/** one figure as a line; null when it is not there */
export function figure(p: Page, id: string, named = false): Line | null {
  const g = read(p, id); if (g.state !== 'ok') return null
  return { text: `${named ? `${quoted(p.name)}: ` : ''}${nice(id)}: ${say(id, g.value)}`, tone: g.fact.status ? TONE[g.fact.status] : undefined, evidence: [proof(id, g.fact)], go: { ...HOME[METRICS[id].domain], projectId: p.id } }
}
export const HOME: Record<SheetDomain, { module: ModuleKey }> = { project: { module: 'projectdashboard' }, finance: { module: 'finance' }, risk: { module: 'risk' }, issues: { module: 'issues' }, execution: { module: 'execution' }, quality: { module: 'weldqc' }, supply: { module: 'material' } }
export const items = (p: Page, d: SheetDomain, kind: Item['kind']): Item[] => p.sheets[d]?.items.filter((i) => i.kind === kind) ?? []
export const lateText = (n: number | null | undefined) => (n == null ? '' : n > 0 ? `${fa(n)} روز از مهلت گذشته` : n === 0 ? 'مهلت امروز است' : `${fa(-n)} روز تا مهلت`)
