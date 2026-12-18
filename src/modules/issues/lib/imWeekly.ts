import type { ImIssue } from '../types'
import { dayDiff, effectiveDue, isActiveIssue, priorityRank, stageOf } from './imModel'
import type { ImDecision } from './imDecisions'

/** One project's week, for the weekly progress meeting. */
export interface WeekProject {
  id: string; name: string
  open: number; created: ImIssue[]; closed: ImIssue[]
  overdue: { issue: ImIssue; late: number }[]
  noPursuer: ImIssue[]
  decisions: { d: ImDecision; late: number }[]
}
export interface WeekReport { from: string; to: string; projects: WeekProject[]; totals: { open: number; created: number; closed: number; overdue: number; critical: number; decisions: number; noPursuer: number } }

const inWeek = (iso: string | null | undefined, from: string, to: string) => !!iso && iso.slice(0, 10) >= from && iso.slice(0, 10) <= to

/** The last seven days up to `today`, per project, most pressing first. Pure: tested in issuesV2.test.mjs. */
export function weeklyReport(issues: ImIssue[], decisions: ImDecision[], projects: { id: string; name: string }[], today: string): WeekReport {
  const from = new Date(Date.parse(`${today}T12:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10)
  const out: WeekProject[] = []
  for (const p of projects) {
    const mine = issues.filter((i) => i.projectId === p.id)
    const active = mine.filter(isActiveIssue)
    const overdue = active.map((issue) => ({ issue, late: dayDiff(effectiveDue(issue), today) })).filter((x) => x.late > 0)
      .sort((a, b) => priorityRank(b.issue.severity ?? b.issue.priority) - priorityRank(a.issue.severity ?? a.issue.priority) || b.late - a.late)
    const decs = decisions.filter((d) => d.projectId === p.id && d.status === 'pending')
      .map((d) => ({ d, late: d.neededBy ? dayDiff(d.neededBy, today) : 0 })).sort((a, b) => b.late - a.late)
    const wp: WeekProject = {
      id: p.id, name: p.name, open: active.length,
      created: mine.filter((i) => inWeek(i.createdAt, from, today)),
      closed: mine.filter((i) => stageOf(i) === 'closed' && inWeek(i.closedAt, from, today)),
      overdue, noPursuer: active.filter((i) => !i.pursuerId), decisions: decs,
    }
    if (wp.open || wp.created.length || wp.closed.length || wp.decisions.length) out.push(wp)
  }
  out.sort((a, b) => b.overdue.length - a.overdue.length || b.open - a.open)
  const sum = (f: (w: WeekProject) => number) => out.reduce((s, w) => s + f(w), 0)
  return {
    from, to: today, projects: out,
    totals: {
      open: sum((w) => w.open), created: sum((w) => w.created.length), closed: sum((w) => w.closed.length), overdue: sum((w) => w.overdue.length),
      critical: sum((w) => w.overdue.filter((x) => priorityRank(x.issue.severity ?? x.issue.priority) >= 3).length),
      decisions: sum((w) => w.decisions.length), noPursuer: sum((w) => w.noPursuer.length),
    },
  }
}
