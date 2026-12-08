import { CATEGORY, type LayerCategory } from './layers.ts'

/**
 * Phase 2 analysis of one route version, on top of what PostGIS returns (rpl_analyze_version): terrain classes from the
 * elevation profile and the cross slope, an earthworks estimate, the critical points, and — per category — whether the
 * analysis was done at all. Nothing here invents data: a category without a layer is «not analysed».
 */

// ------------------------------------------------------------------------------------------------ what PostGIS returns

export interface Crossing { layer_id: string; category: LayerCategory; layer: string; feature_id: string; name: string; legal_hard: boolean; chainage_m: number; lon: number; lat: number; angle_deg: number | null }
export interface Zone { layer_id: string; category: LayerCategory; layer: string; feature_id: string; name: string; legal_hard: boolean; from_m: number; to_m: number; length_m: number }
export interface Near { layer_id: string; category: LayerCategory; layer: string; feature_id: string; name: string; distance_m: number; chainage_m: number }
export interface LayerInfo { id: string; category: LayerCategory; name: string; features: number; legal_hard: boolean; source_org: string; source_date: string | null; accuracy_m: number | null; reliability: 'high' | 'medium' | 'low' }
export interface SpatialResult {
  length_m: number; buffer_m: number; layers: LayerInfo[]
  crossings: Crossing[]; zones: Zone[]; near: Near[]
  access: { km: number; road_m: number | null }[]; has_roads: boolean
}

// ------------------------------------------------------------------------------------------------ terrain

/** profile: [distance_m, elevation_m, lon, lat]; cross: the ground slope across the route at the same samples (%), or null */
export interface TerrainInput { profile: [number, number, number, number][]; crossPct: (number | null)[] | null }
export type TerrainClass = 'flat' | 'rolling' | 'hilly' | 'mountainous'
export const TERRAIN_FA: Record<TerrainClass, string> = { flat: 'دشت', rolling: 'تپه‌ماهور ملایم', hilly: 'تپه‌ماهور', mountainous: 'کوهستانی' }

export interface TerrainSettings {
  /** longitudinal grade above which a stretch needs special construction (winching, anchoring), % */
  steepGradePct: number
  /** cross slope above which the right of way needs a cut bench (heavy earthworks), % */
  heavyCrossPct: number
  /** working-strip width that is graded across the slope, m */
  rowWidthM: number
  /** depth of cover over the pipe, m */
  coverM: number
}
export const DEFAULT_TERRAIN: TerrainSettings = { steepGradePct: 15, heavyCrossPct: 20, rowWidthM: 20, coverM: 1.0 }

export interface TerrainSegment {
  i: number; fromM: number; toM: number
  minZ: number; maxZ: number; climbM: number
  /** mean and largest |longitudinal grade| inside the segment, % */
  meanGradePct: number; maxGradePct: number
  /** mean |cross slope|, % (null without cross-slope samples) */
  crossPct: number | null
  cls: TerrainClass
  heavy: boolean
  /** cut volume of the bench graded across the slope plus the trench, m³ (an estimate, see earthworks()) */
  earthM3: number
}

/** class of a stretch from its slopes (cross slope first: it decides the construction method) */
export function classify(meanGrade: number, cross: number | null): TerrainClass {
  const s = Math.max(meanGrade, cross ?? 0)
  return s < 5 ? 'flat' : s < 10 ? 'rolling' : s < 25 ? 'hilly' : 'mountainous'
}

/**
 * Earthworks per metre of route (m³/m): the trench (bottom width = pipe + 0.6 m, depth = pipe + cover, sides vertical)
 * plus, on a cross slope s, the cut of a level bench of the working-strip width W balanced cut-to-fill: W² · s / 8.
 */
export function earthworksPerM(diameterM: number, crossPct: number | null, t: TerrainSettings = DEFAULT_TERRAIN): number {
  const trench = (diameterM + 0.6) * (diameterM + t.coverM)
  const s = Math.abs(crossPct ?? 0) / 100
  return trench + (t.rowWidthM ** 2 * s) / 8
}

export function terrainSegments(input: TerrainInput, segmentM = 1000, diameterM = 0.9144, t: TerrainSettings = DEFAULT_TERRAIN): TerrainSegment[] {
  const p = input.profile
  if (p.length < 2) return []
  const total = p[p.length - 1][0]
  const n = Math.max(1, Math.ceil(total / segmentM - 1e-9))
  const out: TerrainSegment[] = []
  for (let i = 0; i < n; i++) {
    const from = i * segmentM, to = Math.min(total, (i + 1) * segmentM)
    const idx = p.map((_, k) => k).filter((k) => p[k][0] >= from - 1e-6 && p[k][0] <= to + 1e-6)
    if (idx.length < 2) {
      const k = p.findIndex((q) => q[0] > from)
      if (k > 0) idx.splice(0, idx.length, k - 1, k)
    }
    let gs = 0, gl = 0, gmax = 0, climb = 0, zmin = Infinity, zmax = -Infinity, earth = 0, cs = 0, cn = 0
    for (let a = 0; a < idx.length; a++) {
      const k = idx[a]
      zmin = Math.min(zmin, p[k][1]); zmax = Math.max(zmax, p[k][1])
      const c = input.crossPct?.[k]
      if (c != null && Number.isFinite(c)) { cs += Math.abs(c); cn++ }
      if (a === 0) continue
      const j = idx[a - 1], dx = p[k][0] - p[j][0]
      if (dx <= 0) continue
      const g = Math.abs((p[k][1] - p[j][1]) / dx) * 100
      gs += g * dx; gl += dx; gmax = Math.max(gmax, g)
      if (p[k][1] > p[j][1]) climb += p[k][1] - p[j][1]
      const cAvg = [input.crossPct?.[j], input.crossPct?.[k]].filter((x): x is number => x != null && Number.isFinite(x))
      earth += earthworksPerM(diameterM, cAvg.length ? cAvg.reduce((s, x) => s + Math.abs(x), 0) / cAvg.length : null, t) * dx
    }
    const mean = gl ? gs / gl : 0
    const cross = cn ? cs / cn : null
    out.push({
      i, fromM: from, toM: to, minZ: r1(zmin), maxZ: r1(zmax), climbM: r1(climb), meanGradePct: r1(mean), maxGradePct: r1(gmax),
      crossPct: cross == null ? null : r1(cross), cls: classify(mean, cross), heavy: gmax >= t.steepGradePct || (cross ?? 0) >= t.heavyCrossPct, earthM3: Math.round(earth),
    })
  }
  return out
}

/** the cross slope at each profile sample from the ground heights on both sides (offset m to the left and right), % */
export function crossSlopes(left: number[], right: number[], offsetM: number): number[] {
  return left.map((l, i) => Math.round(((right[i] - l) / (2 * offsetM)) * 1000) / 10)
}

/** points offset perpendicular to the route at every sample (left and right), from the direction of the neighbours */
export function sidePoints(profile: [number, number, number, number][], offsetM: number): { left: { lon: number; lat: number }[]; right: { lon: number; lat: number }[] } {
  const left: { lon: number; lat: number }[] = [], right: { lon: number; lat: number }[] = []
  for (let i = 0; i < profile.length; i++) {
    const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)]
    const kx = 111320 * Math.cos((profile[i][3] * Math.PI) / 180), ky = 110540
    let dx = (b[2] - a[2]) * kx, dy = (b[3] - a[3]) * ky
    const L = Math.hypot(dx, dy) || 1
    dx /= L; dy /= L
    // left of the direction of travel = (-dy, dx)
    left.push({ lon: profile[i][2] + (-dy * offsetM) / kx, lat: profile[i][3] + (dx * offsetM) / ky })
    right.push({ lon: profile[i][2] + (dy * offsetM) / kx, lat: profile[i][3] + (-dx * offsetM) / ky })
  }
  return { left, right }
}

// ------------------------------------------------------------------------------------------------ coverage

export type Coverage = Record<string, { analysed: boolean; layers: string[]; text: string }>
/** for each analysis topic: was there data, from which layers — or that it was not analysed */
export function coverage(layers: LayerInfo[], hasProfile: boolean, hasCross: boolean): Coverage {
  const by = (cats: LayerCategory[]) => layers.filter((l) => cats.includes(l.category) && l.features > 0)
  const topic = (cats: LayerCategory[], label: string) => {
    const ls = by(cats)
    return { analysed: ls.length > 0, layers: ls.map((l) => l.name), text: ls.length ? `${label}: ${ls.map((l) => `${l.name} (${l.source_org || 'منبع ثبت نشده'})`).join('، ')}` : `${label}: تحلیل انجام نشد — لایه‌ای بارگذاری نشده است.` }
  }
  return {
    topography: { analysed: hasProfile, layers: [], text: hasProfile ? `پروفیل ارتفاعی${hasCross ? ' و شیب عرضی' : ' (بدون شیب عرضی)'}` : 'توپوگرافی: پروفیل ارتفاعی ساخته نشده است.' },
    geology: topic(['fault'], 'گسل‌ها'),
    geotech: topic(['landslide', 'unstable_soil', 'rocky', 'subsidence', 'liquefaction'], 'ژئوتکنیک'),
    hydrology: topic(['river', 'stream', 'canal', 'flood', 'catchment'], 'هیدرولوژی'),
    landuse: topic(['residential', 'agricultural', 'industrial', 'forest', 'protected', 'military'], 'کاربری اراضی'),
    infra: topic(['road', 'railway', 'pipeline', 'powerline', 'facility', 'canal'], 'زیرساخت‌ها'),
    access: topic(['road', 'railway'], 'دسترسی'),
  }
}

// ------------------------------------------------------------------------------------------------ critical points

export type Severity = 'critical' | 'high' | 'medium'
export interface CriticalPoint { km: number; lon: number | null; lat: number | null; kind: string; severity: Severity; text: string }
export const SEVERITY_FA: Record<Severity, string> = { critical: 'بحرانی', high: 'زیاد', medium: 'متوسط' }

const CROSSING_SEVERITY: Partial<Record<LayerCategory, Severity>> = { fault: 'critical', river: 'high', railway: 'high', pipeline: 'high', road: 'medium', stream: 'medium', canal: 'medium', powerline: 'medium' }
const ZONE_SEVERITY: Partial<Record<LayerCategory, Severity>> = { landslide: 'critical', liquefaction: 'high', subsidence: 'high', unstable_soil: 'high', flood: 'high', protected: 'critical', military: 'critical', residential: 'critical', forest: 'medium', rocky: 'medium' }

/**
 * The points of the route an engineer must look at: crossings of faults, rivers, railways and other pipelines; entry
 * into hazard or restricted zones; steep stretches; sharp bends; crossings at a low angle; legal hard constraints.
 */
export function criticalPoints(a: {
  spatial: SpatialResult | null
  terrain: TerrainSegment[]
  profile: [number, number, number, number][]
  turns: { km: number; lon: number; lat: number; angle: number }[]
  t?: TerrainSettings
  minCrossingAngle?: number
  sharpBendDeg?: number
}): CriticalPoint[] {
  const t = a.t ?? DEFAULT_TERRAIN
  const out: CriticalPoint[] = []
  const at = (m: number) => { const p = a.profile.reduce((best, q) => (Math.abs(q[0] - m) < Math.abs(best[0] - m) ? q : best), a.profile[0] ?? [0, 0, NaN, NaN]); return { lon: Number.isFinite(p[2]) ? p[2] : null, lat: Number.isFinite(p[3]) ? p[3] : null } }
  for (const c of a.spatial?.crossings ?? []) {
    const sev: Severity = c.legal_hard ? 'critical' : CROSSING_SEVERITY[c.category] ?? 'medium'
    const low = c.angle_deg != null && c.angle_deg < (a.minCrossingAngle ?? 60)
    out.push({ km: c.chainage_m / 1000, lon: c.lon, lat: c.lat, kind: `crossing:${c.category}`, severity: low && sev === 'medium' ? 'high' : sev,
      text: `تقاطع با ${CATEGORY[c.category].fa}${c.name ? ` «${c.name}»` : ''}${c.angle_deg != null ? ` با زاویهٔ ${Math.round(c.angle_deg)}°` : ''}${low ? ' (زاویهٔ کم: طول تقاطع و هزینه بیشتر)' : ''}${c.legal_hard ? ' — قید قطعی' : ''}` })
  }
  for (const z of a.spatial?.zones ?? []) {
    const sev: Severity = z.legal_hard ? 'critical' : ZONE_SEVERITY[z.category] ?? 'medium'
    const p = at(z.from_m)
    out.push({ km: z.from_m / 1000, ...p, kind: `zone:${z.category}`, severity: sev,
      text: `عبور از ${CATEGORY[z.category].fa}${z.name ? ` «${z.name}»` : ''} به طول ${Math.round(z.length_m)} متر (کیلومتر ${(z.from_m / 1000).toFixed(2)} تا ${(z.to_m / 1000).toFixed(2)})${z.legal_hard ? ' — قید قطعی' : ''}` })
  }
  for (const s of a.terrain) {
    if (s.maxGradePct >= t.steepGradePct) { const p = at((s.fromM + s.toM) / 2); out.push({ km: s.fromM / 1000, ...p, kind: 'steep', severity: s.maxGradePct >= t.steepGradePct * 1.6 ? 'critical' : 'high', text: `شیب طولی ${s.maxGradePct.toFixed(1)}٪ در کیلومتر ${(s.fromM / 1000).toFixed(1)} تا ${(s.toM / 1000).toFixed(1)}` }) }
    if ((s.crossPct ?? 0) >= t.heavyCrossPct) { const p = at((s.fromM + s.toM) / 2); out.push({ km: s.fromM / 1000, ...p, kind: 'side_slope', severity: (s.crossPct ?? 0) >= 35 ? 'critical' : 'high', text: `شیب عرضی ${s.crossPct!.toFixed(1)}٪ (عملیات خاکی سنگین، ${s.earthM3.toLocaleString('en-US')} مترمکعب) در کیلومتر ${(s.fromM / 1000).toFixed(1)} تا ${(s.toM / 1000).toFixed(1)}` }) }
  }
  for (const b of a.turns) if (Math.abs(b.angle) >= (a.sharpBendDeg ?? 45)) out.push({ km: b.km, lon: b.lon, lat: b.lat, kind: 'bend', severity: 'medium', text: `تغییر جهت تند ${Math.abs(b.angle).toFixed(0)}° (نیاز به خم القایی یا زانوی پیش‌ساخته)` })
  const rank: Record<Severity, number> = { critical: 0, high: 1, medium: 2 }
  return out.sort((x, y) => x.km - y.km || rank[x.severity] - rank[y.severity])
}

const r1 = (x: number) => Math.round(x * 10) / 10
