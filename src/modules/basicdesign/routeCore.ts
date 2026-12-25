/** Who works on a document, on either side, and where its review stands. Pure; the steps are database functions (execution/082). */
import type { EngCycleResult, EngDocRow } from '../execution/epcTypes'
import { canonDiscipline } from '../engineering/lib/disciplines'
import { typeOf } from './review/library'
import type { BdComment, BdReviewer } from './bdFlow'
import { WT } from './words'

export type RouteSide = 'employer' | 'designer'
export interface Expert { side: RouteSide; discipline: string; userId: string; name: string; lead: boolean; /** still a member of that side's team */ ok: boolean }
export interface Ready { docId: string; rev: string; purpose: 'IFI' | 'IFR' | 'IFA' | 'IFC'; filePath: string; fileName: string; nativePath: string | null; nativeName: string | null; note: string; byName: string; at: string }
export interface Routing {
  experts: Expert[]; /** the disciplines asked for each kind of document, besides its own */ routes: Record<string, string[]>
  owners: Map<string, { userId: string; name: string }>; ready: Map<string, Ready>
  people: Record<RouteSide, { id: string; name: string }[]>
  mayIssue: boolean; /** one of the named persons who issue transmittals */ mayTransmit: boolean; issuers: string[]; mayReceive: boolean; /** has a sample signature in the profile */ hasSign: boolean; myTitle: string
}
export const NO_ROUTING: Routing = { experts: [], routes: {}, owners: new Map(), ready: new Map(), people: { employer: [], designer: [] }, mayIssue: false, mayTransmit: false, issuers: [], mayReceive: false, hasSign: true, myTitle: '' }
export const RESULT_ADVICE: Partial<Record<EngCycleResult, string>> = { commented: 'کامنت‌دار', rejected: 'ردشده', approved_as_noted: 'تأیید با ملاحظات', approved: 'تأیید' }

type Doc = Pick<EngDocRow, 'id' | 'docNo' | 'title' | 'discipline'>
export const mainDisc = (d: Doc) => canonDiscipline(d.discipline, d.docNo)
/** the disciplines a document goes to: its own first */
export const discsFor = (d: Doc, routes: Record<string, string[]>) => [...new Set([mainDisc(d), ...(routes[typeOf(d.docNo, d.title)] ?? [])])].filter(Boolean)
/** the disciplines that should look at a document and have nobody */
export const unmanned = (d: Doc, r: Pick<Routing, 'routes' | 'experts'>) => discsFor(d, r.routes).filter((x) => !r.experts.some((e) => e.side === 'employer' && e.discipline === x && e.ok))
/** the consultant's expert of a document: named for it, else the lead of its discipline, else its first expert */
export function ownerOf(d: Doc, r: Pick<Routing, 'owners' | 'experts'>): { userId: string; name: string } | null {
  const o = r.owners.get(d.id); if (o) return o
  const m = mainDisc(d), es = r.experts.filter((e) => e.side === 'designer' && e.discipline === m), e = es.find((x) => x.lead) ?? es[0]
  return e ? { userId: e.userId, name: e.name } : null
}
/** a consultant's expert has work on a document: it is his, or an open comment is of his discipline */
export function designerHas(uid: string, d: Doc, roots: Pick<BdComment, 'status' | 'discipline'>[], r: Pick<Routing, 'owners' | 'experts'>): boolean {
  if (ownerOf(d, r)?.userId === uid) return true
  const mine = new Set(r.experts.filter((e) => e.side === 'designer' && e.userId === uid).map((e) => e.discipline))
  return roots.some((c) => (c.status === 'open' || c.status === 'reopened') && mine.has(c.discipline))
}

export type Stage = 'receive' | 'review' | 'merge' | 'decide' | 'done'
export const STAGES: { k: Stage; fa: string }[] = WT([{ k: 'receive', fa: 'دریافت' }, { k: 'review', fa: 'بررسی کارشناسان' }, { k: 'merge', fa: 'تجمیع سرگروه' }, { k: 'decide', fa: 'تعیین وضعیت' }, { k: 'done', fa: 'ارسال به مشاور' }])
/** where the review of one submission stands; an expert past the date no longer holds it */
export function stageOf(o: { result: EngCycleResult; received: boolean; team: Pick<BdReviewer, 'lead' | 'doneAt' | 'dueOn'>[]; today: string }): Stage {
  if (o.result !== 'pending') return 'done'
  if (!o.received) return 'receive'
  const lead = o.team.find((r) => r.lead), rest = o.team.filter((r) => r !== lead)
  if (lead?.doneAt) return 'decide'
  if (rest.some((r) => !r.doneAt && (!r.dueOn || r.dueOn >= o.today))) return 'review'
  return lead ? 'merge' : 'decide'
}
