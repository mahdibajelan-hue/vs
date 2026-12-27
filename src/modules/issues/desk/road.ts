import type { ImIssue, ImStage, ImTask } from '../types'
import { dayDiff, effectiveDue, isActiveIssue, isTaskOpen, priorityRank, stageOf } from '../lib/imModel'

export const STEPS: [ImStage, string][] = [['registered', 'ثبت‌شده'], ['validated', 'اعتبارسنجی'], ['analysis', 'تحلیل'], ['action_plan', 'برنامهٔ اقدام'], ['in_progress', 'در حال رفع'], ['resolution_review', 'تأیید رفع'], ['effectiveness_check', 'اثربخشی']]
/** an issue opened again stands where its cause is looked for; one sent back stands where it is worked on */
const AT: Partial<Record<ImStage, ImStage>> = { reopened: 'analysis', returned: 'in_progress' }
export interface Stone { i: ImIssue; days: number; tasks: ImTask[] }
export interface Step { key: ImStage; name: string; stones: Stone[]; critical: number; late: number; /** somebody has an open action in this stretch */ busy: boolean }

/** the open issues where they stand on the way from registration to closing, with how late they are */
export function roadOf(issues: ImIssue[], tasks: ImTask[], today: string): { steps: Step[]; stones: Stone[]; cleared: number } {
  const by = new Map<string, ImTask[]>(); for (const t of tasks) if (t.status !== 'cancelled') by.set(t.issueId, [...(by.get(t.issueId) ?? []), t])
  const stones = issues.filter(isActiveIssue).map((i): Stone => { const due = effectiveDue(i); return { i, days: due ? Math.max(0, dayDiff(due, today)) : 0, tasks: by.get(i.id) ?? [] } }).sort((a, b) => priorityRank(b.i.severity ?? b.i.priority) - priorityRank(a.i.severity ?? a.i.priority) || b.days - a.days)
  return { stones, cleared: issues.filter((i) => stageOf(i) === 'closed').length, steps: STEPS.map(([key, name]) => { const s = stones.filter((x) => (AT[stageOf(x.i)] ?? stageOf(x.i)) === key); return { key, name, stones: s, critical: s.filter((x) => (x.i.severity ?? x.i.priority) === 'critical').length, late: s.filter((x) => x.days > 0).length, busy: s.some((x) => x.tasks.some((t) => isTaskOpen(t) && t.executorId)) } }) }
}
/** 0 in time, then up to a month, up to two, more */
export const lateness = (days: number) => (days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : 3)
