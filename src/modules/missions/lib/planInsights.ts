import type { PlanItem } from './visitPlan'
import { stationIssues, type Severity, type StationReport } from './stationReport'

/**
 * How visits follow their plans, across missions: stations done / partial / not done / dropped, the ones moved or
 * added during the trip, the problems found (by severity), why stations were not done, and the stations that keep
 * showing problems — the material for improving the templates. Pure — tested in planInsights.test.mjs.
 */
export type PlanRow = Pick<PlanItem, 'title' | 'status' | 'checklist' | 'note' | 'addedOnTrip' | 'templateKey'> & { missionId: string; report?: StationReport }

export interface PlanAdherence {
  missions: number
  stations: number
  done: number; partial: number; notDone: number; skipped: number; open: number
  moved: number; added: number; reported: number
  issues: Record<Severity, number>
  /** % of the stations planned before the trip (dropped ones count against) that were done */
  adherence: number
  reasons: { text: string; count: number }[]
  hot: { title: string; issues: number; missions: number }[]
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

export function planAdherence(rows: PlanRow[]): PlanAdherence {
  const out: PlanAdherence = { missions: new Set(rows.map((r) => r.missionId)).size, stations: rows.length, done: 0, partial: 0, notDone: 0, skipped: 0, open: 0, moved: 0, added: 0, reported: 0, issues: { low: 0, medium: 0, high: 0, critical: 0 }, adherence: 0, reasons: [], hot: [] }
  const reasons = new Map<string, number>()
  let donePlanned = 0
  const hot = new Map<string, { issues: number; missions: Set<string> }>()
  for (const r of rows) {
    if (r.status === 'done') { out.done++; if (!r.addedOnTrip) donePlanned++ }
    else if (r.status === 'partial') out.partial++
    else if (r.status === 'not_done') out.notDone++
    else if (r.status === 'skipped') out.skipped++
    else out.open++
    if (r.addedOnTrip) out.added++
    if (/جابجایی از/.test(r.note ?? '')) out.moved++
    if (r.status !== 'planned' && r.status !== 'skipped') out.reported++
    // why it was not done: the report's reason, or the reason written when it was dropped from the plan
    const why = r.status === 'skipped' ? /حذف از برنامه — (.+)/.exec(r.note ?? '')?.[1] : r.status === 'partial' || r.status === 'not_done' ? r.report?.reason : undefined
    if (why?.trim()) { const k = clean(why); reasons.set(k, (reasons.get(k) ?? 0) + 1) }
    const iss = r.status === 'skipped' ? [] : stationIssues(r)
    for (const i of iss) out.issues[i.severity]++
    if (iss.length) {
      const k = clean(r.title)
      const h = hot.get(k) ?? { issues: 0, missions: new Set<string>() }
      h.issues += iss.length; h.missions.add(r.missionId); hot.set(k, h)
    }
  }
  const planned = out.stations - out.added
  out.adherence = planned > 0 ? Math.round((donePlanned / planned) * 100) : 0
  out.reasons = [...reasons].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count).slice(0, 6)
  out.hot = [...hot].map(([title, h]) => ({ title, issues: h.issues, missions: h.missions.size })).sort((a, b) => b.issues - a.issues || b.missions - a.missions).slice(0, 6)
  return out
}
