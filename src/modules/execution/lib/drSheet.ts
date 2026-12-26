import { FORMS, type MetricDef } from './formCatalog'
import { dayProgress } from './dailyDr'
import { gsiLabel, gsiOf, trenchGround } from './earthworks'
import type { Activity, FormMap, Report, ReportLine } from '../types'

/**
 * The first sheet of the contractor's daily report (DR) — «گزارش روزانهٔ عملیات اجرایی» — row for row as the site prints
 * it: route clearing, survey, grading, trenching; pipe delivery, stringing and welding by wall thickness (joints and
 * metres, and their total); radiography; coating; lowering; rock shield; geotextile; sand padding; fibre optic; backfill;
 * bund; hydrotest; cathodic protection; each station (civil / mechanical / electrical and instruments, in percent); the
 * crossings (gullies, rivers, canals, cables, roads, pipelines). Every row is there each day, with or without work.
 *
 * A row adds up the price-list rows of its work in one unit (the one the work is reported in); rows of the same work in
 * another unit (m³ of trenching beside m² of profiling) stay in the volumes report.
 *
 * The line's operations are counted from the site minutes (sent or approved; a draft or a rejected row counts for
 * nothing) — the price-list rows of the same work are not listed again. The other rows add up the price-list activities
 * of that work (from the daily work reports), one line per unit. A price-list row of no DR row (concrete slabs,
 * transport, cable lugs …) is in the volumes report, not on this sheet.
 */
export interface DrLine {
  unit: string; total: number | null; kmFrom: number | null; kmTo: number | null; prev: number; today: number; cum: number; note: string
  /** the key of the line's total in `drTotals` (operations counted from the minutes) and where the total came from */
  key: string; from: 'link' | 'set' | 'sum' | 'list' | null
  /** the values are percents (a station's discipline) */
  pct?: boolean
}
export interface DrSub { label: string; lines: DrLine[]; sum?: boolean }
export interface DrGroup { key: string; title: string; subs: DrSub[]; kind: 'minutes' | 'activity' | 'station' | 'crossing'; thick?: boolean }

type Src = { form: string; metric: string }
/** a unit of an operation counted from the minutes: the first of its sources that has rows is the one counted */
export interface DrUnit { key: string; unit: string; src: Src[]; /** a row that is not this unit's work (a repair's second film) */ skip?: (d: Record<string, unknown>) => boolean
  /** the price-list rows whose quantity is this unit's total (of a group, or of all: null) — the contract quantity */ contract?: (a: Activity, group: string | null) => boolean }
type Match = (a: Activity) => boolean
export interface DrOp { key: string; title: string; units?: DrUnit[]; match?: Match; unit?: string; optional?: boolean
  /** the sub-rows' names when the minute is grouped by something else than wall thickness (the ground type of the route), and the groups always listed */
  groupLabel?: (g: string) => string; groupsOf?: (acts: Activity[]) => string[] }

const t = (r: RegExp): Match => (a) => r.test(a.title ?? '')
const ch = (r: RegExp): Match => (a) => r.test(a.chapter ?? '')
const any = (...m: Match[]): Match => (a) => m.some((f) => f(a))
const u = (key: string, unit: string, ...src: [string, string][]): DrUnit => ({ key, unit, src: src.map(([form, metric]) => ({ form, metric })) })

/** the sheet's rows in order */
export const DR_OPS: DrOp[] = [
  { key: 'clear', title: 'برداشت اولیه مسیر', unit: 'متر', match: any(t(/برداشت\s*(اولیه|خاک\s*نباتی|لایه|بوته)|پاک\s*سازی\s*مسیر|ریشه\s*کنی|قطع\s*(درخت|اشجار)/), ch(/تخریب/)) },
  { key: 'survey', title: 'نقشه برداری و پیاده سازی مسیر', unit: 'متر', match: t(/نقشه\s*برداری|پیاده\s*سازی/) },
  // route preparation from the minute «مسیرسازی»: the volume by ground type (GSI 1–8), each type's contract quantity from
  // the price list's «خاکبرداری در زمین نوع …» rows
  { key: 'grade', title: 'مسیرسازی (تسطیح و رگلاژ مسیر)', units: [{ ...u('vol', 'مترمکعب', ['route', 'vol']), contract: (a, g) => { const x = gsiOf(a); return x != null && (g == null || String(x) === g) } }, u('length', 'متر', ['route', 'length'])],
    match: any((a) => gsiOf(a) != null, t(/تسطیح|رگلاژ|راه\s*دسترسی|جاده\s*دسترسی/)), groupLabel: (g) => (g ? gsiLabel(g) : 'نوع نامشخص'), groupsOf: (acts) => [...new Set(acts.map((a) => gsiOf(a)).filter((x): x is number => x != null))].map(String) },
  // trench excavation from the minute «حفاری کانال»: soft ground and rock, each with its contract quantity, and the length
  { key: 'trench', title: 'حفاری کانال', units: [{ ...u('soil', 'مترمکعب خاک نرم', ['trench', 'soil']), contract: (a) => trenchGround(a) === 'soil' }, { ...u('rock', 'مترمکعب سنگی', ['trench', 'rock']), contract: (a) => trenchGround(a) === 'rock' }, u('length', 'متر', ['trench', 'length'])],
    match: any((a) => trenchGround(a) != null, t(/پروفیله/)) },
  { key: 'pipe_entry', title: 'ورود لوله', units: [u('joints', 'شاخه', ['pipe_entry', 'joints']), u('length', 'متر', ['pipe_entry', 'length'])], match: t(/(حمل|تخلیه)\S*\s+(\S+\s+){0,2}لوله/) },
  { key: 'string', title: 'ریسه لوله', units: [u('joints', 'شاخه', ['string', 'joints']), u('length', 'متر', ['string', 'length'])], match: any(ch(/ریسه/), t(/^\s*ریسه/)) },
  { key: 'welding', title: 'خم کاری و جوشکاری لوله', units: [u('joints', 'سرجوش', ['welding', 'joints']), u('len', 'متر', ['welding', 'len'])], match: any(ch(/جوشکاری\s*خط\s*لوله/), t(/خم\s*زدن|جوشکاری\s*لوله|خمکاری/)) },
  // the joints radiographed: a repair's film (round 1, 2 …) shoots a joint already counted
  { key: 'rt_report', title: 'رادیوگرافی', units: [{ ...u('films', 'سرجوش', ['rt_report', 'films']), skip: (d) => Number(d.round) > 0 }], match: any(ch(/کنترل\s*کیفیت\s*جوش/), t(/رادیوگرافی|پرتونگاری/)) },
  { key: 'coating', title: 'عایقکاری', units: [u('joints', 'سرجوش', ['fj_coating', 'joints'], ['coating_line', 'joints'], ['coating_daily', 'joints']), u('length', 'متر', ['coating_line', 'length'], ['coating_daily', 'length'])], match: t(/عایق\s*کاری|پوشش\s*سرجوش|سرجوش.*عایق/) },
  { key: 'lowering', title: 'لوله گذاری', units: [u('lowM', 'متر', ['lowering', 'lowM'])], match: t(/لوله\s*گذاری|قرار\s*دادن.{0,30}کانال|lowering/i) },
  { key: 'rock_shield', title: 'راکشیلد', units: [u('length', 'متر', ['rock_shield', 'length'])], match: t(/راک\s*شیلد|rock\s*shield/i) },
  { key: 'geotextile', title: 'ژئوتکستایل', units: [u('length', 'متر', ['geotextile', 'length'])], match: any(t(/ژئوتکستایل|geotext/i), ch(/ژئوسنتتیک/)) },
  { key: 'sand', title: 'خاک سرندی', units: [u('length', 'متر', ['sand', 'length'])], match: t(/سرندی|خاک\s*نرم|padding/i) },
  { key: 'fiber', title: 'اجرای فیبر نوری', unit: 'متر', match: t(/فیبر|HDPE|داکت|subduct/i) },
  { key: 'backfill', title: 'بکفیل', units: [u('backfill', 'متر', ['backfill', 'backfill'])], match: t(/پر\s*کردن\s*(مجدد\s*)?کانال|بکفیل|خاکریزی\s*(روی\s*)?(لوله|کانال)/) },
  { key: 'bund', title: 'گرده ماهی', units: [u('bund', 'متر', ['backfill', 'bund'])], match: t(/گرده\s*ماهی/) },
  { key: 'geogrid', title: 'ژئوگرید (تحکیم بستر)', units: [u('length', 'متر', ['geogrid', 'length'])], match: t(/ژئوگرید|geogrid/i), optional: true },
  { key: 'hydro', title: 'تست هیدرواستاتیک', unit: 'متر', match: t(/هیدرو|تست\s*فشار|آزمایش\s*(فشار|مقاومت)\s*(خط|لوله)|آبگیری\s*(خط|لوله)/) },
  { key: 'cp', title: 'اجرای حفاظت کاتدیک', unit: 'متر', match: any(ch(/حفاظت\s*کاتد/), t(/حفاظت\s*کاتد|بستر\s*آندی|نقاط\s*آزمایش\s*پتانسیل/)) },
]
/** which row a price-list activity belongs to — the more specific first (a backfill «to a bund shape» is backfill) */
const PRIORITY = ['lowering', 'backfill', 'bund', 'sand', 'rock_shield', 'geotextile', 'geogrid', 'coating', 'rt_report', 'welding', 'string', 'pipe_entry', 'fiber', 'hydro', 'cp', 'clear', 'survey', 'grade', 'trench']

/** the price list's crossings («فصل ششم — عبور از موانع»): one row, each kind of crossing a line under it */
export const CROSSING_TITLE = 'عبور از موانع'
export const isCrossing = (a: Pick<Activity, 'chapter' | 'title'>) => /عبور\s*(لوله\s*)?از\s*موانع|کراسینگ|crossing/i.test(a.chapter ?? '') || /^\s*(عبور\s*(خط\s*)?لوله\s*از|کراسینگ)/.test(a.title ?? '')
const CROSS_KIND: [RegExp, string][] = [[/راه\s*آهن|ریل/, 'راه‌آهن'], [/رودخانه/, 'رودخانه'], [/مسیل|آبرو|آب(\s|‌)?های سطحی|زهکش/, 'مسیل و آبرو'],
  [/کابل|خطوط انتقال/, 'کابل'], [/خط(\s|‌)?لوله(\s|‌)?(موجود|دیگر)|لوله‌های موجود/, 'خط لوله'], [/پایپ\s*جکینگ|جکینگ/, 'پایپ جکینگ'], [/کانال|نهر|جوی/, 'کانال'], [/جاده|بزرگراه|آزادراه|(^|\s)راه(\s|$)/, 'جاده'], [/HDD|حفاری\s*افقی/i, 'حفاری افقی (HDD)']]
export const crossingLabel = (title: string) => CROSS_KIND.find(([r]) => r.test(title))?.[1] ?? ''
/** the crossings the sheet always lists (others when the price list has them) */
const CROSS_FIXED = ['مسیل و آبرو', 'رودخانه', 'کانال', 'کابل', 'جاده', 'خط لوله']
/** a station's disciplines */
const DISC: [RegExp, string][] = [[/برق|ابزار|الکتر|instrument|electric|روشنایی|کابل/i, 'برق و ابزار دقیق'], [/مکانیک|پایپینگ|لوله|شیر|نصب\s*تجهیزات|mechanic|piping/i, 'مکانیکال'], [/.*/, 'سیویل']]
const discOf = (a: Activity) => DISC.find(([r]) => r.test(`${a.chapter ?? ''} ${a.title ?? ''}`))![1]

const UNIT_FA: Record<string, string> = { m: 'متر', joint: 'سرجوش', No: 'عدد' }
export const unitFa = (x: string) => UNIT_FA[x] ?? x
/** a wall thickness as one key (0.75 and 0.750 are the same pipe) */
export const thkKey = (v: unknown) => { const s = String(v ?? '').replace('٫', '.').trim(); const x = Number(s); return s !== '' && Number.isFinite(x) ? String(x) : s }
export const totalKey = (op: string, unit: string, group: string) => `${op}|${unit}|${group}`
const num = (v: unknown) => { const x = Number(String(v ?? '').replace('٫', '.')); return Number.isFinite(x) ? x : 0 }
const kmOf = (v: unknown) => { const x = Number(v); return v === '' || v == null || !Number.isFinite(x) ? null : x }
const counted = (r: Report) => r.status !== 'draft' && r.status !== 'incomplete' && r.status !== 'rejected' && !r.completionOf && !r.id.startsWith('form:')
const byThk = (a: string, b: string) => { const x = Number(a), y = Number(b); return a === '' ? 1 : b === '' ? -1 : Number.isFinite(x) && Number.isFinite(y) ? x - y : a.localeCompare(b, 'fa') }
const unitKey = (x: string) => x.replace(/[\s‌]/g, '')
/** a surcharge row («اضافه بها …») adds to another row's price, not to the work */
const isSurcharge = (a: Activity) => !!a.parentActivityId || /^\s*اضافه\s*بها/.test(a.title ?? '')
const isCount = (x: string) => /قلم|عدد|مورد|دستگاه|محل/.test(x)

export interface DrInput {
  activities: Activity[]; reports: Report[]; lines: ReportLine[]; day: string; baseOf: (a: Activity) => number
  maps?: FormMap[]; totals?: Record<string, number>
}
/** the DR row a price-list activity is counted in (null: none) */
export function opOf(a: Activity): string | null {
  if (isSurcharge(a)) return null
  if (a.station?.trim()) return 'station'
  if (isCrossing(a)) return 'crossing'
  for (const k of PRIORITY) { const op = DR_OPS.find((o) => o.key === k); if (op?.match?.(a)) return k }
  return null
}

export function drSheet({ activities, reports, lines, day, baseOf, maps = [], totals = {} }: DrInput): DrGroup[] {
  const acts = new Map(activities.map((a) => [a.id, a]))
  const linkOf = (form: string, metric: string, group: string) => { const m = maps.find((x) => x.formKey === form && x.metricKey === metric && thkKey(x.groupValue) === group), a = m && acts.get(m.activityId); return a ? baseOf(a) / (m.factor && m.factor > 0 ? m.factor : 1) : null }
  // the minutes' rows by form
  const rep = new Map(reports.filter((r) => r.formKey !== 'work' && counted(r) && r.reportDate <= day).map((r) => [r.id, r]))
  const byForm = new Map<string, { l: ReportLine; today: boolean }[]>()
  for (const l of lines) {
    const r = rep.get(l.reportId); if (!r || l.status === 'rejected') continue
    const xs = byForm.get(r.formKey) ?? []; xs.push({ l, today: r.reportDate === day }); byForm.set(r.formKey, xs)
  }
  // the price list's work to the day, and each activity's row on the sheet
  const prog = new Map(dayProgress(activities, reports, lines, day, baseOf).map((r) => [r.activity.id, r]))
  const byOp = new Map<string, Activity[]>()
  for (const a of activities) { if (a.active === false) continue; const k = opOf(a); if (k) byOp.set(k, [...(byOp.get(k) ?? []), a]) }
  /** the activities of a row added up, one line per unit */
  const actLines = (as: Activity[], fallbackUnit: string): DrLine[] => {
    const by = new Map<string, DrLine>()
    for (const a of as) {
      const k = unitKey(a.unit || fallbackUnit), p = prog.get(a.id)
      const x = by.get(k) ?? { unit: a.unit || fallbackUnit, total: 0, kmFrom: null, kmTo: null, prev: 0, today: 0, cum: 0, note: '', key: '', from: 'list' as const }
      x.total = (x.total ?? 0) + baseOf(a)
      if (p) {
        x.prev += p.prev; x.today += p.today; x.cum += p.cum
        if (p.kmFrom != null) x.kmFrom = x.kmFrom == null ? p.kmFrom : Math.min(x.kmFrom, p.kmFrom)
        if (p.kmTo != null) x.kmTo = x.kmTo == null ? p.kmTo : Math.max(x.kmTo, p.kmTo)
        if (p.note && !x.note.includes(p.note)) x.note = x.note ? `${x.note}؛ ${p.note}` : p.note
      }
      by.set(k, x)
    }
    // one line a row, as on the site's sheet: the unit the work is reported in (then the row's own unit, then the largest)
    const ls = [...by.values()].filter((x) => x.total || x.cum)
    const own = unitKey(fallbackUnit)
    return ls.sort((a, b) => Number(b.cum > 0) - Number(a.cum > 0) || Number(unitKey(b.unit) === own) - Number(unitKey(a.unit) === own) || b.cum - a.cum || (b.total ?? 0) - (a.total ?? 0)).slice(0, 1)
  }
  const empty = (unit: string, key = ''): DrLine => ({ unit, total: null, kmFrom: null, kmTo: null, prev: 0, today: 0, cum: 0, note: '', key, from: null })

  const out: DrGroup[] = []
  for (const op of DR_OPS) {
    const linked = byOp.get(op.key) ?? []
    if (!op.units) {
      const ls = actLines(linked, op.unit ?? '')
      out.push({ key: op.key, title: op.title, kind: 'activity', subs: [{ label: '', lines: ls.length ? ls : [empty(op.unit ?? '')] }] })
      continue
    }
    // the line's operations from the minutes; each unit from the first of its forms that has rows
    const units = op.units.map((x) => {
      const src = x.src.find((s) => byForm.get(s.form)?.length) ?? x.src[0]
      const m = FORMS.find((f) => f.key === src.form)?.metrics.find((k) => k.key === src.metric)
      return m ? { u: x, form: src.form, m, rows: byForm.get(src.form) ?? [] } : null
    }).filter((x): x is { u: DrUnit; form: string; m: MetricDef; rows: { l: ReportLine; today: boolean }[] } => !!x)
    const hasRows = units.some((x) => x.rows.some(({ l }) => !x.m.where || String(l.detail[x.m.where.field] ?? '') === x.m.where.eq))
    // no minute of this work at all, but the work reports have it: the price list's rows instead
    if (!hasRows && linked.some((a) => prog.has(a.id))) {
      out.push({ key: op.key, title: op.title, kind: 'activity', subs: [{ label: '', lines: actLines(linked, units[0]?.u.unit ?? '') }] })
      continue
    }
    const thick = units.some((x) => x.m.groupBy)
    const gOf = (m: MetricDef, d: Record<string, unknown>) => (m.groupBy ? thkKey(d[m.groupBy]) : '')
    const groups = new Set<string>()
    // the groups come from the units split by them (a unit not split, as the route's length, adds none)
    for (const x of units) if (!thick || x.m.groupBy) for (const { l } of x.rows) if (!x.m.where || String(l.detail[x.m.where.field] ?? '') === x.m.where.eq) groups.add(gOf(x.m, l.detail))
    if (thick && op.groupsOf) for (const g of op.groupsOf(linked)) groups.add(g)
    if (thick) for (const k of Object.keys(totals)) { const [ok, uk, g] = k.split('|'); if (ok === op.key && g && units.some((x) => x.u.key === uk) && totals[k] > 0) groups.add(g) }
    const keys = [...groups].sort(byThk)
    const line = (x: (typeof units)[number], g: string | null): DrLine => {
      let prev = 0, today = 0, kmFrom: number | null = null, kmTo: number | null = null
      for (const { l, today: td } of x.rows) {
        if (x.m.where && String(l.detail[x.m.where.field] ?? '') !== x.m.where.eq) continue
        if (x.u.skip?.(l.detail)) continue
        if (g != null && gOf(x.m, l.detail) !== g) continue
        const v = x.m.op === 'count' ? 1 : (x.m.fields ?? []).reduce((s, k) => s + num(l.detail[k]), 0)
        if (td) {
          today += v
          for (const y of [l.detail.kmFrom, l.detail.kmTo, l.detail.km, l.kmFrom, l.kmTo]) { const k = kmOf(y); if (k == null) continue; kmFrom = kmFrom == null ? k : Math.min(kmFrom, k); kmTo = kmTo == null ? k : Math.max(kmTo, k) }
        } else prev += v
      }
      const key = totalKey(op.key, x.u.key, g ?? '')
      const a = linkOf(x.form, x.m.key, g ?? '') ?? (g != null && keys.length === 1 ? linkOf(x.form, x.m.key, '') : null)
      // the contract quantity from the price list's rows of this unit (and group)
      const cs = x.u.contract ? linked.filter((c) => x.u.contract!(c, g)) : []
      const fromList = cs.length ? cs.reduce((t, c) => t + baseOf(c), 0) : null
      const total = totals[key] > 0 ? totals[key] : a != null ? a : fromList
      return { unit: x.u.unit, total, kmFrom, kmTo, prev, today, cum: prev + today, note: '', key, from: totals[key] > 0 ? 'set' : a != null ? 'link' : fromList != null ? 'list' : null }
    }
    const subs: DrSub[] = []
    if (thick && keys.some((k) => k !== '')) {
      // each group shows the units split by it; a unit not split (the route's length) is written once, on the total
      const split = units.filter((x) => x.m.groupBy), whole = units.filter((x) => !x.m.groupBy)
      const per = keys.map((g) => ({ label: op.groupLabel ? op.groupLabel(g) : g || 'ضخامت نامشخص', lines: split.map((x) => line(x, g)) }))
      subs.push(...per)
      if (keys.length > 1) subs.push({ label: 'مجموع', sum: true, lines: [...split.map((x, i) => {
        const s = line(x, null)
        if (s.total == null) { const parts = per.map((p) => p.lines[i].total); if (parts.every((v) => v != null)) { s.total = parts.reduce((a, v) => a + (v ?? 0), 0); s.from = 'sum' } }
        return s
      }), ...whole.map((x) => line(x, null))] })
      else if (whole.length) subs[subs.length - 1].lines.push(...whole.map((x) => line(x, null)))
    } else subs.push({ label: '', lines: units.map((x) => line(x, null)) })
    if (op.optional && !subs.some((s) => s.lines.some((x) => x.cum > 0 || x.total != null))) continue
    // a grouping by something else than wall thickness keeps its names as they are
    out.push({ key: op.key, title: op.title, kind: 'minutes', subs, thick: thick && !op.groupLabel })
  }

  // each station: its disciplines in percent of the work (weighted by each row's amount)
  const st = new Map<string, Activity[]>()
  for (const a of byOp.get('station') ?? []) { const k = a.station.trim(); st.set(k, [...(st.get(k) ?? []), a]) }
  for (const [name, as] of st) {
    const disc = new Map<string, { w: number; prev: number; cum: number; note: string }>()
    for (const a of as) {
      const base = baseOf(a); if (!(base > 0)) continue
      const w = a.weight > 0 ? a.weight : base * (a.unitPrice || 1), p = prog.get(a.id)
      const d = disc.get(discOf(a)) ?? { w: 0, prev: 0, cum: 0, note: '' }
      d.w += w; d.prev += w * Math.min(1, (p?.prev ?? 0) / base); d.cum += w * Math.min(1, (p?.cum ?? 0) / base)
      if (p?.note && !d.note.includes(p.note)) d.note = d.note ? `${d.note}؛ ${p.note}` : p.note
      disc.set(discOf(a), d)
    }
    const subs = ['سیویل', 'مکانیکال', 'برق و ابزار دقیق'].filter((k) => disc.has(k)).map((k) => {
      const d = disc.get(k)!, prev = (d.prev / d.w) * 100, cum = (d.cum / d.w) * 100
      return { label: k, lines: [{ unit: 'درصد', total: 100, kmFrom: null, kmTo: null, prev, today: cum - prev, cum, note: d.note, key: '', from: 'list' as const, pct: true }] }
    })
    if (subs.length) out.push({ key: `station:${name}`, title: name, kind: 'station', subs })
  }

  // the crossings: each kind counted (a crossing is one «قلم»)
  const cross = new Map<string, DrLine>()
  for (const label of CROSS_FIXED) cross.set(label, empty('عدد'))
  for (const a of byOp.get('crossing') ?? []) {
    if (!isCount(a.unit)) continue
    const label = crossingLabel(a.title) || a.title, p = prog.get(a.id)
    const x = cross.get(label) ?? empty('عدد')
    x.total = (x.total ?? 0) + baseOf(a); x.from = 'list'
    if (p) { x.prev += p.prev; x.today += p.today; x.cum += p.cum; if (p.note && !x.note.includes(p.note)) x.note = x.note ? `${x.note}؛ ${p.note}` : p.note }
    cross.set(label, x)
  }
  out.push({ key: 'crossing', title: CROSSING_TITLE, kind: 'crossing', subs: [...cross].map(([label, x]) => ({ label, lines: [x] })) })
  return out
}

/** the price-list rows the sheet does not show (no DR row is theirs) — said under the sheet */
export const offSheet = (activities: Activity[]) => activities.filter((a) => a.active !== false && !isSurcharge(a) && !opOf(a))
