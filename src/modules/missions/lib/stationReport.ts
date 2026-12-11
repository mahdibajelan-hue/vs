import type { PlanItem } from './visitPlan'

/**
 * The report of one station of the visit plan, written on the trip calendar right after the station. What is asked
 * depends on the kind of station: a meeting (who was there, what came out, who does what by when), a field visit
 * (what was seen, the problems with their severity), a document review (the numbers and the gaps), or anything else.
 * Pure — tested in stationReport.test.mjs.
 */
export type StationKind = 'meeting' | 'field' | 'docs' | 'other'
export type Severity = 'low' | 'medium' | 'high' | 'critical'
export interface StationAction { what: string; who: string; due: string }
export interface StationIssue { text: string; severity: Severity }
export interface StationPhoto { path: string; caption: string; mime: string }
export interface StationReport {
  kind?: StationKind
  answers?: Record<string, string>
  actions?: StationAction[]
  issues?: StationIssue[]
  photos?: StationPhoto[]
  /** why a station was partial or not done */
  reason?: string
  reportedAt?: string
  reportedBy?: string
}
export interface StationQuestion { key: string; label: string; numeric?: boolean; hint?: string }

export const KIND_LABEL: Record<StationKind, string> = { meeting: 'جلسه', field: 'بازدید میدانی', docs: 'بررسی مدارک', other: 'ایستگاه' }
export const SEVERITY_LABEL: Record<Severity, string> = { low: 'کم', medium: 'متوسط', high: 'زیاد', critical: 'بحرانی' }

// a light normaliser (Arabic letters, zero-width joiners, spaces): fa.ts pulls the whole platform in, the tests cannot load it
const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[ۀة]/g, 'ه').replace(/[\u200c\u200f\u200e]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
const has = (t: string, words: string[]) => { const n = norm(t); return words.some((w) => n.includes(norm(w))) }

/** the kind of a station, from its template key and title */
export function stationKind(title: string, key = ''): StationKind {
  if (/kickoff|closing|meeting|entry|exit/.test(key) || has(title, ['جلسه', 'نشست', 'ملاقات', 'مذاکره', 'صورتجلسه'])) return 'meeting'
  if (/docs|review|progress|plan|payment|contract/.test(key) || has(title, ['مدارک', 'مرور', 'بررسی اسناد', 'صورت‌وضعیت', 'صورت وضعیت', 'قرارداد', 'پرونده', 'برنامه و پیشرفت'])) return 'docs'
  if (has(title, ['بازدید', 'کارگاه', 'انبار', 'کمپ', 'جبهه', 'بهداری', 'آشپزخانه', 'خط', 'ایستگاه', 'کارخانه', 'تست', 'بازرسی', 'نصب', 'منابع'])) return 'field'
  return 'other'
}

/** the few questions of a kind of station (each its own box with its own microphone) */
export function questionsFor(kind: StationKind, title: string): StationQuestion[] {
  switch (kind) {
    case 'meeting': return [
      { key: 'attendees', label: 'حاضران جلسه', hint: 'نام و سمت، مثلاً «مهندس رضایی (مدیر پروژهٔ پیمانکار)»' },
      { key: 'outcome', label: 'مهم‌ترین نتیجهٔ جلسه' },
    ]
    case 'docs': return has(title, ['پیشرفت', 'برنامه'])
      ? [
          { key: 'actual', label: 'پیشرفت واقعی', numeric: true },
          { key: 'planned', label: 'پیشرفت برنامه‌ای در همین زمان', numeric: true },
          { key: 'deviation', label: 'عقب‌افتادگی یا ناهماهنگی مهم' },
        ]
      : [{ key: 'outcome', label: 'نتیجهٔ بررسی مدارک' }, { key: 'deviation', label: 'نقص یا ناهماهنگی مهم' }]
    case 'field': return [{ key: 'observation', label: 'مهم‌ترین مشاهده' }]
    default: return [{ key: 'outcome', label: 'نتیجه و نکتهٔ مهم' }]
  }
}

/** a meeting asks for the agreed actions; a field visit and a document review for the problems found */
export const asksActions = (k: StationKind) => k === 'meeting'
export const asksIssues = (k: StationKind) => k !== 'meeting'

/** every problem of a station: those written down, and every checklist line marked «مشکل دارد» */
export function stationIssues(item: Pick<PlanItem, 'checklist'> & { report?: StationReport }): (StationIssue & { from: 'issue' | 'check' })[] {
  const out: (StationIssue & { from: 'issue' | 'check' })[] = []
  for (const i of item.report?.issues ?? []) if (i.text.trim()) out.push({ text: i.text.trim(), severity: i.severity, from: 'issue' })
  for (const c of item.checklist) if (c.result === 'issue') out.push({ text: c.note?.trim() ? `${c.text}: ${c.note.trim()}` : c.text, severity: 'medium', from: 'check' })
  return out
}

/** whether a station has been reported (a result other than «در برنامه», or a saved report) */
export const isReported = (item: Pick<PlanItem, 'status'> & { report?: StationReport }) => item.status !== 'planned' || !!item.report?.reportedAt

/** what a report still lacks before it can be saved: a reason for a partial / not-done station */
export function reportProblems(status: string, report: StationReport): string[] {
  const out: string[] = []
  if (status === 'planned') out.push('نتیجهٔ ایستگاه را انتخاب کنید.')
  if ((status === 'partial' || status === 'not_done') && !report.reason?.trim()) out.push('دلیل ناقص ماندن یا انجام نشدن را بنویسید.')
  return out
}

/** one line per station for summaries (the final report, the manager's view) */
export function stationLine(item: Pick<PlanItem, 'title' | 'status' | 'checklist'> & { report?: StationReport }): string {
  const r = item.report ?? {}
  const a = r.answers ?? {}
  const bits = [a.outcome, a.observation, a.deviation].filter((x) => x?.trim())
  const issues = stationIssues(item)
  const res = item.status === 'done' ? 'انجام شد' : item.status === 'partial' ? 'ناقص' : item.status === 'not_done' ? 'انجام نشد' : item.status === 'skipped' ? 'حذف شد' : 'بدون گزارش'
  return `${item.title} (${res})${bits.length ? `: ${bits.join('؛ ')}` : ''}${r.reason?.trim() ? ` — دلیل: ${r.reason.trim()}` : ''}${issues.length ? ` — ${issues.length} مشکل` : ''}`
}
