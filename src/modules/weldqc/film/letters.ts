import type { Gray } from '../lib/detect'
import { edges, type Bead } from './bead'
import type { Ruler } from './ruler'
import { runner, unpack, type Net, type Shape } from './net'

/**
 * The lead letters of a film: project, date, diameter, thickness, joint number, the welders' stamps. They stand bright on the
 * dark film above and below the weld, by hand, so they lean, touch each other, shine out or are faint. Every stretch that
 * could hold letters is cut in all sensible ways and the way whose pieces look most like letters wins; the letters are known
 * by a small network of our own that was taught on drawn letters treated the way lead and gamma rays treat them.
 */
export const CHARS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ' // I reads as 1 and O as 0: in lead they are the same strokes; the word decides
export const SIDE = 20, JUNK = CHARS.length
export const LETTER_SHAPE: Shape = { side: SIDE, c1: 10, c2: 20, hidden: 48, out: JUNK + 1, extra: 1 }
export interface Glyph { ch: string; p: number; x: number; y: number; w: number; h: number; /** the picture the network saw, to learn from when a person corrects it */ cell: Float32Array; aspect: number }
export interface Word { text: string; p: number; x: number; y: number; w: number; h: number; glyphs: Glyph[] }
export interface Line { side: 'top' | 'bottom'; words: Word[]; x: number; y: number }
export type Turned = '' | 'upside' | 'mirror' | 'both'
export interface Reading { lines: Line[]; /** how the film lay on the scanner */ turned: Turned; sure: number }

/** a piece of the picture as the network sees it: its own height is 16 of 20 points, its light from 0 to 1 */
export function cellOf(at: (x: number, y: number) => number, x0: number, y0: number, w: number, h: number, bg: number, top: number): Float32Array {
  const out = new Float32Array(SIDE * SIDE), k = Math.max(h / 16, w / 18), cx = x0 + w / 2, cy = y0 + h / 2, n = Math.max(1, Math.min(3, Math.round(k)))
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { let s = 0; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const x = cx + (i + (a + 0.5) / n - SIDE / 2) * k, y = cy + (j + (b + 0.5) / n - SIDE / 2) * k; s += x < x0 - k || x > x0 + w + k ? 0 : Math.max(0, Math.min(1, (at(x, y) - bg) / (top - bg))) } out[j * SIDE + i] = s / n / n }
  return out
}

interface Comp { x0: number; y0: number; x1: number; y1: number; n: number; peak: number }
let shipped: Promise<Net> | null = null
export const letterNet = (): Promise<Net> => (shipped ??= import('./letterWeights').then((m) => unpack(m.WEIGHTS)))

const pct = (a: number[], q: number) => { a.sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0 }
/** 1/`k` of the size, each point the mean of what it covers */
function less(g: Gray, k: number): Gray {
  const w = Math.max(1, Math.round(g.w / k)), h = Math.max(1, Math.round(g.h / k)), d = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) { const y0 = Math.floor(y * k), y1 = Math.max(y0 + 1, Math.min(g.h, Math.floor((y + 1) * k))); for (let x = 0; x < w; x++) { const x0 = Math.floor(x * k), x1 = Math.max(x0 + 1, Math.min(g.w, Math.floor((x + 1) * k))); let s = 0, c = 0; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { s += g.d[j * g.w + i]; c++ } d[y * w + x] = s / Math.max(1, c) } }
  return { w, h, d }
}

/** what is known already by a person: pictures of letters with their names; the nearest of them can overrule the network */
export interface Known { ch: string; cell: Float32Array }

export function readLetters(film: Gray, bead: Bead, ruler: Ruler | null, pxPerMm: number, net: Net, known: Known[] = []): Reading {
  const K = Math.max(1, pxPerMm / 4), g = K > 1.15 ? less(film, K) : film, k = film.w / g.w, mm = pxPerMm / k, { w, h, d } = g, run = runner(net)
  // the ground: what lies between the letters, block by block
  const B = Math.max(8, Math.round(9 * mm)), gw = Math.ceil(w / B), gh = Math.ceil(h / B), base = new Float32Array(gw * gh)
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const v: number[] = []; for (let y = Math.max(0, (j - 0.5) * B) | 0; y < Math.min(h, (j + 1.5) * B); y += 2) for (let x = Math.max(0, (i - 0.5) * B) | 0; x < Math.min(w, (i + 1.5) * B); x += 2) v.push(d[y * w + x]); base[j * gw + i] = pct(v, 0.3) }
  const ground = (x: number, y: number) => { const u = Math.max(0, Math.min(gw - 1.001, x / B - 0.5)), v = Math.max(0, Math.min(gh - 1.001, y / B - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = (jj: number, ii: number) => base[Math.min(gh - 1, jj) * gw + Math.min(gw - 1, ii)]; return (p(j, i) * (1 - a) + p(j, i + 1) * a) * (1 - b) + (p(j + 1, i) * (1 - a) + p(j + 1, i + 1) * a) * b }
  const up = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) up[y * w + x] = d[y * w + x] - ground(x, y)
  const at = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y); return i < 0 || j < 0 || i >= w || j >= h ? 0 : up[j * w + i] }
  const plates = ruler ? ruler.plates.map((p) => p / k) : [], py = ruler ? ruler.y / k : 0
  const lines: Line[] = [], votes = [0, 0, 0, 0]; let seen = 0
  const lone: { c: Comp; bg: number }[] = [], perSide: { side: 'top' | 'bottom'; comps: Comp[] }[] = []
  for (const side of ['top', 'bottom'] as const) {
    // light bodies on this side of the weld, away from it and from the film's rim
    const free = new Uint8Array(w * h); for (let x = 0; x < w; x++) { const [t, b] = edges(bead, x * k), a = side === 'top' ? 2 : Math.ceil(b / k + 2 * mm), e = side === 'top' ? Math.floor(t / k - 2 * mm) : h - 2; for (let y = Math.max(1, a); y < Math.min(h - 1, e); y++) free[y * w + x] = 1 }
    // the number plates of the belt are not letters; a letter that touches one keeps what stands outside it
    for (const p of plates) if (side === 'bottom' ? py > h / 2 : py < h / 2) for (let y = Math.max(0, Math.round(py - 6.6 * mm)); y < Math.min(h, py + 6.6 * mm); y++) for (let x = Math.max(0, Math.round(p - 6 * mm)); x < Math.min(w, p + 6 * mm); x++) free[y * w + x] = 0
    const grow = (thr: (i: number) => number, from: Comp | null, mark: Uint8Array): Comps => { const out: Comp[] = [], st: number[] = [], X0 = from?.x0 ?? 0, X1 = from?.x1 ?? w - 1, Y0 = from?.y0 ?? 0, Y1 = from?.y1 ?? h - 1
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const s = y * w + x; if (mark[s] || !free[s] || up[s] < thr(s)) continue; const c: Comp = { x0: x, y0: y, x1: x, y1: y, n: 0, peak: 0 }; st.push(s); mark[s] = 1
        while (st.length) { const q = st.pop()!, yy = (q / w) | 0, xx = q - yy * w; c.n++; if (up[q] > c.peak) c.peak = up[q]; if (xx < c.x0) c.x0 = xx; if (xx > c.x1) c.x1 = xx; if (yy < c.y0) c.y0 = yy; if (yy > c.y1) c.y1 = yy
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = xx + i, b = yy + j, z = b * w + a; if (a < X0 || b < Y0 || a > X1 || b > Y1 || mark[z] || !free[z] || up[z] < thr(z)) continue; mark[z] = 1; st.push(z) } } out.push(c) } return out }
    const mark = new Uint8Array(w * h), again = new Uint8Array(w * h), first = grow(() => 16, null, mark), comps: Comp[] = []
    for (const c of first) {
      if (c.y1 - c.y0 < 3.2 * mm || c.n < 4 * mm * mm) continue
      // each body again at half its own light, so the glow round bright lead does not tie letters together
      const local = (s: number) => { const x = s % w, y = (s / w) | 0; let p = 0; for (let j = -4; j <= 4; j += 2) for (let i = -6; i <= 6; i += 2) p = Math.max(p, at(x + i * mm * 0.5, y + j * mm * 0.5)); return Math.max(14, p * 0.5) }
      for (const q of grow(local, c, again)) { const H = (q.y1 - q.y0) / mm, W = (q.x1 - q.x0) / mm; if (H < 3.6 || H > 14 || W > 90 || q.n < 2.5 * mm * mm || q.y0 <= 2 || q.y1 >= h - 3 || W / H > 14) continue; comps.push(q) }
    }
    perSide.push({ side, comps }); for (const c of comps) if ((c.x1 - c.x0) / (c.y1 - c.y0) > 0.45 && (c.x1 - c.x0) / (c.y1 - c.y0) < 1.05) lone.push({ c, bg: 0 })
  }
  // which way the film lay on the scanner: the single letters are looked at all four ways
  const ways = [(x: Float32Array) => x, (x: Float32Array) => x.slice().reverse(), (x: Float32Array) => { const o = new Float32Array(x.length); for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) o[j * SIDE + i] = x[j * SIDE + SIDE - 1 - i]; return o }, (x: Float32Array) => { const o = new Float32Array(x.length); for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) o[j * SIDE + i] = x[(SIDE - 1 - j) * SIDE + i]; return o }]
  for (const { c } of lone.slice(0, 60)) { const W = c.x1 - c.x0 + 1, H = c.y1 - c.y0 + 1, cell = cellOf(at, c.x0, c.y0, W, H, 0, c.peak * 0.8); seen++; ways.forEach((f, i) => { const o = run(f(cell), [W / H]); let m = 0; for (let q = 0; q < JUNK; q++) m = Math.max(m, o[q]); votes[i] += m }) }
  let way = 0; votes.forEach((v, i) => { if (v > votes[way]) way = i }); if (seen < 4 || votes[way] < votes[0] * 1.15) way = 0
  const turned: Turned = (['', 'both', 'mirror', 'upside'] as const)[way] // turned round = upside down and mirrored at once
  const flip = ways[way]
  const know = (cell: Float32Array) => { let best = 0, ch = ''; for (const q of known) { let a = 0, b = 0, c = 0; for (let i = 0; i < cell.length; i++) { a += cell[i] * q.cell[i]; b += cell[i] ** 2; c += q.cell[i] ** 2 } const s = a / (Math.sqrt(b * c) || 1); if (s > best) { best = s; ch = q.ch } } return best > 0.93 ? ch : '' }
  const see = (x0: number, x1: number, c: Comp, top: number): Glyph => {
    let y0 = c.y1, y1 = c.y0; for (let y = c.y0; y <= c.y1; y++) for (let x = x0; x <= x1; x++) if (at(x, y) > top * 0.45) { if (y < y0) y0 = y; if (y > y1) y1 = y }
    if (y1 <= y0) { y0 = c.y0; y1 = c.y1 } const W = x1 - x0 + 1, H = y1 - y0 + 1, cell = flip(cellOf(at, x0, y0, W, H, 0, top * 0.85)), o = run(cell, [W / H]); let m = 0; for (let q = 1; q < JUNK; q++) if (o[q] > o[m]) m = q
    const k2 = known.length ? know(cell) : ''; return { ch: k2 || CHARS[m], p: k2 ? 0.97 : o[m], x: x0, y: y0, w: W, h: H, cell, aspect: W / H }
  }
  for (const { side, comps } of perSide) {
    comps.sort((a, b) => a.x0 - b.x0); const H = pct(comps.map((c) => c.y1 - c.y0 + 1), 0.6) || 8 * mm, glyphs: Glyph[] = []
    for (const c of comps) {
      const W = c.x1 - c.x0 + 1, ht = c.y1 - c.y0 + 1, col = new Float32Array(W); let top = 0
      { const v: number[] = []; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) v.push(at(x, y)); top = pct(v, 0.92) }
      for (let x = 0; x < W; x++) for (let y = c.y0; y <= c.y1; y++) col[x] += Math.max(0, at(c.x0 + x, y)) / top / ht
      // where it may be cut: its ends and the thin places between
      const cuts = [0]; for (let x = 2; x < W - 2; x++) if (col[x] <= Math.min(col[x - 1], col[x + 1], col[x - 2], col[x + 2]) + 1e-6 && x - cuts[cuts.length - 1] > 0.12 * ht) cuts.push(x); cuts.push(W)
      const n = cuts.length, best = new Float64Array(n).fill(-1e9), from = new Int32Array(n), got: (Glyph | null)[] = new Array(n).fill(null); best[0] = 0
      for (let i = 0; i < n - 1; i++) { if (best[i] < -1e8) continue; for (let j = i + 1; j < n; j++) { const ww = cuts[j] - cuts[i]; if (ww > 1.45 * ht && !(i === 0 && j === n - 1)) break; if (ww < 0.12 * ht) continue
        const q = see(c.x0 + cuts[i], c.x0 + cuts[j] - 1, c, top), thin = i > 0 ? col[cuts[i]] : 0, s = Math.log(Math.max(1e-4, q.p)) * 1.0 - (i > 0 ? 0.35 + 1.6 * thin : 0) - (q.h < 0.55 * ht ? 1 : 0); if (best[i] + s > best[j]) { best[j] = best[i] + s; from[j] = i; got[j] = q } } }
      const row: Glyph[] = []; for (let j = n - 1; j > 0 && got[j]; j = from[j]) row.unshift(got[j]!); glyphs.push(...row.filter((q) => q.p > 0.28))
    }
    // into lines, by height over the film, then into words by the gaps
    const rows: Glyph[][] = []; for (const q of glyphs) { const cy = q.y + q.h / 2; let r: Glyph[] | null = null, near = 0.75 * H; for (const z of rows) { const l = z[z.length - 1], dy = Math.abs(l.y + l.h / 2 - cy); if (q.x - l.x - l.w < 40 * H && dy < near) { near = dy; r = z } } if (r) r.push(q); else rows.push([q]) }
    for (const r0 of rows) {
      const r = way === 1 || way === 2 ? [...r0].reverse() : r0, words: Word[] = []; if (r.length < 2 && r.every((q) => q.p < 0.8)) continue
      for (const q of r) { const l = words[words.length - 1], e = l?.glyphs[l.glyphs.length - 1], gap = !e ? 99 : way === 1 || way === 2 ? e.x - q.x - q.w : q.x - e.x - e.w; if (e && gap < 0.62 * H) { l.glyphs.push(q) } else words.push({ text: '', p: 0, x: 0, y: 0, w: 0, h: 0, glyphs: [q] }) }
      for (const t of words) { const X = Math.min(...t.glyphs.map((q) => q.x)), Y = Math.min(...t.glyphs.map((q) => q.y)); t.w = (Math.max(...t.glyphs.map((q) => q.x + q.w)) - X) * k; t.h = (Math.max(...t.glyphs.map((q) => q.y + q.h)) - Y) * k; t.x = X * k; t.y = Y * k; t.text = t.glyphs.map((q) => q.ch).join(''); t.p = t.glyphs.reduce((s, q) => s + q.p, 0) / t.glyphs.length; for (const q of t.glyphs) { q.x *= k; q.y *= k; q.w *= k; q.h *= k } }
      const good = words.filter((t) => t.p > 0.45), all = good.map((t) => t.text).join(''); if ((all.length > 2 && all.length >= good.length * 1.5) || (all.length === 2 && !/^[1E]+$/.test(all) && good[0].p > 0.75)) lines.push({ side: way === 1 || way === 3 ? (side === 'top' ? 'bottom' : 'top') : side, words: good, x: good[0].x, y: good[0].y })
    }
  }
  const all = lines.flatMap((l) => l.words.flatMap((t) => t.glyphs)); return { lines, turned, sure: all.length ? all.reduce((s, q) => s + q.p, 0) / all.length : 0 }
}
type Comps = Comp[]
