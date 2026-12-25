import type { PickerProgress } from '../pickerProgressCore'
import { normalizeFa } from '../../../../modules/issues/lib/imText'

/** The ten stages of the company's lifecycle; a gate stands at the end of its stage. */
export const STAGES = ['تعریف', 'شفاف‌سازی', 'برنامهٔ کلان', 'مشاور پایه', 'طراحی پایه', 'مناقصه', 'اجرا', 'راه‌اندازی', 'نگهداری', 'تسویه']
export const EXECUTION = 7
/** behind plan = more than this many points under the plan of the current stage (as on the project cards) */
const LATE = 5

export type GroupBy = 'program' | 'portfolio' | 'kind'
export interface NetProject { id: string; name: string; code: string; program: string; portfolio: string; kind: string; status: string; progress: PickerProgress | null; find: string }
/** where a project stands: its stage (1…10), the share of the stage done and planned (0…1), and how many points it is behind */
export interface Spot { stage: number; done: number; plan: number | null; behind: number; pct: number; epcOnly: boolean }

const share = (v: number) => Math.max(0, Math.min(1, v / 100))
/** null = the lifecycle module does not say where the project stands */
export function spotOf(p: PickerProgress | null | undefined): Spot | null {
  if (!p) return null
  const epcOnly = p.mode === 'epc', ended = !epcOnly && p.segments.length > 0 && p.segments.every((s) => s.state === 'done')
  if (ended) return { stage: STAGES.length, done: 1, plan: null, behind: 0, pct: p.pct, epcOnly }
  const stage = epcOnly ? EXECUTION : Number(/^G(\d+)$/.exec(p.phaseCode)?.[1] ?? 0)
  if (!(stage >= 1 && stage <= STAGES.length)) return null
  const actual = p.phaseActual ?? p.segments.find((s) => s.code === p.phaseCode)?.pct ?? 0, gap = p.phasePlanned == null ? 0 : Math.round(p.phasePlanned - actual)
  return { stage, done: share(actual), plan: p.phasePlanned == null ? null : share(p.phasePlanned), behind: gap > LATE ? gap : 0, pct: p.pct, epcOnly }
}

const KINDS: [string, RegExp][] = [
  ['پایش و مخابرات', /SCADA|پایش|هوشمند|سامانه|نشت|مخابرات|دیسپچینگ/], ['ایستگاه', /تقویت فشار|ایستگاه|میترینگ|اندازه‌گیری/], ['خط لوله', /خط(وط)? (لوله|انتقال)|انتقال گاز|خط [\d۰-۹]+ اینچ|خط تغذیه/],
  ['پالایش و فرآورش', /شیرین|پالایش|فرآورش|گوگرد/], ['ذخیره‌سازی', /مخزن|مخازن|ذخیره/], ['شبکهٔ توزیع', /توزیع|شبکه/],
]
/** The kind of asset, read from the category, else from the name: the kind named first is what is being built
 * («ایستگاه … روی خط نهم» is a station, «خط … تا ایستگاه» a pipeline). */
export function kindName(category: string | null | undefined, name: string): string {
  const read = (t: string) => KINDS.map(([k, re]) => ({ k, at: t.search(re) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0]?.k
  return (category?.trim() && read(category)) || read(name) || 'سایر تأسیسات'
}

/** search ignores Arabic letters, half-spaces and which digits were typed */
export const plain = (t: string) => normalizeFa(t).replace(/ /g, '')

export interface Placed { p: NetProject; at: Spot }
export interface NetGroup { key: string; name: string; placed: Placed[]; unplaced: NetProject[]; total: number; late: number; /** the furthest any of its projects has come */ lead: Spot | null; stops: { stage: number; at: number; count: number; late: number }[] }
const ahead = (a: Spot, b: Spot) => b.stage + b.done - a.stage - a.done
const NONE: Record<GroupBy, string> = { program: 'بدون طرح', portfolio: 'بدون سبد', kind: 'سایر تأسیسات' }

/** One line per programme, portfolio or kind: the largest first, projects that belong to none last. */
export function netGroups(list: NetProject[], by: GroupBy): NetGroup[] {
  const m = new Map<string, NetProject[]>()
  for (const p of list) { const k = p[by] || NONE[by]; m.set(k, [...(m.get(k) ?? []), p]) }
  return [...m].map(([name, l]): NetGroup => {
    const placed = l.flatMap((p) => { const at = spotOf(p.progress); return at ? [{ p, at }] : [] }).sort((a, b) => ahead(a.at, b.at))
    const stops = STAGES.flatMap((_, i) => { const here = placed.filter((x) => x.at.stage === i + 1); return here.length ? [{ stage: i + 1, at: i + 1 === EXECUTION ? here.reduce((s, x) => s + x.at.done, 0) / here.length : .5, count: here.length, late: here.filter((x) => x.at.behind).length }] : [] })
    return { key: `${by}:${name}`, name, placed, unplaced: l.filter((p) => !spotOf(p.progress)), total: l.length, late: placed.filter((x) => x.at.behind).length, lead: placed[0]?.at ?? null, stops }
  }).sort((a, b) => Number(a.name === NONE[by]) - Number(b.name === NONE[by]) || b.total - a.total || a.name.localeCompare(b.name, 'fa'))
}
