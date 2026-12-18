import type { EstMaturity, EstRisk, EstSectionResult } from '../types'

/* ---------------------------------------------------------------------------
 * Risk-based contingency (Monte Carlo) — method after the cwicr-risk-calculator skill.
 *
 * Two kinds of uncertainty are simulated together:
 *  1. Estimating uncertainty of each cost section: a triangular distribution around the
 *     section's own cost (min / most likely = 1 / max factor), wider at earlier maturity.
 *     Sections share part of their draw (a common "market" component), because prices of
 *     steel, labour and equipment tend to move together — fully independent draws would
 *     make the spread unrealistically narrow.
 *  2. Discrete risk events from the project's risk register: each one happens with a
 *     probability set by its likelihood (1–5) and, when it happens, costs a share of the
 *     base set by its impact (1–5), itself drawn from a triangular range.
 *
 * The contingency is the gap between the chosen confidence level (P50/P80/P90) and the
 * deterministic base. A seeded generator keeps the same inputs giving the same number.
 * ------------------------------------------------------------------------- */

export const RISK_PROBABILITY = [0.05, 0.15, 0.3, 0.5, 0.7] as const
export const RISK_IMPACT_SHARE = [0.005, 0.015, 0.03, 0.06, 0.1] as const

/** spread of each section at feasibility maturity: [min factor, max factor], most likely 1 */
export const SECTION_SPREAD: Record<string, [number, number]> = {
  onshore: [0.92, 1.22],
  offshore: [0.9, 1.3],
  coating: [0.95, 1.12],
  compressor: [0.93, 1.2],
  launcher: [0.95, 1.15],
  receiver: [0.95, 1.15],
  blockValve: [0.95, 1.15],
  tieIn: [0.95, 1.15],
  telecom: [0.92, 1.2],
}
export const MATURITY_SPREAD: Record<EstMaturity, number> = { concept: 1.6, feasibility: 1, basic: 0.6 }

const ITER = 3000
const RHO = 0.35

export interface RiskDriver { key: string; label: string; kind: 'section' | 'event'; expectedUsd: number; p: number }
export interface RiskResult {
  base: number
  mean: number
  p10: number
  p50: number
  p80: number
  p90: number
  confidence: 50 | 80 | 90
  target: number
  contingency: number
  /** probability (0–1) that the old flat percentage would have been enough */
  pFlat: number
  flatPct: number
  /** cumulative curve: value at each percentile 0, 2.5, … 100 */
  curve: { p: number; v: number }[]
  hist: { from: number; to: number; n: number }[]
  drivers: RiskDriver[]
}

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** inverse CDF of a triangular distribution */
export function triInv(u: number, a: number, c: number, b: number) {
  if (b <= a) return c
  const fc = (c - a) / (b - a)
  return u < fc ? a + Math.sqrt(u * (b - a) * (c - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - c))
}

function quantile(sorted: Float64Array, p: number) {
  if (!sorted.length) return 0
  const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}

export function sectionRange(key: string, maturity: EstMaturity, scale = 1): [number, number] {
  const [mn, mx] = SECTION_SPREAD[key] ?? [0.92, 1.2]
  const k = MATURITY_SPREAD[maturity] * scale
  return [Math.max(0.5, 1 - (1 - mn) * k), 1 + (mx - 1) * k]
}

/**
 * @param sections direct cost sections (USD)
 * @param indirectShare indirect / direct — indirect costs follow the direct cost
 * @param scale multiplier on every spread and impact (sensitivity driver), default 1
 */
export function simulateRisk(args: {
  sections: EstSectionResult[]
  indirectShare: number
  risks: EstRisk[]
  maturity: EstMaturity
  confidence?: 50 | 80 | 90
  scale?: number
  flatPct?: number
}): RiskResult {
  // the same inputs are simulated several times per screen (methods, live panel, report) — remember the last few
  const key = JSON.stringify([args.sections.map((s) => [s.key, s.label, Math.round(s.totalUsd)]), args.indirectShare, args.risks.map((r) => [r.id, r.title, r.likelihood, r.impact]), args.maturity, args.confidence, args.scale, args.flatPct])
  const hit = CACHE.get(key)
  if (hit) return hit
  const res = simulate(args)
  CACHE.set(key, res)
  if (CACHE.size > 48) CACHE.delete(CACHE.keys().next().value as string)
  return res
}

const CACHE = new Map<string, RiskResult>()

function simulate(args: Parameters<typeof simulateRisk>[0]): RiskResult {
  const { sections, indirectShare, risks, maturity } = args
  const scale = args.scale ?? 1
  const confidence = args.confidence ?? 80
  const flatPct = args.flatPct ?? 0.15
  const direct = sections.reduce((a, s) => a + s.totalUsd, 0)
  const base = direct * (1 + indirectShare)
  const empty: RiskResult = { base, mean: base, p10: base, p50: base, p80: base, p90: base, confidence, target: base, contingency: 0, pFlat: 1, flatPct, curve: [], hist: [], drivers: [] }
  if (base <= 0) return empty

  const ranges = sections.map((s) => sectionRange(s.key, maturity, scale))
  const ev = risks.map((r) => ({
    p: Math.min(0.95, RISK_PROBABILITY[r.likelihood - 1] ?? 0.15),
    share: (RISK_IMPACT_SHARE[r.impact - 1] ?? 0.03) * scale,
  }))
  const rand = mulberry32(20260101 + sections.length * 7 + risks.length * 131)
  const out = new Float64Array(ITER)
  for (let i = 0; i < ITER; i++) {
    const common = rand()
    let d = 0
    for (let j = 0; j < sections.length; j++) {
      const u = RHO * common + (1 - RHO) * rand()
      const [a, b] = ranges[j]
      d += sections[j].totalUsd * triInv(Math.min(0.9999, Math.max(0.0001, u)), a, 1, b)
    }
    let total = d * (1 + indirectShare)
    for (const e of ev) {
      if (rand() < e.p) total += base * triInv(rand(), e.share * 0.5, e.share, e.share * 1.8)
    }
    out[i] = total
  }
  out.sort()
  const mean = out.reduce((a, b) => a + b, 0) / ITER
  const q = (p: number) => quantile(out, p)
  const p10 = q(0.1), p50 = q(0.5), p80 = q(0.8), p90 = q(0.9)
  const target = confidence === 50 ? p50 : confidence === 90 ? p90 : p80
  const flatLimit = base * (1 + flatPct)
  let below = 0
  for (let i = 0; i < ITER; i++) if (out[i] <= flatLimit) below++

  const curve = Array.from({ length: 41 }, (_, k) => ({ p: k * 2.5, v: q(Math.min(1, k * 0.025)) }))
  const lo = q(0.005), hi = q(0.995), bins = 26, w = (hi - lo) / bins || 1
  const hist = Array.from({ length: bins }, (_, k) => ({ from: lo + k * w, to: lo + (k + 1) * w, n: 0 }))
  for (let i = 0; i < ITER; i++) {
    const k = Math.floor((out[i] - lo) / w)
    if (k >= 0 && k < bins) hist[k].n++
  }

  const triMean = (a: number, b: number) => (a + 1 + b) / 3 - 1
  const drivers: RiskDriver[] = [
    ...sections.map((s, j) => ({ key: s.key, label: s.label, kind: 'section' as const, expectedUsd: s.totalUsd * (1 + indirectShare) * triMean(ranges[j][0], ranges[j][1]), p: 1 })),
    ...risks.map((r, j) => ({ key: r.id, label: r.title || 'ریسک بی‌نام', kind: 'event' as const, expectedUsd: base * ev[j].p * ev[j].share * (0.5 + 1 + 1.8) / 3, p: ev[j].p })),
  ].sort((a, b) => b.expectedUsd - a.expectedUsd)

  return { base, mean, p10, p50, p80, p90, confidence, target, contingency: Math.max(0, target - base), pFlat: below / ITER, flatPct, curve, hist, drivers }
}
