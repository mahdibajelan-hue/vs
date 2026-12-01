import { FORMS } from './formCatalog'
import { computeMetrics } from './forms'
import type { FormMap, Report, ReportLine } from '../types'

/**
 * The work recorded in the site minutes (the line workbench's forms: pipe delivery, stringing, fit-up, welding,
 * radiography, repairs, coating, lowering, tie-in, rock shield, geotextile, sand padding, backfill and bund, geogrid…),
 * counter by counter as each form prints them at its foot — split by wall thickness where the form does — before a
 * period, in it, and to its end. Only minutes sent for review or approved count (a draft or a rejected minute does not),
 * and a rejected row counts for nothing. A counter the project linked to a price-list activity
 * («اتصال فرم فنی به فعالیت») says so: the activity's rows already carry it, and its total is the activity's quantity.
 */
export interface MinuteRow {
  formKey: string; form: string; metricKey: string; metric: string; group: string; unit: string
  prev: number; period: number; cum: number
  /** the chainage the period's rows cover (km), when the form records it */
  kmFrom: number | null; kmTo: number | null
  /** the price-list activity the counter is linked to */
  activityId: string | null
}
const counted = (r: Report) => r.status !== 'draft' && r.status !== 'incomplete' && r.status !== 'rejected' && !r.completionOf && !r.id.startsWith('form:')
/** thicknesses in numeric order (0.562 before 0.75), other groups by name, the ungrouped last */
const byGroup = (a: string, b: string) => { const x = Number(a), y = Number(b); return Number.isFinite(x) && Number.isFinite(y) && a !== '' && b !== '' ? x - y : a.localeCompare(b, 'fa') }
const kmOf = (v: unknown) => { const x = Number(v); return v === '' || v == null || !Number.isFinite(x) ? null : x }

export function minuteRows(reports: Report[], lines: ReportLine[], from: string, to: string, maps: FormMap[] = []): MinuteRow[] {
  const forms = FORMS.filter((f) => f.kind === 'daily' && f.metrics.length && f.key !== 'work')
  const keys = new Set(forms.map((f) => f.key))
  const rep = new Map(reports.filter((r) => keys.has(r.formKey) && counted(r) && r.reportDate <= to).map((r) => [r.id, r]))
  const byForm = new Map<string, { prev: ReportLine[]; period: ReportLine[] }>()
  for (const l of lines) {
    const r = rep.get(l.reportId); if (!r || l.status === 'rejected') continue
    const b = byForm.get(r.formKey) ?? { prev: [], period: [] }
    ;(r.reportDate < from ? b.prev : b.period).push(l)
    byForm.set(r.formKey, b)
  }
  const out: MinuteRow[] = []
  for (const f of forms) {
    const b = byForm.get(f.key); if (!b) continue
    const prev = computeMetrics(f, b.prev), period = computeMetrics(f, b.period)
    const k = (m: { metric: { key: string }; group: string }) => `${m.metric.key}|${m.group}`
    const all = new Map<string, { metric: (typeof prev)[number]['metric']; group: string; prev: number; period: number }>()
    for (const m of prev) all.set(k(m), { metric: m.metric, group: m.group, prev: m.value, period: 0 })
    for (const m of period) { const x = all.get(k(m)); if (x) x.period = m.value; else all.set(k(m), { metric: m.metric, group: m.group, prev: 0, period: m.value }) }
    // the chainage of the period's rows (a range, or a pipe's / joint's own km)
    let kmFrom: number | null = null, kmTo: number | null = null
    for (const l of b.period) for (const v of [l.detail.kmFrom, l.detail.kmTo, l.detail.km, l.kmFrom, l.kmTo]) { const x = kmOf(v); if (x == null) continue; kmFrom = kmFrom == null ? x : Math.min(kmFrom, x); kmTo = kmTo == null ? x : Math.max(kmTo, x) }
    const order = f.metrics.map((m) => m.key)
    for (const x of [...all.values()].sort((a, c) => order.indexOf(a.metric.key) - order.indexOf(c.metric.key) || byGroup(a.group, c.group))) {
      if (!(x.prev > 0 || x.period > 0)) continue
      const map = maps.find((m) => m.formKey === f.key && m.metricKey === x.metric.key && (m.groupValue === x.group || m.groupValue === ''))
      out.push({ formKey: f.key, form: f.title, metricKey: x.metric.key, metric: x.metric.label, group: x.group === '—' ? '' : x.group, unit: x.metric.unit, prev: x.prev, period: x.period, cum: x.prev + x.period, kmFrom, kmTo, activityId: map?.activityId ?? null })
    }
  }
  return out
}

/** «ضخامت 0.562″» for a counter split by wall thickness (other groups as they are) */
export const groupText = (g: string) => (!g ? '' : Number.isFinite(Number(g)) && Number(g) > 0 && Number(g) < 3 ? `ضخامت ${Number(g).toLocaleString('fa-IR')}″` : g)
