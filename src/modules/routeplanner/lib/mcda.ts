/**
 * Multi-criteria comparison of routes (phase 3): weighted sum (min–max normalised, i.e. weighted overlay of scores),
 * TOPSIS, the Pareto set, AHP weights from pairwise judgements with their consistency ratio, and the sensitivity of the
 * ranking to every weight. The best route is never reported by one number alone: why() lists where it wins and loses.
 */

export type CriterionKey =
  | 'length' | 'cost' | 'earthworks' | 'water' | 'roadrail' | 'geology' | 'geotech' | 'slope' | 'land' | 'construction' | 'operation' | 'environment' | 'access'
export const CRITERIA: { key: CriterionKey; fa: string; unit: string }[] = [
  { key: 'length', fa: 'طول مسیر', unit: 'km' },
  { key: 'cost', fa: 'هزینهٔ تخمینی احداث', unit: 'currency' },
  { key: 'earthworks', fa: 'حجم عملیات خاکی', unit: 'm³' },
  { key: 'water', fa: 'تقاطع رودخانه و مسیل', unit: 'عدد' },
  { key: 'roadrail', fa: 'تقاطع جاده و راه‌آهن', unit: 'عدد' },
  { key: 'geology', fa: 'شرایط زمین‌شناسی', unit: 'امتیاز ریسک' },
  { key: 'geotech', fa: 'شرایط ژئوتکنیکی', unit: 'امتیاز ریسک' },
  { key: 'slope', fa: 'شیب و تغییرات ارتفاع', unit: 'm صعود' },
  { key: 'land', fa: 'هزینهٔ تملک اراضی', unit: 'currency' },
  { key: 'construction', fa: 'ریسک اجرایی', unit: 'امتیاز ریسک' },
  { key: 'operation', fa: 'ریسک بهره‌برداری', unit: 'امتیاز ریسک' },
  { key: 'environment', fa: 'محدودیت‌های محیط‌زیستی', unit: 'امتیاز ریسک' },
  { key: 'access', fa: 'دسترسی تعمیراتی', unit: 'امتیاز ریسک' },
]
/** suggested weights (sum 1): cost and safety first, then constructability */
export const DEFAULT_WEIGHTS: Record<CriterionKey, number> = {
  length: 0.06, cost: 0.18, earthworks: 0.06, water: 0.07, roadrail: 0.05, geology: 0.1, geotech: 0.1, slope: 0.05, land: 0.08, construction: 0.08, operation: 0.06, environment: 0.07, access: 0.04,
}

export interface Alternative { id: string; name: string; values: Partial<Record<CriterionKey, number | null>> }
export type Weights = Partial<Record<CriterionKey, number>>

/** criteria usable for the set: a value for every alternative (missing data removes the criterion, and says so) */
export function usable(alts: Alternative[], weights: Weights): { keys: CriterionKey[]; dropped: CriterionKey[] } {
  const keys: CriterionKey[] = [], dropped: CriterionKey[] = []
  for (const c of CRITERIA) {
    if (!(weights[c.key] ?? 0)) continue
    if (alts.every((a) => a.values[c.key] != null && Number.isFinite(a.values[c.key] as number))) keys.push(c.key); else dropped.push(c.key)
  }
  return { keys, dropped }
}
const norm = (w: Weights, keys: CriterionKey[]) => { const s = keys.reduce((t, k) => t + (w[k] ?? 0), 0) || 1; return Object.fromEntries(keys.map((k) => [k, (w[k] ?? 0) / s])) as Record<CriterionKey, number> }

/** weighted sum on min–max normalised «benefit» scores (all criteria are costs: lower is better); 0–100 */
export function weightedSum(alts: Alternative[], weights: Weights): { id: string; score: number; parts: Partial<Record<CriterionKey, number>> }[] {
  const { keys } = usable(alts, weights)
  const w = norm(weights, keys)
  return alts.map((a) => {
    const parts: Partial<Record<CriterionKey, number>> = {}
    let sc = 0
    for (const k of keys) {
      const xs = alts.map((x) => x.values[k] as number), lo = Math.min(...xs), hi = Math.max(...xs)
      const b = hi === lo ? 1 : (hi - (a.values[k] as number)) / (hi - lo)
      parts[k] = Math.round(b * w[k] * 1000) / 10
      sc += b * w[k]
    }
    return { id: a.id, score: Math.round(sc * 1000) / 10, parts }
  })
}

/** TOPSIS closeness (0–1, higher is better), vector normalisation, all criteria minimised */
export function topsis(alts: Alternative[], weights: Weights): { id: string; closeness: number }[] {
  const { keys } = usable(alts, weights)
  const w = norm(weights, keys)
  const v = alts.map((a) => keys.map((k) => { const den = Math.sqrt(alts.reduce((t, x) => t + (x.values[k] as number) ** 2, 0)) || 1; return ((a.values[k] as number) / den) * w[k] }))
  const ideal = keys.map((_, j) => Math.min(...v.map((r) => r[j]))), worst = keys.map((_, j) => Math.max(...v.map((r) => r[j])))
  return alts.map((a, i) => {
    const dp = Math.hypot(...v[i].map((x, j) => x - ideal[j])), dn = Math.hypot(...v[i].map((x, j) => x - worst[j]))
    return { id: a.id, closeness: dp + dn === 0 ? 1 : Math.round((dn / (dp + dn)) * 1000) / 1000 }
  })
}

/** alternatives no other alternative beats on every criterion (and strictly on one) */
export function pareto(alts: Alternative[], keys: CriterionKey[]): string[] {
  return alts.filter((a) => !alts.some((b) => b !== a && keys.every((k) => (b.values[k] as number) <= (a.values[k] as number)) && keys.some((k) => (b.values[k] as number) < (a.values[k] as number)))).map((a) => a.id)
}

/** Saaty's random index for n = 1…10 */
const RI = [0, 0, 0, 0.58, 0.9, 1.12, 1.24, 1.32, 1.41, 1.45, 1.49]
/** AHP: weights from a reciprocal pairwise matrix (principal eigenvector), λmax, CI and CR (acceptable when CR < 0.1) */
export function ahp(m: number[][]): { weights: number[]; lambda: number; ci: number; cr: number } {
  const n = m.length
  let w = new Array(n).fill(1 / n)
  for (let it = 0; it < 200; it++) {
    const nw = m.map((row) => row.reduce((t, x, j) => t + x * w[j], 0))
    const s = nw.reduce((a, b) => a + b, 0)
    const next = nw.map((x) => x / s)
    if (next.every((x, i) => Math.abs(x - w[i]) < 1e-12)) { w = next; break }
    w = next
  }
  const lambda = m.reduce((t, row, i) => t + row.reduce((u, x, j) => u + x * w[j], 0) / w[i], 0) / n
  const ci = n > 1 ? (lambda - n) / (n - 1) : 0
  const cr = n > 2 ? ci / (RI[n] ?? 1.49) : 0
  return { weights: w.map((x) => Math.round(x * 10000) / 10000), lambda: Math.round(lambda * 1000) / 1000, ci: Math.round(ci * 10000) / 10000, cr: Math.round(cr * 10000) / 10000 }
}

/** how the winner (weighted sum) changes when one weight is scaled from 0 to 3× (the others keep their proportions) */
export function sensitivity(alts: Alternative[], weights: Weights, steps = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3]): { key: CriterionKey; points: { factor: number; scores: Record<string, number>; winner: string }[]; flips: number[] }[] {
  const { keys } = usable(alts, weights)
  return keys.map((k) => {
    const points = steps.map((f) => {
      const w = { ...weights, [k]: (weights[k] ?? 0) * f }
      const r = weightedSum(alts, w)
      const winner = r.reduce((a, b) => (b.score > a.score ? b : a)).id
      return { factor: f, scores: Object.fromEntries(r.map((x) => [x.id, x.score])), winner }
    })
    const flips = points.filter((p, i) => i > 0 && p.winner !== points[i - 1].winner).map((p) => p.factor)
    return { key: k, points, flips }
  })
}

/** where the winner is better and worse than the runner-up (by the weighted contribution of each criterion) */
export function why(alts: Alternative[], weights: Weights): { winner: string; runnerUp: string | null; gains: { key: CriterionKey; delta: number }[]; losses: { key: CriterionKey; delta: number }[] } | null {
  const r = weightedSum(alts, weights).sort((a, b) => b.score - a.score)
  if (!r.length) return null
  const [w, ru] = r
  if (!ru) return { winner: w.id, runnerUp: null, gains: [], losses: [] }
  const keys = Object.keys(w.parts) as CriterionKey[]
  const d = keys.map((k) => ({ key: k, delta: Math.round(((w.parts[k] ?? 0) - (ru.parts[k] ?? 0)) * 10) / 10 }))
  return { winner: w.id, runnerUp: ru.id, gains: d.filter((x) => x.delta > 0).sort((a, b) => b.delta - a.delta), losses: d.filter((x) => x.delta < 0).sort((a, b) => a.delta - b.delta) }
}
