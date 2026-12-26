import { FORM_BY_KEY } from './formCatalog'
import { computeMetrics } from './forms'
import { factorOf, linksOf } from './formLinks'
import { isRegistered } from './progress'
import type { FormMap, Report, ReportLine } from '../types'

/**
 * Executed quantities are entered only in the site minutes (صورتجلسات کارگاهی). This turns each minute's counters
 * (metres strung, joints welded, metres backfilled …) into work-report rows on the price-list rows the project linked
 * them to («تنظیمات ← اتصال صورتجلسه‌ها به فهرست‌بها»), so physical progress, the statements, cumulative figures and the
 * S-curve all read them like any daily work report. Approved rows count as approved, rows still awaiting supervision as
 * registered; rejected or returned rows count for nothing. With an employer step, a row carries the employer's decision
 * on it, so a binding step holds for the minutes too. A minute whose figures a SENT work report already copied in, or
 * whose row a sent work report of the same day and front already carries, is skipped, so nothing is counted twice; a
 * draft work report counts for nothing and so hides nothing. Pure: no row is stored. The server computes the same (095).
 */
export function formWorkRows(reports: Report[], lines: ReportLine[], maps: FormMap[]): { reports: Report[]; lines: ReportLine[] } {
  const workOf = new Map(reports.filter((r) => r.formKey === 'work' && isRegistered(r)).map((r) => [r.id, r]))
  const sent = lines.filter((l) => (l.status === 'approved' || l.status === 'pending') && workOf.has(l.reportId))
  const copied = new Set(sent.map((l) => l.sourceReportId).filter(Boolean) as string[])
  // rows typed straight into an older daily work report (before quantities moved to the site minutes) win for their day,
  // front and price-list row, so the same work is never counted twice
  const typed = new Set(sent.filter((l) => l.activityId).map((l) => { const w = workOf.get(l.reportId)!; return `${w.reportDate}|${w.front ?? ''}|${l.activityId}` }))
  const byReport = new Map<string, ReportLine[]>()
  for (const l of lines) { const a = byReport.get(l.reportId); if (a) a.push(l); else byReport.set(l.reportId, [l]) }
  const outR: Report[] = [], outL: ReportLine[] = []
  for (const r of reports) {
    if (r.formKey === 'work' || copied.has(r.id)) continue
    const f = FORM_BY_KEY[r.formKey]; if (!f?.metrics.length || !maps.some((m) => m.formKey === r.formKey)) continue
    const ls = byReport.get(r.id) ?? []
    const id = `form:${r.id}`
    let n = 0
    const add = (rows: ReportLine[], tag: string, status: 'approved' | 'pending', employer: ReportLine['employerStatus']) => {
      if (!rows.length) return
      for (const mr of computeMetrics(f, rows)) {
        if (!(mr.value > 0)) continue
        for (const map of linksOf(maps, r.formKey, mr.metric.key, mr.group)) {
          if (typed.has(`${r.reportDate}|${r.front ?? ''}|${map.activityId}`)) continue
          const qty = mr.value * factorOf(map)
          n += 1
          outL.push({ id: `${id}:${tag}:${mr.metric.key}:${mr.group}:${map.activityId}`, reportId: id, lineNo: n, activityId: map.activityId, qty, kmFrom: null, kmTo: null, location: '', note: `${f.title} ${r.reportNo}${mr.group ? ` (${mr.group})` : ''}`, detail: { fromForm: r.formKey }, status, approvedQty: status === 'approved' ? qty : null, reviewNote: '', sourceReportId: r.id, employerStatus: employer ?? null, employerQty: employer === 'approved' ? qty : null })
        }
      }
    }
    const ok = ls.filter((l) => l.status === 'approved')
    add(ok.filter((l) => !l.employerStatus), 'approved', 'approved', null)
    add(ok.filter((l) => l.employerStatus === 'approved'), 'employer', 'approved', 'approved')
    add(ok.filter((l) => l.employerStatus && l.employerStatus !== 'approved'), 'employer-no', 'approved', 'rejected')
    add(ls.filter((l) => l.status === 'pending'), 'pending', 'pending', null)
    if (n) outR.push({ ...r, id, formKey: 'work' })
  }
  return { reports: outR, lines: outL }
}
