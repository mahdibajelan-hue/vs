import { faDate, faNum } from './fmt'
import { inspectionMoves, stageOf } from './thirdParty.ts'
import type { Inquiry, EmployerTest, Inspection, ItemStage, MtlChange, MtlDiscrepancy, MtlQuote, MtlTxn, Requisition, RequisitionSigner, StageDef } from '../../types'

export type TaskKind = 'stage_decide' | 'stage_fix' | 'stage_do' | 'sign' | 'discrepancy' | 'change' | 'txn' | 'test' | 'inquiry' | 'inspection' | 'dossier' | 'count' | 'record'
export interface MyTask {
  id: string
  kind: TaskKind
  title: string
  sub: string
  /** where the person goes to do it */
  go: { tab: string; sub?: string; record?: { type: 'risk' | 'issue'; id: string }; /** the file of the goods to open there */ dossier?: string }
  /** days overdue / waiting (0 = not late) and a coarse urgency for ordering */
  late: number
  urgent: boolean
}

export const TASK_KIND_LABEL_FA: Record<TaskKind, string> = { dossier: 'پروندهٔ کیفی کالا', stage_decide: 'تأیید مرحله', stage_fix: 'اصلاح مرحلهٔ ردشده', stage_do: 'مرحلهٔ من', sign: 'امضای مجوز خروج', discrepancy: 'مغایرت', change: 'تأیید مقدار یا قیمت', txn: 'تأیید تراکنش', count: 'انبارگردانی', test: 'تست کالای کارفرما', inquiry: 'استعلام انبار کارفرما', inspection: 'بازرسی شخص ثالث', record: 'ریسک و مسئله' }

const day = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000)

export interface TaskInput {
  uid: string | null
  today: string
  can: (action: string) => boolean
  stages: ItemStage[]
  defs: Map<string, StageDef>
  /** item name / package code of a stage */
  stageLabel: (s: ItemStage) => { item: string; pkg: string }
  discrepancies: MtlDiscrepancy[]
  discLabel: (d: MtlDiscrepancy) => string
  changes: MtlChange[]
  changeLabel: (c: MtlChange) => string
  /** prices waiting for the employer */
  quotes?: MtlQuote[]
  quoteLabel?: (q: MtlQuote) => string
  txns: MtlTxn[]
  txnLabel: (t: MtlTxn) => string
  requisitions: Requisition[]
  signers: RequisitionSigner[]
  /** test, overhaul and repair of the goods of the employer */
  tests?: EmployerTest[]
  inspections?: Inspection[]
  /** what waits for this person in the files of the goods, as the server lists it (mtl_dossier_tasks) */
  dossiers?: { id: string; title: string; body: string; at: string; dossier: string }[]
  /** letters to the employer's stores */
  inquiries?: Inquiry[]
  /** stocktaking: what this person can do on each open count */
  counts?: { id: string; number: string; store: string; party: string; turn: 'count' | 'keeper' | 'review' }[]
  records: { id: string; type: 'risk' | 'issue'; title: string; due: string | null }[]
}

/** Everything that waits for this person in the module, newest-urgent first. Nothing here is a to-do list kept by hand: each task disappears when the underlying record moves on. */
export function buildMyTasks(a: TaskInput): MyTask[] {
  const out: MyTask[] = []
  if (!a.uid) return out
  const myTurn = (s: ItemStage, d: StageDef | undefined) => !!d && (d.reviewLevel === 'employer' ? a.can('approve_stage') : d.reviewLevel === 'both' ? (s.status === 'submitted' ? a.can('review_stage') : a.can('approve_stage')) : a.can('review_stage') || a.can('approve_stage')) && s.submittedBy !== a.uid
  for (const s of a.stages) {
    if (!s.applicable) continue
    const d = a.defs.get(s.stageKey)
    const l = a.stageLabel(s)
    if ((s.status === 'submitted' || s.status === 'reviewed') && myTurn(s, d)) {
      const w = s.submittedAt ? day(a.today, s.submittedAt.slice(0, 10)) : 0
      out.push({ id: `sd:${s.id}`, kind: 'stage_decide', title: `${d?.title ?? 'مرحله'} — ${l.item}`, sub: `بسته ${l.pkg} · در انتظار تصمیم شما${w > 0 ? ` از ${faNum(w, 0)} روز پیش` : ''}`, go: { tab: 'myTasks', sub: 'inbox' }, late: Math.max(0, w - 7), urgent: w > 7 })
    } else if (s.status === 'rejected' && (s.submittedBy === a.uid || s.responsible === a.uid)) {
      out.push({ id: `sf:${s.id}`, kind: 'stage_fix', title: `${d?.title ?? 'مرحله'} — ${l.item}`, sub: `ردشده: ${s.rejectReason || 'بدون توضیح'} · اصلاح و ارسال مجدد`, go: { tab: 'packages', sub: 'packages' }, late: 0, urgent: true })
    } else if (s.responsible === a.uid && (s.status === 'pending')) {
      const late = s.plannedDate && s.plannedDate < a.today ? day(a.today, s.plannedDate) : 0
      out.push({ id: `sm:${s.id}`, kind: 'stage_do', title: `${d?.title ?? 'مرحله'} — ${l.item}`, sub: `بسته ${l.pkg}${s.plannedDate ? ` · برنامه ${faDate(s.plannedDate)}` : ''}${late ? ` · ${faNum(late, 0)} روز عقب` : ''}`, go: { tab: 'packages', sub: 'packages' }, late, urgent: late > 0 })
    }
  }
  for (const r of a.requisitions) {
    if (r.status !== 'awaiting_signatures') continue
    const sg = a.signers.filter((x) => x.requisitionId === r.id).sort((x, y) => x.sort - y.sort)
    const next = sg.find((x) => x.decision !== 'approved')
    if (next && next.userId === a.uid && next.decision === 'pending') out.push({ id: `rq:${r.id}`, kind: 'sign', title: `مجوز خروج ${r.number} — ${r.facility || 'بدون محل'}`, sub: `نوبت امضای شما${r.neededBy ? ` · نیاز تا ${faDate(r.neededBy)}` : ''}`, go: { tab: 'stock', sub: 'vouchers' }, late: r.neededBy && r.neededBy < a.today ? day(a.today, r.neededBy) : 0, urgent: !!r.neededBy && r.neededBy <= a.today })
  }
  for (const d of a.discrepancies) if (d.responsible === a.uid && (d.status === 'open' || d.status === 'in_review')) {
    const late = d.dueDate && d.dueDate < a.today ? day(a.today, d.dueDate) : 0
    out.push({ id: `dc:${d.id}`, kind: 'discrepancy', title: a.discLabel(d), sub: `مسئول تعیین تکلیف${d.dueDate ? ` · مهلت ${faDate(d.dueDate)}` : ''}`, go: { tab: 'mto', sub: 'discrepancy' }, late, urgent: late > 0 })
  }
  if (a.can('review_change') || a.can('approve_change')) for (const c of a.changes) if (c.status === 'requested' && c.requestedBy !== a.uid) out.push({ id: `ch:${c.id}`, kind: 'change', title: a.changeLabel(c), sub: `درخواست تغییر در انتظار تصمیم${c.reason ? ` · ${c.reason}` : ''}`, go: { tab: 'mto', sub: 'discrepancy' }, late: 0, urgent: false })
  if (a.can('approve_change')) for (const q of a.quotes ?? []) if (q.submittedBy !== a.uid) out.push({ id: `qu:${q.id}`, kind: 'change', title: a.quoteLabel?.(q) ?? '', sub: 'قیمت پیمانکار برای خرید جدید در انتظار تصمیم کارفرما', go: { tab: 'mto', sub: 'register' }, late: 0, urgent: false })
  if (a.can('approve_txn')) for (const t of a.txns) if (t.status === 'pending' && t.createdBy !== a.uid) out.push({ id: `tx:${t.id}`, kind: 'txn', title: a.txnLabel(t), sub: 'ضایعات یا تعدیل در انتظار تأیید', go: { tab: 'stock', sub: 'vouchers' }, late: 0, urgent: false })
  for (const t of a.tests ?? []) {
    const doing = t.status === 'requested' || t.status === 'taken'
    if (doing ? !(a.can('submit_stage') || a.can('edit_packages')) : t.status !== 'reported' || t.reportedBy === a.uid || !(a.can('decide_discrepancy') || a.can('sync'))) continue
    const late = doing && t.dueOn && t.dueOn < a.today ? day(a.today, t.dueOn) : 0
    out.push({ id: `et:${t.id}`, kind: 'test', title: `درخواست تست ${t.testNo}`, sub: `${t.status === 'requested' ? 'کالا را به کارگاه تعمیر تحویل دهید' : t.status === 'taken' ? 'گزارش تست را ثبت کنید' : 'گزارش رسیده؛ تصمیم بگیرید'}${t.dueOn && doing ? ` · مهلت ${faDate(t.dueOn)}` : ''}`, go: { tab: 'mto', sub: 'tests' }, late, urgent: late > 0 })
  }
  for (const i of a.inquiries ?? []) {
    if (i.status === 'draft' ? !a.can('approve_change') : i.status !== 'sent' || !(a.can('decide_discrepancy') || a.can('approve_change'))) continue
    const late = i.status === 'sent' && i.replyBy && i.replyBy < a.today ? day(a.today, i.replyBy) : 0
    out.push({ id: `iq:${i.id}`, kind: 'inquiry', title: `استعلام از انبار کارفرما ${i.letterNo}`.trim(), sub: i.status === 'draft' ? 'پیش‌نویس نامه منتظر بررسی و صدور است' : `پاسخ انبار را ثبت کنید${i.replyBy ? ` · مهلت ${faDate(i.replyBy)}` : ''}`, go: { tab: 'mto', sub: 'inquiry' }, late, urgent: late > 0 })
  }
  for (const x of a.dossiers ?? []) { const w = Math.max(0, day(a.today, x.at.slice(0, 10))); out.push({ id: x.id, kind: 'dossier', title: x.title, sub: x.body, go: { tab: 'make', sub: 'dossiers', dossier: x.dossier }, late: Math.max(0, w - 7), urgent: w > 7 }) }
  for (const i of a.inspections ?? []) {
    if (i.dossierId) continue // it waits in the file of the goods
    // only the one whose turn it is: a later correction or the cost is not a task
    const next = inspectionMoves(i, a.can, a.uid)[0], mine = { requested: 'assign', returned: 'edit', assigned: 'report', reported: 'analyse', analysed: 'decide' } as Record<string, string>
    if (next === 'attend' && i.attend == null && (i.agreedOn ?? '') >= a.today) { out.push({ id: `tp:${i.id}`, kind: 'inspection', title: `بازرسی ${i.reqNo} — ${i.manufacturer}`, sub: 'رونوشت جهت اطلاع · اگر می‌خواهید در بازرسی شرکت کنید اعلام کنید', go: { tab: 'track', sub: 'inspections' }, late: 0, urgent: false }); continue }
    if (!next || mine[i.status] !== next) continue
    const at = i.status === 'assigned' ? i.agreedOn : null, late = at && at < a.today ? day(a.today, at) : 0
    if (i.status === 'assigned' && !late) continue
    out.push({ id: `tp:${i.id}`, kind: 'inspection', title: `بازرسی ${i.reqNo} — ${i.manufacturer}`, sub: stageOf(i).label + (late ? ` · گزارش ${faNum(late, 0)} روز پس از بازرسی نرسیده` : ''), go: { tab: 'track', sub: 'inspections' }, late, urgent: late > 0 })
  }
  for (const c of a.counts ?? []) out.push({ id: `cn:${c.id}`, kind: 'count', title: `انبارگردانی ${c.number} — ${c.store}`, sub: c.turn === 'count' ? 'شمارش باز است' : 'نوبت امضای شما', go: { tab: 'stock', sub: 'count' }, late: 0, urgent: false })
  for (const r of a.records) out.push({ id: `rc:${r.id}`, kind: 'record', title: r.title, sub: `${r.type === 'risk' ? 'ریسک' : 'مسئله'} مرتبط با متریال · شما مسئول آن هستید${r.due ? ` · مهلت ${faDate(r.due)}` : ''}`, go: { tab: 'dashboard', record: { type: r.type, id: r.id } }, late: r.due && r.due < a.today ? day(a.today, r.due) : 0, urgent: !!r.due && r.due < a.today })
  return out.sort((x, y) => Number(y.urgent) - Number(x.urgent) || y.late - x.late || x.title.localeCompare(y.title, 'fa'))
}
