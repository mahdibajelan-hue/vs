import type { Gray } from '../lib/detect'
import { edges, findBead, type Bead } from './bead'
import { findRuler, type Ruler } from './ruler'

/**
 * The inner engine: indications on a radiograph, found at the film's own resolution and without sending it anywhere.
 *
 *  1. the weld is followed along the film (bead.ts) and laid straight, so a film of 23 000 × 1 000 points becomes a strip of
 *     the bead and a margin beside it: small enough to search without shrinking the film;
 *  2. two kinds of darker places are searched, each at several sizes: spots (darker than all of their surroundings) and lines
 *     in twelve directions (darker than BOTH sides, so the edge of a weld pass is not a line);
 *  3. «darker» is counted in units of that piece of film's own grain and ripple, measured where it lies;
 *  4. what is left is measured in millimetres, given a code from its shape and place, and the reason in words.
 *
 * It ranks places to look at. The interpreter decides.
 */
export const ENGINE = 'inner3.0'
export type Guess = 'IP' | 'IF' | 'ESI' | 'ISI' | 'P' | 'CP' | 'BT' | 'IU' | 'EU' | 'C'
export interface Measure {
  /** how far it stands out of the grain, in standard deviations */ z: number; /** share of density lost against its surroundings */ dark: number
  lenMm: number; widMm: number; /** against the weld: 0 along … 90 across */ angle: number; /** 0 upper edge … 1 lower edge of the bead */ pos: number; elong: number; fill: number; /** how much a line wanders from straight, mm */ bend: number; through: 0 | 1
}
export interface Found { x: number; y: number; w: number; h: number; code: Guess; also: Guess[]; why: string; confidence: number; /** probably not in the weld: a scratch, a scan line */ stray: boolean; /** strong enough to be shown without a trained network */ usual: boolean; lengthPx: number; widthPx: number; m: Measure; /** a line's own course in film pixels (for the caliper and the drawing) */ axis: [number, number, number, number] }
export interface Result { version: string; bead: Bead | null; ruler: Ruler | null; pxPerMm: number; scaleFrom: 'given' | 'ruler' | 'bead'; items: Found[]; ms: number }

interface Strip { w: number; h: number; d: Float32Array; /** film row of strip row 0 at each column */ y0: Float32Array; k: number; margin: number; bead: number }

/** the bead laid straight at 1/k of the film's size */
function straighten(g: Gray, b: Bead, k: number, from: number, to: number): Strip {
  const w = Math.floor((to - from) / k), bh = Math.round(b.width / k), margin = Math.max(4, Math.round(bh * 0.22)), h = bh + 2 * margin, d = new Float32Array(w * h), y0 = new Float32Array(w), sg = b.light ? 1 : -1, kk = k * k
  for (let x = 0; x < w; x++) {
    const [t, u] = edges(b, from + (x + 0.5) * k), mid = (t + u) / 2; y0[x] = mid - (h / 2) * k
    for (let y = 0; y < h; y++) { let s = 0; const Y = Math.round(y0[x] + y * k); for (let j = 0; j < k; j++) { const yy = Math.max(0, Math.min(g.h - 1, Y + j)) * g.w; for (let i = 0; i < k; i++) s += g.d[yy + from + x * k + i] } d[y * w + x] = sg > 0 ? s / kk : 255 - s / kk }
  }
  return { w, h, d, y0, k, margin, bead: bh }
}
const quantile = (a: Float32Array, n: number, q: number) => { const s = a.subarray(0, n).slice().sort(); return s[Math.min(n - 1, Math.floor(n * q))] }

/** response ÷ spread of the response on that piece of film: per block along the weld and per third across it */
function normalise(r: Float32Array, w: number, h: number, block: number, out: Float32Array, id: Uint8Array, mark: number) {
  const nb = Math.max(1, Math.round(w / block)), nz = 4, sd = new Float32Array(nb * nz), buf = new Float32Array(Math.ceil(w / nb + 2) * Math.ceil(h / nz + 2))
  for (let b = 0; b < nb; b++) for (let z = 0; z < nz; z++) {
    let n = 0; const x0 = Math.floor((b * w) / nb), x1 = Math.floor(((b + 1) * w) / nb), a = Math.floor((z * h) / nz), e = Math.floor(((z + 1) * h) / nz)
    for (let y = a; y < e; y += 1) for (let x = x0 + (y & 1); x < x1; x += 2) { const v = r[y * w + x]; if (v > -9) buf[n++] = v }
    if (n < 20) { sd[b * nz + z] = 1; continue }
    // the response of a one-sided filter lies below zero on plain film: its upper half beyond the median is the grain
    const md = quantile(buf, n, 0.5), up = quantile(buf, n, 0.84); sd[b * nz + z] = Math.max(0.0025, up - md) ; buf[0] = md
  }
  for (let y = 0; y < h; y++) { const fz = Math.max(0, Math.min(nz - 1, (y / h) * nz - 0.5)), z0 = Math.floor(fz), z1 = Math.min(nz - 1, z0 + 1), a = fz - z0
    for (let x = 0; x < w; x++) { const v = r[y * w + x]; if (v <= 0) continue
      const fb = Math.max(0, Math.min(nb - 1, (x / w) * nb - 0.5)), b0 = Math.floor(fb), b1 = Math.min(nb - 1, b0 + 1), c = fb - b0
      const s = (sd[b0 * nz + z0] * (1 - c) + sd[b1 * nz + z0] * c) * (1 - a) + (sd[b0 * nz + z1] * (1 - c) + sd[b1 * nz + z1] * c) * a, q = v / s, i = y * w + x
      if (q > out[i]) { out[i] = q; id[i] = mark } } }
}

/** mean along a digital line of slope m (|m| ≤ 1) through every point */
function alongShallow(d: Float32Array, w: number, h: number, m: number, half: number, out: Float32Array) {
  const off = new Int32Array(w); for (let x = 0; x < w; x++) off[x] = Math.round(m * x); const lo = Math.min(0, off[w - 1]), hi = Math.max(0, off[w - 1])
  for (let c = -hi; c < h - lo; c++) { let s = 0, n = 0
    for (let x = 0; x < w + half; x++) {
      if (x < w) { const y = c + off[x]; if (y >= 0 && y < h) { s += d[y * w + x]; n++ } }
      const o = x - 2 * half - 1; if (o >= 0 && o < w) { const y = c + off[o]; if (y >= 0 && y < h) { s -= d[y * w + o]; n-- } }
      const q = x - half; if (q >= 0 && q < w) { const y = c + off[q]; if (y >= 0 && y < h) out[y * w + q] = n > half ? s / n : d[y * w + q] }
    } }
}
/** the same for steep lines: slope m = dx/dy (|m| < 1) */
function alongSteep(d: Float32Array, w: number, h: number, m: number, half: number, out: Float32Array) {
  const off = new Int32Array(h); for (let y = 0; y < h; y++) off[y] = Math.round(m * y); const lo = Math.min(0, off[h - 1]), hi = Math.max(0, off[h - 1])
  for (let c = -hi; c < w - lo; c++) { let s = 0, n = 0
    for (let y = 0; y < h + half; y++) {
      if (y < h) { const x = c + off[y]; if (x >= 0 && x < w) { s += d[y * w + x]; n++ } }
      const o = y - 2 * half - 1; if (o >= 0 && o < h) { const x = c + off[o]; if (x >= 0 && x < w) { s -= d[o * w + x]; n-- } }
      const q = y - half; if (q >= 0 && q < h) { const x = c + off[q]; if (x >= 0 && x < w) out[q * w + x] = n > half ? s / n : d[q * w + x] }
    } }
}

export interface Options { pxPerMm?: number | null; /** 0 careful … 1 usual … 2 shows more */ eager?: number; max?: number; onStep?: (share: number) => void }
/** what the search of a piece of film needs: the weld's course and the scale, found once for the whole film */
export interface Plan { bead: Bead; ruler: Ruler | null; pxPerMm: number; scaleFrom: Result['scaleFrom']; /** pieces along the weld: own part and the part read around it, px */ pieces: { from: number; to: number; a: number; b: number }[] }
export function planOf(g0: Gray, typed?: number | null): { g: Gray; plan: Plan } | null {
  const fb = findBead(g0); if (!fb) return null
  const { g, bead } = fb, ruler = findRuler(g, bead)
  // a scale that contradicts the film's own belt is not used; with neither, a bead is taken as 20 mm wide
  const given = typed && (!ruler || Math.abs(typed / ruler.pxPerMm - 1) < 0.08) ? typed : null, pxPerMm = given ?? ruler?.pxPerMm ?? bead.width / 20
  const len = Math.max(300, 260 * pxPerMm), n = Math.max(1, Math.round(g.w / len)), over = 28 * pxPerMm
  return { g, plan: { bead, ruler, pxPerMm, scaleFrom: given ? 'given' : ruler ? 'ruler' : 'bead', pieces: Array.from({ length: n }, (_, i) => { const from = Math.round((i * g.w) / n), to = Math.round(((i + 1) * g.w) / n); return { from, to, a: Math.max(0, Math.round(from - over)), b: Math.min(g.w, Math.round(to + over)) } }) } }
}
export function analyse(film: Gray, opt: Options = {}): Result {
  const t0 = Date.now(), p = planOf(film, opt.pxPerMm)
  if (!p) return { version: ENGINE, bead: null, ruler: null, pxPerMm: opt.pxPerMm ?? 0, scaleFrom: 'given', items: [], ms: Date.now() - t0 }
  const found = p.plan.pieces.map((_, i) => { const r = search(p.g, p.plan, i, opt.eager); opt.onStep?.((i + 1) / p.plan.pieces.length); return r })
  return { version: ENGINE, ...pick(p.plan), items: finish(found.flat(), p.plan.pxPerMm, opt.max), ms: Date.now() - t0 }
}
const pick = (p: Plan) => ({ bead: p.bead, ruler: p.ruler, pxPerMm: p.pxPerMm, scaleFrom: p.scaleFrom })
/** the pieces' finds put together: doubles dropped, clusters named, the surest first */
export function finish(items: Found[], ppm: number, max = 40): Found[] {
  const out: Found[] = []; items = items.map((i) => ({ ...i, m: { ...i.m } })) // called again while the film is still being read
  for (const c of [...items].sort((a, b) => b.m.z - a.m.z)) { const mid = (f: Found) => [f.x + f.w / 2, f.y + f.h / 2], [x, y] = mid(c); if (!out.some((o) => x > o.x - ppm && x < o.x + o.w + ppm && y > o.y - ppm && y < o.y + o.h + ppm && c.lengthPx < o.lengthPx * 1.6)) out.push(c) }
  // two short lines one after the other in the same course are one broken line; when they do not lie on one straight, a crack
  for (let i = 0; i < out.length; i++) for (let j = 0; j < out.length; j++) { const a = out[i], b = out[j]; if (i === j || !a || !b || a.stray || b.stray || a.m.elong < 3.2 || b.m.elong < 3.2) continue
    const la = Math.hypot(a.axis[2] - a.axis[0], a.axis[3] - a.axis[1]) || 1, u = (a.axis[2] - a.axis[0]) / la, v = (a.axis[3] - a.axis[1]) / la, t = [0, 2].map((k) => (b.axis[k] - a.axis[0]) * u + (b.axis[k + 1] - a.axis[1]) * v), off = [0, 2].map((k) => Math.abs(-(b.axis[k] - a.axis[0]) * v + (b.axis[k + 1] - a.axis[1]) * u))
    const gap = Math.max(Math.min(...t) - la, -Math.max(...t)); if (gap > 3.5 * ppm || Math.max(...off) > 2.2 * ppm || a.m.z < b.m.z) continue
    const lo = Math.min(0, ...t), hi = Math.max(la, ...t), bent = Math.max(...off) > 0.35 * ppm && Math.max(a.m.widMm, b.m.widMm) < 0.9, len = round((hi - lo) / ppm), x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
    out[i] = { ...a, x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y, lengthPx: hi - lo, m: { ...a.m, lenMm: len, elong: round(len / a.m.widMm) }, axis: [a.axis[0] + lo * u, a.axis[1] + lo * v, a.axis[0] + hi * u, a.axis[1] + hi * v], confidence: Math.max(a.confidence, b.confidence), ...(bent && a.code !== 'C' ? { code: 'C' as const, also: [a.code], why: 'خط نازک و شکسته که روی یک راستا نیست؛ الگوی ترک' } : {}) }
    out.splice(j, 1); i = -1; break }
  // three or more pores close together are a cluster
  const pores = out.filter((i) => i.code === 'P'); for (const p of pores) { const near = pores.filter((q) => Math.hypot(q.x + q.w / 2 - p.x - p.w / 2, q.y + q.h / 2 - p.y - p.h / 2) < 9 * ppm); if (near.length >= 3) for (const q of near) { q.code = 'CP'; q.also = ['P']; q.why = 'چند حفرهٔ نزدیک به هم؛ الگوی تخلخل خوشه‌ای' } }
  // the dark rim beside a scan line or a scratch is part of it, not a crack of its own
  for (const f of out) if (!f.stray && f.code === 'C' && f.m.angle > 75 && out.some((o) => o !== f && o.stray && o.m.angle > 75 && Math.abs((o.axis[0] + o.axis[2] - f.axis[0] - f.axis[2]) / 2) < 2.5 * ppm && o.m.lenMm > f.m.lenMm * 0.6 && Math.min(Math.abs(o.axis[1] - f.axis[3]), Math.abs(o.axis[3] - f.axis[1]), Math.abs(o.axis[1] + o.axis[3] - f.axis[1] - f.axis[3]) / 2) < 6 * ppm)) { f.stray = true; f.confidence = round(f.confidence * 0.5, 2); f.why = 'کنار یک خط اسکن یا خراش است و از لبهٔ همان خط می‌آید. با فیلم اصلی مقایسه شود.' }
  // the box is drawn round what was measured: the course from end to end, with half its width and its bend
  for (const f of out) { const r = Math.max(f.widthPx / 2, 0.4 * ppm) + (f.m.bend || 0) * ppm, [x0, y0, x1, y1] = f.axis; f.x = Math.min(x0, x1) - r; f.y = Math.min(y0, y1) - r; f.w = Math.abs(x1 - x0) + 2 * r; f.h = Math.abs(y1 - y0) + 2 * r }
  return out.sort((a, b) => b.confidence - a.confidence).slice(0, max)
}
export function search(g: Gray, plan: Plan, piece: number, eager = 1.2): Found[] {
  const { bead, pxPerMm: ppm } = plan, pc = plan.pieces[piece], k = Math.max(1, Math.round(ppm / 5.2)), st = straighten(g, bead, k, pc.a, pc.b), { w, h, d } = st, mm = ppm / k, N = w * h, X0 = pc.a
  const L = (v: number, min = 1) => Math.max(min, Math.round(v * mm))
  // integral image for the spots and the local density
  const I = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += d[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r } }
  const base = new Float32Array(N), bR = L(4), z = new Float32Array(N), id = new Uint8Array(N), resp = new Float32Array(N), block = L(45, 40)
  const kinds: { line: boolean; deg: number; wid: number; len: number }[] = [{ line: false, deg: 0, wid: 0, len: 0 }]

  const box = (r: number, out: Float32Array) => { for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r) * (w + 1), y1n = Math.min(h, y + r + 1), y1 = y1n * (w + 1), hh = y1n - Math.max(0, y - r); for (let x = 0; x < w; x++) { const x0 = x > r ? x - r : 0, x1 = x + r + 1 < w ? x + r + 1 : w; out[y * w + x] = (I[y1 + x1] - I[y0 + x1] - I[y1 + x0] + I[y0 + x0]) / ((x1 - x0) * hh) } } }
  const B1 = new Float32Array(N); box(bR, base); for (let i = 0; i < N; i++) if (base[i] < 10) base[i] = 10
  // spots: darker than the second-lightest… of eight neighbours at the same distance — a stripe or an edge has a dark neighbour
  for (const mmr of [0.45, 0.8, 1.3, 2.1]) {
    const r = L(mmr), D = Math.max(3, Math.round(r * 2.9)), dg = Math.round(D * 0.8); resp.fill(-9); box(r, B1)
    const off = [D, -D, D * w, -D * w, dg * w + dg, dg * w - dg, -dg * w + dg, -dg * w - dg]
    for (let y = D; y < h - D; y++) for (let x = D; x < w - D; x++) {
      const i = y * w + x; let a = 1e9, b = 1e9
      for (let q = 0; q < 8; q++) { const v = B1[i + off[q]]; if (v < a) { b = a; a = v } else if (v < b) b = v }
      resp[i] = ((a + b) / 2 - B1[i]) / base[i]
    }
    kinds.push({ line: false, deg: 0, wid: mmr * 2, len: mmr * 2 }); normalise(resp, w, h, block, z, id, kinds.length - 1)
  }
  // lines
  const T = new Float32Array(N), D2 = new Float32Array(N), LEN = [{ len: 5, wid: 0.35, gap: 0.75 }, { len: 9, wid: 0.9, gap: 1.5 }], ANG = 12
  for (const [li, l] of LEN.entries()) {
    const half = L(l.len / 2, 4), rw = Math.floor((l.wid * mm) / 2), gap = Math.max(rw * 2 + 1, L(l.gap, 2))
    // thickness of the line first (a small mean), then the mean along it
    if (rw < 1) D2.set(d); else box(rw, D2)
    for (let a = 0; a < ANG; a++) {
      const deg = (a * 180) / ANG, th = (deg * Math.PI) / 180, shallow = deg <= 45 || deg >= 135
      if (li === 1 && deg > 40 && deg < 140) continue // wide lines across the weld are the ripples of the cap
      if (shallow) alongShallow(D2, w, h, Math.tan(th), half, T); else alongSteep(D2, w, h, 1 / Math.tan(th), half, T)
      const o = shallow ? Math.max(1, Math.round(gap / Math.abs(Math.cos(th)))) : Math.max(1, Math.round(gap / Math.abs(Math.sin(th)))); resp.fill(-9)
      for (let y = shallow ? o : 0; y < (shallow ? h - o : h); y++) for (let x = shallow ? 0 : o; x < (shallow ? w : w - o); x++) { const i = y * w + x, p = shallow ? T[i - o * w] : T[i - o], q = shallow ? T[i + o * w] : T[i + o]; resp[i] = (Math.min(p, q) - T[i]) / base[i] }
      kinds.push({ line: true, deg, wid: l.wid, len: l.len }); normalise(resp, w, h, block, z, id, kinds.length - 1)
    }
  }

  // grow from the clear points to the faint ones beside them
  const hiL = 6.4 - 1.6 * eager, hiS = 5.4 - 1.6 * eager, lo = 3.4, seen = new Uint8Array(N), stack: number[] = [], raw: Raw[] = []
  const mTop = st.margin * 0.35, mBot = h - st.margin * 0.35
  for (let s = 0; s < N; s++) {
    const hi = kinds[id[s]].line ? hiL : hiS; if (z[s] < hi || seen[s]) continue
    const seed = kinds[id[s]], b: Raw = { x0: w, y0: h, x1: 0, y1: 0, n: 0, sw: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0, peak: 0, px: 0, py: 0, kind: seed, pts: [] }; stack.push(s); seen[s] = 1
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = (p - x) / w, v = z[p]; b.n++; b.sw += v; b.sx += v * x; b.sy += v * y; b.sxx += v * x * x; b.syy += v * y * y; b.sxy += v * x * y; b.pts.push(p)
      if (v > b.peak) { b.peak = v; b.kind = kinds[id[p]]; b.px = x; b.py = y } if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (!seen[q] && z[q] > Math.max(lo, b.peak * 0.35)) { seen[q] = 1; stack.push(q) } }
    }
    const cy = b.sy / b.sw; if (b.n >= 3 && cy > mTop && cy < mBot) raw.push(b)
  }
  // pieces of one line, end to end in the same direction, are one indication
  raw.sort((p, q) => q.peak - p.peak)
  for (let i = 0; i < raw.length; i++) for (let j = i + 1; j < raw.length; j++) {
    const p = shape(raw[i]), q = shape(raw[j]); if (p.elong < 2.5 || q.elong < 2.5) continue
    const da = Math.abs(((p.ang - q.ang + 270) % 180) - 90), u = Math.cos((p.ang * Math.PI) / 180), v = Math.sin((p.ang * Math.PI) / 180), dx = q.cx - p.cx, dy = q.cy - p.cy
    if (da < 14 && Math.abs(-dx * v + dy * u) < L(0.8) + 1 && Math.abs(dx * u + dy * v) - (p.len + q.len) / 2 < L(3)) { const a = raw[i], b = raw[j]; for (const f of ['n', 'sw', 'sx', 'sy', 'sxx', 'syy', 'sxy'] as const) a[f] += b[f]; a.x0 = Math.min(a.x0, b.x0); a.y0 = Math.min(a.y0, b.y0); a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1); a.pts.push(...b.pts); raw.splice(j, 1); j = i }
  }
  const B1s = new Float32Array(N); box(mm >= 4 ? 1 : 0, B1s)
  const items: Found[] = []
  for (const r of raw) {
    const s1 = shape(r), sz = r.kind.len * mm * 1.3, s0 = !r.kind.line && s1.elong < 3 ? { cx: r.px, cy: r.py, len: sz, wid: sz, ang: 0, elong: 1 } : s1, t = trace(B1s, w, h, s0, mm), s = { ...s0, cx: t.cx, cy: t.cy, len: t.len, wid: t.wid, ang: t.ang }
    const pos = (s.cy - st.margin) / st.bead, lenMm = s.len / mm, widMm = Math.max(0.2, s.wid / mm), v = Math.sin((s.ang * Math.PI) / 180), u = Math.cos((s.ang * Math.PI) / 180), reach = [s.cy - (Math.abs(v) * s.len) / 2, s.cy + (Math.abs(v) * s.len) / 2]
    // a crack stays in the weld and its heat zone; a scratch of the film or a line of the scanner runs on through the pipe
    const stray = Math.abs(v) > 0.7 && (lenMm > (st.bead / mm) * 0.8 || (reach[0] < st.margin * 0.25 || reach[1] > h - st.margin * 0.25))
    const m: Measure = { z: round(r.peak), dark: round(t.dark, 3), lenMm: round(lenMm), widMm: round(widMm), angle: Math.round(s.ang > 90 ? 180 - s.ang : s.ang), pos: round(pos, 2), elong: round(lenMm / widMm), fill: round(r.n / ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)), 2), bend: round(t.bend / mm, 2), through: s.len > w * 0.6 ? 1 : 0 }
    const own = X0 + s.cx * k; if (own < pc.from || own >= pc.to) continue
    const c = nameIt(m, stray), yAt = (x: number) => st.y0[Math.max(0, Math.min(w - 1, Math.round(x)))], top = Math.min(yAt(r.x0), yAt(r.x1)) + r.y0 * k, bot = Math.max(yAt(r.x0), yAt(r.x1)) + (r.y1 + 1) * k
    const ax = (sg: number): [number, number] => { const x = s.cx + (sg * u * s.len) / 2, y = s.cy + (sg * v * s.len) / 2; return [X0 + (x + 0.5) * k, yAt(x) + (y + 0.5) * k] }, A = ax(-1), Z = ax(1)
    const f = { x: X0 + r.x0 * k, y: top, w: (r.x1 - r.x0 + 1) * k, h: bot - top }
    items.push({ ...(bead.turned ? { x: f.y, y: f.x, w: f.h, h: f.w } : f), ...c, confidence: round(Math.min(0.97, 1 / (1 + Math.exp(-(r.peak - (r.kind.line ? 4.48 : 3.48) - 1.2) / 1.6)) * (stray ? 0.35 : 1)), 2), stray, usual: r.peak >= (r.kind.line ? 4.48 : 3.48), lengthPx: lenMm * ppm, widthPx: widMm * ppm, m, axis: bead.turned ? [A[1], A[0], Z[1], Z[0]] : [A[0], A[1], Z[0], Z[1]] })
  }
  return items
}
interface Raw { x0: number; y0: number; x1: number; y1: number; n: number; sw: number; sx: number; sy: number; sxx: number; syy: number; sxy: number; peak: number; px: number; py: number; kind: { line: boolean; deg: number; wid: number; len: number }; pts: number[] }
const round = (v: number, n = 1) => Math.round(v * 10 ** n) / 10 ** n
function shape(r: Raw) {
  const cx = r.sx / r.sw, cy = r.sy / r.sw, a = r.sxx / r.sw - cx * cx + 1 / 12, b = r.syy / r.sw - cy * cy + 1 / 12, c = r.sxy / r.sw - cx * cy, tr = (a + b) / 2, dd = Math.sqrt(Math.max(0, ((a - b) / 2) ** 2 + c * c))
  const len = 3.6 * Math.sqrt(tr + dd), wid = Math.max(1, 3.6 * Math.sqrt(Math.max(1 / 12, tr - dd))), ang = ((Math.atan2(2 * c, a - b) / 2) * 180) / Math.PI
  return { cx, cy, len, wid, ang: ang < 0 ? ang + 180 : ang, elong: len / wid }
}

/**
 * The indication measured on the film itself, not on the filter's answer: along its axis the darkest point across it is
 * followed step by step. That gives the course (and how much it wanders), the width at half depth, and the two ends, carried
 * on while it stays at least 40 % as dark as its middle.
 */
function trace(d: Float32Array, w: number, h: number, s: { cx: number; cy: number; len: number; wid: number; ang: number; elong: number }, mm: number) {
  const at = (x: number, y: number) => { const i = Math.max(0, Math.min(w - 2, Math.floor(x))), j = Math.max(0, Math.min(h - 2, Math.floor(y))), a = Math.max(0, Math.min(1, x - i)), b = Math.max(0, Math.min(1, y - j)), p = j * w + i; return (d[p] * (1 - a) + d[p + 1] * a) * (1 - b) + (d[p + w] * (1 - a) + d[p + w + 1] * a) * b }
  const compact = s.elong < 2.4
  let { cx, cy, ang } = s
  const run = () => {
    const u = Math.cos((ang * Math.PI) / 180), v = Math.sin((ang * Math.PI) / 180), side = Math.max(3, compact ? s.len * 0.9 : Math.min(s.wid * 0.7, 1.6 * mm)), far = side + Math.max(2, 1.1 * mm), st = 1
    const probe = (t: number) => { let lo = 1e9, k = 0; for (let q = -side; q <= side; q += 0.5) { const e = (at(cx + t * u - q * v, cy + t * v + q * u) * 2 + at(cx + (t - 1) * u - q * v, cy + (t - 1) * v + q * u) + at(cx + (t + 1) * u - q * v, cy + (t + 1) * v + q * u)) / 4; if (e < lo) { lo = e; k = q } } const L = (at(cx + t * u - (k - far) * v, cy + t * v + (k - far) * u) + at(cx + t * u - (k - far + 1) * v, cy + t * v + (k - far + 1) * u)) / 2, R = (at(cx + t * u - (k + far) * v, cy + t * v + (k + far) * u) + at(cx + t * u - (k + far - 1) * v, cy + t * v + (k + far - 1) * u)) / 2, bg = (L + R) / 2, depth = bg - lo, half = lo + depth / 2
      let a = k, b = k; while (a > k - far && at(cx + t * u - a * v, cy + t * v + a * u) < half) a -= 0.5; while (b < k + far && at(cx + t * u - b * v, cy + t * v + b * u) < half) b += 0.5
      return { t, k, dark: depth / Math.max(8, bg), wid: b - a } }
    const H = s.len / 2, core: ReturnType<typeof probe>[] = []; for (let t = -H * 0.7; t <= H * 0.7; t += st) core.push(probe(t))
    const q = (f: (c: (typeof core)[number]) => number, p = 0.5) => { const a = core.map(f).sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0 }
    const dark = q((c) => c.dark), pts = [...core], ends = [-H * 0.7, H * 0.7]
    for (const [e, sg] of [[0, -1], [1, 1]] as const) { let t = ends[e], miss = 0, last = t; while (Math.abs(t) < H * 1.8 + 2 * mm) { t += sg * st; const px = cx + t * u, py = cy + t * v; if (px < 0 || py < 0 || px > w - 1 || py > h - 1) break; const c = probe(t); if (c.dark > dark * 0.4 && Math.abs(c.k) < side * 0.98) { last = t; miss = 0; if (!compact) pts.push(c) } else if (++miss > Math.max(1, 0.7 * mm)) break } ends[e] = last }
    return { u, v, core, pts, ends, dark, wid: q((c) => c.wid), q }
  }
  let r = run()
  if (!compact && r.pts.length > 4) { // the axis turned to the course that was found, once
    const n = r.pts.length, mt = r.pts.reduce((a, c) => a + c.t, 0) / n, mk = r.pts.reduce((a, c) => a + c.k, 0) / n; let a = 0, b = 0; for (const c of r.pts) { a += (c.t - mt) * (c.k - mk); b += (c.t - mt) ** 2 }
    const sl = Math.max(-0.35, Math.min(0.35, b ? a / b : 0)); cx += mt * r.u - mk * r.v; cy += mt * r.v + mk * r.u; ang += (Math.atan(sl) * 180) / Math.PI; s = { ...s, len: Math.max(2, r.ends[1] - r.ends[0]) }; r = run()
  }
  // a round spot seen by a line filter looks drawn out: where it is dark only for as long as it is wide, it is a spot
  if (!compact) { const p = [...r.pts].sort((a, b) => a.t - b.t); let i = 0; p.forEach((c, j) => { if (c.dark > p[i].dark) i = j }); let a = i, b = i; const cut = p[i].dark * 0.5; while (a > 0 && p[a - 1].dark > cut) a--; while (b < p.length - 1 && p[b + 1].dark > cut) b++
    const L = p[b].t - p[a].t + 1, W = p.slice(a, b + 1).map((c) => c.wid).sort((x, y) => x - y)[(b - a) >> 1]
    if (L < 2.3 * W && L < (r.ends[1] - r.ends[0]) * 0.75) return { cx: cx + p[i].t * r.u - p[i].k * r.v, cy: cy + p[i].t * r.v + p[i].k * r.u, ang: ((ang % 180) + 180) % 180, len: Math.max(L, W), wid: Math.max(1, Math.min(L, W)), dark: p[i].dark, bend: 0 } }
  const n = r.pts.length, mk = r.pts.reduce((a, c) => a + c.k, 0) / Math.max(1, n), bend = Math.sqrt(r.pts.reduce((a, c) => a + (c.k - mk) ** 2, 0) / Math.max(1, n)), mid = (r.ends[0] + r.ends[1]) / 2
  return { cx: cx + mid * r.u, cy: cy + mid * r.v, ang: ((ang % 180) + 180) % 180, len: Math.max(1, r.ends[1] - r.ends[0] + 1), wid: Math.max(1, compact ? r.q((c) => c.wid, 0.7) : r.wid), dark: Math.max(0, r.dark), bend: compact ? 0 : bend }
}

/** a first code, from shape and place; `also` keeps what it could be too, because some of these look alike on film */
export function nameIt(m: Measure, stray = false): { code: Guess; also: Guess[]; why: string } {
  const centre = m.pos > 0.36 && m.pos < 0.64, edge = m.pos < 0.13 || m.pos > 0.87, line = m.elong >= 3.2, along = m.angle < 22, fine = m.widMm < 0.8
  if (stray) return { code: 'C', also: [], why: 'خطی که از جوش بیرون می‌زند؛ بیشتر به خراش فیلم یا خط اسکن می‌خورد. با فیلم اصلی مقایسه شود.' }
  if (line && m.angle >= 50) return { code: 'C', also: [], why: 'خط نازک عمود بر جوش؛ الگوی ترک عرضی. با ذره‌بین و نگاتیو دیده شود.' }
  if (line && fine && !along) return { code: 'C', also: ['ISI'], why: 'خط نازک و مورب؛ الگوی ترک' }
  if (line && along && fine && m.bend > 0.28 && !edge) return { code: 'C', also: centre ? ['IP'] : ['IF', 'ESI'], why: 'خط نازکی که کج و راست می‌رود؛ الگوی ترک طولی' }
  if (line && along && (m.pos < 0.05 || m.pos > 0.95)) return { code: 'EU', also: ['IF', 'IU'], why: 'خط تیره درست بیرون لبهٔ گرده؛ الگوی بریدگی کناره. داخلی یا خارجی بودنش از فیلم معلوم نمی‌شود.' }
  if (line && along && centre) return { code: 'IP', also: ['C', 'IU'], why: 'خط تیرهٔ راست روی مرکز جوش؛ الگوی نفوذ ناقص ریشه' }
  if (line && along && edge) return { code: 'IF', also: ['EU', 'ESI'], why: 'خط تیرهٔ باریک کنار لبهٔ جوش؛ الگوی ذوب ناقص دیواره' }
  if (line && along) return { code: 'ESI', also: ['IF'], why: 'نشانهٔ کشیده بین مرکز و لبه؛ الگوی سربارهٔ کشیده' }
  if (centre && m.lenMm > 5 && m.widMm > 3.5 && m.dark > 0.12) return { code: 'BT', also: ['ISI'], why: 'لکهٔ تیرهٔ بزرگ روی مرکز؛ الگوی سوختگی' }
  if (m.elong < 1.9 && m.lenMm < 4.5) return { code: 'P', also: ['ISI'], why: 'نقطهٔ گرد و تیره؛ الگوی تخلخل' }
  return { code: 'ISI', also: ['P'], why: 'نشانهٔ تیرهٔ نامنظم؛ الگوی سربارهٔ منفرد' }
}
