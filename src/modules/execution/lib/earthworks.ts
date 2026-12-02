import type { Activity } from '../types'

/**
 * The earthworks before the pipe: route preparation («مسیرسازی») and trench excavation («حفاری کانال»).
 *
 * Trench: each day's stretch is written with its length (from the chainage), its bottom and top widths, its depth and the
 * share of rock in it; the cross section is a trapezoid, so the volume is (bottom + top) ÷ 2 × depth × length, split into
 * soft ground and rock by that share. Route: the volume between two cross
 * sections (نیم‌رخ) is their average area × the length between them (average end area), classed by the ground type of
 * the GSI classification, 1 to 8. The contract quantities come from the price list: the trench rows in soft and in rocky
 * ground, and the excavation rows «خاکبرداری در زمین نوع I … VIII».
 */
const r2 = (x: number) => Math.round(x * 100) / 100

export interface TrenchInput { sec: string; kmFrom: number; kmTo: number; /** bottom width */ bottomM: number; /** top width (at the ground) */ topM: number; depthM: number; rockPct: number; remark: string }
/** the trench's trapezoid section: (bottom + top) ÷ 2 × depth */
export const trenchArea = (bottomM: number, topM: number, depthM: number) => ((bottomM + topM) / 2) * depthM
export function trenchRow(x: TrenchInput): Record<string, unknown> {
  const a = Math.min(x.kmFrom, x.kmTo), b = Math.max(x.kmFrom, x.kmTo), L = (b - a) * 1000
  const area = trenchArea(x.bottomM, x.topM, x.depthM), vol = L * area, pct = Math.min(100, Math.max(0, x.rockPct))
  const row: Record<string, unknown> = { kmFrom: Math.round(a * 1000) / 1000, kmTo: Math.round(b * 1000) / 1000, lengthM: r2(L), bottomM: x.bottomM, topM: x.topM, depthM: x.depthM, areaM2: r2(area), volM3: r2(vol), rockPct: pct, rockM3: r2(vol * pct / 100), soilM3: r2(vol * (100 - pct) / 100) }
  if (x.sec.trim()) row.sec = x.sec.trim()
  if (x.remark.trim()) row.remark = x.remark.trim()
  return row
}

/**
 * The route's volume is worked out from many cross sections in a spreadsheet or a survey program, so a stretch is written
 * with its start and end, the volume found there and its ground type — the calculation itself is not entered here.
 */
export interface RouteInput { kmFrom: number; kmTo: number; volM3: number; gsi: number; remark: string }
export function routeRow(x: RouteInput): Record<string, unknown> {
  const a = Math.min(x.kmFrom, x.kmTo), b = Math.max(x.kmFrom, x.kmTo)
  const row: Record<string, unknown> = { kmFrom: Math.round(a * 1000) / 1000, kmTo: Math.round(b * 1000) / 1000, lengthM: r2((b - a) * 1000), volM3: r2(x.volM3), gsi: String(Math.round(x.gsi)) }
  if (x.remark.trim()) row.remark = x.remark.trim()
  return row
}

/** a stretch of the route recorded: where, its ground type and volume, on which minute */
export interface RouteSpan { from: number; to: number; gsi: number; volM3: number; reportNo: string; reportId: string; date: string; today: boolean }
export function routeSpans(lines: LineLite[], reports: (ReportLite & { reportNo?: string })[], day: string): RouteSpan[] {
  const rep = new Map(reports.filter((r) => r.formKey === 'route' && r.status !== 'rejected' && r.reportDate <= day).map((r) => [r.id, r]))
  const out: RouteSpan[] = []
  for (const l of lines) {
    const r = rep.get(l.reportId); if (!r || l.status === 'rejected') continue
    const a = Number(l.detail.kmFrom), b = Number(l.detail.kmTo); if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) continue
    out.push({ from: Math.min(a, b), to: Math.max(a, b), gsi: Number(l.detail.gsi) || 0, volM3: Number(l.detail.volM3) || 0, reportNo: r.reportNo || r.id, reportId: r.id, date: r.reportDate, today: r.reportDate === day })
  }
  return out.sort((p, q) => p.from - q.from)
}
/** a ground type's colour: soft earth to hard rock */
export const GSI_COLOR = ['#d9c27c', '#c9a65a', '#b88a46', '#9c7449', '#82786c', '#6b7280', '#4b5563', '#334155']

/** the ground types of the GSI classification */
export const GSI_TYPES = [1, 2, 3, 4, 5, 6, 7, 8]
const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 }
export const gsiLabel = (g: string | number) => `نوع ${Number(g).toLocaleString('fa-IR')} (${Object.keys(ROMAN).find((k) => ROMAN[k] === Number(g)) ?? g})`
const isSurcharge = (a: Pick<Activity, 'title' | 'parentActivityId'>) => !!a.parentActivityId || /^\s*اضافه\s*بها/.test(a.title ?? '')
const faDigit = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))

/** a price-list row of trench excavation: in rock or in soft ground (null: not trench excavation) */
export function trenchGround(a: Pick<Activity, 'title' | 'parentActivityId'>): 'soil' | 'rock' | null {
  const t = a.title ?? ''
  if (isSurcharge(a) || !/حفاری\s*کانال|کانال\s*کنی|کندن\s*کانال/.test(t)) return null
  return /سنگی/.test(t) && !/غیر\s*سنگی/.test(t) ? 'rock' : 'soil'
}
/** a price-list row of excavation by ground type («خاکبرداری در زمین نوع III …»): its type 1–8 (null: none) */
export function gsiOf(a: Pick<Activity, 'title' | 'parentActivityId'>): number | null {
  const t = faDigit(a.title ?? '')
  if (isSurcharge(a) || !/خاک\s*برداری|خاکبرداری|گودبرداری/.test(t)) return null
  const m = /نوع\s*(VIII|VII|VI|IV|V|III|II|I|[1-8])(?![A-Za-z0-9])/.exec(t)
  return m ? ROMAN[m[1]] ?? Number(m[1]) : null
}

/** the contract quantities: the trench in soft ground and in rock, the excavation of each ground type */
export function contractTotals(acts: Activity[], baseOf: (a: Activity) => number) {
  const trench = { soil: 0, rock: 0 }, gsi = new Map<number, number>()
  for (const a of acts) {
    if (a.active === false) continue
    const t = trenchGround(a); if (t) trench[t] += baseOf(a)
    const g = gsiOf(a); if (g) gsi.set(g, (gsi.get(g) ?? 0) + baseOf(a))
  }
  return { trench, gsi }
}

export interface EarthRow { key: string; label: string; unit: string; total: number | null; prev: number; today: number; cum: number }
interface LineLite { reportId: string; status: string; detail: Record<string, unknown> }
interface ReportLite { id: string; formKey: string; reportDate: string; status: string; completionOf?: string | null }
const counted = (r: ReportLite) => r.status !== 'draft' && r.status !== 'incomplete' && r.status !== 'rejected' && !r.completionOf
const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }

/**
 * The step's table: for each class (soft ground / rock; or each ground type) the contract quantity, the work before
 * the day, on the day and to date. Today's own minute counts while it is still a draft (it is being written now);
 * earlier days count once sent or approved.
 */
export function earthTable(form: 'trench' | 'route', lines: LineLite[], reports: ReportLite[], day: string, totals: ReturnType<typeof contractTotals>): EarthRow[] {
  const rep = new Map(reports.filter((r) => r.formKey === form && r.reportDate <= day && (r.reportDate === day ? r.status !== 'rejected' : counted(r))).map((r) => [r.id, r]))
  const add = (m: Map<string, [number, number]>, k: string, v: number, today: boolean) => { const x = m.get(k) ?? [0, 0]; x[today ? 1 : 0] += v; m.set(k, x) }
  const by = new Map<string, [number, number]>()
  for (const l of lines) {
    const r = rep.get(l.reportId); if (!r || l.status === 'rejected') continue
    const t = r.reportDate === day, d = l.detail
    if (form === 'trench') { add(by, 'length', num(d.lengthM), t); add(by, 'soil', num(d.soilM3), t); add(by, 'rock', num(d.rockM3), t) }
    else { add(by, `g${num(d.gsi)}`, num(d.volM3), t); add(by, 'length', num(d.lengthM), t) }
  }
  const row = (key: string, label: string, unit: string, total: number | null): EarthRow => { const [p, t] = by.get(key) ?? [0, 0]; return { key, label, unit, total, prev: p, today: t, cum: p + t } }
  if (form === 'trench') {
    const soil = row('soil', 'حفاری در خاک نرم', 'مترمکعب', totals.trench.soil || null), rock = row('rock', 'حفاری در زمین سنگی', 'مترمکعب', totals.trench.rock || null)
    const sum: EarthRow = { key: 'vol', label: 'جمع حجم حفاری', unit: 'مترمکعب', total: (totals.trench.soil + totals.trench.rock) || null, prev: soil.prev + rock.prev, today: soil.today + rock.today, cum: soil.cum + rock.cum }
    return [soil, rock, sum, row('length', 'طول کانال حفاری‌شده', 'متر', null)]
  }
  const types = GSI_TYPES.filter((g) => totals.gsi.has(g) || by.has(`g${g}`)).map((g) => row(`g${g}`, `خاکبرداری ${gsiLabel(g)}`, 'مترمکعب', totals.gsi.get(g) ?? null))
  const all = [...totals.gsi.values()].reduce((s, x) => s + x, 0)
  return [...types, { key: 'vol', label: 'جمع حجم مسیرسازی', unit: 'مترمکعب', total: all || null, prev: types.reduce((s, x) => s + x.prev, 0), today: types.reduce((s, x) => s + x.today, 0), cum: types.reduce((s, x) => s + x.cum, 0) }, row('length', 'طول مسیر ساخته‌شده', 'متر', null)]
}
