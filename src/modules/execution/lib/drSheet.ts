import { FORMS, type MetricDef } from './formCatalog'
import { dayProgress } from './dailyDr'
import type { Activity, FormMap, Report, ReportLine } from '../types'

/**
 * The first sheet of the contractor's daily report (DR) — «گزارش روزانهٔ عملیات اجرایی» — as printed on site: one row per
 * operation in the order of the work, an operation the site minutes split by wall thickness on sub-rows (0.406, 0.438 …
 * and their total), each with its units (joints and metres), and for every unit: the total quantity, the day's chainage,
 * the work before the day, on the day and to date, what remains and the cumulative percent. A station's activities sit
 * under the station's name. The price-list activities come from the daily work reports; the operations of the line come
 * from the site minutes (sent or approved; a draft or a rejected row counts for nothing). A counter linked to a
 * price-list activity («اتصال فرم فنی به فعالیت») takes that activity's place and its quantity as the total; any other
 * total is the one set for the sheet (settings `drTotals`).
 */
export interface DrLine {
  unit: string; total: number | null; kmFrom: number | null; kmTo: number | null; prev: number; today: number; cum: number; note: string
  /** the key of the line's total in `drTotals` (form lines only) and where the total came from */
  key: string; from: 'link' | 'set' | 'sum' | null
}
/** the price list's crossings («فصل ششم — عبور از موانع»): one operation on the sheet, each crossing a row under it */
export const CROSSING_TITLE = 'عبور از موانع'
export const isCrossing = (a: Pick<Activity, 'chapter' | 'title'>) => /عبور\s*(لوله\s*)?از\s*موانع|کراسینگ|crossing/i.test(a.chapter ?? '') || /^\s*(عبور\s*(خط\s*)?لوله\s*از|کراسینگ)/.test(a.title ?? '')
const CROSS_KIND: [RegExp, string][] = [[/راه\s*آهن|ریل/, 'راه‌آهن'], [/رودخانه/, 'رودخانه'], [/مسیل|آبرو|آب(\s|‌)?های سطحی|زهکش/, 'مسیل و آبرو'],
  [/کابل|خطوط انتقال/, 'کابل و خطوط زیرزمینی'], [/خط(\s|‌)?لوله(\s|‌)?(موجود|دیگر)|لوله‌های موجود/, 'خط لوله'], [/پایپ\s*جکینگ|جکینگ/, 'پایپ جکینگ'], [/کانال|نهر|جوی/, 'کانال'], [/جاده|بزرگراه|آزادراه|(^|\s)راه(\s|$)/, 'جاده'], [/HDD|حفاری\s*افقی/i, 'حفاری افقی (HDD)']]
export const crossingLabel = (title: string) => CROSS_KIND.find(([r]) => r.test(title))?.[1] ?? ''

export interface DrSub { label: string; lines: DrLine[]; sum?: boolean }
export interface DrGroup { title: string; subs: DrSub[]; kind: 'activity' | 'form' | 'station' | 'crossing'; formKey?: string; thick?: boolean }

/** what the sheet shows of each form, in the order of the work */
export const DR_PROFILE: { form: string; title: string; metrics: string[] }[] = [
  { form: 'pipe_entry', title: 'ورود لوله', metrics: ['joints', 'length'] },
  { form: 'string', title: 'ریسه لوله', metrics: ['joints', 'length'] },
  { form: 'bend', title: 'خمکاری لوله', metrics: ['bends'] },
  { form: 'fitup', title: 'فیت‌آپ (جفت‌کاری)', metrics: ['joints', 'len'] },
  { form: 'welding', title: 'جوشکاری لوله', metrics: ['joints', 'len'] },
  { form: 'weld_repair', title: 'تعمیرات جوش', metrics: ['repairs'] },
  { form: 'rt_report', title: 'رادیوگرافی', metrics: ['films'] },
  { form: 'tie_in', title: 'اتصال نهایی (Tie-in و Connection)', metrics: ['welds', 'length'] },
  { form: 'coating_line', title: 'پوشش خط لوله', metrics: ['joints', 'length'] },
  { form: 'coating_daily', title: 'عایقکاری', metrics: ['joints', 'length'] },
  { form: 'fj_coating', title: 'عایقکاری سرجوش', metrics: ['joints'] },
  { form: 'bond_test', title: 'تست پوشش سرجوش', metrics: ['tests'] },
  { form: 'lowering', title: 'لوله‌گذاری', metrics: ['lowM'] },
  { form: 'rock_shield', title: 'راکشیلد', metrics: ['length'] },
  { form: 'geotextile', title: 'ژئوتکستایل', metrics: ['length'] },
  { form: 'sand', title: 'خاک سرندی', metrics: ['length'] },
  { form: 'backfill', title: 'بکفیل', metrics: ['backfill'] },
  { form: 'backfill', title: 'گرده ماهی', metrics: ['bund'] },
  { form: 'geogrid', title: 'ژئوگرید (تحکیم بستر)', metrics: ['length'] },
]
/** minutes that are not work done on the line (a factory permit, a request for radiography) */
const NOT_WORK = new Set(['work', 'pipe_permit', 'rt_request', 'rt_request_rp'])
const UNIT_FA: Record<string, string> = { m: 'متر', joint: 'سرجوش', No: 'عدد' }
export const unitFa = (u: string) => UNIT_FA[u] ?? u
/** a wall thickness as one key (0.75 and 0.750 are the same pipe) */
export const thkKey = (v: unknown) => { const s = String(v ?? '').replace('٫', '.').trim(); const x = Number(s); return s !== '' && Number.isFinite(x) ? String(x) : s }
export const totalKey = (form: string, metric: string, group: string) => `${form}|${metric}|${group}`
const num = (v: unknown) => { const x = Number(String(v ?? '').replace('٫', '.')); return Number.isFinite(x) ? x : 0 }
const kmOf = (v: unknown) => { const x = Number(v); return v === '' || v == null || !Number.isFinite(x) ? null : x }
const counted = (r: Report) => r.status !== 'draft' && r.status !== 'incomplete' && r.status !== 'rejected' && !r.completionOf && !r.id.startsWith('form:')
const byThk = (a: string, b: string) => { const x = Number(a), y = Number(b); return a === '' ? 1 : b === '' ? -1 : Number.isFinite(x) && Number.isFinite(y) ? x - y : a.localeCompare(b, 'fa') }
const ord = (a: Activity) => [a.sort, a.itemNo] as const
const cmp = (a: readonly [number, string, number], b: readonly [number, string, number]) => a[0] - b[0] || a[1].localeCompare(b[1], 'fa', { numeric: true }) || a[2] - b[2]

export interface DrInput {
  activities: Activity[]; reports: Report[]; lines: ReportLine[]; day: string; baseOf: (a: Activity) => number
  maps?: FormMap[]; totals?: Record<string, number>
}

export function drSheet({ activities, reports, lines, day, baseOf, maps = [], totals = {} }: DrInput): DrGroup[] {
  const acts = new Map(activities.map((a) => [a.id, a]))
  const linkOf = (form: string, metric: string, group: string) => {
    const m = maps.find((x) => x.formKey === form && x.metricKey === metric && thkKey(x.groupValue) === group)
    return m ? acts.get(m.activityId) ?? null : null
  }
  // —— the operations of the line, from the site minutes
  const rep = new Map(reports.filter((r) => !NOT_WORK.has(r.formKey) && counted(r) && r.reportDate <= day).map((r) => [r.id, r]))
  const byForm = new Map<string, { l: ReportLine; today: boolean }[]>()
  for (const l of lines) {
    const r = rep.get(l.reportId); if (!r || l.status === 'rejected') continue
    const xs = byForm.get(r.formKey) ?? []; xs.push({ l, today: r.reportDate === day }); byForm.set(r.formKey, xs)
  }
  const profile = [...DR_PROFILE]
  for (const f of FORMS) if (f.kind === 'daily' && f.metrics.length && !NOT_WORK.has(f.key) && !profile.some((p) => p.form === f.key)) profile.push({ form: f.key, title: f.title, metrics: f.metrics.map((m) => m.key) })
  const formGroups: { at: number; g: DrGroup; linked: Activity[] }[] = []
  profile.forEach((p, at) => {
    const f = FORMS.find((x) => x.key === p.form); if (!f) return
    const ms = p.metrics.map((k) => f.metrics.find((m) => m.key === k)).filter((m): m is MetricDef => !!m); if (!ms.length) return
    const rows = byForm.get(f.key) ?? []
    const thick = ms.some((m) => m.groupBy)
    const gOf = (m: MetricDef, d: Record<string, unknown>) => (m.groupBy ? thkKey(d[m.groupBy]) : '')
    // the thicknesses: those recorded, and those given a total
    const groups = new Set<string>()
    for (const { l } of rows) for (const m of ms) if (!m.where || String(l.detail[m.where.field] ?? '') === m.where.eq) groups.add(gOf(m, l.detail))
    if (thick) for (const k of Object.keys(totals)) { const [fk, mk, g] = k.split('|'); if (fk === f.key && g && ms.some((m) => m.key === mk) && totals[k] > 0) groups.add(g) }
    const linked: Activity[] = []
    const keys = [...groups].sort(byThk)
    const line = (m: MetricDef, g: string | null): DrLine => {
      let prev = 0, today = 0, kmFrom: number | null = null, kmTo: number | null = null
      for (const { l, today: t } of rows) {
        if (m.where && String(l.detail[m.where.field] ?? '') !== m.where.eq) continue
        if (g != null && gOf(m, l.detail) !== g) continue
        const v = m.op === 'count' ? 1 : (m.fields ?? []).reduce((s, k) => s + num(l.detail[k]), 0)
        if (t) {
          today += v
          for (const x of [l.detail.kmFrom, l.detail.kmTo, l.detail.km, l.kmFrom, l.kmTo]) { const k = kmOf(x); if (k == null) continue; kmFrom = kmFrom == null ? k : Math.min(kmFrom, k); kmTo = kmTo == null ? k : Math.max(kmTo, k) }
        } else prev += v
      }
      const key = totalKey(f.key, m.key, g ?? '')
      // a counter linked as a whole stands for the only thickness there is
      const a = linkOf(f.key, m.key, g ?? '') ?? (g != null && keys.length === 1 ? linkOf(f.key, m.key, '') : null)
      if (a) linked.push(a)
      const total = a ? baseOf(a) : totals[key] > 0 ? totals[key] : null
      return { unit: unitFa(m.unit), total, kmFrom, kmTo, prev, today, cum: prev + today, note: '', key, from: a ? 'link' : total != null ? 'set' : null }
    }
    const subs: DrSub[] = []
    if (thick && keys.some((k) => k !== '')) {
      for (const g of keys) subs.push({ label: g || 'ضخامت نامشخص', lines: ms.map((m) => line(m, m.groupBy ? g : null)) })
      if (keys.length > 1) {
        const sum = ms.map((m) => {
          const x = line(m, null)
          if (x.total == null) { const parts = subs.map((s) => s.lines[ms.indexOf(m)].total); if (parts.every((t) => t != null)) { x.total = parts.reduce((s, t) => s + (t ?? 0), 0); x.from = 'sum' } }
          return x
        })
        subs.push({ label: 'مجموع', lines: sum, sum: true })
      }
    } else subs.push({ label: '', lines: ms.map((m) => line(m, null)) })
    if (!subs.some((s) => s.lines.some((x) => x.cum > 0 || x.total != null))) return
    formGroups.push({ at, g: { title: p.title, subs, kind: 'form', formKey: f.key, thick }, linked })
  })

  // —— the price-list activities, from the daily work reports (an activity fed only by the minutes is shown in its operation)
  const fromWork = new Set(lines.filter((l) => l.activityId && !l.reportId.startsWith('form:')).map((l) => l.activityId!))
  const shownInForms = new Set(formGroups.flatMap((x) => x.linked.map((a) => a.id)))
  const prog = dayProgress(activities, reports, lines, day, baseOf).filter((r) => !(shownInForms.has(r.activity.id) && !fromWork.has(r.activity.id)))
  type Item = { key: readonly [number, string, number]; g: DrGroup }
  const items: Item[] = []
  const stations = new Map<string, Item>()
  for (const r of prog) {
    const ln: DrLine = { unit: r.activity.unit, total: r.base, kmFrom: r.kmFrom, kmTo: r.kmTo, prev: r.prev, today: r.today, cum: r.cum, note: r.note, key: '', from: null }
    const crossing = isCrossing(r.activity)
    const st = r.activity.station?.trim() || (crossing ? CROSSING_TITLE : '')
    if (st) {
      const it = stations.get(st)
      if (it) it.g.subs.push({ label: r.activity.title, lines: [ln] })
      else { const x: Item = { key: [...ord(r.activity), 0], g: { title: st, subs: [{ label: r.activity.title, lines: [ln] }], kind: crossing && !r.activity.station?.trim() ? 'crossing' : 'station' } }; stations.set(st, x); items.push(x) }
    } else items.push({ key: [...ord(r.activity), 0], g: { title: r.activity.title, subs: [{ label: '', lines: [ln] }], kind: 'activity' } })
  }
  // a crossing is named by what it passes under or over (the price-list title in full when two would read the same)
  for (const it of stations.values()) if (it.g.kind === 'crossing') {
    const short = it.g.subs.map((x) => crossingLabel(x.label))
    it.g.subs.forEach((x, i) => { if (short[i] && short.filter((y) => y === short[i]).length === 1) x.label = short[i] })
  }
  // an operation stands where its linked activity stands in the price list; one not linked follows the operation before it in the work
  const anchor = new Map<number, readonly [number, string, number]>()
  for (const x of formGroups) if (x.linked.length) { const a = [...x.linked].sort((p, q) => cmp([...ord(p), 0], [...ord(q), 0]))[0]; anchor.set(x.at, [...ord(a), 0]) }
  const plainEnd = items.filter((x) => x.g.kind === 'activity').reduce<readonly [number, string, number]>((m, x) => (cmp(x.key, m) > 0 ? x.key : m), [-Infinity, '', 0])
  for (const x of formGroups) {
    let key = anchor.get(x.at)
    if (!key) {
      const before = formGroups.filter((y) => y.at < x.at && anchor.has(y.at)).at(-1), after = formGroups.find((y) => y.at > x.at && anchor.has(y.at))
      key = before ? [anchor.get(before.at)![0], anchor.get(before.at)![1], x.at - before.at] : after ? [anchor.get(after.at)![0], anchor.get(after.at)![1], x.at - after.at] : [plainEnd[0], `${plainEnd[1]}￿`, x.at]
    }
    items.push({ key, g: x.g })
  }
  return items.sort((a, b) => cmp(a.key, b.key)).map((x) => x.g)
}
