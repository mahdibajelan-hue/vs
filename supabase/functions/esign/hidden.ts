// The helping layers of a sealed paper, made here and read back by the trust center's laboratory (src/pages/esign/lab).
// None of them is proof by itself — the signed QR code, the page seals and the PDF's digital signature are; these make a
// forger's work harder and tell an expert where a leaked or copied paper came from.
//   dot code     hundreds of fine dots in both side margins of every page: document, version and copy number, each tile with
//                its own check sum; one readable tile is enough, also after a good scan
//   weave        a woven band beside the QR code whose spatial frequencies carry 24 bits only the server's key can make
//                (a frequency-domain watermark: it survives printing, scanning and small rotations)
//   copy pattern a 10 mm field of 0.1 mm grains; a photocopy loses them, so it matches its reference less than the original
//   emblem       a small picture whose lowest colour bits hold a signed record; gone after printing or saving again as JPEG
// Pure functions over plain arrays: used by the server, the browser and the tests.
const A32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export interface Tag { code: string; version: number; copy: number }

// ── the dot code
export const DOT = { cols: 9, rows: 12, pitch: 1.9, gap: 3.8, size: 0.62, left: 10 } // points
const HEAD = [[1, 1, 1, 1, 1, 1, 1, 1, 1], [1, 0, 1, 0, 1, 0, 1, 0, 1]]
const white = (i: number) => ((i * 7 + (i >> 2) * 3 + 1) >> 1) & 1 // no long empty runs, whatever the payload
function crc24(bits: number[]): number { let c = 0xb704ce; for (const b of bits) { const t = ((c >> 23) & 1) ^ b; c = (c << 1) & 0xffffff; if (t) c ^= 0x864cfb } return c }
const toBits = (n: number, k: number) => Array.from({ length: k }, (_, i) => (n >> (k - 1 - i)) & 1), fromBits = (b: number[]) => b.reduce((s, x) => s * 2 + x, 0)
export function tileOf(t: Tag): number[][] {
  const body = [...t.code.replace(/^FD-/, '').padEnd(10, 'A').slice(0, 10)].flatMap((c) => toBits(Math.max(0, A32.indexOf(c)), 5)); body.push(...toBits(t.version & 63, 6), ...toBits(t.copy & 1023, 10))
  const all = [...body, ...toBits(crc24(body), 24)].map((b, i) => b ^ white(i))
  return [...HEAD, ...Array.from({ length: 10 }, (_, r) => all.slice(r * 9, r * 9 + 9))]
}
export function readTile(rows: number[][]): Tag | null {
  const all = rows.slice(2).flat().map((b, i) => b ^ white(i)), body = all.slice(0, 66)
  if (crc24(body) !== fromBits(all.slice(66))) return null
  return { code: `FD-${Array.from({ length: 10 }, (_, i) => A32[fromBits(body.slice(i * 5, i * 5 + 5))]).join('')}`, version: fromBits(body.slice(50, 56)), copy: fromBits(body.slice(56, 66)) }
}
/** where the dots of a page stand (centres, in points, origin at the top left) */
export function dotsOf(t: Tag, W: number, H: number): [number, number][] {
  const tile = tileOf(t), out: [number, number][] = [], h = (DOT.rows - 1) * DOT.pitch + DOT.gap, w = (DOT.cols - 1) * DOT.pitch
  for (let y = 36; y + h < H - 36; y += h) for (const x0 of [DOT.left, W - DOT.left - w]) tile.forEach((r, i) => r.forEach((b, j) => { if (b) out.push([x0 + j * DOT.pitch, y + i * DOT.pitch]) }))
  return out
}
/** a page's picture: luminance 0 (black) … 255, `s` pixels per point */
export interface Gray { data: Uint8Array | Uint8ClampedArray | Float32Array; w: number; h: number }
const at = (g: Gray, x: number, y: number) => {
  const xi = Math.floor(x), yi = Math.floor(y); if (xi < 0 || yi < 0 || xi + 1 >= g.w || yi + 1 >= g.h) return 255
  const fx = x - xi, fy = y - yi, i = yi * g.w + xi
  return (g.data[i] * (1 - fx) + g.data[i + 1] * fx) * (1 - fy) + (g.data[i + g.w] * (1 - fx) + g.data[i + g.w + 1] * fx) * fy
}
/** reads the margins of a page; every tile that passes its check sum counts */
export function readDots(g: Gray, W: number): { tag: Tag; tiles: number }[] {
  const s = g.w / W, p = DOT.pitch * s, found = new Map<string, { tag: Tag; tiles: number }>(), w = (DOT.cols - 1) * DOT.pitch
  // a dot covers a few pixels: look at their mean, so a pixel of noise does not decide
  const r = Math.max(0.35, (DOT.size * s) / 3), dark = (x: number, y: number) => 255 - (at(g, x, y) * 2 + at(g, x - r, y) + at(g, x + r, y) + at(g, x, y - r) + at(g, x, y + r)) / 6
  for (const x0 of [DOT.left * s, (W - DOT.left - w) * s]) {
    const cand: { q: number; x: number; y: number }[] = [], step = p / 3
    for (let y = 8 * s; y < g.h - 30 * s; y += step) {
      let best = { q: -1, x: 0, y }
      for (let dx = -4 * p; dx <= 4 * p; dx += step) {
        let on = 0, off = 0
        for (let j = 0; j < 9; j++) { on += dark(x0 + dx + j * p, y); const v = dark(x0 + dx + j * p, y + p); if (j % 2) off += v; else on += v }
        const q = on / 14 - off / 4; if (q > best.q) best = { q, x: x0 + dx, y }
      }
      cand.push(best)
    }
    const tops = cand.filter((c, i) => c.q > 4 && c.q >= (cand[i - 1]?.q ?? 0) && c.q >= (cand[i + 1]?.q ?? 0)).sort((a, b) => b.q - a.q).slice(0, 90)
    for (const c of tops) {
      let hit: Tag | null = null
      // the tile's own small turn and stretch
      search: for (const k of [1, 0.99, 1.01]) for (const sl of [0, 0.006, -0.006, 0.013, -0.013, 0.022, -0.022]) {
        let b = { q: -1, x: c.x, y: c.y }
        for (let dx = -0.4; dx <= 0.4; dx += 0.2) for (let dy = -0.4; dy <= 0.4; dy += 0.2) { let q = 0; for (let j = 0; j < 9; j++) { q += dark(c.x + (dx + j * k) * p, c.y + (dy + j * sl) * p); const v = dark(c.x + (dx + j * k - sl) * p, c.y + (dy + 1 + j * sl) * p); q += j % 2 ? -v : v } if (q > b.q) b = { q, x: c.x + dx * p, y: c.y + dy * p } }
        const v = Array.from({ length: 12 }, (_, i) => Array.from({ length: 9 }, (_, j) => dark(b.x + (j * k - i * sl) * p, b.y + (i * k + j * sl) * p)))
        const on = (v[0].reduce((a, x) => a + x, 0) + v[1][0] + v[1][2] + v[1][4] + v[1][6] + v[1][8]) / 14, off = (v[1][1] + v[1][3] + v[1][5] + v[1][7]) / 4
        for (const cut of [0.5, 0.38, 0.62]) { hit = readTile(v.map((row) => row.map((x) => (x > off + (on - off) * cut ? 1 : 0)))); if (hit) break search }
      }
      if (hit) { const key = `${hit.code}/${hit.version}/${hit.copy}`; const f = found.get(key); if (f) f.tiles++; else found.set(key, { tag: hit, tiles: 1 }) }
    }
  }
  return [...found.values()].sort((a, b) => b.tiles - a.tiles)
}

// ── the weave
export const WEAVE = { w: 59, h: 10, px: 6 } // millimetres, pixels per millimetre
// a pair of waves for every bit (cycles per millimetre); waves of the same slant stand five steps apart, so none leaks into another
const wave = (i: number, b: number) => { const n = ((i * 2 + b) * 29) % 48; return { u: (18 + n) / WEAVE.w, v: ((n % 5) - 2) / WEAVE.h } }
/** 0 … 1 (dark … light), one value per pixel */
export function weave(bits: number[]): Gray {
  const w = Math.round(WEAVE.w * WEAVE.px), h = WEAVE.h * WEAVE.px, data = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; bits.forEach((b, i) => { const f = wave(i, b); s += Math.cos(2 * Math.PI * (f.u * x + f.v * y) / WEAVE.px + i * i * 0.7) }); data[y * w + x] = Math.max(0, Math.min(1, 0.6 + (s * 0.4) / Math.sqrt(bits.length * 2))) }
  return { data, w, h }
}
/** how much of each bit's two waves is in the picture: positive says 1 */
export function readWeave(g: Gray, bits = 24): number[] {
  let m = 0; for (const v of g.data) m += v; m /= g.data.length
  const px = g.w / WEAVE.w, py = g.h / WEAVE.h
  const power = (f: { u: number; v: number }) => { let best = 0; for (const e of [0, 0.35, -0.35]) { let a = 0, b = 0; const u = (f.u + e / WEAVE.w) / px, v = f.v / py; for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const d = (g.data[y * g.w + x] - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (x + 0.5)) / g.w)), t = 2 * Math.PI * (u * x + v * y); a += d * Math.cos(t); b += d * Math.sin(t) } best = Math.max(best, Math.hypot(a, b)) } return best }
  return Array.from({ length: bits }, (_, i) => { const p = power(wave(i, 1)), q = power(wave(i, 0)); return (p - q) / (p + q + 1e-9) })
}
/** the match of what was read with the bits the server's key gives: about 0 for another document or none, up to 1 */
export const weaveScore = (read: number[], bits: number[]) => read.reduce((s, x, i) => s + (bits[i] ? x : -x), 0) / read.length

// ── the copy pattern
export const GRAIN = { n: 100, mm: 10 }
/** n × n grains from a long key stream */
export const grains = (stream: Uint8Array): Uint8Array => Uint8Array.from({ length: GRAIN.n * GRAIN.n }, (_, i) => (stream[i >> 3] >> (i & 7)) & 1)
/** the reference as a scanner would see it at k samples per grain, then its likeness to the scanned field (−1 … 1), best place within a few grains */
export function grainScore(g: Gray, ref: Uint8Array): number {
  const n = GRAIN.n, k = g.w / n, best = { q: -1, x: 0, y: 0, s: 1 }
  // the fine detail only: the mean of the neighbourhood is taken away from both
  const cell = (x: number, y: number) => (x < 0 || y < 0 || x >= n || y >= n ? 0.5 : ref[y * n + x])
  const rs = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += cell(x + i, y + j); rs[y * n + x] = cell(x, y) - s / 9 }
  const like = (ox: number, oy: number, sc: number, step: number) => {
    let a = 0, b = 0, c = 0
    for (let y = 2; y < n - 2; y += step) for (let x = 2; x < n - 2; x += step) {
      const v = (i: number, j: number) => at(g, ((x + i + 0.5 - n / 2) * sc + n / 2 + ox) * k - 0.5, ((y + j + 0.5 - n / 2) * sc + n / 2 + oy) * k - 0.5)
      const d = v(0, 0) - (v(0, 0) + v(1, 0) + v(-1, 0) + v(0, 1) + v(0, -1) + v(1, 1) + v(-1, -1) + v(1, -1) + v(-1, 1)) / 9, r = rs[y * n + x]
      a += -d * r; b += d * d; c += r * r
    }
    return a / Math.sqrt(b * c + 1e-9)
  }
  for (const sc of [1, 0.99, 1.01]) for (let y = -4; y <= 4; y += 0.5) for (let x = -4; x <= 4; x += 0.5) { const q = like(x, y, sc, 3); if (q > best.q) { best.q = q; best.x = x; best.y = y; best.s = sc } }
  let q = -1; for (const e of [-0.005, 0, 0.005]) for (let y = -0.4; y <= 0.4; y += 0.2) for (let x = -0.4; x <= 0.4; x += 0.2) q = Math.max(q, like(best.x + x, best.y + y, best.s + e, 1))
  return q
}

// ── the emblem: a record in the lowest bit of the blue channel, written several times and scattered
export const EMBLEM = 72
const scatter = (n: number) => { let s = 0x5f3759df; const o = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const j = (s >>> 0) % (i + 1); [o[i], o[j]] = [o[j], o[i]] } return o }
export function hide(rgb: Uint8Array, record: Uint8Array): void {
  const n = rgb.length / 3, o = scatter(n), bits = record.length * 8, times = Math.floor(n / bits)
  for (let k = 0; k < bits * times; k++) { const b = (record[(k % bits) >> 3] >> (k % 8)) & 1, i = o[k] * 3 + 2; rgb[i] = (rgb[i] & 254) | b }
}
/** null when the bits do not agree with each other: nothing is hidden there, or it was lost */
export function unhide(rgb: Uint8Array | Uint8ClampedArray, length: number, channels = 3): Uint8Array | null {
  const n = Math.floor(rgb.length / channels), o = scatter(n), bits = length * 8, times = Math.floor(n / bits), votes = new Int16Array(bits)
  for (let k = 0; k < bits * times; k++) votes[k % bits] += rgb[o[k] * channels + 2] & 1 ? 1 : -1
  if (votes.some((v) => Math.abs(v) < times * 0.5)) return null
  const out = new Uint8Array(length); votes.forEach((v, i) => { if (v > 0) out[i >> 3] |= 1 << (i % 8) }); return out
}
export const RECORD = 42
const enc = new TextEncoder(), dec = new TextDecoder()
/** what the server signs with its key: [FRN1][code 10][version][copy 2][pages][hash 16] + 8 bytes of the key's mark */
export function recordOf(t: Tag & { pages: number; hash: string }): Uint8Array { const u = new Uint8Array(34); u.set(enc.encode('FRN1')); u.set(enc.encode(t.code.replace(/^FD-/, '').padEnd(10).slice(0, 10)), 4); u[14] = t.version; u[15] = t.copy >> 8; u[16] = t.copy & 255; u[17] = t.pages & 255; u.set((t.hash.match(/../g) ?? []).slice(0, 16).map((x) => parseInt(x, 16)), 18); return u }
export function readRecord(u: Uint8Array): (Tag & { pages: number; hash: string }) | null {
  if (dec.decode(u.slice(0, 4)) !== 'FRN1') return null
  return { code: `FD-${dec.decode(u.slice(4, 14)).trim()}`, version: u[14], copy: u[15] * 256 + u[16], pages: u[17], hash: Array.from(u.slice(18, 34), (b) => b.toString(16).padStart(2, '0')).join('') }
}

// ── a picture file from plain pixels (8-bit RGB)
export async function png(rgb: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const raw = new Uint8Array(h * (w * 3 + 1)); for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1)
  const z = new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const chunk = (t: string, d: Uint8Array) => { const u = new Uint8Array(12 + d.length), v = new DataView(u.buffer); v.setUint32(0, d.length); u.set(enc.encode(t), 4); u.set(d, 8); let c = 0xffffffff; for (let i = 4; i < 8 + d.length; i++) c = table[(c ^ u[i]) & 255] ^ (c >>> 8); v.setUint32(8 + d.length, (c ^ 0xffffffff) >>> 0); return u }
  const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, w); v.setUint32(4, h); head[8] = 8; head[9] = 2
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', head), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))], out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length }
  return out
}
