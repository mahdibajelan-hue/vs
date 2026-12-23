/** Figures of the document review for managers. Pure: documents and comments in, rows out. */
import type { EngDocRow } from '../../execution/epcTypes'
import { daysBetween } from '../../execution/lib/periods'
import type { BdComment } from '../bdFlow'
import { typeOf } from './library'
import { isDone, isLive } from './reviewCore'

export type StatComment = Pick<BdComment, 'id' | 'docId' | 'cycleId' | 'parentId' | 'side' | 'status' | 'sentAt' | 'mandatory' | 'priority' | 'discipline' | 'kind' | 'topic' | 'dueOn' | 'answeredAt' | 'closedAt' | 'createdAt' | 'body'> & { projectId: string }
export type GroupBy = 'discipline' | 'type' | 'project' | 'consultant' | 'kind'
export interface ReviewRow { key: string; docs: number; total: number; mandatory: number; advisory: number; open: number; answered: number; done: number; late: number; critical: number; again: number; replyDays: number | null; closeDays: number | null; doneRate: number | null }
export interface DocRow { doc: EngDocRow; rounds: number; rev: string; open: number; answered: number; mandatoryOpen: number; critical: number; late: number; ready: 'approved' | 'ready' | 'blocked' | 'review' | 'none' }
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null)
const day = (t: string) => t.slice(0, 10)

export function reviewStats(docs: EngDocRow[], comments: StatComment[], today: string, by: GroupBy, nameOf: { project: (id: string) => string; consultant: (projectId: string) => string; discipline: (d: EngDocRow, c: StatComment) => string }) {
  const doc = new Map(docs.map((d) => [d.id, d])), roots = comments.filter((c) => !c.parentId && c.sentAt && doc.has(c.docId))
  // returned for correction: the employer's remarks that reopened a comment are counted by the comment, once per return
  const returns = new Map<string, number>(); for (const c of comments) if (c.parentId && c.side === 'employer' && c.sentAt) returns.set(c.parentId, (returns.get(c.parentId) ?? 0) + 1)
  const row = (key: string, cs: StatComment[]): ReviewRow => {
    const n = (f: (c: StatComment) => boolean) => cs.filter(f).length, open = n((c) => c.status === 'open' || c.status === 'reopened'), done = n((c) => isDone(c.status))
    return { key, docs: new Set(cs.map((c) => c.docId)).size, total: cs.length, mandatory: n((c) => c.mandatory), advisory: n((c) => !c.mandatory), open, answered: n((c) => c.status === 'answered'), done, late: n((c) => (c.status === 'open' || c.status === 'reopened') && !!c.dueOn && c.dueOn < today),
      critical: n((c) => c.priority === 'critical' && isLive(c.status)), again: n((c) => c.status === 'reopened' || (returns.get(c.id) ?? 0) > 1), replyDays: avg(cs.filter((c) => c.answeredAt).map((c) => Math.max(0, daysBetween(day(c.sentAt!), day(c.answeredAt!))))), closeDays: avg(cs.filter((c) => c.closedAt).map((c) => Math.max(0, daysBetween(day(c.sentAt!), day(c.closedAt!))))), doneRate: cs.length ? done / cs.length : null }
  }
  const keyOf = (c: StatComment) => { const d = doc.get(c.docId)!; return by === 'kind' ? c.kind : by === 'type' ? typeOf(d.docNo, d.title) : by === 'project' ? nameOf.project(d.projectId) : by === 'consultant' ? nameOf.consultant(d.projectId) : nameOf.discipline(d, c) }
  const groups = new Map<string, StatComment[]>(); for (const c of roots) { const k = keyOf(c) || '—'; groups.set(k, [...(groups.get(k) ?? []), c]) }
  const byDoc = new Map<string, StatComment[]>(); for (const c of roots) byDoc.set(c.docId, [...(byDoc.get(c.docId) ?? []), c])
  const docRows: DocRow[] = docs.map((d) => {
    const cs = byDoc.get(d.id) ?? [], cy = d.cycles.filter((c) => c.result !== 'withdrawn').sort((a, b) => b.seq - a.seq), last = cy[0], mand = cs.filter((c) => c.mandatory && isLive(c.status)).length
    return { doc: d, rounds: cy.length, rev: last?.rev ?? '', open: cs.filter((c) => c.status === 'open' || c.status === 'reopened').length, answered: cs.filter((c) => c.status === 'answered').length, mandatoryOpen: mand, critical: cs.filter((c) => c.priority === 'critical' && isLive(c.status)).length, late: cs.filter((c) => (c.status === 'open' || c.status === 'reopened') && !!c.dueOn && c.dueOn < today).length,
      ready: !last ? 'none' : last.result === 'approved' ? 'approved' : mand ? 'blocked' : last.result === 'pending' ? 'review' : 'ready' }
  })
  // the same thing said again on different documents
  const repeated = new Map<string, { topic: string; docs: Set<string>; n: number; kind: BdComment['kind']; disc: string }>()
  for (const c of roots) { const t = (c.topic || '').trim(); if (!t) continue; const k = t.toLowerCase(), r = repeated.get(k) ?? { topic: t, docs: new Set<string>(), n: 0, kind: c.kind, disc: c.discipline }; r.n++; r.docs.add(c.docId); repeated.set(k, r) }
  return { total: row('', roots), rows: [...groups].map(([k, cs]) => row(k, cs)).sort((a, b) => b.total - a.total), docs: docRows, inReview: docRows.filter((r) => r.doc.cycles.some((c) => c.result === 'pending')).length, repeated: [...repeated.values()].filter((r) => r.n > 1).sort((a, b) => b.n - a.n).slice(0, 15) }
}
