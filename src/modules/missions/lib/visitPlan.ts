import type { MissionDiscipline, VisitType } from '../types'

/**
 * The visit plan («برنامهٔ بازدید»): stations of the visit spread over the days of the trip, each with a short guide and a
 * checklist of what to look at. Pure helpers (no I/O): choosing a template, laying the stations out on the days and
 * checking the plan. Tested in visitPlan.test.mjs.
 */

export interface PlanStation { key: string; title: string; minutes: number; guidance: string; checklist: string[]; evidence: string[] }
export interface PlanTemplate { key: string; discipline: string; visitTypes: string[]; title: string; description: string; stations: PlanStation[]; active: boolean; sort: number; ownerIds: string[] }
export type ItemStatus = 'planned' | 'done' | 'partial' | 'not_done' | 'skipped'
export type CheckResult = 'ok' | 'issue' | 'na'
export interface CheckItem { text: string; result?: CheckResult | null; note?: string }
export interface PlanItem {
  id?: string
  day: string
  startTime: string
  minutes: number
  title: string
  stationKey: string
  templateKey: string
  guidance: string
  checklist: CheckItem[]
  evidence: string[]
  status: ItemStatus
  note: string
  addedOnTrip?: boolean
}

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = { planned: 'در برنامه', done: 'انجام شد', partial: 'ناقص', not_done: 'انجام نشد', skipped: 'حذف از برنامه' }
export const CHECK_LABEL: Record<CheckResult, string> = { ok: 'درست', issue: 'مشکل دارد', na: 'دیده نشد' }

/** The template that fits the visit best: same visit type and field, then the field, then the visit type, then «general». */
export function suggestTemplate(templates: PlanTemplate[], discipline: MissionDiscipline, visitType: VisitType): PlanTemplate | null {
  const act = templates.filter((t) => t.active)
  // a specialist's own field comes first; for the general field the kind of visit (a meeting, an audit) says more
  const byField = discipline === 'general' ? undefined : act.find((t) => t.discipline === discipline)
  return act.find((t) => t.discipline === discipline && t.visitTypes.includes(visitType))
    ?? byField
    ?? act.find((t) => t.visitTypes.includes(visitType))
    ?? act.find((t) => t.discipline === discipline)
    ?? act.find((t) => t.key === 'general')
    ?? act[0] ?? null
}

const DAY_START = 8 * 60 + 30
const LUNCH_FROM = 12 * 60 + 30
const LUNCH_TO = 13 * 60 + 30
const DAY_END = 16 * 60 + 30

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const toMin = (t: string): number | null => { const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim()); return m ? +m[1] * 60 + +m[2] : null }

export function daysOf(start: string, end: string): string[] {
  const out: string[] = []
  let t = Date.parse(`${start}T12:00:00Z`)
  const e = Date.parse(`${(end >= start ? end : start)}T12:00:00Z`)
  while (t <= e && out.length < 60) { out.push(new Date(t).toISOString().slice(0, 10)); t += 86_400_000 }
  return out
}

/** Next free time of a day after the stations already on it (lunch skipped). */
function nextSlot(used: number, minutes: number): number {
  let at = used
  if (at < LUNCH_TO && at + minutes > LUNCH_FROM && at < LUNCH_FROM + 30) at = LUNCH_TO
  return at
}

/**
 * Stations laid out from the first day of the trip: 8:30 onwards, lunch kept free, a new day when one is full. The
 * kickoff stays first and the closing meeting last, on the last day used.
 */
export function layoutStations(stations: PlanStation[], templateKey: string, start: string, end: string): PlanItem[] {
  const days = daysOf(start, end)
  const items: PlanItem[] = []
  let d = 0, at = DAY_START
  for (const s of stations) {
    const minutes = Math.max(5, s.minutes || 60)
    at = nextSlot(at, minutes)
    if (at + minutes > DAY_END && at > DAY_START && d < days.length - 1) { d++; at = DAY_START }
    items.push({ day: days[d], startTime: hhmm(at), minutes, title: s.title, stationKey: s.key, templateKey, guidance: s.guidance, checklist: s.checklist.map((text) => ({ text })), evidence: [...s.evidence], status: 'planned', note: '' })
    at += minutes
  }
  return items
}

/** Times re-flowed after stations were moved or resized: each day in its order, from its first station's time; a station
 * never starts before the previous one ends. */
export function retime(items: PlanItem[]): PlanItem[] {
  const byDay = new Map<string, number>()
  return items.map((it) => {
    const first = !byDay.has(it.day)
    let at = first ? (toMin(it.startTime) ?? DAY_START) : nextSlot(byDay.get(it.day)!, it.minutes)
    // a later time written by hand is kept (a gap before a meeting); an earlier one would overlap, so it moves on
    const own = toMin(it.startTime)
    if (!first && own != null && own > at) at = own
    byDay.set(it.day, at + it.minutes)
    return { ...it, startTime: hhmm(at) }
  })
}

/** What blocks or weakens the plan: errors stop the request, warnings are advice. */
export function checkPlan(items: PlanItem[], start: string, end: string): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = []
  const real = items.filter((i) => i.title.trim())
  if (!real.length) errors.push('برنامهٔ بازدید دست‌کم یک ایستگاه لازم دارد.')
  if (real.some((i) => i.day < start || i.day > end)) errors.push('روز بعضی ایستگاه‌ها بیرون از تاریخ رفت و برگشت است.')
  const load = new Map<string, number>()
  for (const i of real) load.set(i.day, (load.get(i.day) ?? 0) + i.minutes)
  for (const [day, m] of load) if (m > 9 * 60) warnings.push(`برنامهٔ روز ${day} بیش از ۹ ساعت است.`)
  if (real.length && !real.some((i) => i.stationKey === 'closing' || /جمع.?بندی|صورتجلسه/.test(i.title))) warnings.push('جلسهٔ جمع‌بندی و صورتجلسه در برنامه نیست.')
  return { errors, warnings }
}

/** How far the team is: stations by status and checklist answers given. */
export function planProgress(items: PlanItem[]): { total: number; done: number; partial: number; notDone: number; open: number; issues: number } {
  const live = items.filter((i) => i.status !== 'skipped')
  return {
    total: live.length,
    done: live.filter((i) => i.status === 'done').length,
    partial: live.filter((i) => i.status === 'partial').length,
    notDone: live.filter((i) => i.status === 'not_done').length,
    open: live.filter((i) => i.status === 'planned').length,
    issues: live.reduce((s, i) => s + i.checklist.filter((c) => c.result === 'issue').length, 0),
  }
}
