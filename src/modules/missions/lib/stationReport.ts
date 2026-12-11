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

// ------------------------------------------------------------------------------------- into the final report

const FA_D = (n: number) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
type Reported = Pick<PlanItem, 'title' | 'status' | 'checklist'> & { report?: StationReport }

/** writes `value` after the first empty «label…:» line of the template; false when there is none */
function fillEmpty(lines: string[], label: string, value: string, from = 0): number {
  if (!value.trim()) return -1
  for (let i = from; i < lines.length; i++) {
    const m = lines[i].match(/^([^:：]{1,120})[:：]\s*$/u)
    if (m && norm(m[1]).startsWith(norm(label))) { lines[i] = `${lines[i].replace(/\s*$/u, '')} ${value}`; return i }
  }
  return -1
}

/**
 * The answer template of a topic of the final report, pre-filled from the station reports of the trip: the overall
 * picture, the progress numbers, the problems (with their severity) and the agreed actions. Only empty lines are filled.
 */
export function stationPrefill(topicKey: string, template: string, items: Reported[]): string {
  const live = items.filter((x) => x.status !== 'skipped')
  if (!template || !live.some((x) => x.status !== 'planned' || x.report?.reportedAt)) return template
  const lines = template.split('\n')
  const ans = (k: string) => live.map((x) => x.report?.answers?.[k]?.trim()).filter((v): v is string => !!v)
  if (topicKey === 'overview') {
    const done = live.filter((x) => x.status === 'done').length
    const notes = [...ans('outcome'), ...ans('observation')].slice(0, 3)
    fillEmpty(lines, 'ارزیابی کلی', `${FA_D(done)} از ${FA_D(live.length)} ایستگاه برنامه انجام شد${notes.length ? `؛ ${notes.join('؛ ')}` : ''}`)
  }
  if (topicKey === 'progress') {
    fillEmpty(lines, 'پیشرفت واقعی', ans('actual')[0] ?? '')
    fillEmpty(lines, 'پیشرفت برنامه', ans('planned')[0] ?? '')
    fillEmpty(lines, 'فعالیت‌ها یا بخش‌های عقب‌تر', ans('deviation').join('؛ '))
  }
  if (topicKey === 'issues_risks') {
    const sev: Record<Severity, string> = { low: 'شدت کم', medium: 'شدت متوسط', high: 'شدت زیاد', critical: 'بحرانی' }
    const issues = live.flatMap((x) => stationIssues(x).map((i) => `${i.text} (${sev[i.severity]} — ${x.title})`))
    const reasons = live.filter((x) => (x.status === 'partial' || x.status === 'not_done') && x.report?.reason?.trim()).map((x) => `«${x.title}» ${x.status === 'partial' ? 'ناقص ماند' : 'انجام نشد'}: ${x.report!.reason!.trim()}`)
    fillEmpty(lines, 'نگرانی، مانع یا ریسک', [...issues, ...reasons].join('؛ '))
  }
  if (topicKey === 'actions') {
    const acts = live.flatMap((x) => x.report?.actions ?? []).filter((a) => a.what.trim())
    let at = 0
    acts.forEach((a, i) => {
      const row = fillEmpty(lines, `اقدام ${FA_D(i + 1)}`, a.what.trim(), at)
      if (row < 0) return
      fillEmpty(lines, 'مسئول', a.who.trim(), row + 1)
      fillEmpty(lines, 'مهلت', a.due.trim(), row + 1)
      at = row + 1
    })
  }
  return lines.join('\n')
}
