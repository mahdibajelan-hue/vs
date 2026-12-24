import type { EmployerItem, EmployerTest, EmployerTestLine, Inspection, InspectionAnalysis } from '../../types'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const num = (x: unknown) => (x == null ? null : Number(x))

export const employerItemFromRow = (r: Row): EmployerItem => ({ id: r.id, masterProjectId: r.master_project_id, materialId: r.material_id, lineNo: r.line_no ?? '', qty: Number(r.qty), source: r.source, place: r.place ?? '', deliveryDate: r.delivery_date, testNeed: r.test_need, testNote: r.test_note ?? '', clearedQty: Number(r.cleared_qty ?? 0), note: r.note ?? '', fileName: r.file_name ?? '', discrepancyId: r.discrepancy_id, createdAt: r.created_at })
export const employerTestFromRow = (r: Row): EmployerTest => ({ id: r.id, masterProjectId: r.master_project_id, testNo: r.test_no, status: r.status, kinds: r.kinds ?? [], requestedOn: r.requested_on, dueOn: r.due_on, scope: r.scope ?? '', attachments: r.attachments ?? [], workshop: r.workshop ?? '', takenOn: r.taken_on, expectedOn: r.expected_on, planNote: r.plan_note ?? '', reportNo: r.report_no ?? '', reportOn: r.report_on, reportNote: r.report_note ?? '', reportFiles: r.report_files ?? [], cost: num(r.cost), decisionNote: r.decision_note ?? '', parentId: r.parent_id, requestedBy: r.requested_by, reportedBy: r.reported_by, reportedAt: r.reported_at, decidedBy: r.decided_by, decidedAt: r.decided_at })
export const employerTestLineFromRow = (r: Row): EmployerTestLine => ({ id: r.id, testId: r.test_id, employerItemId: r.employer_item_id, qty: Number(r.qty), passed: num(r.passed), resultNote: r.result_note ?? '', action: r.action, released: Number(r.released ?? 0) })
const EMPTY: InspectionAnalysis = { summary: '', findings: '', risks: '', advice: '', verdict: '', signer: '', signerTitle: '' }
export const inspectionFromRow = (r: Row): Inspection => ({
  id: r.id, masterProjectId: r.master_project_id, reqNo: r.req_no, status: r.status, parentId: r.parent_id, poId: r.po_id,
  items: ((r.items ?? []) as Row[]).map((i) => ({ materialId: i.material_id ?? null, title: i.title ?? '', specs: i.specs ?? '', qty: Number(i.qty ?? 0), unit: i.unit ?? '' })),
  itpRef: r.itp_ref ?? '', itpClause: r.itp_clause ?? '', point: r.point, scope: r.scope ?? '', manufacturer: r.manufacturer ?? '', place: r.place ?? '', contact: r.contact ?? '', wantedOn: r.wanted_on, wantedTime: r.wanted_time ?? '', wantedDays: Number(r.wanted_days ?? 1), standards: r.standards ?? '', readyNote: r.ready_note ?? '', attachments: r.attachments ?? [], requestedBy: r.requested_by, requestedAt: r.requested_at,
  agency: r.agency ?? '', agreedOn: r.agreed_on, inspector: r.inspector ?? '', callNote: r.call_note ?? '', payer: r.payer,
  reportNo: r.report_no ?? '', visitedOn: r.visited_on, reportOn: r.report_on, result: r.result, reportNote: r.report_note ?? '', reportFiles: r.report_files ?? [],
  analysis: { ...EMPTY, ...(r.analysis ?? {}) }, analysisNo: r.analysis_no ?? '', analysisOn: r.analysis_on, analysisFile: r.analysis_file, analysedBy: r.analysed_by,
  decision: r.decision, decisionNote: r.decision_note ?? '', decidedBy: r.decided_by, decidedAt: r.decided_at,
  manDays: num(r.man_days), dayRate: num(r.day_rate), expenses: num(r.expenses), invoiceNo: r.invoice_no ?? '', paidOn: r.paid_on, log: r.log ?? [],
})
