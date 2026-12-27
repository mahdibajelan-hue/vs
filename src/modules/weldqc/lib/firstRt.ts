/**
 * The project's weld repair rate as the quality module counts it — welds whose first radiography was not accepted ÷ welds
 * with a first radiography — read light, for the pages of other modules (health centre). Same rows, same chain as the
 * quality desk: films interpreted there and the site's radiography minutes.
 */
import { supabase } from '../../../lib/supabaseClient'
import { allPages } from '../../../lib/pages'
import { firstRtOf, type FirstRt } from './analytics'
import type { Verdict } from './rules'

export async function loadFirstRt(projectId: string): Promise<FirstRt> {
  const reports = await allPages<{ id: string; form_key: string; report_date: string; report_no: string; status: string }>((a, b) => supabase.from('ex_reports')
    .select('id, form_key, report_date, report_no, status').eq('project_id', projectId).in('form_key', ['rt_report', 'weld_repair']).order('id').range(a, b))
  const evals = await allPages<{ weld_id: string; round: number; overall_status: Verdict; evaluated_at: string; signed_at: string | null }>((a, b) => supabase.from('wq_evaluations')
    .select('weld_id, round, overall_status, evaluated_at, signed_at').eq('project_id', projectId).order('id').range(a, b))
  const rep = new Map(reports.filter((r) => r.status !== 'rejected').map((r) => [r.id, r]))
  const rows: Parameters<typeof firstRtOf>[0] = []
  for (let after: string | null = null; rep.size;) {
    const r: { data: unknown; error: unknown } = await supabase.rpc('wq_weld_lines', { p_project: projectId, p_after: after })
    if (r.error) throw r.error
    const d = (r.data ?? []) as [string, string, string, string, number | null, Record<string, unknown>][]
    for (const [, weldId, reportId, status, , detail] of d) {
      const p = rep.get(reportId); if (!p || status === 'rejected') continue
      rows.push({ weldId, formKey: p.form_key, row: { date: String(p.report_date ?? ''), reportId, reportNo: String(p.report_no ?? ''), approved: p.status === 'approved', detail: detail ?? {} } })
    }
    if (d.length < 4000) break
    after = d[d.length - 1][0]
  }
  return firstRtOf(rows, evals.map((e) => ({ weldId: e.weld_id, round: Number(e.round) || 0, overall: e.overall_status, at: String(e.evaluated_at ?? ''), signed: !!e.signed_at })))
}
