import { metres, covered, type GroundDone, type LowerSpan } from '../lib/groundWork'
import { jointStage } from '../lib/lineWork'
import { isRegistered } from '../lib/progress'
import type { JointRec, SectionView } from '../lib/sections'
import type { Report, ReportLine } from '../types'

/** every step of the line workbench, in the order the work goes */
export const STEPS = ['site', 'plan', 'route', 'trench', 'entry', 'string', 'bend', 'fitup', 'weld', 'rtreq', 'rt', 'repair', 'rereq', 'rtrep', 'coat', 'lower', 'tiein', 'tiecoat', 'rock', 'geotex', 'sand', 'backfill', 'geogrid'] as const
export type Mode = (typeof STEPS)[number]
/** the crews of the spread as they stand in the picture, from the first (right) to the last (left), each with ALL of its steps */
export type CrewId = 'route' | 'trench' | 'string' | 'weld' | 'rt' | 'coat' | 'lower' | 'tie' | 'fill'
export const CREWS: { id: CrewId; label: string; steps: Mode[] }[] = [
  { id: 'route', label: 'مسیرسازی', steps: ['route'] },
  { id: 'trench', label: 'حفاری کانال', steps: ['trench'] },
  { id: 'string', label: 'ورود، ریسه و خم', steps: ['entry', 'string', 'bend'] },
  { id: 'weld', label: 'فیت‌آپ و جوش', steps: ['fitup', 'weld'] },
  { id: 'rt', label: 'رادیوگرافی و تعمیر', steps: ['rtreq', 'rt', 'repair', 'rereq', 'rtrep'] },
  { id: 'coat', label: 'پوشش سرجوش', steps: ['coat'] },
  { id: 'lower', label: 'لوله‌گذاری', steps: ['lower'] },
  { id: 'tie', label: 'کانکشن و تای‌این', steps: ['tiein', 'tiecoat'] },
  { id: 'fill', label: 'خاک‌ریزی و بستر', steps: ['rock', 'geotex', 'sand', 'backfill', 'geogrid'] },
]
/** the two steps that belong to the day and the project, not to a crew */
export const DAY_STEPS: Mode[] = ['site', 'plan']
export const crewOf = (m: Mode): CrewId | null => CREWS.find((c) => c.steps.includes(m))?.id ?? null

const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })
export type Tone = 'wait' | 'bad' | 'ok' | ''
/** the line under a crew's name: today's rows, else what waits for it, else when it last recorded something */
export function crewLine(id: CrewId, wait: Partial<Record<Mode, number>>, rowsToday: number, last: string | null): { text: string; tone: Tone } {
  const sum = CREWS.find((c) => c.id === id)!.steps.reduce((t, s) => t + (wait[s] ?? 0), 0)
  if (rowsToday) return { text: sum && id !== 'route' && id !== 'trench' && id !== 'string' ? `${fa(rowsToday)} ردیف امروز، ${fa(sum)} مانده` : `${fa(rowsToday)} ردیف امروز`, tone: 'ok' }
  if (id === 'weld' && sum) return { text: `${fa(sum)} منتظر جوش`, tone: 'wait' }
  if (id === 'rt' && sum) return { text: `${fa(sum)} در گردش`, tone: wait.repair ? 'bad' : 'wait' }
  if (id === 'coat' && sum) return { text: `${fa(sum)} منتظر پوشش`, tone: 'wait' }
  if (id === 'lower') return sum ? { text: `${fa(sum)} سکشن آماده`, tone: 'wait' } : { text: 'سکشن آماده نیست', tone: '' }
  if (id === 'tie' && sum) return { text: [wait.tiein ? `${fa(wait.tiein)} اتصال` : '', wait.tiecoat ? `${fa(wait.tiecoat)} پوشش` : ''].filter(Boolean).join('، '), tone: 'wait' }
  if (id === 'fill' && sum) return { text: `${fa(sum)} بازه مانده`, tone: 'wait' }
  return last ? { text: `آخرین ثبت: ${last}`, tone: '' } : { text: 'هنوز ثبتی ندارد', tone: '' }
}

/** the works of the sections' table, each with the step a cell opens */
export const TABLE: { key: string; label: string; step: Mode }[] = [
  { key: 'string', label: 'ریسه', step: 'string' }, { key: 'fitup', label: 'فیت‌آپ', step: 'fitup' }, { key: 'weld', label: 'جوش', step: 'weld' }, { key: 'rt', label: 'رادیوگرافی', step: 'rt' }, { key: 'coat', label: 'پوشش', step: 'coat' },
  { key: 'lower', label: 'لوله‌گذاری', step: 'lower' }, { key: 'sand', label: 'خاک سرندی', step: 'sand' }, { key: 'backfill', label: 'بکفیل', step: 'backfill' },
]
export interface Cell { /** done, 0…1 */ v: number; /** how many wait here (joints to weld, joints in repair) */ n: number; bad: boolean; step: Mode }
export interface SectionRow { sec: number; cells: Cell[] }
const REPAIR = new Set(['repair', 'rereq', 'rert'])
/** the end of the last pipe laid, so a section not strung to its end is measured on what is there */
const extent = (v: SectionView) => { const a = Math.min(...v.pipes.map((p) => p.km)), b = Math.max(...v.pipes.map((p) => p.km + p.lengthM / 1000)); return { a, b: Math.max(b, a) } }
export function sectionRows(sections: SectionView[], lowering: LowerSpan[], ground: GroundDone[]): SectionRow[] {
  return sections.filter((v) => v.pipes.length).map((v) => {
    const { a, b } = extent(v), len = (b - a) * 1000, cov = (xs: { from: number; to: number }[]) => (len > 0 ? Math.min(1, metres(covered(xs, a, b)) / len) : 0)
    const st = v.slots.map((s) => (s.joint ? jointStage(s.joint) : null)), all = v.stats.slots || 1
    const rep = st.filter((x) => x && REPAIR.has(x)).length, toWeld = st.filter((x) => x === 'weld').length, layer = (k: string) => ground.filter((g) => g.layer === k && !g.rejected)
    const c = (step: Mode, val: number, n = 0, bad = false): Cell => ({ step, v: val > .995 ? 1 : val, n, bad })
    // a cell of the radiography opens the step the joints really wait for
    const rtStep: Mode = st.includes('repair') ? 'repair' : st.includes('req') ? 'rtreq' : st.includes('rereq') ? 'rereq' : st.includes('rert') ? 'rtrep' : 'rt'
    return { sec: v.sec, cells: [c('string', 1), c('fitup', v.stats.fitted / all), c('weld', v.stats.welded / all, toWeld), c(rtStep, v.stats.rtOk / all, rep, rep > 0), c('coat', v.stats.coated / all), c('lower', cov(lowering)), c('sand', cov(layer('sand'))), c('backfill', cov(layer('backfill')))] }
  })
}

export interface JointFacts { /** joints that wait for welding and have their place on the line */ toWeld: number; repair: number; /** of the repairs: on pipe already lowered */ buried: number; /** joint rows with no place between two pipes: they cannot be picked on the line */ lost: string[]; weldIn: { sec: number; n: number; from: string; to: string }[] }
export function jointFacts(sections: SectionView[], joints: JointRec[], lowering: LowerSpan[]): JointFacts {
  const placed = new Set<JointRec>(), out: JointFacts = { toWeld: 0, repair: 0, buried: 0, lost: [], weldIn: [] }
  for (const v of sections) {
    const wait: string[] = []
    for (const s of v.slots) {
      if (!s.joint || placed.has(s.joint)) continue
      placed.add(s.joint); const x = jointStage(s.joint)
      if (x === 'weld') wait.push(s.joint.no)
      if (REPAIR.has(x)) { out.repair++; if (lowering.some((l) => s.km >= l.from - 1e-6 && s.km <= l.to + 1e-6)) out.buried++ }
    }
    if (wait.length) { out.toWeld += wait.length; out.weldIn.push({ sec: v.sec, n: wait.length, from: wait[0], to: wait[wait.length - 1] }) }
  }
  out.lost = [...new Set(joints.filter((j) => !placed.has(j) && jointStage(j) === 'weld').map((j) => j.no))]
  return out
}

export interface MinuteFacts { /** minutes with rows that were never sent, oldest first */ unsent: { id: string; no: string; form: string; date: string; front: string; rows: number }[]; empty: number; waiting: number }
/** the minutes left behind: the workbench shows the day's minute, so the older ones are gathered here */
export function minuteFacts(reports: Report[], linesOf: (id: string) => ReportLine[], hasBody: (r: Report) => boolean, forms: Set<string>): MinuteFacts {
  const out: MinuteFacts = { unsent: [], empty: 0, waiting: 0 }
  for (const r of reports) {
    if (!forms.has(r.formKey)) continue
    if (r.status === 'submitted' || r.status === 'partially_approved') { out.waiting++; continue }
    if (isRegistered(r) || r.status === 'rejected') continue
    const n = linesOf(r.id).length
    if (n || hasBody(r)) out.unsent.push({ id: r.id, no: r.reportNo, form: r.formKey, date: r.reportDate, front: r.front ?? '', rows: n }); else out.empty++
  }
  out.unsent.sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no))
  return out
}

/** the headline: only what is recorded, by fixed rules */
export function headline(j: JointFacts, rowsToday: number, hasLine: boolean): { strong: string; rest: string; detail: string } {
  const detail = !hasLine ? 'از «ورود، ریسه و خم» شروع کنید: لوله‌ها را وارد و روی خط بچینید.' : rowsToday ? `امروز ${fa(rowsToday)} ردیف ثبت شده است.` : 'برای این روز هنوز چیزی ثبت نشده. روی هر گروه بزنید تا کارش همین‌جا ثبت شود.'
  if (!hasLine) return { strong: 'هنوز لوله‌ای', rest: 'روی این خط ریسه نشده است', detail }
  if (j.toWeld && j.repair) return { strong: `${fa(j.toWeld)} سرجوش`, rest: `آمادهٔ جوش است و ${fa(j.repair)} سرجوش هنوز در چرخهٔ تعمیر مانده`, detail }
  if (j.toWeld) return { strong: `${fa(j.toWeld)} سرجوش`, rest: 'آمادهٔ جوش است', detail }
  if (j.repair) return { strong: `${fa(j.repair)} سرجوش`, rest: 'در چرخهٔ تعمیر مانده و جوش عقب‌مانده‌ای نیست', detail }
  return { strong: 'سرجوشی عقب نمانده است؛', rest: 'فیت‌آپ بعدی را شروع کنید', detail }
}
