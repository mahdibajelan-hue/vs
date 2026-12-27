import { pickCalendar, calendarMap, computeSchedule, type ScheduleResult } from './schedule'
import { integrateActivity, supplyDelayImpact, type ActivityIntegration, type LinkSources } from './integration'
import { activitySlips, finishVariance, lookahead, overdueActivities, plannedFinishOf, progressAt, type ActualPct } from './variance'
import { applyLiveStatus } from './live'
import type { SchActivity, SchCalendar, SchLink, SchRelation, SchVersion } from './types'

export interface VersionBundleLite { activities: SchActivity[]; relations: SchRelation[]; calendars: SchCalendar[] }
export interface ModelInput { projectId: string; today: string; currentV: SchVersion; baselineV?: SchVersion; cur: VersionBundleLite; base: VersionBundleLite | null; links: SchLink[]; sources: LinkSources; /** take the actuals from the approved work of the execution module */ live?: boolean; /** Retained Logic (default) or Progress Override for activities already in progress */ progressMode?: 'retained' | 'override' }

/** Every derived figure of one project's schedule (pure; the hook only feeds it). Nothing derived is stored. */
export function buildLiveModel(i: ModelInput) {
  const { today, currentV, baselineV, base, sources } = i
  let cur = i.cur
  let liveInfo: { changed: string[]; unlinkedStarted: number; dataDate: string | null } | null = null
  if (i.live) {
    const facts = new Map([...sources.exec, ...(sources.works ?? [])].map(([id, e]) => [id, { approvedPct: e.approvedPct, firstDate: e.firstDate ?? null, lastDate: e.lastDate ?? null }]))
    const lv = applyLiveStatus(cur.activities, i.links.filter((l) => l.projectId === i.projectId), facts, sources.execLastDate ?? null)
    cur = { ...cur, activities: lv.activities }
    liveInfo = { changed: lv.changed, unlinkedStarted: lv.unlinkedStarted, dataDate: lv.dataDate }
  }
  const calendar = pickCalendar(cur.calendars)
  const calendars = calendarMap(cur.calendars)
  const dataDate = liveInfo?.dataDate ?? currentV.dataDate ?? today
  const plan = computeSchedule({ activities: cur.activities, relations: cur.relations, calendar, calendars, mode: 'plan', progressMode: i.progressMode })
  const links = i.links.filter((l) => l.projectId === i.projectId)
  const idOfUid = new Map(cur.activities.map((a) => [a.uid, a.id])), codeOf = new Map(cur.activities.map((a) => [a.id, a.code]))
  const integration = new Map<string, ActivityIntegration>()
  const forecast: ScheduleResult = computeSchedule({ activities: cur.activities, relations: cur.relations, calendar, calendars, mode: 'forecast', dataDate, progressMode: i.progressMode })
  for (const uid of new Set(links.map((l) => l.activityUid))) {
    const id = idOfUid.get(uid); const fs = id ? forecast.byId.get(id)?.start ?? null : null
    integration.set(uid, integrateActivity(uid, links, sources, { today, forecastStart: fs }))
  }
  // late supply is tested against the logic: only what really moves the finish counts as a project delay
  const impact = supplyDelayImpact({ activities: cur.activities, relations: cur.relations, calendar, calendars, mode: 'forecast', dataDate, progressMode: i.progressMode }, integration, idOfUid, codeOf)
  const baselineActs = base?.activities ?? cur.activities
  const baselineSched = base ? computeSchedule({ activities: base.activities, relations: base.relations, calendar: pickCalendar(base.calendars), calendars: calendarMap(base.calendars), mode: 'plan', progressMode: i.progressMode }) : plan
  // actual % per BASELINE activity: approved execution progress, reported (pending) and the figure in the file
  const curByUid = new Map(cur.activities.map((a) => [a.uid, a]))
  const actual = new Map<string, ActualPct>()
  for (const b of baselineActs) {
    const c = curByUid.get(b.uid) ?? (base ? undefined : b)
    if (!c) continue
    const ig = integration.get(c.uid)
    const file = c.actualFinish ? 100 : c.pctComplete
    actual.set(b.id, { approved: ig?.execApproved ?? null, reported: ig?.execReported ?? null, file: file ?? null })
  }
  const progress = progressAt(baselineActs, dataDate, calendar, actual)
  const finish = finishVariance(base ? { ...baselineSched, projectFinish: plannedFinishOf(base.activities) ?? baselineSched.projectFinish } : baselineSched, forecast)
  const overdue = overdueActivities(cur.activities, dataDate, new Set(forecast.criticalPath))
  const slips = activitySlips(baselineActs, cur.activities, forecast)
  const look = lookahead(cur.activities, forecast, dataDate, 3)
  const blocked = [...integration.values()].filter((x) => x.readiness === 'blocked').length
  return { today, progressMode: i.progressMode ?? 'retained' as const, liveInfo, baselineV, currentV, base, cur, calendar, calendars, dataDate, plan, forecast, baselineSched, links, integration, impact, progress, finish, overdue, slips, look, blocked, idOfUid, codeOf, sources }
}
