import type { Gray } from '../lib/detect'

/**
 * Where the weld lies on a film. A strip film of a large pipe is many times longer than high and the weld wanders along it,
 * so the bead is followed block by block: each block's profile across the film is a median, which lead letters, number plates
 * and IQI wires do not move.
 */
export interface Bead {
  /** false: the film was scanned upright; it is turned so the weld always runs along x */ turned: boolean
  /** light bead (a film as it is) or dark (a positive) */ light: boolean
  block: number; top: number[]; bottom: number[]; width: number
}
export const turn = (g: Gray): Gray => { const d = new Uint8Array(g.w * g.h); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) d[x * g.h + y] = g.d[y * g.w + x]; return { w: g.h, h: g.w, d } }
const med = (a: number[] | Float64Array) => { const s = Array.from(a).sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0 }
export const medianFilter = (a: number[], r: number) => a.map((_, i) => med(a.slice(Math.max(0, i - r), i + r + 1)))

/** median of each row between two columns */
function profile(g: Gray, x0: number, x1: number): Float64Array {
  const out = new Float64Array(g.h), n = x1 - x0, step = Math.max(1, Math.floor(n / 160)), h = new Uint32Array(256)
  for (let y = 0; y < g.h; y++) { h.fill(0); let c = 0; for (let x = x0; x < x1; x += step) { h[g.d[y * g.w + x]]++; c++ } let a = 0, v = 0; for (; v < 255; v++) { a += h[v]; if (a >= c / 2) break } out[y] = v }
  return out
}
const smooth = (p: Float64Array, r: number) => p.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - r); k <= Math.min(p.length - 1, i + r); k++) { s += p[k]; c++ } return s / c })

/** the band that stands out most from what is on both its sides; `near` keeps it by the band found for the whole film */
function band(p: Float64Array, sign: 1 | -1, near?: { a: number; b: number }): { a: number; b: number; gain: number } | null {
  const H = p.length, lo = Math.floor(H * 0.07), hi = Math.ceil(H * 0.93), C = new Float64Array(H + 1); for (let i = 0; i < H; i++) C[i + 1] = C[i] + p[i] * sign
  const m = (a: number, b: number) => (C[b] - C[a]) / Math.max(1, b - a), st = Math.max(1, Math.round(H / 240)); let best: { a: number; b: number; gain: number } | null = null
  const from = near ? Math.max(lo, near.a - (near.b - near.a) * 0.9) : lo, to = near ? Math.min(hi, near.b + (near.b - near.a) * 0.9) : hi
  for (let a = Math.floor(from); a < to; a += st) for (let w = Math.max(6, Math.round(H * 0.06)); a + w < to && w < H * 0.6; w += st) {
    if (near && (w < (near.b - near.a) * 0.55 || w > (near.b - near.a) * 1.6)) continue
    const b = a + w, f = Math.max(5, Math.round(w * 0.4)); if (a - f < 0 || b + f > H) continue
    const inside = m(a, b), l = m(a - f, a), r = m(b, b + f), gain = (inside - Math.max(l, r)) * 0.7 + (inside - (l + r) / 2) * 0.3
    // of bands that stand out alike, the wider one: it reaches the edges
    const g = gain * Math.sqrt(w); if (!best || g > best.gain) best = { a, b, gain: g }
  }
  return best && best.gain / Math.sqrt(best.b - best.a) > 2.5 ? best : null
}

export function findBead(g0: Gray): { g: Gray; bead: Bead } | null {
  const tries: { g: Gray; turned: boolean }[] = g0.w >= g0.h * 2.2 ? [{ g: g0, turned: false }] : g0.h >= g0.w * 2.2 ? [{ g: turn(g0), turned: true }] : [{ g: g0, turned: false }, { g: turn(g0), turned: true }]
  let best: { g: Gray; turned: boolean; light: boolean; b: { a: number; b: number; gain: number } } | null = null
  for (const t of tries) { const p = smooth(profile(t.g, 0, t.g.w), Math.max(1, Math.round(t.g.h / 120))); for (const s of [1, -1] as const) { const b = band(p, s); if (b) { const gain = b.gain * (s > 0 ? 1 : 0.6); if (!best || gain > best.b.gain) best = { ...t, light: s > 0, b: { ...b, gain } } } } }
  if (!best) return null
  const { g, light, turned } = best, block = Math.max(60, Math.min(Math.round(g.h * 0.45), g.w)), n = Math.max(1, Math.round(g.w / block)), B = g.w / n, top: number[] = [], bottom: number[] = []
  for (let i = 0; i < n; i++) { const p = smooth(profile(g, Math.floor(i * B), Math.min(g.w, Math.ceil((i + 1) * B))), Math.max(1, Math.round(g.h / 120))), b = band(p, light ? 1 : -1, best.b); top.push(b ? b.a : NaN); bottom.push(b ? b.b : NaN) }
  const fill = (a: number[], d: number) => { let last = a.find((v) => !Number.isNaN(v)) ?? d; return a.map((v) => (Number.isNaN(v) ? last : (last = v))) }
  const T = medianFilter(fill(top, best.b.a), 3), D = medianFilter(fill(bottom, best.b.b), 3)
  return { g, bead: { turned, light, block: B, top: T, bottom: D, width: med(T.map((t, i) => D[i] - t)) } }
}
/** the bead's upper and lower edge at a column, between the blocks' centres */
export function edges(b: Bead, x: number): [number, number] {
  const u = x / b.block - 0.5, i = Math.max(0, Math.min(b.top.length - 1, Math.floor(u))), j = Math.min(b.top.length - 1, i + 1), f = Math.max(0, Math.min(1, u - i))
  return [b.top[i] * (1 - f) + b.top[j] * f, b.bottom[i] * (1 - f) + b.bottom[j] * f]
}
