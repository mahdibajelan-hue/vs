/**
 * A small convolutional network of our own, in plain arrays: two convolutions with pooling, one hidden layer, softmax.
 * It is small on purpose — it learns from dozens of films, not millions, trains in the browser beside the page and runs on
 * any machine. The same code reads the lead letters (weights shipped with the app) and judges the finds on a film
 * (weights trained by the people who use it).
 */
export interface Shape { side: number; c1: number; c2: number; hidden: number; out: number; /** numbers given beside the picture (measures of the find) */ extra: number }
export interface Net { shape: Shape; /** conv1, conv2, dense1, dense2: weights then biases, one after the other */ w: Float32Array }
const sizes = (s: Shape) => { const q = s.side >> 2, flat = q * q * s.c2 + s.extra; return { flat, k1: 9 * s.c1, b1: s.c1, k2: 9 * s.c1 * s.c2, b2: s.c2, d1: flat * s.hidden, e1: s.hidden, d2: s.hidden * s.out, e2: s.out } }
export const countOf = (s: Shape) => { const z = sizes(s); return z.k1 + z.b1 + z.k2 + z.b2 + z.d1 + z.e1 + z.d2 + z.e2 }
export function random(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

export function makeNet(shape: Shape, seed = 1): Net {
  const r = random(seed), g = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.283185 * r()), z = sizes(shape), w = new Float32Array(countOf(shape)); let o = 0
  const put = (n: number, bias: number, fan: number) => { const k = Math.sqrt(2 / fan); for (let i = 0; i < n; i++) w[o++] = g() * k; o += bias }
  put(z.k1, z.b1, 9); put(z.k2, z.b2, 9 * shape.c1); put(z.d1, z.e1, z.flat); put(z.d2, z.e2, shape.hidden); return { shape, w }
}

interface Pad { a1: Float32Array; p1: Float32Array; i1: Int32Array; a2: Float32Array; p2: Float32Array; i2: Int32Array; h: Float32Array; o: Float32Array; ga1: Float32Array; gp1: Float32Array; ga2: Float32Array; gf: Float32Array; gh: Float32Array; drop: Uint8Array }
const padOf = (s: Shape): Pad => { const n = s.side, m = n >> 1, q = m >> 1, z = sizes(s); return { a1: new Float32Array(n * n * s.c1), p1: new Float32Array(m * m * s.c1), i1: new Int32Array(m * m * s.c1), a2: new Float32Array(m * m * s.c2), p2: new Float32Array(z.flat), i2: new Int32Array(q * q * s.c2), h: new Float32Array(s.hidden), o: new Float32Array(s.out), ga1: new Float32Array(n * n * s.c1), gp1: new Float32Array(m * m * s.c1), ga2: new Float32Array(m * m * s.c2), gf: new Float32Array(z.flat), gh: new Float32Array(s.hidden), drop: new Uint8Array(s.hidden) } }

/** 3×3 convolution with the edge taken as empty, channels last */
function conv(x: Float32Array, n: number, ci: number, co: number, w: Float32Array, wo: number, bo: number, out: Float32Array) {
  for (let y = 0; y < n; y++) for (let u = 0; u < n; u++) for (let c = 0; c < co; c++) {
    let s = w[bo + c], k = wo + c * 9 * ci
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const yy = y + j, xx = u + i; if (yy < 0 || xx < 0 || yy >= n || xx >= n) { k += ci; continue } let q = (yy * n + xx) * ci; for (let d = 0; d < ci; d++) s += x[q++] * w[k++] }
    out[(y * n + u) * co + c] = s > 0 ? s : 0.05 * s
  }
}
function pool(x: Float32Array, n: number, c: number, out: Float32Array, at: Int32Array) {
  const m = n >> 1; for (let y = 0; y < m; y++) for (let u = 0; u < m; u++) for (let d = 0; d < c; d++) { let b = -1e9, k = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const q = ((y * 2 + j) * n + u * 2 + i) * c + d; if (x[q] > b) { b = x[q]; k = q } } const o = (y * m + u) * c + d; out[o] = b; at[o] = k }
}
function forward(net: Net, x: Float32Array, extra: ArrayLike<number> | null, p: Pad, r?: () => number) {
  const { shape: s, w } = net, z = sizes(s), n = s.side, m = n >> 1; let o = 0
  conv(x, n, 1, s.c1, w, o, o + z.k1, p.a1); o += z.k1 + z.b1; pool(p.a1, n, s.c1, p.p1, p.i1)
  conv(p.p1, m, s.c1, s.c2, w, o, o + z.k2, p.a2); o += z.k2 + z.b2; pool(p.a2, m, s.c2, p.p2, p.i2)
  for (let i = 0; i < s.extra; i++) p.p2[z.flat - s.extra + i] = extra ? extra[i] : 0
  for (let h = 0; h < s.hidden; h++) { let v = w[o + z.d1 + h]; const k = o + h * z.flat; for (let i = 0; i < z.flat; i++) v += p.p2[i] * w[k + i]; p.drop[h] = r && r() < 0.25 ? 1 : 0; p.h[h] = p.drop[h] ? 0 : (v > 0 ? v : 0.05 * v) * (r ? 1 / 0.75 : 1) } o += z.d1 + z.e1
  let mx = -1e9; for (let c = 0; c < s.out; c++) { let v = w[o + z.d2 + c]; const k = o + c * s.hidden; for (let h = 0; h < s.hidden; h++) v += p.h[h] * w[k + h]; p.o[c] = v; if (v > mx) mx = v }
  let t = 0; for (let c = 0; c < s.out; c++) { p.o[c] = Math.exp(p.o[c] - mx); t += p.o[c] } for (let c = 0; c < s.out; c++) p.o[c] /= t
}
/** gradient of one example, added to g */
function backward(net: Net, x: Float32Array, label: number, weight: number, p: Pad, g: Float32Array) {
  const { shape: s, w } = net, z = sizes(s), n = s.side, m = n >> 1, oC2 = z.k1 + z.b1, oD1 = oC2 + z.k2 + z.b2, oD2 = oD1 + z.d1 + z.e1
  p.gh.fill(0); for (let c = 0; c < s.out; c++) { const e = (p.o[c] - (c === label ? 1 : 0)) * weight, k = oD2 + c * s.hidden; g[oD2 + z.d2 + c] += e; for (let h = 0; h < s.hidden; h++) { g[k + h] += e * p.h[h]; p.gh[h] += e * w[k + h] } }
  p.gf.fill(0); for (let h = 0; h < s.hidden; h++) { if (p.drop[h]) continue; const e = p.gh[h] * (p.h[h] > 0 ? 1 : 0.05), k = oD1 + h * z.flat; if (!e) continue; g[oD1 + z.d1 + h] += e; for (let i = 0; i < z.flat; i++) { g[k + i] += e * p.p2[i]; p.gf[i] += e * w[k + i] } }
  p.ga2.fill(0); for (let i = 0; i < p.i2.length; i++) p.ga2[p.i2[i]] += p.gf[i]
  p.gp1.fill(0); back(p.p1, p.a2, p.ga2, m, s.c1, s.c2, w, oC2, oC2 + z.k2, g, p.gp1)
  p.ga1.fill(0); for (let i = 0; i < p.i1.length; i++) p.ga1[p.i1[i]] += p.gp1[i]
  back(x, p.a1, p.ga1, n, 1, s.c1, w, 0, z.k1, g, null)
}
function back(x: Float32Array, a: Float32Array, ga: Float32Array, n: number, ci: number, co: number, w: Float32Array, wo: number, bo: number, g: Float32Array, gx: Float32Array | null) {
  for (let y = 0; y < n; y++) for (let u = 0; u < n; u++) for (let c = 0; c < co; c++) {
    const q0 = (y * n + u) * co + c; let e = ga[q0]; if (!e) continue; if (a[q0] <= 0) e *= 0.05; g[bo + c] += e; let k = wo + c * 9 * ci
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const yy = y + j, xx = u + i; if (yy < 0 || xx < 0 || yy >= n || xx >= n) { k += ci; continue } let q = (yy * n + xx) * ci; for (let d = 0; d < ci; d++, q++, k++) { g[k] += e * x[q]; if (gx) gx[q] += e * w[k] } }
  }
}

export interface Example { x: Float32Array; extra?: number[]; y: number; weight?: number }
export interface TrainOptions { epochs: number; rate?: number; batch?: number; seed?: number; decay?: number; /** a fresh variant of an example each time it is seen */ vary?: (e: Example, r: () => number) => Example; onEpoch?: (epoch: number, loss: number) => void }
/** Adam, small batches */
export function trainNet(net: Net, data: Example[], o: TrainOptions): Net {
  const r = random(o.seed ?? 7), N = net.w.length, m = new Float32Array(N), v = new Float32Array(N), g = new Float32Array(N), p = padOf(net.shape), B = o.batch ?? 16, order = data.map((_, i) => i); let step = 0
  for (let ep = 0; ep < o.epochs; ep++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
    let loss = 0; const rate = (o.rate ?? 0.002) * (ep < o.epochs * 0.6 ? 1 : ep < o.epochs * 0.85 ? 0.35 : 0.1)
    for (let b = 0; b < order.length; b += B) {
      g.fill(0); const n = Math.min(B, order.length - b)
      for (let i = 0; i < n; i++) { let e = data[order[b + i]]; if (o.vary) e = o.vary(e, r); forward(net, e.x, e.extra ?? null, p, r); loss -= Math.log(Math.max(1e-7, p.o[e.y])); backward(net, e.x, e.y, (e.weight ?? 1) / n, p, g) }
      step++; const c1 = 1 - 0.9 ** step, c2 = 1 - 0.999 ** step
      for (let i = 0; i < N; i++) { m[i] = 0.9 * m[i] + 0.1 * g[i]; v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i]; net.w[i] -= rate * (m[i] / c1 / (Math.sqrt(v[i] / c2) + 1e-7) + (o.decay ?? 0.0005) * net.w[i]) }
    }
    o.onEpoch?.(ep + 1, loss / data.length)
  }
  return net
}
export function runner(net: Net): (x: Float32Array, extra?: ArrayLike<number> | null) => Float32Array { const p = padOf(net.shape); return (x, extra = null) => { forward(net, x, extra, p); return p.o.slice() } }

/** weights as text: one byte each with a scale per layer, small enough for a database row or a source file */
export function pack(net: Net): { shape: Shape; k: number[]; b: string } {
  const z = sizes(net.shape), parts = [z.k1 + z.b1, z.k2 + z.b2, z.d1 + z.e1, z.d2 + z.e2], k: number[] = [], u = new Uint8Array(net.w.length); let o = 0
  for (const n of parts) { let mx = 1e-9; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(net.w[o + i])); k.push(mx / 127); for (let i = 0; i < n; i++) u[o + i] = Math.round(net.w[o + i] / (mx / 127)) + 128; o += n }
  let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return { shape: net.shape, k, b: btoa(s) }
}
export function unpack(p: { shape: Shape; k: number[]; b: string }): Net {
  const z = sizes(p.shape), parts = [z.k1 + z.b1, z.k2 + z.b2, z.d1 + z.e1, z.d2 + z.e2], s = atob(p.b), w = new Float32Array(s.length); if (s.length !== countOf(p.shape)) throw new Error('net_shape'); let o = 0
  parts.forEach((n, j) => { for (let i = 0; i < n; i++) w[o + i] = (s.charCodeAt(o + i) - 128) * p.k[j]; o += n }); return { shape: p.shape, w }
}
