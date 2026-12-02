/**
 * Report builder (audit M3): one engine for every execution report — type → sections → tables, then the same tables feed the
 * on-screen preview, the printed / PDF page (with the ISO document-control block) and the Excel file. Nothing is entered here:
 * every number comes from the daily reports through the module's own calculations (periodReport / progress), so a report
 * built twice from the same data is the same report. The issued copy stores these tables (ex_issued_docs.content).
 */
import type { Activity, Baseline, BaselineLine, Report, ReportLine, ReportResource, Stoppage } from '../types'
import { activityRows, byDimension, dailyMatrix, resourceSummary, statusSummary, stoppageSummary } from './periodReport'
import { deviationDrivers, physicalProgress, plannedOverall, type EmployerMode } from './progress'
import { jalaliText, type Period } from './periods'
import { drDisciplines, drLocations, drRegisters, type CsData, type DrTable } from './stationDr'
import { dayHeader, dayNarrative, dayNext, dayReports, resourceBands, type Bands } from './dailyDr'
import { chainText } from './chainage'
import { groupText, minuteRows } from './minuteWork'
import { drSheet, offSheet, type DrGroup } from './drSheet'
import type { FormMap } from '../types'

export type SectionKey = 'minutes' | 'dr_progress' | 'dr_ops' | 'dr_man' | 'dr_equip' | 'dr_next' | 'summary' | 'volumes' | 'daily' | 'fronts' | 'resources' | 'stoppages' | 'deviation' | 'payable' | 'disciplines' | 'locations' | 'registers'
export const SECTION_LABEL: Record<SectionKey, string> = {
  dr_progress: 'پیشرفت عملیات اجرایی (برگهٔ DR)', dr_ops: 'شرح عملیات و موانع و مشکلات', dr_man: 'لیست نیروی انسانی', dr_equip: 'لیست ماشین‌آلات و تجهیزات', dr_next: 'پیش‌بینی عملیات اجرایی روز آینده',
  disciplines: 'روکش احجام به تفکیک دیسیپلین (ایستگاه)', locations: 'احجام به تفکیک محل اجرا (ایستگاه)', registers: 'ثبت‌های ایستگاه (پایپینگ، مکانیکال)',
  summary: 'خلاصهٔ مدیریتی', minutes: 'کارکرد عملیات کارگاهی (صورتجلسات)', volumes: 'احجام اجرایی به تفکیک فعالیت', daily: 'کارکرد روز به روز', fronts: 'عملکرد جبهه‌های کاری', resources: 'نیروی انسانی و ماشین‌آلات',
  stoppages: 'توقفات و علل', deviation: 'انحراف از برنامه (عوامل اصلی)', payable: 'مبنای صورت‌وضعیت (تأییدشده × فی)',
}
/** the sheets of one day (the contractor's DR, and a station's own sheets) — and those of a period */
export const DAY_SECTIONS: SectionKey[] = ['dr_progress', 'dr_ops', 'dr_man', 'dr_equip', 'disciplines', 'locations', 'registers', 'dr_next']
export const STATION_SECTIONS: SectionKey[] = ['disciplines', 'locations', 'registers']
export const PERIOD_SECTIONS: SectionKey[] = ['summary', 'minutes', 'volumes', 'daily', 'fronts', 'resources', 'stoppages', 'deviation', 'payable']
/** the sections a report type can carry (a station's sheets only in a project with stations) */
export const sectionsFor = (t: ReportType, kind: string) => (t.period === 'day' ? DAY_SECTIONS : PERIOD_SECTIONS).filter((s) => kind !== 'pipeline' || !STATION_SECTIONS.includes(s))
export type PeriodMode = 'day' | 'week' | 'month' | 'range'
export interface ReportType { key: string; label: string; period: PeriodMode; sections: SectionKey[] }
/**
 * The report types, one per need (no two give the same tables): the day's DR; the week and the month; any range's
 * volumes and progress (by activity with the activity filter); a front's or contractor's work (with the front filter);
 * resources and stoppages; the statement basis.
 */
export const REPORT_TYPES: ReportType[] = [
  // the contractor's daily report (DR) as printed on site — a station project adds its station sheets
  { key: 'daily', label: 'گزارش روزانه (DR)', period: 'day', sections: ['dr_progress', 'dr_ops', 'dr_man', 'dr_equip', 'dr_next'] },
  { key: 'weekly', label: 'گزارش هفتگی', period: 'week', sections: ['summary', 'minutes', 'volumes', 'daily', 'fronts', 'resources', 'stoppages'] },
  { key: 'monthly', label: 'گزارش ماهانه', period: 'month', sections: ['summary', 'minutes', 'volumes', 'fronts', 'resources', 'stoppages', 'deviation'] },
  { key: 'volumes', label: 'گزارش احجام و پیشرفت (بازهٔ دلخواه)', period: 'range', sections: ['summary', 'minutes', 'volumes', 'daily', 'deviation'] },
  { key: 'front', label: 'گزارش عملکرد جبهه / پیمانکار', period: 'range', sections: ['summary', 'fronts', 'minutes', 'volumes', 'resources', 'stoppages'] },
  { key: 'stoppages', label: 'گزارش منابع، توقفات و موانع', period: 'range', sections: ['resources', 'stoppages'] },
  { key: 'payable', label: 'گزارش اطلاعات صورت‌وضعیت', period: 'range', sections: ['payable', 'volumes'] },
]
/** the types merged into others (documents issued under them are listed with the type that replaced them) */
export const TYPE_ALIAS: Record<string, string> = { activity: 'volumes', progress: 'volumes', deviation: 'volumes', contractor: 'front', resources: 'stoppages', station_daily: 'daily' }
export const typeOf = (k: string) => REPORT_TYPES.find((t) => t.key === (TYPE_ALIAS[k] ?? k)) ?? REPORT_TYPES[2]

/** a cell; `rs` / `cs` merge it down / across (the cells it covers are left out of the next rows), `b` bold (a total) */
export interface Cell { v: string | number; n?: boolean; rs?: number; cs?: number; b?: boolean }
export interface Table { key: SectionKey; title: string; head: string[]; rows: Cell[][]; note?: string
  /** a header of more than one row (merged cells); `head` stays the flat list of the columns */
  heads?: Cell[][]
  /** the columns' printed widths */
  widths?: string[]
  /** the manpower / machinery list in four bands, as on the daily sheet */
  bands?: Bands
  /** starts a new printed page */
  page?: boolean }
export interface Kpi { label: string; value: string }
export interface BuiltReport { title: string; period: { from: string; to: string; label: string }; filters: { front?: string; activityIds?: string[] }; kpis: Kpi[]; tables: Table[]
  /** the daily sheet's header: site and weather of the day, and the site reports it was built from */
  header?: { label: string; value: string }[]; sources?: string[] }

export interface BuildCtx {
  activities: Activity[]; reports: Report[]; lines: ReportLine[]; resources: ReportResource[]; stoppages: Stoppage[]
  baselines: Baseline[]; blines: BaselineLine[]; baseOf: (a: Activity, asOf: string) => number; employer: EmployerMode; groupWeights?: Record<string, number>
  /** the compressor-station registers, for the DR's piping / mechanical rows */
  cs?: CsData
  /** the site minutes' counters linked to price-list activities (their total is the activity's quantity) */
  maps?: FormMap[]
  /** the daily sheet's total quantities of the operations the minutes count (settings `drTotals`) */
  drTotals?: Record<string, number>
}
export interface PayRow { activityId: string; qty: number; unitPrice: number }

const STOP_FA: Record<string, string> = { material: 'کمبود مصالح', drawing: 'نقشه و مهندسی', land: 'تحویل زمین', permit: 'مجوز', weather: 'شرایط جوی', equipment: 'خرابی تجهیزات', manpower: 'کمبود نیرو', hse: 'HSE', other: 'سایر', employer: 'کارفرما' }
const r2 = (x: number) => Math.round(x * 100) / 100
/**
 * A number as the site's sheets write it: Persian digits, the thousands split by «,» and the decimals after «.» — the
 * Persian «٬» and «٫» look too much alike to tell 1٬250 from 1٫25 on a printed sheet.
 */
export const fmtNum = (x: number, max = 2) => x.toLocaleString('en-US', { maximumFractionDigits: max }).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])
const faN = (x: number) => fmtNum(x)
const pctS = (x: number) => `${faN(r2(x * 100))}٪`

/** the data narrowed to one front and/or some activities — filters act on the source rows, so every section agrees */
export function narrow(c: BuildCtx, f: { front?: string; activityIds?: string[] }): BuildCtx {
  if (!f.front && !f.activityIds?.length) return c
  const reports = f.front ? c.reports.filter((r) => r.front === f.front) : c.reports
  const ids = new Set(reports.map((r) => r.id))
  const acts = f.activityIds?.length ? new Set(f.activityIds) : null
  return {
    ...c, reports,
    activities: acts ? c.activities.filter((a) => acts.has(a.id)) : c.activities,
    lines: c.lines.filter((l) => ids.has(l.reportId) && (!acts || (l.activityId != null && acts.has(l.activityId)))),
    resources: c.resources.filter((r) => ids.has(r.reportId)), stoppages: c.stoppages.filter((s) => ids.has(s.reportId)),
  }
}

export const DR_HEAD = ['ردیف', 'شرح عملیات', '', 'واحد', 'مقدار کل', 'کیلومتر از', 'کیلومتر تا', 'کارکرد تا روز قبل', 'کارکرد امروز', 'کارکرد تا امروز', 'مقدار باقیمانده', 'درصد پیشرفت تجمعی', 'توضیحات']
export const DR_HEADS: Cell[][] = [
  [{ v: 'ردیف', rs: 2 }, { v: 'شرح عملیات', cs: 2, rs: 2 }, { v: 'واحد', rs: 2 }, { v: 'مقدار کل', rs: 2 }, { v: 'کیلومتر', cs: 2 }, { v: 'کارکرد تا روز قبل', rs: 2 }, { v: 'کارکرد امروز', rs: 2 }, { v: 'کارکرد تا امروز', rs: 2 }, { v: 'مقدار باقیمانده', rs: 2 }, { v: 'درصد پیشرفت تجمعی', rs: 2 }, { v: 'توضیحات', rs: 2 }],
  [{ v: 'از' }, { v: 'تا' }],
]
export const DR_WIDTHS = ['3%', '', '6%', '5%', '7%', '5%', '5%', '8%', '6%', '8%', '7.5%', '6.5%', '9%']
/** the DR sheet's rows: an operation's number and name down its rows, a thickness down its units */
export function drRows(groups: DrGroup[]): Cell[][] {
  const out: Cell[][] = []
  groups.forEach((g, gi) => {
    const n = g.subs.reduce((t, x) => t + x.lines.length, 0)
    const one = g.subs.length === 1 && g.subs[0].label === ''
    g.subs.forEach((sub, si) => sub.lines.forEach((x, li) => {
      const row: Cell[] = []
      if (si === 0 && li === 0) { row.push({ v: gi + 1, n: true, rs: n }, { v: g.title, rs: n, cs: one ? 2 : undefined, b: true }) }
      if (!one && li === 0) row.push({ v: g.thick && !sub.sum && Number.isFinite(Number(sub.label)) ? Number(sub.label).toFixed(3).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) : sub.label, rs: sub.lines.length, n: g.thick && !sub.sum, b: sub.sum })
      const left = x.total != null ? x.total - x.cum : null
      // a station's discipline is in percent
      const q = (v: number): string | number => (x.pct ? `${faN(r2(v))}٪` : r2(v))
      row.push({ v: x.unit, b: sub.sum }, { v: x.total != null ? q(x.total) : '—', n: true, b: sub.sum }, { v: x.today ? chainText(x.kmFrom) : '' }, { v: x.today ? chainText(x.kmTo) : '' },
        { v: q(x.prev), n: true, b: sub.sum }, { v: q(x.today), n: true, b: sub.sum }, { v: q(x.cum), n: true, b: sub.sum }, { v: left != null ? q(left) : '—', n: true, b: sub.sum },
        { v: x.total ? pctS(x.cum / x.total) : '—', n: true, b: sub.sum }, { v: x.note })
      out.push(row)
    }))
  })
  return out
}

/** a table as a grid of rows (merged cells spread out, their place left empty) and the merges — for Excel */
export function tableGrid(t: Table): { aoa: (string | number)[][]; merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] } {
  const aoa: (string | number)[][] = [], merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [], taken = new Set<string>()
  const rows: Cell[][] = [...(t.heads ?? [t.head.map((v): Cell => ({ v }))]), ...t.rows]
  rows.forEach((row, r) => {
    aoa[r] ??= []
    let c = 0
    for (const cell of row) {
      while (taken.has(`${r}:${c}`)) { aoa[r][c] ??= ''; c++ }
      const rs = cell.rs ?? 1, cs = cell.cs ?? 1
      aoa[r][c] = cell.v
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) if (i || j) { taken.add(`${r + i}:${c + j}`); (aoa[r + i] ??= [])[c + j] = '' }
      if (rs > 1 || cs > 1) merges.push({ s: { r, c }, e: { r: r + rs - 1, c: c + cs - 1 } })
      c += cs
    }
  })
  return { aoa: aoa.map((r) => Array.from(r, (v) => v ?? '')), merges }
}

export function buildReport(src: BuildCtx, p: Period, type: ReportType, sections: SectionKey[], filters: { front?: string; activityIds?: string[] } = {}, pay?: PayRow[]): BuiltReport {
  const c = narrow(src, filters)
  const ctx = { activities: c.activities, reports: c.reports, lines: c.lines, resources: c.resources, stoppages: c.stoppages }
  const base = (a: Activity) => c.baseOf(a, p.to)
  const tables: Table[] = []
  const kpis: Kpi[] = []
  const actRows = activityRows(ctx, p, base, c.employer)
  const stops = stoppageSummary(ctx, p)
  const days = dayReports(c.reports, p.to, filters.front)
  let header: BuiltReport['header']
  for (const s of sections) {
    if (s.startsWith('dr_')) header ??= dayHeader(days)
    if (s === 'dr_progress') {
      const groups = drSheet({ activities: c.activities, reports: c.reports, lines: c.lines, day: p.to, baseOf: base, maps: c.maps, totals: c.drTotals })
      tables.push({ key: s, title: 'گزارش روزانهٔ عملیات اجرایی', page: true, head: DR_HEAD, heads: DR_HEADS, widths: DR_WIDTHS, rows: drRows(groups),
        note: ((off) => `عملیات خط (ورود لوله تا گرده ماهی) از صورتجلسه‌های ارسال‌شده و تأییدشدهٔ میز کار خط است و «مقدار کل» آن‌ها از «مقادیر کل برگهٔ روزانه»؛ بقیهٔ ردیف‌ها جمع ردیف‌های همان کار در فهرست‌بها از گزارش‌های کارکرد است. ${off ? `${faN(off)} ردیف دیگر فهرست‌بها (مصالح، حمل، بتن، برق و …) در این برگه نیست و در «گزارش احجام» آمده است.` : ''}`)(offSheet(c.activities).filter((a) => c.lines.some((l) => l.activityId === a.id)).length) })
      continue
    }
    if (s === 'dr_ops') {
      const n = dayNarrative(days), pad = (a: string[], k: number) => [...a, ...Array(Math.max(0, k - a.length)).fill('')]
      tables.push({ key: s, title: 'شرح عملیات', page: true, head: ['ردیف', 'شرح عملیات'], rows: pad(n.ops, 12).map((x, i) => [{ v: i + 1, n: true }, { v: x }]) })
      tables.push({ key: s, title: 'موانع و مشکلات', head: ['ردیف', 'موانع و مشکلات'], rows: pad(n.obstacles, 3).map((x, i) => [{ v: i + 1, n: true }, { v: x }]) })
      continue
    }
    if (s === 'dr_man' || s === 'dr_equip') {
      const kind = s === 'dr_man' ? 'man' : 'equip'
      const ids = new Set(days.map((r) => r.id))
      const b = resourceBands(c.resources.filter((x) => ids.has(x.reportId)), kind, 2)
      tables.push({ key: s, title: kind === 'man' ? 'لیست نیروی انسانی' : 'لیست ماشین‌آلات سبک و سنگین و تجهیزات اجرایی', page: true, head: ['قسمت', kind === 'man' ? 'نیروی انسانی' : 'تجهیزات', ...b.head], bands: b,
        rows: [...b.bands.flat().map((r) => [{ v: r.section }, { v: r.name }, ...r.vals.map((v) => ({ v, n: true }))]), [{ v: 'جمع کل' }, { v: '' }, ...b.total.map((v) => ({ v, n: true }))]] })
      continue
    }
    if (s === 'dr_next') {
      const n = dayNext(days)
      const rows = n.rows.map((x) => [{ v: x.op }, { v: x.kmFrom }, { v: x.kmTo }, { v: x.unit }, { v: x.qty, n: true }, { v: x.crew }, { v: x.note }])
      tables.push({ key: s, title: 'گزارش پیش‌بینی عملیات اجرایی روز آینده', page: true, head: ['نوع عملیات', 'کیلومتراژ از', 'کیلومتراژ تا', 'واحد', 'مقدار', 'نفر اجرا', 'ملاحظات'], rows,
        note: [n.date ? `تاریخ پیش‌بینی: ${jalaliText(n.date)}` : '', n.hours ? `جمع ساعت کاری: ${faN(n.hours)} ساعت` : '', n.condition].filter(Boolean).join(' · ') || undefined })
      continue
    }
    if (s === 'minutes') {
      const acts = new Map(c.activities.map((a) => [a.id, a]))
      const rows = minuteRows(c.reports, c.lines, p.from, p.to, c.maps).map((m, i): Cell[] => {
        const a = m.activityId ? acts.get(m.activityId) : undefined, total = a ? base(a) : 0
        return [{ v: i + 1, n: true }, { v: m.form }, { v: `${m.metric}${m.group ? ` (${groupText(m.group)})` : ''}` }, { v: m.unit }, { v: total ? r2(total) : '—', n: !!total }, { v: r2(m.prev), n: true }, { v: r2(m.period), n: true }, { v: r2(m.cum), n: true }, { v: total ? pctS(Math.min(1, m.cum / total)) : '—', n: !!total }]
      })
      tables.push({ key: s, title: SECTION_LABEL[s], head: ['ردیف', 'عملیات (صورتجلسه)', 'شاخص', 'واحد', 'مقدار کل', 'تا ابتدای دوره', 'در دوره', 'تجمعی', 'درصد'], rows,
        note: 'از صورتجلسه‌های ارسال‌شده و تأییدشدهٔ میز کار خط (پیش‌نویس و ردیف‌های ردشده شمرده نمی‌شوند)؛ «مقدار کل» برای شاخص‌هایی که به فعالیت فهرست‌بها متصل‌اند از مقدار همان فعالیت است.' })
      continue
    }
    if (s === 'summary') {
      const prog = physicalProgress({ ...c, asOf: p.to, mode: 'approved', groupWeights: c.groupWeights, employer: c.employer })
      const plan = plannedOverall({ ...c, asOf: p.to, groupWeights: c.groupWeights })
      const st = statusSummary(ctx, p)
      const reps = Object.values(st.reports).reduce((x, y) => x + y, 0)
      const man = resourceSummary(ctx, p).filter((r) => r.kind === 'man').reduce((x, r) => x + r.avgActive, 0)
      kpis.push({ label: 'گزارش‌های دوره', value: faN(reps) }, { label: 'تأییدشده', value: faN(st.reports.approved ?? 0) }, { label: 'در انتظار بررسی', value: faN((st.reports.submitted ?? 0) + (st.reports.partially_approved ?? 0)) },
        { label: 'پیشرفت واقعی (تأییدشده)', value: pctS(prog.overall) }, { label: 'پیشرفت برنامه‌ای', value: plan.overall == null ? '—' : pctS(plan.overall) },
        { label: 'انحراف', value: plan.overall == null ? '—' : `${faN(r2((prog.overall - plan.overall) * 100))} واحد درصد` },
        { label: 'میانگین نفرات فعال در روز', value: faN(r2(man)) }, { label: 'ساعات توقف', value: faN(r2(stops.reduce((x, y) => x + y.hours, 0))) })
      continue
    }
    if (s === 'volumes') tables.push({ key: s, title: SECTION_LABEL[s], head: ['ردیف', 'شرح فعالیت', 'واحد', 'مقدار پیمان', 'تجمعی قبل', 'تأییدشدهٔ دوره', 'در انتظار تأیید', 'ردشده', 'تجمعی تأییدشده', 'درصد'],
      rows: actRows.map((r) => [{ v: r.activity.itemNo }, { v: r.activity.title }, { v: r.activity.unit }, { v: r2(r.base), n: true }, { v: r2(r.prevApproved), n: true }, { v: r2(r.approvedCounted), n: true }, { v: r2(r.pending), n: true }, { v: r2(r.rejected), n: true }, { v: r2(r.cumApproved), n: true }, { v: pctS(r.pct), n: true }]),
      note: 'مقادیر دوره جمع مقادیر روزانهٔ همان دوره است و تجمعی = تجمعی قبل + دوره؛ هیچ ستونی از جمع تجمعی‌ها ساخته نشده است.' })
    if (s === 'daily') { const m = dailyMatrix(ctx, p); tables.push({ key: s, title: SECTION_LABEL[s], head: ['شرح فعالیت', ...m.days.map((d) => jalaliText(d).slice(5)), 'جمع'], rows: m.rows.map((r) => [{ v: r.activity.title }, ...m.days.map((d) => ({ v: r2(r.byDay[d] ?? 0), n: true })), { v: r2(r.total), n: true }]), note: 'گزارش‌شده و تأییدشده (بدون ردشده‌ها).' }) }
    if (s === 'fronts') tables.push({ key: s, title: SECTION_LABEL[s], head: ['جبهه', 'فعالیت', 'واحد', 'گزارش‌شده', 'تأییدشده'], rows: byDimension(ctx, p, 'front', () => '').map((r) => [{ v: r.key }, { v: r.activity.title }, { v: r.activity.unit }, { v: r2(r.registered), n: true }, { v: r2(r.approved), n: true }]) })
    if (s === 'resources') tables.push({ key: s, title: SECTION_LABEL[s], head: ['نوع', 'عنوان', 'میانگین فعال در روز', 'میانگین غیرفعال', 'جمع ساعات', 'روزهای حضور'], rows: resourceSummary(ctx, p).map((r) => [{ v: r.kind === 'man' ? 'نیروی انسانی' : 'ماشین‌آلات' }, { v: r.name }, { v: r2(r.avgActive), n: true }, { v: r2(r.avgIdle), n: true }, { v: r2(r.hours), n: true }, { v: r.days, n: true }]) })
    if (s === 'stoppages') tables.push({ key: s, title: SECTION_LABEL[s], head: ['علت', 'تعداد', 'ساعات'], rows: stops.map((r) => [{ v: STOP_FA[r.category] ?? r.category }, { v: r.count, n: true }, { v: r2(r.hours), n: true }]) })
    if (s === 'deviation') tables.push({ key: s, title: SECTION_LABEL[s], head: ['ردیف', 'فعالیت', 'برنامه‌ای', 'واقعی', 'سهم از انحراف کل (واحد درصد)'],
      rows: deviationDrivers({ ...c, asOf: p.to, groupWeights: c.groupWeights, employer: c.employer }).slice(0, 12).map((d) => [{ v: d.activity.itemNo }, { v: d.activity.title }, { v: pctS(d.planned), n: true }, { v: pctS(d.actual), n: true }, { v: r2(d.points * 100), n: true }]) })
    if (s === 'disciplines' || s === 'locations' || s === 'registers') {
      const dc = { ...c, baseOf: c.baseOf }
      const t: DrTable | null = s === 'disciplines' ? drDisciplines(dc, p) : s === 'locations' ? drLocations(dc, p) : c.cs ? drRegisters(c.cs, p) : null
      if (t) tables.push({ key: s, title: t.title, head: t.head, rows: t.rows, note: t.note, page: true })
      continue
    }
    if (s === 'payable') {
      const acts = new Map(c.activities.map((a) => [a.id, a]))
      const rows = (pay ?? []).filter((x) => x.qty > 0 && acts.has(x.activityId))
      tables.push({ key: s, title: SECTION_LABEL[s], head: ['ردیف', 'شرح', 'واحد', 'مقدار تجمعی قابل‌پرداخت', 'فی', 'مبلغ تجمعی (ریال)'],
        rows: rows.map((x) => { const a = acts.get(x.activityId)!; return [{ v: a.itemNo }, { v: a.title }, { v: a.unit }, { v: r2(x.qty), n: true }, { v: x.unitPrice, n: true }, { v: Math.round(x.qty * x.unitPrice), n: true }] }),
        note: pay ? 'محاسبه‌شده در سرور (ex_payable_basis) از ردیف‌های تأییدشده تا پایان دوره؛ با گام الزامی کارفرما فقط مقدار تأییدشدهٔ کارفرما.' : 'مبنای سرور دریافت نشد.' })
    }
  }
  return { title: type.label, period: { from: p.from, to: p.to, label: p.label }, filters, kpis, tables, header, sources: days.map((r) => r.reportNo) }
}

export interface DocMeta { projectName: string; projectCode: string; headerLines: string[]; docNo: string; revision: number | null; status: string; issueDate: string
  prepared: string; checked: string; approved: string; preparedAt?: string; checkedAt?: string; approvedAt?: string; distribution: string; attachments: string; footer: string
  history: { revision: number; date: string; reason: string; status: string }[]
  /** the three parties' names and logos for the letterhead (employer · consultant · contractor) */
  parties?: Partial<Record<'employer' | 'consultant' | 'contractor', { name?: string; logo?: string }>> }
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const num = (v: number) => fmtNum(v)
export const DOC_STATUS_FA: Record<string, string> = { preview: 'پیش‌نمایش — صادر نشده', issued: 'صادرشده (IFR)', checked: 'بررسی‌شده', approved: 'تأییدشده (معتبر)', superseded: 'منسوخ — نسخهٔ معتبر نیست' }

/**
 * The printable page (also the PDF via the browser's print), laid out like the contractor's daily sheet: on every printed
 * page the letterhead (parties' logos, project title), the report number / date row and the four-signature row repeat
 * (table header / footer groups); the sections follow, each sheet of the daily report on its own page. The document
 * control (revision history, distribution) closes the report.
 */
export function renderReportHtml(r: BuiltReport, m: DocMeta): string {
  const cell = (c: Cell, th = false) => { const cls = [c.n ? 'n' : '', c.b ? 'b' : ''].filter(Boolean).join(' '), tag = th ? 'th' : 'td'
    return `<${tag}${cls ? ` class="${cls}"` : ''}${c.rs && c.rs > 1 ? ` rowspan="${c.rs}"` : ''}${c.cs && c.cs > 1 ? ` colspan="${c.cs}"` : ''}>${typeof c.v === 'number' ? num(c.v) : esc(c.v)}</${tag}>` }
  // the manpower / machinery list as on the site sheet: two halves side by side, each section under a heading row, no text
  // written down the side (printers and PDF makers lay vertical table text out badly), the grand total at the foot
  const bands = (t: Table) => { const b = t.bands!, w = b.head.length + 1
    const lines = (band: Bands['bands'][number] = []) => band.flatMap((x) => [...(x.span > 0 ? [{ sec: x.section } as { sec?: string; name?: string; vals?: number[] }] : []), { name: x.name, vals: x.vals }])
    // a copy issued before had four bands: their first half on the right side, the rest on the left
    const h2 = Math.ceil(b.bands.length / 2), L = b.bands.slice(0, h2).flatMap((x) => lines(x)), R = b.bands.slice(h2).flatMap((x) => lines(x))
    const half = (c?: { sec?: string; name?: string; vals?: number[] }) => (!c ? `<td colspan="${w}" class="rs-e"></td>` : "sec" in c ? `<td colspan="${w}" class="rs-s">${esc(c.sec ?? "")}</td>` : `<td class="rs-n">${esc(c.name)}</td>${c.vals!.map((v) => `<td class="rs-v">${v ? num(v) : '·'}</td>`).join('')}`)
    const hh = `<th class="rs-nh">${esc(t.head[1])}</th>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}`
    const cols = `<col class="rs-cn">${b.head.map(() => '<col>').join('')}`
    return `<table class="rs"><colgroup>${cols}<col class="rs-cg">${cols}</colgroup><thead><tr>${hh}<th class="rs-g"></th>${hh}</tr></thead><tbody>${Array.from({ length: Math.max(L.length, R.length) }, (_, i) => `<tr>${half(L[i])}<td class="rs-g"></td>${half(R[i])}</tr>`).join('')}</tbody></table>
      <table class="tot"><tr><th>جمع کل</th>${b.head.map((h, i) => `<td><small>${esc(h)}</small><b>${num(b.total[i])}</b></td>`).join('')}</tr></table>` }
  let first = true
  const table = (t: Table) => { const brk = t.page && !first; first = false
    return `<section${brk ? ' class="pg"' : ''}><h2>${esc(t.title)}</h2>${t.bands ? bands(t) : t.rows.length ? `<table class="grid${t.heads ? ' dr' : ''}">${t.widths ? `<colgroup>${t.widths.map((w) => `<col${w ? ` style="width:${w}"` : ''}>`).join('')}</colgroup>` : ''}<thead>${(t.heads ?? [t.head.map((v) => ({ v }))]).map((row) => `<tr>${row.map((c) => cell(c, true)).join('')}</tr>`).join('')}</thead><tbody>${t.rows.map((row) => `<tr>${row.map((c) => cell(c)).join('')}</tr>`).join('')}</tbody></table>` : '<p class="empty">در این دوره داده‌ای ثبت نشده است.</p>'}${t.note ? `<p class="note">${esc(t.note)}</p>` : ''}</section>` }
  const superseded = m.status === 'superseded'
  const P = m.parties ?? {}
  const logo = (k: 'employer' | 'consultant' | 'contractor') => (P[k]?.logo ? `<img src="${esc(P[k]!.logo)}" alt="${esc(P[k]!.name ?? '')}">` : P[k]?.name ? `<span class="pn">${esc(P[k]!.name)}</span>` : '')
  const info = [...(r.header ?? []), { label: 'شمارهٔ گزارش', value: m.docNo || r.sources?.join('، ') || '—' }, { label: 'تاریخ', value: r.period.from === r.period.to ? jalaliText(r.period.from) : r.period.label }]
  const head = `<div class="lh"><div class="lh-r">${logo('employer')}${logo('consultant')}</div><div class="lh-c">${m.headerLines.map((l) => `<div>${esc(l)}</div>`).join('')}<div class="pj">${esc(m.projectName)}</div><div class="rt">${esc(r.title)}${r.filters.front ? ` — ${esc(r.filters.front)}` : ''}</div></div><div class="lh-l">${logo('contractor')}</div></div>
<div class="info">${info.map((x) => `<div><span>${esc(x.label)}:</span> <b>${esc(x.value)}</b></div>`).join('')}${m.docNo ? `<div><span>بازنگری:</span> <b>${m.revision ?? '—'}</b></div><div><span>وضعیت:</span> <b>${esc(DOC_STATUS_FA[m.status] ?? m.status)}</b></div>` : ''}</div>`
  const signs = `<table class="sg"><tr><th>کنترل پروژهٔ پیمانکار</th><th>سرپرست کارگاه پیمانکار</th><th>دستگاه نظارت</th><th>نمایندهٔ کارفرما</th></tr><tr><td></td><td></td><td></td><td></td></tr></table>`
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(m.docNo || r.title)}</title><style>
@page { size: A4; margin: 8mm 7mm 8mm; }
*{box-sizing:border-box} body{font-family:Vazirmatn,Tahoma,sans-serif;font-size:9pt;color:#111;margin:0;line-height:1.45}
.frame{width:100%;border-collapse:collapse;table-layout:fixed} .frame>thead>tr>td,.frame>tfoot>tr>td,.frame>tbody>tr>td{padding:0;border:0}
.lh{display:grid;grid-template-columns:22% 56% 22%;align-items:center;border:1.5px solid #222;border-bottom:0;padding:4px 6px;min-height:64px}
.lh img{max-height:42px;max-width:46%;object-fit:contain;margin:1px 3px} .lh-r{text-align:right} .lh-l{text-align:left} .pn{font-size:8pt;font-weight:700;display:inline-block;margin:2px}
.lh-c{text-align:center;font-weight:700;font-size:10pt;line-height:1.5} .lh-c .pj{font-size:10.5pt} .lh-c .rt{margin-top:2px;font-size:11.5pt;border-top:1px solid #999;padding-top:2px}
.info{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1.5px solid #222;border-bottom:0;margin-bottom:6px} .info>div{border-bottom:1.5px solid #222;border-inline-start:1px solid #999;padding:2px 6px;font-size:8.3pt} .info span{color:#444}
.sg{width:100%;border-collapse:collapse;margin-top:6px} .sg th{border:1.5px solid #222;background:#f3f4f6;font-size:8.5pt;padding:3px;width:25%} .sg td{border:1.5px solid #222;height:58px}
section.pg{break-before:page} h2{font-size:10.5pt;margin:6px 0 4px;text-align:center;background:#e5e7eb;border:1px solid #555;padding:3px}
table.grid{width:100%;border-collapse:collapse;font-size:8pt} table.grid td{word-break:break-word} table.grid thead tr:first-child th:first-child{width:32px} table.grid tr{break-inside:avoid} table.grid th,table.grid td{border:1px solid #666;padding:2px 4px} table.grid th{background:#eef0f3;font-weight:700;font-size:8.5pt} td.n{text-align:center;font-variant-numeric:tabular-nums} table.grid .b{font-weight:700;background:#f6f7f9}
table.dr{font-size:7.6pt;table-layout:fixed} table.dr th{font-size:7.8pt;vertical-align:middle} table.dr td{padding:1px 3px;vertical-align:middle} table.dr td[rowspan]{text-align:center} table.dr td.n{white-space:nowrap;font-weight:700;font-size:8.2pt;font-variant-numeric:tabular-nums;letter-spacing:.1px}
.rs{width:100%;border-collapse:collapse;table-layout:fixed;font-size:7.8pt} .rs col.rs-cn{width:19%} .rs col.rs-cg{width:1%} .rs th,.rs td{border:1px solid #555;padding:1px 3px;line-height:1.3}
.rs th{background:#e5e7eb;font-size:7.4pt;text-align:center;line-height:1.15;padding:2px 1px} .rs th.rs-nh{text-align:right;padding-inline:4px} .rs td.rs-v{text-align:center;font-variant-numeric:tabular-nums}
.rs td.rs-n{word-break:break-word} .rs td.rs-s{background:#f3f4f6;font-weight:700;padding:2px 6px} .rs .rs-g{border-block:0;background:transparent;padding:0} .rs td.rs-e{border:0} .rs tr{break-inside:avoid}
.tot{width:100%;border-collapse:collapse;margin-top:3px} .tot th,.tot td{border:1.5px solid #111;padding:2px 6px;text-align:center} .tot th{background:#e5e7eb;width:16%} .tot small{display:block;font-size:7pt;color:#444}
.kpi{display:grid;grid-template-columns:repeat(4,1fr);gap:4px} .kpi div{border:1px solid #999;padding:4px} .kpi b{display:block;font-size:11pt}
.note{color:#444;font-size:7.8pt;margin:2px 0} .empty{color:#777;text-align:center}
.wm{position:fixed;top:40%;left:0;right:0;text-align:center;font-size:54pt;color:rgba(200,0,0,.12);transform:rotate(-25deg);pointer-events:none}
.dc{break-inside:avoid;margin-top:8px} .dc table{width:100%;border-collapse:collapse;font-size:8pt} .dc th,.dc td{border:1px solid #888;padding:2px 4px}
</style></head><body>${superseded ? '<div class="wm">منسوخ — SUPERSEDED</div>' : m.status === 'preview' ? '<div class="wm">پیش‌نمایش</div>' : ''}
<table class="frame"><thead><tr><td>${head}</td></tr></thead><tfoot><tr><td>${signs}</td></tr></tfoot><tbody><tr><td>
${r.kpis.length ? `<section><h2>${SECTION_LABEL.summary}</h2><div class="kpi">${r.kpis.map((k) => `<div><span class="note">${esc(k.label)}</span><b>${esc(k.value)}</b></div>`).join('')}</div></section>` : ''}
${r.tables.map(table).join('')}
${m.docNo ? `<section class="dc"><h2>کنترل مدرک</h2><table><tr><th>تهیه‌کننده</th><th>بررسی‌کننده</th><th>تأییدکننده</th></tr><tr><td>${esc(m.prepared)} ${esc(m.preparedAt ?? '')}</td><td>${esc(m.checked)} ${esc(m.checkedAt ?? '')}</td><td>${esc(m.approved)} ${esc(m.approvedAt ?? '')}</td></tr></table>
<table style="margin-top:4px"><tr><th>بازنگری</th><th>تاریخ</th><th>شرح / علت</th><th>وضعیت</th></tr>${(m.history.length ? m.history : [{ revision: m.revision ?? 0, date: m.issueDate, reason: 'صدور اولیه', status: m.status }]).map((h) => `<tr><td class="n">${h.revision}</td><td>${esc(h.date)}</td><td>${esc(h.reason || 'صدور اولیه')}</td><td>${esc(DOC_STATUS_FA[h.status] ?? h.status)}</td></tr>`).join('')}</table>
${m.distribution ? `<p class="note">توزیع: ${esc(m.distribution)}</p>` : ''}</section>` : ''}
${m.footer ? `<p class="note">${esc(m.footer)}</p>` : ''}
<p class="note">تولیدشده در سامانهٔ فرین از گزارش‌های روزانهٔ ثبت‌شده${r.sources?.length && r.header ? ` (${esc(r.sources.join('، '))})` : ''}؛ هر عدد تا گزارش منبع قابل ردیابی است.</p>
</td></tr></tbody></table></body></html>`
}
