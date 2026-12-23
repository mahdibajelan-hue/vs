/**
 * The document flow of basic design between its two parties: the list the employer approves (Rev 0, Rev 1 …), and the
 * transmittals the design consultant issues from it. The steps themselves are database functions (execution/074); this
 * holds the shapes and the small rules the pages share.
 */
import type { Answer, CStatus, Geom, Kind, Priority, Shape } from './review/reviewCore'
import type { Lang } from './review/faText'
import type { EngCycleResult, EngCycleRow, EngDocRow } from '../execution/epcTypes'
import { WT } from './words'

export interface LogEntry { at: string; name: string; act: string; note: string }
export const ACT_FA: Record<string, string> = WT({
  submit: 'ارسال برای تأیید', withdraw: 'پس گرفتن', approve: 'تأیید', return: 'برگشت برای اصلاح', revise: 'شروع بازنگری',
  issue: 'صدور', receive: 'تأیید دریافت', refuse: 'نپذیرفتن', review: 'ثبت نهایی وضعیت مدارک', propose: 'ورود وضعیت (منتظر تأیید کارفرما)', undo: 'برداشتن وضعیت مدرک',
})
// ── the list
export type ListStatus = 'draft' | 'submitted' | 'approved' | 'returned'
export interface ListItem { docId: string; docNo: string; title: string; discipline: string; weight: number }
export interface BdList { id: string; rev: number; status: ListStatus; items: ListItem[]; note: string; reason: string; submittedAt: string | null; decidedAt: string | null; log: LogEntry[] }
export interface ListDiff { added: ListItem[]; removed: ListItem[]; changed: { now: ListItem; was: ListItem }[] }
/** what a revision changes against the approved list before it */
export function listDiff(was: ListItem[], now: ListItem[]): ListDiff {
  const a = new Map(was.map((x) => [x.docId, x])), b = new Set(now.map((x) => x.docId))
  return {
    added: now.filter((x) => !a.has(x.docId)), removed: was.filter((x) => !b.has(x.docId)),
    changed: now.flatMap((x) => { const w = a.get(x.docId); return w && (w.weight !== x.weight || w.title !== x.title || w.docNo !== x.docNo) ? [{ now: x, was: w }] : [] }),
  }
}
export const listItemsOf = (docs: EngDocRow[]): ListItem[] => docs.filter((d) => d.status !== 'superseded').map((d) => ({ docId: d.id, docNo: d.docNo, title: d.title, discipline: d.discipline, weight: d.weight }))
export const sumWeight = (items: { weight: number }[]) => Math.round(items.reduce((s, x) => s + x.weight, 0) * 1e6) / 1e6

// ── transmittals
export type BdMode = 'status' | 'comments'
export interface BdTransmittal { id: string; no: number; code: string; subject: string; note: string; mode: BdMode; status: 'issued' | 'received' | 'refused' | 'withdrawn'; issuedOn: string; issuedBy: string | null; receivedOn: string | null; receivedBy: string | null; reason: string; log: LogEntry[] }
export interface BdComment {
  id: string; cycleId: string; docId: string; parentId: string | null; side: 'employer' | 'designer'; body: string; filePath: string | null; fileName: string | null; author: string | null; authorName: string; createdAt: string
  /** its official number, given when it is sent to the designer; page null = about the whole document */
  no: number | null; status: CStatus; sentAt: string | null; page: number | null; shape: Shape | null; geom: Geom | null; quote: string
  topic: string; discipline: string; kind: Kind; mandatory: boolean; priority: Priority; lang: Lang; stdRef: string; ownerName: string; dueOn: string | null
  mergedInto: string | null; conflictsWith: string | null; answerAct: Answer | null; answeredAt: string | null; closedAt: string | null; closedByName: string; waiveReason: string
}
/** where a comment of an earlier revision stands in a later one, as a person confirmed it («gone»: what it was about is not there any more) */
export interface BdPlace { commentId: string; cycleId: string; state: 'placed' | 'gone'; page: number | null; shape: Shape | null; geom: Geom | null; byName: string }
/** an expert asked to comment on one submission */
export interface BdReviewer { id: string; cycleId: string; userId: string; userName: string; discipline: string; dueOn: string | null; doneAt: string | null; note: string; /** merges the others' comments and hands the document over */ lead: boolean; /** the status proposed when done */ advice: EngCycleResult | null }
export interface TrRow { doc: EngDocRow; cycle: EngCycleRow }
export function rowsOf(id: string, docs: EngDocRow[]): TrRow[] {
  return docs.flatMap((doc) => doc.cycles.filter((c) => c.transmittalId === id).map((cycle) => ({ doc, cycle }))).sort((a, b) => (a.doc.docNo < b.doc.docNo ? -1 : 1))
}
export type TrState = 'waiting' | 'review' | 'closed' | 'refused' | 'withdrawn'
export const TR_STATE_FA: Record<TrState, string> = WT({ waiting: 'منتظر تأیید دریافت', review: 'در بررسی کارفرما', closed: 'تعیین وضعیت شد', refused: 'پذیرفته نشد', withdrawn: 'پس گرفته شد' })
export const TR_STATE_COLOR: Record<TrState, string> = { waiting: '#d97706', review: '#0284c7', closed: '#16a34a', refused: '#dc2626', withdrawn: '#64748b' }
export function trState(t: BdTransmittal, rows: TrRow[]): TrState {
  if (t.status === 'refused' || t.status === 'withdrawn') return t.status
  if (t.status === 'issued') return 'waiting'
  return rows.some((r) => r.cycle.result === 'pending') ? 'review' : 'closed'
}
const lastOf = (d: EngDocRow) => d.cycles.filter((c) => c.result !== 'withdrawn').sort((a, b) => b.seq - a.seq)[0] ?? null
/** the documents that can go into a new transmittal: in the approved list, not waiting for an answer, not finally approved (unless a changed source has reopened it) */
export const issuable = (docs: EngDocRow[], again?: Pick<Map<string, string>, 'has'>) => docs.filter((d) => { const l = lastOf(d); return d.listWeight != null && d.status !== 'superseded' && l?.result !== 'pending' && (l?.result !== 'approved' || !!again?.has(d.id)) })
/** the purpose a document is issued for by default: the final revision after «as noted», else the list's own target */
export const defaultPurpose = (d: EngDocRow) => (lastOf(d)?.result === 'approved_as_noted' ? 'IFC' : (['IFI', 'IFR', 'IFA', 'IFC'] as const).find((p) => p === d.targetIssue) ?? 'IFA')
export const RESULT_CHOICES: { k: Exclude<EngCycleResult, 'pending' | 'withdrawn'>; label: string }[] = [
  { k: 'approved', label: 'Approved — تأیید' }, { k: 'approved_as_noted', label: 'Approved as Noted — تأیید با ملاحظات' }, { k: 'commented', label: 'Commented — کامنت‌دار' }, { k: 'rejected', label: 'Rejected — ردشده' },
]
