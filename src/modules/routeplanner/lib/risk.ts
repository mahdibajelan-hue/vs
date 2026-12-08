import type { LayerCategory } from './layers.ts'
import type { SpatialResult, TerrainSegment } from './gis.ts'

/**
 * Route risk (phase 3): ten risk categories scored 0–100 for every segment of the route, from the spatial analysis and
 * the terrain. A category whose data is missing scores null («not assessed»), never 0. Legal / technical hard limits
 * are listed apart: they cannot be offset by a good score elsewhere.
 * Every rule is a plain table here, so a reviewer can follow each number; an expert may override a score with a reason
 * (rpl_risk_reviews) and the calculated value is kept next to it.
 */

export type RiskCat = 'geology' | 'geotech' | 'flood' | 'residential' | 'land' | 'infra' | 'access' | 'construction' | 'environment' | 'operation'
export const RISK_FA: Record<RiskCat, string> = {
  geology: 'زمین‌شناسی', geotech: 'ژئوتکنیکی', flood: 'سیلاب', residential: 'عبور از مناطق مسکونی', land: 'تملک اراضی',
  infra: 'تقاطع با زیرساخت‌ها', access: 'دسترسی اجرایی', construction: 'عملیات حفاری و اجرا', environment: 'محیط‌زیستی', operation: 'بهره‌برداری و تعمیرات',
}
export const RISK_CATS = Object.keys(RISK_FA) as RiskCat[]

export type Level = 'low' | 'moderate' | 'significant' | 'high' | 'critical'
export const LEVEL_FA: Record<Level, string> = { low: 'کم', moderate: 'متوسط', significant: 'قابل توجه', high: 'زیاد', critical: 'بحرانی' }
export const LEVEL_COLOR: Record<Level, string> = { low: '#16a34a', moderate: '#84cc16', significant: '#eab308', high: '#f97316', critical: '#dc2626' }
/** upper bounds of low, moderate, significant, high (the rest is critical); configurable per project */
export const DEFAULT_THRESHOLDS: [number, number, number, number] = [20, 40, 60, 80]
export function levelOf(score: number, th: number[] = DEFAULT_THRESHOLDS): Level {
  return score <= th[0] ? 'low' : score <= th[1] ? 'moderate' : score <= th[2] ? 'significant' : score <= th[3] ? 'high' : 'critical'
}

export interface SegmentRisk {
  i: number; fromM: number; toM: number
  scores: Record<RiskCat, number | null>
  /** why each score is what it is */
  why: Partial<Record<RiskCat, string>>
  /** the largest score (the governing risk) and the mean of the assessed categories */
  max: number | null; mean: number | null
  hard: string[]
  overridden: Partial<Record<RiskCat, { computed: number | null; adjusted: number; reason: string }>>
}

const has = (s: SpatialResult | null, cats: LayerCategory[]) => !!s?.layers.some((l) => cats.includes(l.category) && l.features > 0)
const inSeg = (from: number, to: number) => (m: number) => m >= from && m < to
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))

/** score of a stretch from the fraction f (0–1) of it inside a zone: entering at all gives `base`, all of it `full` */
const partial = (f: number, base: number, full: number) => (f <= 0 ? 0 : Math.round(base + (full - base) * Math.min(1, f)))

export function segmentRisks(a: { spatial: SpatialResult | null; terrain: TerrainSegment[]; lengthM: number; segmentM?: number; reviews?: { segment: number; category: string; adjusted: number; reason: string }[] }): SegmentRisk[] {
  const segM = a.segmentM ?? 1000
  const n = Math.max(1, Math.ceil(a.lengthM / segM - 1e-9))
  const s = a.spatial
  const out: SegmentRisk[] = []
  for (let i = 0; i < n; i++) {
    const from = i * segM, to = Math.min(a.lengthM, (i + 1) * segM), L = Math.max(1, to - from)
    const inside = inSeg(from, to)
    const zoneFrac = (cats: LayerCategory[]) => (s?.zones ?? []).filter((z) => cats.includes(z.category)).reduce((t, z) => t + overlap(from, to, z.from_m, z.to_m), 0) / L
    const crossings = (cats: LayerCategory[]) => (s?.crossings ?? []).filter((c) => cats.includes(c.category) && inside(c.chainage_m))
    const nearest = (cats: LayerCategory[]) => Math.min(Infinity, ...(s?.near ?? []).filter((x) => cats.includes(x.category) && x.chainage_m >= from - 500 && x.chainage_m < to + 500).map((x) => x.distance_m))
    const terr = a.terrain.filter((t) => overlap(from, to, t.fromM, t.toM) > 0)
    const grade = terr.length ? Math.max(...terr.map((t) => t.maxGradePct)) : null
    const cross = terr.some((t) => t.crossPct != null) ? Math.max(...terr.map((t) => t.crossPct ?? 0)) : null
    const scores = {} as Record<RiskCat, number | null>
    const why: Partial<Record<RiskCat, string>> = {}
    const set = (k: RiskCat, v: number | null, w: string) => { scores[k] = v == null ? null : Math.max(0, Math.min(100, Math.round(v))); if (v != null) why[k] = w }

    // geology: faults
    if (has(s, ['fault'])) {
      const fx = crossings(['fault']).length, fn = nearest(['fault'])
      set('geology', fx ? 85 : fn <= 500 ? 55 : fn <= 2000 ? 30 : 10, fx ? `${fx} تقاطع با گسل` : fn <= 2000 ? `گسل در ${Math.round(fn)} متری` : 'گسلی در نزدیکی نیست')
    } else set('geology', null, '')

    // geotechnics: hazard zones and slopes
    const geoLayers = has(s, ['landslide', 'unstable_soil', 'subsidence', 'liquefaction'])
    if (geoLayers || grade != null) {
      const slope = Math.min(70, Math.max(grade ?? 0, (cross ?? 0) * 1.2) * 2.5)
      const z = Math.max(partial(zoneFrac(['landslide']), 75, 95), partial(zoneFrac(['liquefaction']), 60, 80), partial(zoneFrac(['unstable_soil']), 55, 75), partial(zoneFrac(['subsidence']), 50, 70))
      set('geotech', Math.max(slope, z, 5), z > slope ? 'پهنهٔ رانشی / ناپایدار / فرونشست' : `شیب طولی ${grade ?? 0}٪، عرضی ${cross ?? '—'}٪`)
    } else set('geotech', null, '')

    // flood: flood zones, rivers, streams
    if (has(s, ['flood', 'river', 'stream', 'canal'])) {
      const rx = crossings(['river']).length, sx = crossings(['stream']).length
      const v = Math.max(partial(zoneFrac(['flood']), 60, 85), rx ? 55 + 10 * (rx - 1) : 0, sx ? 35 + 5 * (sx - 1) : 0, nearest(['river']) <= 200 ? 35 : 10)
      set('flood', v, `${rx} تقاطع رودخانه، ${sx} مسیل${zoneFrac(['flood']) > 0 ? '، داخل پهنهٔ سیلابی' : ''}`)
    } else set('flood', null, '')

    // residential
    if (has(s, ['residential'])) {
      const f = zoneFrac(['residential']), d = nearest(['residential'])
      set('residential', f > 0 ? partial(f, 85, 100) : d <= 200 ? 70 : d <= 500 ? 45 : 5, f > 0 ? 'عبور از داخل منطقهٔ مسکونی' : d < Infinity ? `منطقهٔ مسکونی در ${Math.round(d)} متری` : 'دور از مناطق مسکونی')
    } else set('residential', null, '')

    // land acquisition
    if (has(s, ['agricultural', 'residential', 'industrial', 'forest'])) {
      const v = Math.max(partial(zoneFrac(['residential']), 80, 95), partial(zoneFrac(['industrial']), 55, 75), partial(zoneFrac(['agricultural']), 35, 60), partial(zoneFrac(['forest']), 40, 60), 10)
      set('land', v, `کشاورزی ${Math.round(zoneFrac(['agricultural']) * 100)}٪، مسکونی ${Math.round(zoneFrac(['residential']) * 100)}٪، صنعتی ${Math.round(zoneFrac(['industrial']) * 100)}٪ از طول قطعه`)
    } else set('land', null, '')

    // infrastructure crossings
    if (has(s, ['road', 'railway', 'pipeline', 'powerline', 'canal', 'facility'])) {
      const w: Partial<Record<LayerCategory, number>> = { railway: 45, pipeline: 50, road: 25, powerline: 20, canal: 20 }
      const xs = crossings(['railway', 'pipeline', 'road', 'powerline', 'canal'])
      const low = xs.filter((c) => c.angle_deg != null && c.angle_deg < 60).length
      const fac = nearest(['facility']) <= 200 ? 40 : 0
      set('infra', Math.max(xs.reduce((t, c) => t + (w[c.category] ?? 15), 0) + 15 * low, fac, 5), `${xs.length} تقاطع${low ? ` (${low} با زاویهٔ کمتر از ۶۰°)` : ''}`)
    } else set('infra', null, '')

    // access: distance from the nearest road at the segment's kilometres
    if (s?.has_roads) {
      const d = s.access.filter((x) => x.km * 1000 >= from && x.km * 1000 <= to).map((x) => x.road_m ?? 5000)
      const m = d.length ? Math.max(...d) : 5000
      set('access', m <= 1000 ? 10 : m <= 3000 ? 35 : m < 5000 ? 60 : 80, m >= 5000 ? 'دورتر از ۵ کیلومتر از جاده' : `حداکثر ${Math.round(m)} متر تا جاده`)
    } else set('access', null, '')

    // construction: rock, steep ground, crossings that need trenchless methods
    if (has(s, ['rocky']) || grade != null || has(s, ['river', 'road', 'railway'])) {
      const v = Math.max(partial(zoneFrac(['rocky']), 50, 70), grade != null ? Math.min(80, grade * 3) : 0, cross != null ? Math.min(80, cross * 2) : 0, crossings(['river', 'railway']).length ? 55 : crossings(['road']).length ? 35 : 0, 5)
      set('construction', v, `${zoneFrac(['rocky']) > 0 ? 'زمین سنگی، ' : ''}شیب ${grade ?? '—'}٪${crossings(['river', 'railway']).length ? '، تقاطع نیازمند حفاری افقی/حفاظت' : ''}`)
    } else set('construction', null, '')

    // environment
    if (has(s, ['protected', 'forest', 'river'])) {
      const v = Math.max(partial(zoneFrac(['protected']), 85, 100), partial(zoneFrac(['forest']), 55, 75), crossings(['river']).length ? 40 : 0, nearest(['protected']) <= 500 ? 45 : 0, 5)
      set('environment', v, zoneFrac(['protected']) > 0 ? 'داخل منطقهٔ حفاظت‌شده' : zoneFrac(['forest']) > 0 ? 'عبور از جنگل' : 'بدون منطقهٔ حساس در مسیر')
    } else set('environment', null, '')

    // operation & maintenance: derived from access, ground and flood
    const parts = [scores.access != null ? scores.access * 0.7 : null, scores.geotech != null ? scores.geotech * 0.6 : null, scores.flood != null ? scores.flood * 0.6 : null].filter((x): x is number => x != null)
    if (parts.length) set('operation', Math.max(...parts, 5), 'از دسترسی، ژئوتکنیک و سیلاب')
    else set('operation', null, '')

    // expert overrides (the calculated value is kept)
    const overridden: SegmentRisk['overridden'] = {}
    for (const r of a.reviews ?? []) {
      if (r.segment !== i || !(r.category in RISK_FA)) continue
      const k = r.category as RiskCat
      overridden[k] = { computed: scores[k], adjusted: r.adjusted, reason: r.reason }
      scores[k] = r.adjusted
    }
    const vals = RISK_CATS.map((k) => scores[k]).filter((x): x is number => x != null)
    const hard = [
      ...(s?.zones ?? []).filter((z) => z.legal_hard && overlap(from, to, z.from_m, z.to_m) > 0).map((z) => `عبور از ${z.layer}${z.name ? ` «${z.name}»` : ''}`),
      ...(s?.crossings ?? []).filter((c) => c.legal_hard && inside(c.chainage_m)).map((c) => `تقاطع با ${c.layer}${c.name ? ` «${c.name}»` : ''}`),
    ]
    out.push({ i, fromM: from, toM: to, scores, why, max: vals.length ? Math.max(...vals) : null, mean: vals.length ? Math.round(vals.reduce((t, x) => t + x, 0) / vals.length) : null, hard, overridden })
  }
  return out
}

/** the route's risk per category: length-weighted mean of the segments, and the largest */
export function routeRisk(segs: SegmentRisk[]): Record<RiskCat, { mean: number | null; max: number | null }> & { overall: number | null; hardCount: number } {
  const res = {} as Record<RiskCat, { mean: number | null; max: number | null }>
  for (const k of RISK_CATS) {
    const xs = segs.filter((s) => s.scores[k] != null)
    const L = xs.reduce((t, s) => t + (s.toM - s.fromM), 0)
    res[k] = { mean: xs.length ? Math.round(xs.reduce((t, s) => t + (s.scores[k] as number) * (s.toM - s.fromM), 0) / (L || 1)) : null, max: xs.length ? Math.max(...xs.map((s) => s.scores[k] as number)) : null }
  }
  const means = RISK_CATS.map((k) => res[k].mean).filter((x): x is number => x != null)
  return Object.assign(res, { overall: means.length ? Math.round(means.reduce((a, b) => a + b, 0) / means.length) : null, hardCount: segs.reduce((t, s) => t + s.hard.length, 0) })
}
