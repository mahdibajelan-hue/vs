import { daysBetween } from '../../execution/lib/periods'
import type { SchActivity } from '../lib/types'

export interface Stop { key: string; name: string; date: string; done: boolean; late: boolean }
interface Known { cur: { activities: Act[] } | null; currentV?: { projectStart: string | null }; dataDate: string; forecast: { projectFinish: string | null; byId: Map<string, { finish: string | null }> }; finish: { baselineFinish: string | null } }
type Act = Pick<SchActivity, 'id' | 'name' | 'type' | 'plannedStart' | 'plannedFinish' | 'actualFinish'>

/** The railway of a schedule: from its first day to the later of its two finishes, with at most five milestones as stations: the last one reached, the next one, then those that stand clear of each other. */
export function journeyOf(m: Known): { from: string; to: string; stops: Stop[] } | null {
  const acts = m.cur?.activities ?? [], starts = acts.map((a) => a.plannedStart).filter((d): d is string => !!d).sort(), from = m.currentV?.projectStart ?? starts[0], ends = [m.forecast.projectFinish, m.finish.baselineFinish].filter((d): d is string => !!d).sort(), to = ends[ends.length - 1]
  if (!from || !to || to <= from) return null
  const long = daysBetween(from, to), t = (d: string) => daysBetween(from, d) / long
  const all = acts.filter((a) => a.type === 'milestone').map((a): Stop | null => { const date = a.actualFinish ?? m.forecast.byId.get(a.id)?.finish ?? a.plannedFinish; return date ? { key: a.id, name: a.name.replace(/\s*\([^)]*\)\s*$/, ''), date, done: !!a.actualFinish, late: !a.actualFinish && !!a.plannedFinish && daysBetween(a.plannedFinish, date) > 0 } : null }).filter((s): s is Stop => !!s && s.date >= from && s.date <= to).sort((a, b) => a.date.localeCompare(b.date))
  // the two flags mark the finish: a station there would hide them
  const free = all.filter((s) => !ends.some((e) => Math.abs(t(e) - t(s.date)) < .05)), next = free.find((s) => !s.done), last = [...free].reverse().find((s) => s.done), out: Stop[] = []
  for (const s of [last, next, free[0], free[free.length - 1], ...free]) if (s && out.length < 5 && !out.some((o) => Math.abs(t(o.date) - t(s.date)) < .1)) out.push(s)
  return { from, to, stops: out.sort((a, b) => a.date.localeCompare(b.date)) }
}
