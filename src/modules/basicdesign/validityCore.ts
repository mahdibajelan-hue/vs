/**
 * Technical validity of a document, beside its approval: whether an Approved document still agrees with the sources it was
 * made from. Pure; the steps are database functions (execution/083). Nothing here turns a document valid or invalid.
 */
import type { EngCycleRow, EngDocRow } from '../execution/epcTypes'
import { WT } from './words'

export type Outcome = 'none' | 'next_rev' | 'revise'
export type Cause = 'employer' | 'consultant' | 'new_data'
export type SrcKind = 'letter' | 'vendor' | 'standard' | 'other'
export interface ExtSource { id: string; title: string; kind: SrcKind; rev: string; ver: number; changed: string; at: string; byName: string }
/** a document took something from a source: one way; `seq` is the submission of the source it stands on */
export interface DocLink { id: string; docId: string; sourceDoc: string | null; sourceId: string | null; seq: number; rev: string; topic: string }
export interface LogLine { at: string; name: string; act: string; note: string }
export interface Reval {
  id: string; docId: string; sourceDoc: string | null; sourceId: string | null; fromRev: string; toRev: string; toCycle: string | null; changed: string
  status: 'open' | 'assessed' | 'closed' | 'carry' | 'revise'; outcome: Outcome | null; reason: string; cause: Cause | null; assessedName: string; assessedAt: string | null; confirmedName: string; confirmedAt: string | null; note: string
  dueOn: string | null; openedAt: string; mayConfirm: boolean; log: LogLine[]
}
export interface Validity { sources: ExtSource[]; links: DocLink[]; basis: Map<string, { name: string; at: string; log: LogLine[] }>; revals: Reval[]; stops: Map<string, { reason: string; name: string; at: string }>; stopLog: (LogLine & { docId: string })[] }
export const NO_VALIDITY: Validity = { sources: [], links: [], basis: new Map(), revals: [], stops: new Map(), stopLog: [] }

export type VState = 'valid' | 'unassessed' | 'review' | 'needs_revision' | 'revising' | 'stopped'
export const V_ORDER: VState[] = ['stopped', 'needs_revision', 'review', 'revising', 'unassessed', 'valid']
export const V_FA: Record<VState, string> = { valid: 'معتبر', unassessed: 'ارزیابی‌نشده', review: 'نیازمند بررسی اثر', needs_revision: 'نیازمند ویرایش', revising: 'در حال بازبینی', stopped: 'کاربرد متوقف' }
export const V_COLOR: Record<VState, string> = { valid: '#16a34a', unassessed: '#64748b', review: '#d97706', needs_revision: '#ea580c', revising: '#0284c7', stopped: '#dc2626' }
export const OUTCOME_FA: Record<Outcome, string> = { none: 'بی‌اثر', next_rev: 'اثر جزئی؛ اصلاح در ویرایش بعدی', revise: 'نیازمند ویرایش' }
export const CAUSE_FA: Record<Cause, string> = WT({ employer: 'تغییر خواستهٔ کارفرما', consultant: 'خطا یا اصلاح مشاور', new_data: 'دادهٔ تازه (سازنده، زمین، استاندارد)' })
export const KIND_FA: Record<SrcKind, string> = { letter: 'نامه یا ابلاغ', vendor: 'مدرک سازنده', standard: 'استاندارد', other: 'سایر' }

type Doc = Pick<EngDocRow, 'id' | 'cycles' | 'status'>
const live = (d: Pick<EngDocRow, 'cycles'>) => d.cycles.filter((c) => c.result !== 'withdrawn').sort((a, b) => a.seq - b.seq)
export const approvedCycle = (d: Pick<EngDocRow, 'cycles'>): EngCycleRow | null => [...live(d)].reverse().find((c) => c.result === 'approved') ?? null
const srcOf = (x: { sourceDoc: string | null; sourceId: string | null }) => x.sourceDoc ?? x.sourceId ?? ''
/** null: not approved yet, so the question does not arise */
export function stateOf(d: Doc, v: Validity): VState | null {
  const ok = approvedCycle(d); if (!ok && d.status !== 'approved') return null
  if (v.stops.has(d.id)) return 'stopped'
  const cs = live(d), last = cs[cs.length - 1]
  if (ok && last && last.result !== 'approved') return 'revising'
  const mine = v.revals.filter((r) => r.docId === d.id)
  if (mine.some((r) => r.status === 'revise')) return 'needs_revision'
  if (mine.some((r) => r.status === 'open' || r.status === 'assessed')) return 'review'
  return v.basis.has(d.id) ? 'valid' : 'unassessed'
}
/** approved documents that may be sent again, and since when */
export const reopened = (v: Validity) => { const m = new Map<string, string>(); for (const r of v.revals) if (r.status === 'revise' && r.confirmedAt) { const on = new Date(r.confirmedAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' }), had = m.get(r.docId); if (!had || on < had) m.set(r.docId, on) } return m }
/** the approved state of a source now: its latest approved submission, or the version of an outside one */
export function sourceNow(l: Pick<DocLink, 'sourceDoc' | 'sourceId'>, docs: Map<string, EngDocRow>, v: Validity): { seq: number; rev: string } | null {
  if (l.sourceId) { const s = v.sources.find((x) => x.id === l.sourceId); return s ? { seq: s.ver, rev: s.rev } : null }
  const d = docs.get(l.sourceDoc!), c = d && approvedCycle(d); return c ? { seq: c.seq, rev: c.rev } : null
}
/** links whose source has an approved revision newer than the one the document stands on */
export const staleLinks = (docId: string, docs: Map<string, EngDocRow>, v: Validity) => v.links.filter((l) => l.docId === docId && (sourceNow(l, docs, v)?.seq ?? 0) > l.seq)
/** not official yet: a newer revision of a source is with the employer now */
export const coming = (docs: Map<string, EngDocRow>, v: Validity): { source: EngDocRow; rev: string; docs: string[] }[] => {
  const by = new Map<string, string[]>()
  for (const l of v.links) { const s = l.sourceDoc ? docs.get(l.sourceDoc) : null, t = docs.get(l.docId); if (!s || !t || !approvedCycle(t)) continue; const last = live(s).pop(); if (last?.result === 'pending' && last.seq > l.seq) by.set(s.id, [...(by.get(s.id) ?? []), t.docNo]) }
  return [...by].map(([id, ds]) => ({ source: docs.get(id)!, rev: live(docs.get(id)!).pop()!.rev, docs: ds.sort() }))
}
/** the revision of a source a document was most likely made from: the latest one sent by the day the document was last sent */
export function likelySeq(d: EngDocRow, source: EngDocRow): number | null {
  const mine = live(d).pop(), cs = live(source); if (!cs.length) return null
  if (!mine) return (approvedCycle(source) ?? cs[cs.length - 1]).seq
  return ([...cs].reverse().find((c) => c.submittedOn <= mine.submittedOn) ?? cs[0]).seq
}
/** an AFD copy older than the approval it should carry */
export const afdBehind = (d: Pick<EngDocRow, 'cycles' | 'afd'>): boolean => { const ok = live(d).filter((c) => c.result === 'approved'), a = [...d.afd].reverse().find((x) => !x.voidedAt), c = ok[ok.length - 1]; return ok.length > 1 && !!a && a.rev !== c.rev && a.uploadedAt.slice(0, 10) <= c.resultOn! }
export const sameSource = srcOf
