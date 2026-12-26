import type { FormMap, Report } from '../types'

/**
 * The links between a site minute's counters and the price-list rows («اتصال صورتجلسه‌ها به فهرست‌بها»), read the same way
 * wherever a quantity is counted — the server's `ex_form_basis` (095) follows the same rules.
 */
const num = (v: string) => { const t = v.trim().replace(/٫/g, '.'); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null }
/** the same group: the same text, or the same number however it was written (0.75 and 0.750) */
export const sameGroup = (a: string, b: string): boolean => { if (a === b) return true; const x = num(a), y = num(b); return x != null && y != null && x === y }

/** the rows one counter feeds: the links made for that very group (a wall thickness, a GSI class), else the links made for all groups */
export function linksOf(maps: FormMap[], formKey: string, metricKey: string, group: string): FormMap[] {
  const mine = maps.filter((m) => m.formKey === formKey && m.metricKey === metricKey)
  const own = mine.filter((m) => m.groupValue !== '' && sameGroup(m.groupValue, group))
  return own.length ? own : mine.filter((m) => m.groupValue === '')
}
export const factorOf = (m: FormMap): number => (m.factor && m.factor > 0 ? m.factor : 1)

/**
 * The reports whose figures count. A completion report («گزارش تکمیلی») starts as a full copy of the report it completes,
 * so the two must never be counted together: the completion takes its source's place once it is approved, and until then
 * only the source counts.
 */
export function countedReports(reports: Report[]): Report[] {
  if (!reports.some((r) => r.completionOf)) return reports
  const replaced = new Set(reports.filter((r) => r.completionOf && r.status === 'approved').map((r) => r.completionOf as string))
  return reports.filter((r) => !replaced.has(r.id) && (!r.completionOf || r.status === 'approved')).map((r) => (r.completionOf ? { ...r, completionOf: null } : r))
}
