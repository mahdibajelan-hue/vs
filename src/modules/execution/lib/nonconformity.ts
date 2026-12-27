/**
 * The project's nonconformities as one list: every NCR, and every site finding that no live NCR was raised for. A finding
 * with an NCR is the same matter and is counted once, by its NCR (the one that carries the disposition and the closing).
 */
export interface Nonconformity { source: 'ncr' | 'finding'; code: string; kind: string; severity: string; note: string; createdAt: string; closedAt: string | null; dueDate: string | null }
interface NcrIn { code: string; findingId: string | null; kind: string; severity: string; status: string; description: string; createdAt: string; closedAt: string | null; dueDate?: string | null }
interface FindingIn { id: string; kind: string; severity: string; status: string; note: string; createdAt: string; closedAt: string | null }

export function nonconformities(ncrs: NcrIn[], findings: FindingIn[]): Nonconformity[] {
  const live = ncrs.filter((n) => n.status !== 'void'), covered = new Set(live.map((n) => n.findingId).filter(Boolean))
  return [
    ...live.map((n) => ({ source: 'ncr' as const, code: n.code, kind: n.kind, severity: n.severity || 'medium', note: n.description, createdAt: n.createdAt, closedAt: n.status === 'closed' ? n.closedAt ?? n.createdAt : null, dueDate: n.dueDate ?? null })),
    ...findings.filter((f) => !covered.has(f.id)).map((f) => ({ source: 'finding' as const, code: '', kind: f.kind, severity: f.severity || 'medium', note: f.note, createdAt: f.createdAt, closedAt: f.status === 'closed' ? f.closedAt ?? f.createdAt : f.closedAt, dueDate: null })),
  ]
}
