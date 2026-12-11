import { supabase } from '../platform'
import { travelError } from './travelRepo'
import { DEFAULT_TEMPLATES } from '../lib/planDefaults'
import type { CheckItem, ItemStatus, PlanItem, PlanStation, PlanTemplate } from '../lib/visitPlan'
import type { StationReport } from '../lib/stationReport'

const fail = (e: { message: string } | null) => { if (e) throw travelError(e) }

type TplRow = { key: string; discipline: string; visit_types: string[]; title: string; description: string; stations: PlanStation[]; active: boolean; sort: number; owner_ids: string[] }
const tplOf = (r: TplRow): PlanTemplate => ({ key: r.key, discipline: r.discipline, visitTypes: r.visit_types ?? [], title: r.title, description: r.description, stations: r.stations ?? [], active: r.active, sort: r.sort, ownerIds: r.owner_ids ?? [] })

/** The templates kept in the database; the ones written with the system while there are none yet (`fromDefaults`). */
export async function loadTemplates(): Promise<{ templates: PlanTemplate[]; fromDefaults: boolean }> {
  const { data, error } = await supabase.from('ms_plan_templates').select('*').order('sort')
  if (error || !data?.length) return { templates: DEFAULT_TEMPLATES, fromDefaults: true }
  return { templates: (data as TplRow[]).map(tplOf), fromDefaults: false }
}
export async function saveTemplate(t: PlanTemplate): Promise<void> {
  const { error } = await supabase.from('ms_plan_templates').upsert({ key: t.key, discipline: t.discipline, visit_types: t.visitTypes, title: t.title, description: t.description, stations: t.stations, active: t.active, sort: t.sort, owner_ids: t.ownerIds, updated_at: new Date().toISOString() })
  fail(error)
}
export async function deleteTemplate(key: string): Promise<void> { fail((await supabase.from('ms_plan_templates').delete().eq('key', key)).error) }
/** the system's templates written to the database (only the missing ones; an edited template is never overwritten) */
export async function seedTemplates(): Promise<number> {
  const { data } = await supabase.from('ms_plan_templates').select('key')
  const have = new Set(((data ?? []) as { key: string }[]).map((r) => r.key))
  const missing = DEFAULT_TEMPLATES.filter((t) => !have.has(t.key))
  for (const t of missing) await saveTemplate(t)
  return missing.length
}

type ItemRow = { id: string; day: string; start_time: string; minutes: number; title: string; station_key: string; template_key: string; guidance: string; checklist: CheckItem[]; evidence: string[]; status: ItemStatus; note: string; added_on_trip: boolean; report: StationReport | null }
export async function loadPlan(missionId: string): Promise<PlanItem[]> {
  const { data, error } = await supabase.from('ms_plan_items').select('*').eq('mission_id', missionId).order('day').order('position')
  fail(error)
  return ((data ?? []) as ItemRow[]).map((r) => ({ id: r.id, day: r.day, startTime: r.start_time, minutes: r.minutes, title: r.title, stationKey: r.station_key, templateKey: r.template_key, guidance: r.guidance, checklist: r.checklist ?? [], evidence: r.evidence ?? [], status: r.status, note: r.note, addedOnTrip: r.added_on_trip, report: r.report ?? {} }))
}
/** the whole plan in one call (existing stations keep their results) */
export async function savePlan(missionId: string, items: PlanItem[]): Promise<void> {
  const payload = items.map((i) => ({ id: i.id ?? null, day: i.day, startTime: i.startTime, minutes: i.minutes, title: i.title, stationKey: i.stationKey, templateKey: i.templateKey, guidance: i.guidance, checklist: i.checklist, evidence: i.evidence, note: i.note }))
  fail((await supabase.rpc('ms_save_plan', { p_mission: missionId, p_items: payload })).error)
}
export async function saveItemResult(id: string, status: ItemStatus, note?: string, checklist?: CheckItem[]): Promise<void> {
  fail((await supabase.rpc('ms_plan_item_result', { p_item: id, p_status: status, p_note: note ?? null, p_checklist: checklist ?? null })).error)
}

// ------------------------------------------------------------------------------------- the station report (trip)

/** result + checklist answers + the report of one station, in one call */
export async function saveStationReport(id: string, status: ItemStatus, checklist: CheckItem[], report: StationReport): Promise<void> {
  fail((await supabase.rpc('ms_station_report', { p_item: id, p_status: status, p_checklist: checklist, p_report: report })).error)
}
/** a photo of a station: mission-evidence/<mission>/station/<item>/<random>.<ext> */
export async function uploadStationPhoto(missionId: string, itemId: string, blob: Blob, mime: string): Promise<string> {
  const ext = mime.includes('png') ? 'png' : mime.includes('pdf') ? 'pdf' : mime.startsWith('image/') ? 'jpg' : 'bin'
  const path = `${missionId}/station/${itemId}/${crypto.randomUUID()}.${ext}`
  fail((await supabase.storage.from('mission-evidence').upload(path, blob, { contentType: mime })).error)
  return path
}
export async function removeStationPhoto(path: string): Promise<void> { await supabase.storage.from('mission-evidence').remove([path]) }
export async function stationPhotoUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('mission-evidence').createSignedUrl(path, 900)
  return data?.signedUrl ?? null
}
/** the station photos become the mission's evidence (once each) — called when the final report is opened */
export async function syncStationEvidence(missionId: string): Promise<number> {
  const { data, error } = await supabase.rpc('ms_station_evidence_sync', { p_mission: missionId })
  if (error) return 0
  return Number(data ?? 0)
}
/** the problems of the station reports become findings of the mission (once each) — called when the final report is opened */
export async function syncStationFindings(missionId: string): Promise<number> {
  const { data, error } = await supabase.rpc('ms_station_findings_sync', { p_mission: missionId })
  if (error) return 0
  return Number(data ?? 0)
}

/** the stations of many missions at once (the managers' view of plan adherence), only what the reader may see */
export async function loadPlanRows(missionIds: string[]): Promise<import('../lib/planInsights').PlanRow[]> {
  const out: import('../lib/planInsights').PlanRow[] = []
  for (let i = 0; i < missionIds.length; i += 150) {
    const { data, error } = await supabase.from('ms_plan_items').select('mission_id, title, status, checklist, note, added_on_trip, template_key, report').in('mission_id', missionIds.slice(i, i + 150)).limit(5000)
    fail(error)
    for (const r of (data ?? []) as Record<string, unknown>[]) out.push({ missionId: r.mission_id as string, title: r.title as string, status: r.status as ItemStatus, checklist: (r.checklist as CheckItem[]) ?? [], note: (r.note as string) ?? '', addedOnTrip: !!r.added_on_trip, templateKey: (r.template_key as string) ?? '', report: (r.report as StationReport) ?? {} })
  }
  return out
}
