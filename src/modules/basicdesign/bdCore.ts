/**
 * The money side of basic design, shared by its pages: how the contract amount is broken down over the documents and the
 * steps of each document. The statements themselves are computed by the database (supabase/execution/073, ex_bd_compute)
 * — the breakdown here follows the same order and rounding, so the two always show the same amounts.
 */
import type { EngDocRow } from '../execution/epcTypes'

export type Credits = { first: number; later: number; noted: number; approved: number }
export const DEFAULT_CREDITS: Credits = { first: 60, later: 70, noted: 80, approved: 100 }
export interface BdContract {
  projectId: string; contractNo: string; title: string; consultant: string
  signedOn: string | null; startOn: string | null; endOn: string | null
  amount: number; credits: Credits; advanceAmount: number
  advPct: number; retPct: number; insPct: number; taxPct: number; vatPct: number
  locked: boolean; note: string
}
export const emptyContract = (projectId: string): BdContract => ({ projectId, contractNo: '', title: '', consultant: '', signedOn: null, startOn: null, endOn: null, amount: 0, credits: DEFAULT_CREDITS, advanceAmount: 0, advPct: 0, retPct: 0, insPct: 0, taxPct: 0, vatPct: 0, locked: false, note: '' })

export type BdStatus = 'draft' | 'submitted' | 'approved' | 'rejected' | 'void'
export const BD_STATUS_FA: Record<BdStatus, string> = { draft: 'پیش‌نویس', submitted: 'ارسال‌شده، در انتظار تأیید', approved: 'تأییدشده', rejected: 'برگشت برای اصلاح', void: 'باطل' }
export const BD_STATUS_COLOR: Record<BdStatus, string> = { draft: '#64748b', submitted: '#0ea5e9', approved: '#16a34a', rejected: '#ef4444', void: '#94a3b8' }
export interface BdTotals { cum: number; prev: number; this: number; advance: number; retention: number; insurance: number; tax: number; vat: number; payable: number }
export type BdTerms = Pick<BdContract, 'contractNo' | 'title' | 'consultant' | 'amount' | 'credits' | 'advPct' | 'retPct' | 'insPct' | 'taxPct' | 'vatPct'>
export type BdStep = 'none' | 'first' | 'later' | 'noted' | 'approved' | 'no_afd' | 'removed'
export const STEP_FA: Record<BdStep, string> = { none: 'ارسال نشده', first: 'ارسال اول', later: 'ارسال بعدی', noted: 'تأیید با ملاحظات', approved: 'تأیید نهایی + AFD', no_afd: 'تأیید نهایی، بدون AFD', removed: 'حذف‌شده از فهرست' }
export interface BdLine { docId: string; pos: number; docNo: string; title: string; discipline: string; rev: string; weight: number; share: number; amount: number; step: BdStep; pct: number; cumAmount: number; prevAmount: number }
export interface BdStatement {
  id: string; projectId: string; no: number; cutoff: string; prevCutoff: string | null; status: BdStatus
  terms: BdTerms; totals: BdTotals; note: string; rejectReason: string
  createdAt: string; submittedAt: string | null; approvedAt: string | null
}
export interface BdPreview { cutoff: string; prevCutoff: string | null; prevNo: number | null; terms: BdTerms; totals: BdTotals; lines: BdLine[] }

export interface Slice { doc: EngDocRow; share: number; amount: number }
/** the contract amount over the live documents by weight; cumulative rounding, so the amounts add up to it to the rial */
export function breakdown(docs: EngDocRow[], amount: number): Slice[] {
  const live = docs.filter((d) => d.status !== 'superseded' && d.weight > 0).sort((a, b) => (a.docNo < b.docNo ? -1 : a.docNo > b.docNo ? 1 : a.id < b.id ? -1 : 1))
  const tw = live.reduce((s, d) => s + d.weight, 0)
  let cw = 0
  return live.map((doc) => {
    const from = Math.round((amount * cw) / tw); cw += doc.weight
    return { doc, share: doc.weight / tw, amount: Math.round((amount * cw) / tw) - from }
  })
}
/** what each step adds to the payment, in percent of the document's amount */
export const stepShares = (c: Credits): { key: keyof Credits; label: string; add: number; cum: number }[] => [
  { key: 'first', label: 'ارسال اول (Rev A)', add: c.first, cum: c.first },
  { key: 'later', label: 'ارسال‌های بعدی', add: c.later - c.first, cum: c.later },
  { key: 'noted', label: 'تأیید با ملاحظات', add: c.noted - c.later, cum: c.noted },
  { key: 'approved', label: 'تأیید نهایی + AFD', add: c.approved - c.noted, cum: c.approved },
]
/** a problem with the stage percents, or '' */
export function creditsError(c: Credits): string {
  const o = [c.first, c.later, c.noted, c.approved]
  if (o.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) return 'هر درصد باید بین ۰ تا ۱۰۰ باشد.'
  if (o.some((v, i) => i > 0 && v < o[i - 1])) return 'درصد تجمعی هر مرحله نباید از مرحلهٔ پیش کمتر باشد.'
  return c.approved === 100 ? '' : 'تأیید نهایی همراه AFD باید ۱۰۰٪ باشد.'
}
export function groupBy<T>(rows: T[], key: (r: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>()
  for (const r of rows) { const k = key(r) || 'بدون رشته'; const a = m.get(k); if (a) a.push(r); else m.set(k, [r]) }
  return [...m].sort((a, b) => a[0].localeCompare(b[0]))
}
/** the summary rows of a statement, for the screen, the paper and Excel */
export function totalRows(t: BdTotals, c: BdTerms): { label: string; rate: number | null; value: number; kind?: 'sum' | 'key' }[] {
  const rows: { label: string; rate: number | null; value: number; kind?: 'sum' | 'key' }[] = [
    { label: 'کارکرد تجمعی تا پایان تاریخ مبنا', rate: null, value: t.cum },
    { label: 'کسر می‌شود: کارکرد تجمعی صورت‌وضعیت تأییدشدهٔ قبلی', rate: null, value: 0 - t.prev },
    { label: 'مبلغ این صورت‌وضعیت (ناخالص)', rate: null, value: t.this, kind: 'sum' },
  ]
  const ded: [string, number, number][] = [['کسر پیش‌پرداخت', c.advPct, t.advance], ['کسر حسن انجام کار', c.retPct, t.retention], ['کسر بیمه', c.insPct, t.insurance], ['کسر مالیات', c.taxPct, t.tax]]
  for (const [label, rate, v] of ded) if (rate > 0 || v) rows.push({ label, rate, value: 0 - v })
  if (c.vatPct > 0 || t.vat) rows.push({ label: 'مالیات بر ارزش افزوده (اضافه می‌شود)', rate: c.vatPct, value: t.vat })
  rows.push({ label: 'خالص قابل پرداخت', rate: null, value: t.payable, kind: 'key' })
  return rows
}
