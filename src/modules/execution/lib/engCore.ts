import type { useEpcStore } from '../store/useEpcStore'
import { engProgress, engRulesOf, type Doc } from './engine/engineering'
import { isReceived, officialDocs } from '../epcTypes'
import { todayTehran } from '../../../lib/today'

type EngRow = ReturnType<typeof useEpcStore.getState>['engDocs'][number]

/** A project's engineering documents in the engine's shape — the same mapping the engineering pages use. */
/** the date (YYYY-MM-DD) since which the document has had an AFD copy in force */
const afdOnOf = (d: EngRow): string | null => d.afd?.filter((a) => !a.voidedAt).map((a) => new Date(a.uploadedAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' })).sort()[0] ?? null
export function engDocsOf(rows: EngRow[], projectId: string): Doc[] {
  return officialDocs(rows.filter((d) => d.projectId === projectId)).map((d) => ({ id: d.id, code: d.docNo, title: d.title, discipline: d.discipline, contract: d.contract, weight: d.weight, critical: d.critical, plannedPrepared: d.plannedPrepared, plannedApproved: d.plannedApproved, actualPrepared: d.actualPrepared, actualApproved: d.actualApproved, status: d.status, cycles: d.cycles?.length || d.stream === 'basic' ? (d.cycles ?? []).filter(isReceived).map((c) => ({ seq: c.seq, rev: c.rev, purpose: c.purpose, submittedOn: c.submittedOn, result: c.result, resultOn: c.resultOn })) : undefined,
    ...(d.stream === 'basic' || d.cycles?.some((c) => c.result === 'approved' && c.transmittalId) /* detailed design: what was approved before the transmittals keeps its credit */ ? { afdRequired: true, afdOn: afdOnOf(d) } : {}) }))
}

/** basic design's own progress — the figure its dashboard shows and the lifecycle's «طراحی پایه» phase takes; null without documents */
export function basicCore(rows: EngRow[], projectId: string, today = todayTehran(), credits?: { first: number; later: number; noted: number; approved: number } | null): { actual: number; planned: number } | null {
  const p = engProgress(engDocsOf(rows, projectId), today, engRulesOf(credits ? { engCredits: credits } : null))
  return p.docs > 0 ? { actual: Math.round(p.actualScore * 1000) / 10, planned: Math.round(p.plannedScore * 1000) / 10 } : null
}
/** Weighted engineering progress (prepared + approved milestones) of one project, as the engineering dashboard shows it. */
export function engCore(rows: EngRow[], projectId: string, today = todayTehran(), settings?: { engCredits?: { first: number; later: number; noted: number; approved: number } } | null) {
  const docs = engDocsOf(rows, projectId)
  return { docs, progress: engProgress(docs, today, engRulesOf(settings)) }
}
