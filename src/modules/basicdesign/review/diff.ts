/** Two revisions of a page compared as pictures: what ink went, what came, and where. Plain arrays, no browser parts. */
import type { Box } from './reviewCore'

/** 1 where there is ink. `rgba` is a page drawn on white */
export function inkOf(rgba: Uint8ClampedArray, n: number): Uint8Array {
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) { const k = i * 4; if (rgba[k] * 0.3 + rgba[k + 1] * 0.59 + rgba[k + 2] * 0.11 < 190) out[i] = 1 }
  return out
}
/** ink made `r` pixels thicker, so a hairline that moved by less is not a change */
export function thick(a: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const t = new Uint8Array(w * h), out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) { let left = -1e9; const o = y * w; for (let x = 0; x < w; x++) { if (a[o + x]) left = x; if (x - left <= r) t[o + x] = 1 } let right = 1e9; for (let x = w - 1; x >= 0; x--) { if (a[o + x]) right = x; if (right - x <= r) t[o + x] = 1 } }
  for (let x = 0; x < w; x++) { let up = -1e9; for (let y = 0; y < h; y++) { if (t[y * w + x]) up = y; if (y - up <= r) out[y * w + x] = 1 } let dn = 1e9; for (let y = h - 1; y >= 0; y--) { if (t[y * w + x]) dn = y; if (dn - y <= r) out[y * w + x] = 1 } }
  return out
}
/** how far the second page is shifted as a whole (plotted again with another margin), in pixels */
export function shiftOf(a: Uint8Array, b: Uint8Array, w: number, h: number, reach = 12): [number, number] {
  const s = 4, W = Math.floor(w / s), H = Math.floor(h / s), small = (x: Uint8Array) => { const o = new Uint8Array(W * H); for (let y = 0; y < H * s; y++) for (let c = 0; c < W * s; c++) if (x[y * w + c]) o[Math.floor(y / s) * W + Math.floor(c / s)] = 1; return o }
  const A = small(a), B = small(b), pts: number[] = []; for (let i = 0; i < A.length; i++) if (A[i]) pts.push(i)
  const step = Math.max(1, Math.floor(pts.length / 20000)), R = Math.ceil(reach / s)
  const score = (dx: number, dy: number) => { let n = 0; for (let k = 0; k < pts.length; k += step) { const x = (pts[k] % W) + dx, y = Math.floor(pts[k] / W) + dy; if (x >= 0 && x < W && y >= 0 && y < H && B[y * W + x]) n++ } return n }
  let best: [number, number] = [0, 0], top = score(0, 0) * 1.03 // moves only for a clear gain
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const n = score(dx, dy); if (n > top) { top = n; best = [dx * s, dy * s] } }
  return best
}
export function moved(a: Uint8Array, w: number, h: number, dx: number, dy: number): Uint8Array {
  if (!dx && !dy) return a
  const out = new Uint8Array(w * h)
  for (let y = Math.max(0, dy); y < Math.min(h, h + dy); y++) for (let x = Math.max(0, dx); x < Math.min(w, w + dx); x++) out[y * w + x] = a[(y - dy) * w + (x - dx)]
  return out
}
export interface Area { box: Box; gone: number; come: number }
export interface PageDiff { w: number; h: number; gone: Uint8Array; come: Uint8Array; same: Uint8Array; areas: Area[] }
/** `old` and `now` of the same size; `tol` = pixels a line may move without being a change */
export function diffInk(old: Uint8Array, now: Uint8Array, w: number, h: number, tol = 2, cell = 22): PageDiff {
  const [dx, dy] = shiftOf(old, now, w, h), a = moved(old, w, h, dx, dy), ta = thick(a, w, h, tol), tb = thick(now, w, h, tol), n = w * h
  const gone = new Uint8Array(n), come = new Uint8Array(n), same = new Uint8Array(n)
  for (let i = 0; i < n; i++) { if (a[i] && !tb[i]) gone[i] = 1; if (now[i]) { if (ta[i]) same[i] = 1; else come[i] = 1 } }
  // changed cells that touch make one area
  const C = Math.ceil(w / cell), R = Math.ceil(h / cell), g = new Uint32Array(C * R), k = new Uint32Array(C * R)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (gone[i] || come[i]) { const c = Math.floor(y / cell) * C + Math.floor(x / cell); if (gone[i]) g[c]++; else k[c]++ } }
  const seen = new Uint8Array(C * R), areas: Area[] = [], hot = (c: number) => g[c] + k[c] >= 5
  for (let c = 0; c < C * R; c++) {
    if (seen[c] || !hot(c)) continue
    const stack = [c]; seen[c] = 1; let x0 = C, x1 = 0, y0 = R, y1 = 0, G = 0, K = 0
    while (stack.length) {
      const q = stack.pop()!, qx = q % C, qy = Math.floor(q / C); G += g[q]; K += k[q]; x0 = Math.min(x0, qx); x1 = Math.max(x1, qx); y0 = Math.min(y0, qy); y1 = Math.max(y1, qy)
      for (let ny = qy - 1; ny <= qy + 1; ny++) for (let nx = qx - 1; nx <= qx + 1; nx++) { if (nx < 0 || ny < 0 || nx >= C || ny >= R) continue; const m = ny * C + nx; if (!seen[m] && hot(m)) { seen[m] = 1; stack.push(m) } }
    }
    if (G + K >= 14) areas.push({ box: { x: (x0 * cell) / w, y: (y0 * cell) / h, w: Math.min(1, ((x1 - x0 + 1) * cell) / w), h: Math.min(1, ((y1 - y0 + 1) * cell) / h) }, gone: G, come: K })
  }
  return { w, h, gone, come, same, areas: areas.sort((p, q) => q.gone + q.come - p.gone - p.come).slice(0, 60) }
}
/** words that went and came between two texts, each with its count */
export function wordDiff(old: string, now: string): { gone: string[]; come: string[] } {
  const bag = (t: string) => { const m = new Map<string, number>(); for (const w of t.split(/\s+/)) { const k = w.replace(/^[^\p{L}\p{N}"']+|[^\p{L}\p{N}"'%]+$/gu, ''); if (k) m.set(k, (m.get(k) ?? 0) + 1) } return m }
  const a = bag(old), b = bag(now), less = (x: Map<string, number>, y: Map<string, number>) => [...x].flatMap(([k, n]) => { const d = n - (y.get(k) ?? 0); return d > 0 ? [d > 1 ? `${k} ×${d}` : k] : [] })
  return { gone: less(a, b), come: less(b, a) }
}
/** is a changed area explained by a comment standing on or beside it */
export const explained = (a: Box, marks: Box[], pad = 0.035) => marks.some((m) => m.x - pad < a.x + a.w && m.x + m.w + pad > a.x && m.y - pad < a.y + a.h && m.y + m.h + pad > a.y)
