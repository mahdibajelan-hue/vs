import type { RiskEvent } from './monteCarlo'

/** a threat of the project's risk register as the simulation needs it (sch_register) */
export interface RegisterRisk { id: string; code: string; title: string; status: string; alive: boolean; /** 0–1, from the last assessment */ probability: number; days: number | null; cost: number | null }
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export const eventOf = (x: Row): RiskEvent => ({ id: x.id, riskId: x.risk_id ?? null, title: x.title, probability: Number(x.probability), days: { min: Number(x.days_min), likely: Number(x.days_likely), max: Number(x.days_max) }, cost: { min: Number(x.cost_min), likely: Number(x.cost_likely), max: Number(x.cost_max) }, activityUids: x.activity_uids ?? [], active: !!x.active })
export const registerOf = (x: Row): RegisterRisk => ({ id: x.risk_id, code: x.code ?? '', title: x.title ?? '', status: x.status, alive: !!x.alive, probability: Number(x.probability), days: x.days == null ? null : Number(x.days), cost: x.cost == null ? null : Number(x.cost) })

/**
 * The effect of a risk on the plan is kept with the schedule; its title, its chance and whether it is still alive come from the
 * register, so the two cannot differ. A closed or realized risk leaves the simulation by itself. `null` = the register could
 * not be read: the events go on with their own last figures.
 */
export function joinRegister(events: RiskEvent[], register: RegisterRisk[] | null): RiskEvent[] {
  if (!register) return events
  const by = new Map(register.map((r) => [r.id, r]))
  return events.map((e) => { const r = e.riskId ? by.get(e.riskId) : undefined; return r ? { ...e, code: r.code, title: r.title, probability: r.probability, over: !r.alive, active: e.active && r.alive } : e })
}
