/**
 * A project's «fact sheets»: what the report pages count for it, laid out per domain, each figure with its own date. The nightly server record
 * (asst_sheets) and the assistant's live answers are both made here, from the very facts and health result the pages show. Pure.
 *
 * A sentence is put only where all of it may be read: one that mixes records of several domains without saying which (the evidence report's own
 * free causes, the health dimensions' wording) is left out, and stays on its own page.
 */
import { deviations, isOpenAction, isOpenIssue, rootCauses, type ProjectFacts, type Domain } from '../../reporting/lib/analyticsCore'
import { isActiveRisk } from '../../risk/lib/riskScore'
import type { HealthResult, DomainKey, Status } from '../../healthcenter/lib/healthCore'
import { METRICS, type SheetDomain } from './metrics'

export interface Fact { id: string; value: number | null; /** the date the figure speaks of */ asOf: string | null; status?: Status; note?: string }
export type ItemKind = 'cause' | 'gate' | 'issue' | 'risk' | 'change' | 'decision' | 'action' | 'source'
export interface Item {
  kind: ItemKind
  /** the record's own id, when it is one */
  id?: string
  text: string
  owner?: string | null
  due?: string | null
  /** days past its date; null = has none */
  late?: number | null
  level?: string
  basis?: string
  evidence?: string[]
}
export interface SheetFacts { v: 1; name: string; asOf: string; confidence: 'high' | 'medium' | 'low'; score: number | null; values: Fact[]; items: Item[] }
export interface Sheet { domain: SheetDomain; facts: SheetFacts }

const SCORE: Partial<Record<SheetDomain, DomainKey>> = { project: 'schedule', finance: 'finance', execution: 'execution', quality: 'quality', supply: 'supply', risk: 'risk' }
const CAUSE_HOME: Record<Domain, SheetDomain> = { schedule: 'project', cost: 'finance', contract: 'finance', engineering: 'project', procurement: 'project', construction: 'project', risk: 'risk', issues: 'issues', execution: 'execution', decisions: 'project' }
export const LIST_MAX = 12
const r2 = (n: number) => Math.round(n * 100) / 100
const late = (due: string | null | undefined, today: string) => (due ? Math.round((Date.parse(today) - Date.parse(due.slice(0, 10))) / 86400000) : null)
const byLate = (a: Item, b: Item) => (b.late ?? -99999) - (a.late ?? -99999)

export function sheetsOf(f: ProjectFacts, h: HealthResult): Sheet[] {
  const today = f.input.today, m = f.input.metrics, asOf = m?.asOf ?? null
  const values: Record<SheetDomain, Fact[]> = { project: [], finance: [], risk: [], issues: [], execution: [], quality: [], supply: [] }
  const items: Record<SheetDomain, Item[]> = { project: [], finance: [], risk: [], issues: [], execution: [], quality: [], supply: [] }
  const put = (id: string, value: number | null | undefined, on: string | null = today, extra: Partial<Fact> = {}) => values[METRICS[id].domain].push({ id, value: value == null || !Number.isFinite(value) ? null : r2(value), asOf: value == null ? null : on, ...extra })

  // the project itself
  put('health', h.index, h.asOf, { status: h.status }); put('coverage', h.coverage * 100, h.asOf)
  put('actual', m?.lifecycle.actual, asOf); put('planned', m?.lifecycle.planned, asOf)
  for (const [id, key] of [['eng', 'engineering'], ['proc', 'procurement'], ['cons', 'construction']] as const) put(id, f.disciplines.find((d) => d.key === key)?.actual, asOf)
  const waiting = f.input.decisions.filter((d) => d.status === 'pending' || d.status === 'in_review')
  put('decisions', waiting.length)
  // money and contract
  put('contract_value', f.contractValue)
  const approved = (f.changes ?? []).filter((c) => c.approvedCost != null || c.approvedDays != null)
  put('changes_cost', f.changes ? approved.reduce((n, c) => n + (c.approvedCost ?? 0), 0) : null)
  put('changes_days', f.changes ? approved.reduce((n, c) => n + (c.approvedDays ?? 0), 0) : null)
  const moving = (f.changes ?? []).filter((c) => ['submitted', 'evaluating', 'awaiting_approval', 'returned'].includes(c.status))
  put('changes_open', f.changes ? moving.length : null)
  // risks and issues
  const risks = f.input.risks?.filter((r) => isActiveRisk(r)) ?? null
  put('risks_open', risks?.length); put('risks_critical', risks?.filter((r) => r.level === 'critical').length)
  const issues = f.issues?.filter((i) => isOpenIssue(i.status)) ?? null
  put('issues_open', issues?.length); put('issues_critical', issues?.filter((i) => i.priority === 'critical').length)
  put('issues_overdue', issues?.filter((i) => (i.priority === 'critical' || i.priority === 'high') && i.due && i.due.slice(0, 10) < today).length)
  const pd = f.input.periodDelays
  put('stoppage_hours', pd ? pd.items.reduce((n, i) => n + i.hours, 0) : null, pd?.to ?? today, pd ? { note: `${pd.from}..${pd.to}` } : {})
  // every indicator of the health centre, as that page shows it
  for (const i of Object.values(h.indicators)) if (METRICS[i.id]) put(i.id, i.value, h.asOf, { status: i.status, ...(i.note ? { note: i.note } : {}) })

  for (const b of m?.health?.blockers ?? []) items.project.push({ kind: 'gate', text: b })
  for (const c of rootCauses(f)) {
    if (c.key.startsWith('ev:') || c.key.startsWith('gate:')) continue
    const home = c.key.startsWith('issues:') ? 'issues' : c.key.startsWith('stop:') ? 'execution' : CAUSE_HOME[c.effectDomain]
    // a discipline's weight is its money
    items[home].push({ kind: 'cause', text: c.text, basis: c.basis, evidence: c.evidence.filter((e) => home === 'finance' || !e.startsWith('وزن رشته')) })
  }
  items.project.push(...waiting.map((d): Item => ({ kind: 'decision', id: d.id, text: d.title, owner: d.owner, due: d.requiredBy, late: late(d.requiredBy, today) })).sort(byLate).slice(0, LIST_MAX))
  items.project.push(...f.input.actions.filter((a) => isOpenAction(a.status) && a.dueDate && a.dueDate.slice(0, 10) < today)
    .map((a): Item => ({ kind: 'action', id: a.id, text: a.title, owner: a.owner, due: a.dueDate, late: late(a.dueDate, today), level: a.priority })).sort(byLate).slice(0, LIST_MAX))
  items.project.push(...f.report.quality.map((q): Item => ({ kind: 'source', text: q.source, due: q.lastUpdate, late: q.staleDays, level: !q.available ? 'none' : q.note })))
  items.finance.push(...moving.map((c): Item => ({ kind: 'change', id: c.id, text: `${c.number ? `${c.number}: ` : ''}${c.title}`, due: c.submittedAt, late: late(c.submittedAt, today), level: c.status })).sort(byLate).slice(0, LIST_MAX))
  const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }
  items.risk.push(...(risks ?? []).slice().sort((a, b) => b.score - a.score).slice(0, LIST_MAX).map((r): Item => ({ kind: 'risk', id: r.id, text: r.title, owner: r.owner, level: r.level })))
  items.issues.push(...(issues ?? []).map((i): Item => ({ kind: 'issue', id: i.id, text: i.title, owner: i.owner, due: i.due, late: late(i.due, today), level: i.priority }))
    .sort((a, b) => (rank[a.level ?? ''] ?? 9) - (rank[b.level ?? ''] ?? 9) || byLate(a, b)).slice(0, LIST_MAX))

  return (Object.keys(values) as SheetDomain[]).map((domain) => ({
    domain,
    facts: { v: 1, name: f.name, asOf: h.asOf, confidence: f.report.confidence, score: h.domains.find((d) => d.key === SCORE[domain])?.score ?? null, values: values[domain], items: items[domain] },
  }))
}

/** where the same figure is counted by two engines, they must agree; the names of those that do not */
export function disagreements(f: ProjectFacts, h: HealthResult): string[] {
  const out: string[] = []
  for (const d of deviations(f)) {
    const i = d.key === 'gap' ? h.indicators.gap : d.key === 'vac' ? h.indicators.vac_pct : d.key === 'changes' ? h.indicators.changes_pct : null
    if (i && i.value != null && d.variance != null && Math.abs(i.value - d.variance) > 0.11) out.push(`${d.key}: ${i.value} / ${r2(d.variance)}`)
  }
  return out
}
