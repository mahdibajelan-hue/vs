import { useMemo } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import { useRplStore, readSettings, type ProjectSettings, type RplAnalysis, type RplProject, type RplRoute, type RplVersion } from '../store/useRplStore'
import { coverage, criticalPoints, crossSlopes, sidePoints, terrainSegments, type Coverage, type CriticalPoint, type SpatialResult, type TerrainSegment } from '../lib/gis'
import { routeRisk, segmentRisks, type SegmentRisk } from '../lib/risk'
import { estimate, type CostResult } from '../lib/cost'
import { geotiffSource, pickSource, type HeightSource } from '../lib/dem'
import { profileStats, sample } from '../lib/routeCore'
import type { RouteFacts } from '../lib/assistant'
import { latestOf, profileOf, routesOf } from './shared'

/** what a «gis» analysis row holds */
export interface GisResult { spatial: SpatialResult; terrain: TerrainSegment[]; critical: CriticalPoint[]; coverage: Coverage; heightSource: string | null; crossOffsetM: number | null }

export interface RouteRow {
  route: RplRoute; version: RplVersion
  gis: RplAnalysis | null; result: GisResult | null
  risks: SegmentRisk[]; risk: ReturnType<typeof routeRisk> | null
  cost: CostResult | null
  facts: RouteFacts
}

/** pipe size used by the estimates (the project's, or 36″ × 12.7 mm stated as an assumption) */
export function pipeOf(p: RplProject): { d: number; t: number; assumed: boolean } {
  const d = Number(p.diameter_in) || 0, t = Number(p.wall_thickness_mm) || 0
  return d > 0 && t > 0 ? { d, t, assumed: false } : { d: d > 0 ? d : 36, t: t > 0 ? t : 12.7, assumed: true }
}

export const settingsOf = (all: Record<string, ProjectSettings>, projectId: string) => all[projectId] ?? readSettings(null)
export const latestAnalysis = (analyses: RplAnalysis[], versionId: string, kind: RplAnalysis['kind']) =>
  analyses.filter((a) => a.version_id === versionId && a.kind === kind).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null

/** every route of the project with its latest version, analysis, risk and cost — computed once per change */
export function useRouteRows(project: RplProject | null): { rows: RouteRow[]; settings: ProjectSettings } {
  const st = useRplStore()
  return useMemo(() => {
    const settings = project ? settingsOf(st.settings, project.id) : readSettings(null)
    if (!project) return { rows: [], settings }
    const pipe = pipeOf(project)
    const rows: RouteRow[] = []
    for (const route of routesOf(st.routes, project.id)) {
      const version = latestOf(st.versions, route.id)
      if (!version) continue
      const gis = latestAnalysis(st.analyses, version.id, 'gis')
      const result = gis ? (gis.result as unknown as GisResult) : null
      const reviews = st.reviews.filter((r) => r.version_id === version.id && !r.removed_at)
      const risks = result ? segmentRisks({ spatial: result.spatial, terrain: result.terrain, lengthM: version.length_m, segmentM: settings.segmentM, reviews }) : []
      const cost = result ? estimate({ lengthM: version.length_m, diameterIn: pipe.d, wallMm: pipe.t, spatial: result.spatial, terrain: result.terrain, rates: settings.rates, ratesAreDefault: !settings.ratesCustom }) : null
      if (cost && pipe.assumed) cost.assumptions.unshift(`قطر و ضخامت لوله در پروژه ثبت نشده؛ ${pipe.d}″ × ${pipe.t} mm فرض شد.`)
      rows.push({
        route, version, gis, result, risks, risk: risks.length ? routeRisk(risks) : null, cost,
        facts: { id: route.id, name: route.name, kind: route.kind, lengthM: version.length_m, spatial: result?.spatial ?? null, terrain: result?.terrain ?? [], risks, critical: result?.critical ?? [], cost, coverage: result?.coverage ?? null },
      })
    }
    return { rows, settings }
  }, [project, st.routes, st.versions, st.analyses, st.reviews, st.settings])
}

/** the height source for an area: an uploaded model that covers it, the server tiles, or Open-Meteo */
export async function heightSourceFor(projectId: string, box: [number, number, number, number]): Promise<HeightSource> {
  const st = useRplStore.getState()
  const dems = st.dems.filter((d) => d.project_id === projectId && !d.removed_at)
  return pickSource(box, dems.map((d) => ({ bbox: d.bbox, load: async () => geotiffSource(await st.fileBytes(d.file_id), `مدل ارتفاعی بارگذاری‌شده: ${d.label} (${d.crs}، ${d.resolution_m ?? '?'} متر)`) })))
}

/**
 * The phase 2 analysis of one route version: the elevation profile (kept, or made with the best height source), the
 * cross slope from heights 50 m either side, the crossings / zones / proximity from PostGIS, then terrain classes,
 * critical points and the coverage of every topic. The whole result is stored as one immutable analysis row.
 */
export async function runGisAnalysis(project: RplProject, version: RplVersion, settings: ProjectSettings, progress: (t: string) => void): Promise<RplAnalysis> {
  const st = useRplStore.getState()
  const coords = version.geometry.coordinates
  const lons = coords.map((c) => c[0]), lats = coords.map((c) => c[1])
  const box: [number, number, number, number] = [Math.min(...lons) - 0.01, Math.min(...lats) - 0.01, Math.max(...lons) + 0.01, Math.max(...lats) + 0.01]
  let src: HeightSource | null = null
  const source = async () => (src ??= await heightSourceFor(project.id, box))

  // 1. profile
  let profile = profileOf(st.profiles, version.id)
  if (!profile) {
    progress('ساخت پروفیل ارتفاعی…')
    const s = sample(coords, Math.max(100, version.length_m / 1500), 2000)
    const h = await (await source()).heights(s, (d, t) => progress(`خواندن ارتفاع مسیر… ${d} از ${t}`))
    if (h.some((x) => !Number.isFinite(x))) throw new Error('منبع ارتفاع برای بخشی از مسیر مقدار ندارد؛ مدل ارتفاعی پوشش‌دهنده بارگذاری کنید.')
    const points = s.map((p, i) => [Math.round(p.d * 100) / 100, Math.round(h[i] * 10) / 10, +p.lon.toFixed(6), +p.lat.toFixed(6)] as [number, number, number, number])
    const kind = (await source()).kind
    profile = await st.saveProfile({ version_id: version.id, source: kind === 'geotiff' ? 'dem' : kind === 'tiles' ? 'copernicus' : 'open-meteo', source_label: (await source()).label, resolution_m: (await source()).resolutionM, step_m: s.length > 1 ? s[1].d : 100, points, stats: profileStats(points, 10) as unknown as Record<string, unknown> })
  }
  // 2. cross slope (± offset)
  const offset = 50
  let crossPct: (number | null)[] | null = null
  try {
    progress('اندازه‌گیری شیب عرضی…')
    const pts = profile.points.length > 1200 ? profile.points.filter((_, i) => i % Math.ceil(profile!.points.length / 1200) === 0 || i === profile!.points.length - 1) : profile.points
    const side = sidePoints(pts, offset)
    const s = await source()
    const hl = await s.heights(side.left, (d, t) => progress(`شیب عرضی (چپ)… ${d} از ${t}`)), hr = await s.heights(side.right, (d, t) => progress(`شیب عرضی (راست)… ${d} از ${t}`))
    const cs = crossSlopes(hl, hr, offset)
    // back onto every profile sample (nearest measured sample)
    crossPct = profile.points.map((p) => { let best = 0; for (let k = 1; k < pts.length; k++) if (Math.abs(pts[k][0] - p[0]) < Math.abs(pts[best][0] - p[0])) best = k; return Number.isFinite(cs[best]) ? cs[best] : null })
  } catch { crossPct = null }
  // 3. PostGIS
  progress('تحلیل تقاطع‌ها و پهنه‌ها روی سرور (PostGIS)…')
  const { data, error } = await supabase.rpc('rpl_analyze_version', { p_version: version.id, p_buffer_m: settings.bufferM })
  if (error) throw new Error(/rpl_analyze_version|does not exist|schema cache/i.test(error.message) ? 'تابع تحلیل مکانی در پایگاه داده نیست (supabase/routeplanner/002_routeplanner_analysis.sql).' : error.message)
  const spatial = data as SpatialResult
  // 4. terrain, critical points, coverage
  const pipe = pipeOf(project)
  const terrain = terrainSegments({ profile: profile.points, crossPct }, settings.segmentM, pipe.d * 0.0254, settings.terrain)
  const critical = criticalPoints({ spatial, terrain, profile: profile.points, turns: version.turn_points, t: settings.terrain })
  const cov = coverage(spatial.layers, true, crossPct != null)
  const result: GisResult = { spatial, terrain, critical, coverage: cov, heightSource: profile.source_label, crossOffsetM: crossPct ? offset : null }
  progress('ثبت نتیجه…')
  return st.saveAnalysis({ projectId: project.id, versionId: version.id, kind: 'gis', params: { segmentM: settings.segmentM, bufferM: settings.bufferM, terrain: settings.terrain, profileId: profile.id, crossOffsetM: crossPct ? offset : null }, result: result as unknown as Record<string, unknown> })
}

/** the 13 criteria of the comparison for one route (null where the data is missing) */
export function metricsOf(r: RouteRow): Partial<Record<import('../lib/mcda').CriterionKey, number | null>> {
  const res = r.result, rk = r.risk
  const cx = (cats: string[]) => (res ? res.spatial.crossings.filter((c) => cats.includes(c.category)).length : null)
  const hasLayer = (cats: string[]) => !!res?.spatial.layers.some((l) => cats.includes(l.category) && l.features > 0)
  return {
    length: Math.round(r.version.length_m) / 1000,
    cost: r.cost?.total ?? null,
    earthworks: res?.terrain.length ? res.terrain.reduce((t, s) => t + s.earthM3, 0) : null,
    water: hasLayer(['river', 'stream', 'canal']) ? cx(['river', 'stream', 'canal']) : null,
    roadrail: hasLayer(['road', 'railway']) ? cx(['road', 'railway']) : null,
    geology: rk?.geology.mean ?? null,
    geotech: rk?.geotech.mean ?? null,
    slope: res?.terrain.length ? Math.round(res.terrain.reduce((t, s) => t + s.climbM, 0)) : null,
    land: r.cost?.items.find((i) => i.key === 'land')?.amount ?? null,
    construction: rk?.construction.mean ?? null,
    operation: rk?.operation.mean ?? null,
    environment: rk?.environment.mean ?? null,
    access: rk?.access.mean ?? null,
  }
}
