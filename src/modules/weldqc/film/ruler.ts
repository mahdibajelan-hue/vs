import type { Gray } from '../lib/detect'
import { edges, type Bead } from './bead'

/**
 * The film's own ruler: the belt of lead numbers beside the weld (0, 10, 20 … centimetres). The plates are bright squares at
 * equal steps; the step gives the scale of the film without anybody typing a length, and says when a typed one is wrong.
 */
export interface Ruler { /** distance of two neighbouring plates, px */ step: number; /** centres of the plates that were seen */ plates: number[]; y: number; pxPerMm: number; /** share of the expected plates that were seen */ sure: number }

export function findRuler(g: Gray, bead: Bead, stepMm = 100): Ruler | null {
  const { w, h, d } = g, bh = Math.max(12, Math.round(bead.width * 0.42)); let best: Ruler | null = null
  // the belt lies within a bead or two of the weld, on either side
  for (const side of [1, -1]) for (let off = 0.12; off < 1.5; off += 0.12) {
    const row = new Float64Array(w); let ok = true
    for (let x = 0; x < w; x++) {
      const [t, b] = edges(bead, x), y0 = Math.round(side > 0 ? b + off * bead.width : t - off * bead.width - bh); if (y0 < 0 || y0 + bh >= h) { ok = false; break }
      let s = 0, c = 0; for (let y = y0; y < y0 + bh; y += Math.max(1, bh >> 4)) { s += d[y * w + x]; c++ } row[x] = s / c
    }
    if (!ok) continue
    // bright runs against the median of their neighbourhood
    const R = Math.max(40, Math.round(bead.width * 1.6)), base = new Float64Array(w), st = Math.max(8, R >> 3)
    for (let x = 0; x < w; x += st) { const a = Array.from(row.subarray(Math.max(0, x - R), Math.min(w, x + R))).sort((p, q) => p - q); base.fill(a[Math.floor(a.length * 0.4)], x, Math.min(w, x + st)) }
    const runs: { c: number; l: number }[] = []
    for (let x = 0; x < w; x++) if (row[x] - base[x] > 14) { let e = x; while (e < w && row[e] - base[e] > 14) e++; const l = e - x; if (l > bead.width * 0.25 && l < bead.width * 1.3 && x > 2 && e < w - 2) runs.push({ c: (x + e) / 2, l }); x = e }
    if (runs.length < 4) continue
    const minStep = bead.width * 1.6, seen = new Set<number>()
    for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < Math.min(runs.length, i + 5); j++) for (const k of [1, 2]) {
      const p0 = (runs[j].c - runs[i].c) / k; if (p0 < minStep || p0 > w / 3 || seen.has(Math.round(p0 / 4))) continue; seen.add(Math.round(p0 / 4))
      // walk both ways from this pair, following the belt (it stretches a little) — the plates found refine the step
      const tol = 0.09, walk = (dir: 1 | -1) => { const got: number[] = []; let at = runs[i].c, p = p0, miss = 0; for (;;) { const want = at + dir * p; if (want < 0 || want > w) break; const hit = runs.reduce<{ c: number } | null>((z, r) => (Math.abs(r.c - want) < p * tol && (!z || Math.abs(r.c - want) < Math.abs(z.c - want)) ? r : z), null); if (hit) { p = p * 0.8 + Math.abs(hit.c - at) * 0.2; at = hit.c; got.push(at); miss = 0 } else { at = want; if (++miss > 2) break } } return got }
      const plates = [...walk(-1).reverse(), runs[i].c, ...walk(1)]; if (plates.length < 4) continue
      const span = plates[plates.length - 1] - plates[0], gaps = plates.slice(1).map((c, q) => c - plates[q]).sort((x, y) => x - y), one = gaps[gaps.length >> 1]; if (Math.abs(one / p0 - 1) > 0.15) continue; const steps = gaps.reduce((z, q) => z + Math.max(1, Math.round(q / one)), 0), step = span / steps, sure = (plates.length / (steps + 1)) * Math.min(1, (span + step) / (w * 0.7))
      // twice the true step fits as well: the finer one with as many plates wins
      if (!best || plates.length * sure > best.plates.length * best.sure + 0.5) { const m = plates[plates.length >> 1], [t, b] = edges(bead, m); best = { step, plates, y: side > 0 ? b + (off + 0.21) * bead.width : t - (off + 0.21) * bead.width, pxPerMm: step / stepMm, sure: Math.min(1, sure) } }
    }
  }
  return best && best.sure >= 0.55 ? best : null
}
/** a typed scale against the film's ruler: ten times off is a length in centimetres typed as millimetres */
export function scaleCheck(typed: number | null, ruler: Ruler | null): 'ok' | 'ten' | 'off' | 'none' {
  if (!typed || !ruler) return 'none'
  const r = typed / ruler.pxPerMm
  return Math.abs(r - 1) < 0.06 ? 'ok' : (r > 8.5 && r < 12) || (r > 0.085 && r < 0.12) ? 'ten' : 'off'
}
