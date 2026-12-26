import { FORMS, type FormDef, type MetricDef } from './formCatalog'
import { computeMetrics } from './forms'
import { factorOf, linksOf } from './formLinks'
import { isRegistered } from './progress'
import type { Activity, FormMap, Report, ReportLine } from '../types'

/**
 * Which counter of each site minute is the executed work a price list pays for — the one to link first. The others are
 * informative (requests, metres beside joints …). Radiography: the ACCEPTED joints, since «films» counts a repaired
 * joint again with every new film. Bending is not here: price lists pay it inside the welding row («خم زدن و جوشکاری»).
 */
export const MAIN_COUNTERS: Record<string, string[]> = {
  route: ['vol'], trench: ['soil', 'rock'], string: ['length'], welding: ['joints'], tie_in: ['welds'], rt_report: ['accepted'], fj_coating: ['accepted'],
  lowering: ['lowM'], rock_shield: ['length'], geotextile: ['length'], sand: ['length'], backfill: ['backfill', 'bund'], geogrid: ['length'],
}
/**
 * Work a price list pays inside the row of another counter: the joint coating in the row that finishes the coating and lowers
 * the pipe, the bund in the row that fills the trench. Once that row is linked, a link of its own would count it twice.
 */
const PAID_WITHIN: Record<string, { form: string; metric: string; words: RegExp }> = {
  'fj_coating|accepted': { form: 'lowering', metric: 'lowM', words: /عایق|پوشش/ }, 'backfill|bund': { form: 'backfill', metric: 'backfill', words: /گرده/ },
}
export function paidWithin(formKey: string, metricKey: string, maps: FormMap[], activities: Pick<Activity, 'id' | 'title'>[]): string | null {
  const w = PAID_WITHIN[`${formKey}|${metricKey}`]; if (!w) return null
  return maps.filter((m) => m.formKey === w.form && m.metricKey === w.metric).map((m) => m.activityId).find((id) => w.words.test(activities.find((a) => a.id === id)?.title ?? '')) ?? null
}
export interface CounterRow { form: FormDef; metric: MetricDef; main: boolean; groups: { group: string; approved: number; pending: number; links: FormMap[] }[]; approved: number; pending: number; links: FormMap[]; /** approved or waiting work that feeds no row */ loose: number; /** the linked row that pays this work already */ within: string | null }
export interface Coverage { rows: CounterRow[]; /** links that count for nothing: the counter or the row is gone */ dead: { map: FormMap; why: string }[]; /** work forms with quantities and no link at all on any of their counters */ unlinked: { form: FormDef; what: string }[] }

export function linkCoverage(c: { reports: Report[]; lines: ReportLine[]; maps: FormMap[]; activities: Activity[] }): Coverage {
  const forms = FORMS.filter((f) => f.kind === 'daily' && f.metrics.length)
  const formOf = new Map(c.reports.filter((r) => isRegistered(r) && r.formKey !== 'work').map((r) => [r.id, r.formKey]))
  const by = new Map<string, ReportLine[]>()
  for (const l of c.lines) { const k = formOf.get(l.reportId); if (!k || (l.status !== 'approved' && l.status !== 'pending')) continue; const a = by.get(k); if (a) a.push(l); else by.set(k, [l]) }
  const live = new Set(c.activities.filter((a) => a.active && a.approval === 'approved').map((a) => a.id))
  const dead: Coverage['dead'] = [], ok: FormMap[] = []
  for (const m of c.maps) {
    const f = FORMS.find((x) => x.key === m.formKey)
    const why = !f ? 'این فرم دیگر وجود ندارد' : !f.metrics.some((x) => x.key === m.metricKey) ? 'این شمارنده در فرم وجود ندارد' : !live.has(m.activityId) ? 'ردیف فهرست‌بها فعال یا مصوب نیست' : ''
    if (why) dead.push({ map: m, why }); else ok.push(m)
  }
  const rows: CounterRow[] = []
  for (const form of forms) {
    const ls = by.get(form.key) ?? [], a = computeMetrics(form, ls.filter((l) => l.status === 'approved')), p = computeMetrics(form, ls.filter((l) => l.status === 'pending'))
    for (const metric of form.metrics) {
      const g = new Map<string, { group: string; approved: number; pending: number }>()
      for (const [xs, k] of [[a, 'approved'], [p, 'pending']] as const) for (const x of xs) if (x.metric.key === metric.key && x.value > 0) { const y = g.get(x.group) ?? { group: x.group, approved: 0, pending: 0 }; y[k] += x.value; g.set(x.group, y) }
      const groups = [...g.values()].sort((x, y) => Number(x.group) - Number(y.group) || x.group.localeCompare(y.group, 'fa')).map((x) => ({ ...x, links: linksOf(ok, form.key, metric.key, x.group) }))
      rows.push({ form, metric, main: MAIN_COUNTERS[form.key]?.includes(metric.key) ?? false, groups, approved: groups.reduce((s, x) => s + x.approved, 0), pending: groups.reduce((s, x) => s + x.pending, 0), links: ok.filter((m) => m.formKey === form.key && m.metricKey === metric.key), loose: groups.filter((x) => !x.links.length).reduce((s, x) => s + x.approved + x.pending, 0), within: paidWithin(form.key, metric.key, ok, c.activities) })
    }
  }
  const unlinked = Object.keys(MAIN_COUNTERS).flatMap((k) => {
    const mine = rows.filter((r) => r.form.key === k)
    if (!mine.length) return []
    // a form is covered when one of its main counters feeds a row for all its work; another counter linked instead is a choice, not a gap
    const loose = mine.filter((r) => r.main && r.loose > 0 && !r.within)
    if (!loose.length || mine.some((r) => r.links.length && r.loose === 0 && r.approved + r.pending > 0)) return []
    return [{ form: mine[0].form, what: loose.map((r) => `${r.loose.toLocaleString('fa-IR', { maximumFractionDigits: 1 })} ${UNIT_FA[r.metric.unit] ?? r.metric.unit}`).join(' و ') }]
  })
  return { rows, dead, unlinked }
}

export const UNIT_FA: Record<string, string> = { m: 'متر', 'm³': 'مترمکعب', joint: 'سرجوش', No: 'عدد' }
const UNIT: [RegExp, string][] = [[/متر\s*مکعب|مترمکعب|m³|m3/i, 'm3'], [/متر\s*مربع|مترمربع|m²|m2/i, 'm2'], [/کیلو\s*متر|km/i, 'km'], [/^متر( طول)?$|^m$/i, 'm'], [/سر\s*جوش|joint/i, 'joint'], [/عدد|شاخه|no$/i, 'n']]
const unitOf = (u: string) => UNIT.find(([r]) => r.test(u.trim()))?.[1] ?? ''
/** the counter's unit and the row's are different and no factor turns one into the other */
export const unitGap = (metric: MetricDef, a: Pick<Activity, 'unit'>, m: FormMap): boolean => { const x = unitOf(metric.unit), y = unitOf(a.unit); return !!x && !!y && x !== y && factorOf(m) === 1 }
