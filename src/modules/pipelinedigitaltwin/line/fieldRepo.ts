import { supabase } from '../../../lib/supabaseClient'
import { groundDone, loweringSpans } from '../../execution/lib/groundWork'
import { routeSpans } from '../../execution/lib/earthworks'
import { JOINT_FORMS, placeJoints, weldedSpans, type FormRow } from './fieldJoints'
import { dayOf, type Field, type Span } from './lineModel'

const FORMS = ['route', 'string', 'trench', 'lowering', 'backfill']
type Row = { id: string; report_id: string; status: string; detail: Record<string, unknown> | null; ex_reports: { form_key: string; report_no: string | null; report_date: string; status: string } }
const num = (v: unknown) => { const x = Number(v); return v === '' || v == null || !Number.isFinite(x) ? null : x }

const SENT = '(draft,incomplete,rejected)'
/** every row of these forms whose minute is sent, page by page; `cols` = the parts of the row that are needed */
async function rowsOf<R>(projectId: string, forms: string[], cols: string): Promise<R[]> {
  const rows: R[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('ex_report_lines').select(`id, ${cols}, ex_reports!ex_report_lines_report_id_fkey!inner(form_key, report_no, report_date, status)`)
      .eq('ex_reports.project_id', projectId).in('ex_reports.form_key', forms).not('ex_reports.status', 'in', SENT).order('id').range(from, from + 999)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as R[]))
    if (!data || data.length < 1000) return rows
  }
}
/** the few fields of a joint row that the twin reads: a coating row alone carries fifty */
const KEYS = ['sec', 'weldNo', 'jointNo', 'pipeNo', 'pipeNo2', 'km', 'result', 'repairDone'], TEST_KEYS = ['sec', 'weldNo', 'jointNo', 'result', 'adhPipeOk', 'adhMainOk', 'appearance', 'holVolt', 'holAction']
type JointRowIn = Record<string, unknown> & { status: string; ex_reports: { form_key: string; report_date: string } }
async function jointRows(projectId: string): Promise<FormRow[]> {
  const all = await Promise.all(JOINT_FORMS.map((form) => rowsOf<JointRowIn>(projectId, [form], ['status', ...(form === 'bond_test' ? TEST_KEYS : KEYS).map((k) => `${k}:detail->>${k}`)].join(', '))))
  return all.flat().filter((r) => r.status !== 'rejected').map((r) => ({ form: r.ex_reports.form_key, date: r.ex_reports.report_date, detail: r }))
}

/**
 * The works the site minutes of the execution module place on the line, read only. A minute counts once it is sent (drafts,
 * incomplete and rejected ones do not), as everywhere in that module. Someone without access to it simply gets no rows.
 * Ground works carry their kilometres; welding, radiography and coating are by joint and are placed by the joint's pipes.
 */
export async function loadField(projectId: string, startKm: number): Promise<Field> {
  const [rows, welds] = await Promise.all([rowsOf<Row>(projectId, FORMS, 'report_id, status, detail'), jointRows(projectId)])
  const lines = rows.map((r) => ({ id: r.id, reportId: r.report_id, status: r.status, detail: r.detail ?? {} }))
  const reports = [...new Map(rows.map((r) => [r.report_id, { id: r.report_id, formKey: r.ex_reports.form_key, reportDate: r.ex_reports.report_date, status: r.ex_reports.status, reportNo: r.ex_reports.report_no ?? undefined }])).values()]
  const form = new Map(reports.map((r) => [r.id, r])), span = (from: number, to: number, date: string): Span => ({ from: from - startKm, to: to - startKm, day: dayOf(date) })
  const of = (key: string) => lines.filter((l) => l.status !== 'rejected' && form.get(l.reportId)?.formKey === key)
  const ground = groundDone(lines, reports).filter((g) => !g.rejected)
  const trench = of('trench').flatMap((l) => { const a = num(l.detail.kmFrom), b = num(l.detail.kmTo); return a == null || b == null || a === b ? [] : [{ from: Math.min(a, b), to: Math.max(a, b), date: form.get(l.reportId)!.reportDate, rock: num(l.detail.rockPct) ?? 0 }] })
  const { joints, unplaced } = placeJoints(welds, of('string').map((l) => ({ pipeNo: l.detail.pipeNo, km: l.detail.km, lengthM: l.detail.lengthM })), startKm)
  return {
    joints, unplaced, welded: weldedSpans(joints),
    graded: routeSpans(lines, reports, '9999-12-31').map((s) => span(s.from, s.to, s.date)),
    strung: of('string').flatMap((l) => { const km = num(l.detail.km); return km == null || km <= 0 ? [] : [span(km, km + (num(l.detail.lengthM) || 12) / 1000, form.get(l.reportId)!.reportDate)] }),
    dug: trench.map((t) => span(t.from, t.to, t.date)),
    lowered: loweringSpans(lines, reports).map((s) => span(s.from, s.to, s.date)),
    filled: ground.filter((g) => g.layer === 'backfill').map((s) => span(s.from, s.to, s.date)),
    bund: ground.filter((g) => g.layer === 'bund').map((s) => span(s.from, s.to, s.date)),
    soft: trench.filter((t) => t.rock < 10).map((t) => ({ from: t.from - startKm, to: t.to - startKm })),
  }
}
