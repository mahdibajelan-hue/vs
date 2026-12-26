import type { Activity, FormMap } from '../types'
import type { Coverage } from '../lib/linkCoverage'
import { factorOf } from '../lib/formLinks'
import { suggestLinks, type LinkSuggestion } from '../lib/linkSuggest'
import { classify, familyOf, parentsOf, unitKey } from './words'
import { workOf } from './works'

/**
 * Where every row of a contract gets its executed quantity from: the counters of the site minutes, a named work whose rows are
 * recorded in the price-list minute, or — for a surcharge — the row it is added to. What earlier contracts taught (the shared
 * patterns) speaks first, then the fixed words, then the AI; a person decides.
 */
export interface LibRule { id: string; source: string; family: string; unit: string; factor: number; perLine: boolean; codes: string[]; sample: string; origin: string; used: number }
export type Origin = 'person' | 'ai' | 'words' | 'library'
export interface RowWork { activityId: string; work: string; origin: Origin }
export type Mode = 'always' | 'minute' | 'none'
export interface SurchargeUse { activityId: string; mode: Mode; share: number; note: string }

export interface WorkProposal { activity: Activity; work: string; origin: Origin; sure: boolean; /** the fixed words say another work than the AI */ other?: string }
export interface SurchargeRow { activity: Activity; parents: Activity[]; condition: string; doubt: string; use: SurchargeUse | null; /** proposed when nothing is decided */ hint: { mode: Mode; why: string; parents: Activity[] } }
export interface Plan {
  /** main rows fed by a site minute */ counted: Activity[]
  /** main rows under a named work */ sorted: { activity: Activity; work: string; origin: Origin }[]
  proposals: WorkProposal[]; /** nothing says what they are */ unknown: Activity[]
  surcharges: SurchargeRow[]
  /** shares of the contract value */ value: { total: number; counted: number; sorted: number; proposed: number; unknown: number; surcharge: number }
}
const famKey = (a: Pick<Activity, 'title' | 'unit'>) => `${familyOf(a.title).key}|${unitKey(a.unit)}`
export const live = (a: Activity) => a.active && a.approval === 'approved'
const money = (a: Activity) => (a.baseQty || 0) * (a.unitPrice || 0)

export function planOf(all: Activity[], maps: FormMap[], works: RowWork[], uses: SurchargeUse[], rules: LibRule[], ai: Record<string, { work: string; sure: number }> = {}): Plan {
  const acts = all.filter(live), info = new Map(acts.map((a) => [a.id, classify(a.title, a.remark)]))
  const isExtra = (a: Activity) => info.get(a.id)!.kind !== 'main' || !!a.parentActivityId
  const fed = new Set(maps.map((m) => m.activityId)), own = new Map(works.map((w) => [w.activityId, w])), used = new Map(uses.map((u) => [u.activityId, u]))
  const byFam = new Map(rules.filter((r) => r.source.startsWith('work:')).map((r) => [`${r.family}|${r.unit}`, r])), byCode = new Map(rules.filter((r) => r.source.startsWith('work:')).flatMap((r) => r.codes.map((c) => [c, r] as const)))
  const out: Plan = { counted: [], sorted: [], proposals: [], unknown: [], surcharges: [], value: { total: 0, counted: 0, sorted: 0, proposed: 0, unknown: 0, surcharge: 0 } }
  for (const a of acts) {
    const v = money(a); out.value.total += v
    if (isExtra(a)) { out.value.surcharge += v; continue }
    if (fed.has(a.id)) { out.counted.push(a); out.value.counted += v; continue }
    const w = own.get(a.id); if (w) { out.sorted.push({ activity: a, work: w.work, origin: w.origin }); out.value.sorted += v; continue }
    const lib = byFam.get(famKey(a)) ?? byCode.get(a.itemNo)
    const said: Omit<WorkProposal, 'activity'> | null = lib ? { work: lib.source.slice(5), origin: 'library', sure: true } : (() => {
      const w0 = workOf(a.title, a.chapter), g = ai[a.id]
      // measured on a real contract the AI is as sure when it differs from the words as when it agrees: a difference is for a person
      if (g) return g.work === w0?.work ? { work: g.work, origin: 'words' as const, sure: true } : { work: g.work, origin: 'ai' as const, sure: g.sure >= 0.8 && w0?.by !== 'row', ...(w0 ? { other: w0.work } : {}) }
      return w0 ? { work: w0.work, origin: 'words' as const, sure: w0.by === 'row' } : null
    })()
    if (said) { out.proposals.push({ activity: a, ...said }); out.value.proposed += v } else { out.unknown.push(a); out.value.unknown += v }
  }
  const mains = acts.filter((a) => !isExtra(a)), like = new Map(acts.map((a) => [a.id, { itemNo: a.itemNo, description: a.title, unit: a.unit, chapterNo: a.chapterNo, chapter: a.chapter, remark: a.remark, a }]))
  for (const a of acts) if (isExtra(a)) {
    const c = info.get(a.id)!, book = acts.filter((x) => x.bookId === a.bookId).map((x) => like.get(x.id)!), set = mains.find((x) => x.id === a.parentActivityId)
    const p = set ? { rows: [like.get(set.id)!], doubt: '' } : parentsOf(like.get(a.id)!, c, book, (r) => !isExtra(r.a)), parents = p.rows.map((r) => r.a)
    out.surcharges.push({ activity: a, parents, condition: c.condition || a.title, doubt: p.doubt, use: used.get(a.id) ?? null, hint: hintOf(a, parents, p.doubt) })
  }
  return out
}
/** a surcharge whose contract quantity is that of its row holds for the whole of it; a smaller one only where its condition is met */
function hintOf(a: Activity, parents: Activity[], doubt: string): SurchargeRow['hint'] {
  if (!parents.length || doubt) return { mode: 'minute', why: 'ردیف اصلی روشن نیست؛ مقدار آن با صورتجلسه ثبت می‌شود.', parents }
  const same = parents.filter((p) => unitKey(p.unit) === unitKey(a.unit)), near = (x: number, y: number) => y > 0 && Math.abs(x / y - 1) < 0.005
  const one = same.find((p) => near(a.baseQty, p.baseQty)); if (one && same.length === parents.length) return { mode: 'always', why: 'مقدار پیمان آن با ردیف اصلی برابر است؛ برای همهٔ آن کار برقرار است.', parents: [one] }
  const sum = same.reduce((s, p) => s + p.baseQty, 0); if (same.length === parents.length && near(a.baseQty, sum)) return { mode: 'always', why: 'مقدار پیمان آن با جمع ردیف‌های اصلی برابر است.', parents }
  return { mode: 'minute', why: sum > 0 && a.baseQty < sum ? `در پیمان فقط برای ${Math.round((a.baseQty / sum) * 100).toLocaleString('fa-IR')}٪ مقدار ردیف اصلی آمده؛ مقدارش جداگانه ثبت می‌شود.` : 'مقدار آن جداگانه ثبت می‌شود.', parents }
}
/** «همیشه»: the surcharge is fed by the same counters as its row, for the share it holds */
export function surchargeLinks(s: Pick<SurchargeRow, 'activity'>, parents: Activity[], share: number, maps: FormMap[]): (Omit<FormMap, 'id' | 'projectId'> & { factor: number })[] {
  const ids = new Set(parents.map((p) => p.id)), out = new Map<string, Omit<FormMap, 'id' | 'projectId'> & { factor: number }>()
  for (const m of maps) if (ids.has(m.activityId)) out.set(`${m.formKey}|${m.metricKey}|${m.groupValue}`, { formKey: m.formKey, metricKey: m.metricKey, groupValue: m.groupValue, activityId: s.activity.id, factor: Math.round(factorOf(m) * share * 1e6) / 1e6 })
  return [...out.values()]
}

type Counter = Pick<FormMap, 'formKey' | 'metricKey' | 'groupValue' | 'activityId'>
/** links of a row changed: what its «همیشه» surcharges must follow. A link a person gave the surcharge itself is left alone. */
export function followLinks(surcharges: SurchargeRow[], touched: Counter[], maps: FormMap[]): { save: ReturnType<typeof surchargeLinks>; drop: string[] } {
  const save: ReturnType<typeof surchargeLinks> = [], drop: string[] = [], at = (m: Omit<Counter, 'activityId'>) => `${m.formKey}|${m.metricKey}|${m.groupValue}`
  for (const s of surcharges) {
    if (s.use?.mode !== 'always') continue
    const parents = s.hint.mode === 'always' ? s.hint.parents : s.parents, ids = new Set(parents.map((p) => p.id)), keys = new Set(touched.filter((t) => ids.has(t.activityId)).map(at)); if (!keys.size) continue
    const want = surchargeLinks(s, parents, s.use.share, maps).filter((w) => keys.has(at(w))), have = maps.filter((m) => m.activityId === s.activity.id && keys.has(at(m)))
    save.push(...want.filter((w) => !have.some((h) => at(h) === at(w) && factorOf(h) === w.factor))); drop.push(...have.filter((h) => !want.some((w) => at(w) === at(h))).map((h) => h.id))
  }
  return { save, drop }
}

/** links for the counters: the fixed rules first, then what other contracts taught about a row they do not know */
export function counterLinks(cov: Coverage, acts: Activity[], maps: FormMap[], rules: LibRule[]): LinkSuggestion[] {
  const first = suggestLinks(cov, acts, maps), have = new Set(first.filter((s) => !s.moves).map((s) => `${s.formKey}|${s.metricKey}`)), rows = acts.filter((a) => live(a) && classify(a.title, a.remark).kind === 'main')
  const length = Math.max(0, ...first.filter((s) => s.formKey === 'lowering').map((s) => s.activity.baseQty), ...maps.filter((m) => m.formKey === 'lowering' || m.formKey === 'string').map((m) => acts.find((a) => a.id === m.activityId)?.baseQty ?? 0))
  for (const r of rules) {
    if (!r.source.startsWith('form:')) continue
    const id = r.source.slice(5), row = cov.rows.find((x) => `${x.form.key}|${x.metric.key}` === id)
    if (!row || have.has(id) || row.loose <= 0 || row.links.length || row.within || row.metric.groupBy) continue
    const fit = rows.filter((a) => `${familyOf(a.title).key}|${unitKey(a.unit)}` === `${r.family}|${r.unit}`).sort((a, b) => b.baseQty - a.baseQty)[0] ?? rows.find((a) => r.codes.includes(a.itemNo) && unitKey(a.unit) === r.unit)
    if (!fit || maps.some((m) => m.formKey === row.form.key && m.activityId === fit.id)) continue
    const factor = r.perLine ? (length > 0 && fit.baseQty > 0 ? Math.round((fit.baseQty / length) * 1000) / 1000 : 0) : r.factor
    if (!(factor > 0)) continue
    have.add(id); first.push({ key: `${id}||${fit.id}`, formKey: row.form.key, metricKey: row.metric.key, groupValue: '', activity: fit, factor, amount: row.loose, metric: row.metric, why: `در ${r.used.toLocaleString('fa-IR')} پیمان دیگر هم به همین ردیف وصل شده است.${r.perLine ? ' ضریب از مقدار و طول همین پیمان حساب شد.' : ''}` })
  }
  return first
}

export interface Lesson { source: string; family: string; unit: string; factor: number; per_line: boolean; codes: string[]; sample: string; origin: 'person' | 'ai' | 'builtin' }
/** what an accepted link teaches the next contract. A factor of the contract's own quantities is not taught as a number. */
export const lessonOfLink = (s: Pick<LinkSuggestion, 'formKey' | 'metricKey' | 'activity' | 'metric'>, factor: number): Lesson => {
  const perLine = unitKey(s.metric.unit) !== unitKey(s.activity.unit)
  return { source: `form:${s.formKey}|${s.metricKey}`, family: familyOf(s.activity.title).key, unit: unitKey(s.activity.unit), factor: perLine ? 1 : factor, per_line: perLine, codes: [s.activity.itemNo], sample: s.activity.title.slice(0, 380), origin: 'person' }
}
export function lessonsOfWorks(xs: { activity: Activity; work: string; origin: Origin }[]): Lesson[] {
  const by = new Map<string, Lesson>()
  for (const x of xs) {
    const family = familyOf(x.activity.title).key, unit = unitKey(x.activity.unit), k = `${x.work}|${family}|${unit}`, l = by.get(k)
    if (l) { if (!l.codes.includes(x.activity.itemNo)) l.codes.push(x.activity.itemNo) } else by.set(k, { source: `work:${x.work}`, family, unit, factor: 1, per_line: false, codes: [x.activity.itemNo], sample: x.activity.title.slice(0, 380), origin: x.origin === 'ai' ? 'ai' : 'person' })
  }
  return [...by.values()]
}

/** rows for the AI: one line a family — words, unit and chapter only; never a quantity, a price or the contract's name */
export interface AiRow { i: number; t: string; u: string; c: string }
export function aiRows(acts: Activity[]): { rows: AiRow[]; ids: string[][] } {
  const by = new Map<string, Activity[]>(); for (const a of acts) { const k = famKey(a), l = by.get(k); if (l) l.push(a); else by.set(k, [a]) }
  const xs = [...by.values()]
  return { rows: xs.map((l, i) => ({ i, t: l[0].title.slice(0, 260), u: l[0].unit, c: l[0].chapter.slice(0, 80) })), ids: xs.map((l) => l.map((a) => a.id)) }
}
