/**
 * Reading the helping layers back from the picture of a page (a rendered PDF page, or a scan): the QR code is found first
 * and gives the place and the scale of everything drawn beside it. Pure: the page of the laboratory and the tests use it.
 */
import jsQR from 'jsqr'
import { GRAIN, WEAVE, grainScore, readDots, readWeave, weaveScore, type Gray, type Tag } from '../../../../supabase/functions/esign/hidden.ts'
import { unpack, type Mark } from '../../../../supabase/functions/esign/mark.ts'

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Found { qr: { text: string; payload: string | null; mark: Mark | null } | null; dots: { tag: Tag; tiles: number }[]; weave: number[] | null; grains: Gray | null; scale: number }
export interface Reference { bits: number[]; grains: Uint8Array }

export const grayOf = (p: Pixels): Gray => { const n = p.width * p.height, g = new Uint8Array(n); for (let i = 0; i < n; i++) g[i] = (p.data[i * 4] * 77 + p.data[i * 4 + 1] * 151 + p.data[i * 4 + 2] * 28) >> 8; return { data: g, w: p.width, h: p.height } }
const crop = (p: Pixels, x: number, y: number, w: number, h: number): Pixels => { const o = new Uint8ClampedArray(w * h * 4); for (let r = 0; r < h; r++) o.set(p.data.subarray(((y + r) * p.width + x) * 4, ((y + r) * p.width + x + w) * 4), r * w * 4); return { data: o, width: w, height: h } }

type P = { x: number; y: number }
/** where a point (u, v) of the QR code's own square (0 … 1) stands in the picture */
function placer(q: [P, P, P, P]) {
  const [a, b, c, d] = q, dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y, sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y, den = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den, A = b.x - a.x + g * b.x, B = d.x - a.x + h * d.x, D = b.y - a.y + g * b.y, E = d.y - a.y + h * d.y
  return (u: number, v: number): P => { const w = g * u + h * v + 1; return { x: (A * u + B * v + a.x) / w, y: (D * u + E * v + a.y) / w } }
}
/** the sides of the mark in millimetres, measured from the QR code's top left corner (sealedPdf.ts) */
export const PLACE = { qr: 27, strip: 28.9, weave: -61, grains: 17, emblem: 4 }
function field(g: Gray, at: (u: number, v: number) => P, x: number, y: number, w: number, h: number, k: number): Gray {
  const W = Math.round(w * k), H = Math.round(h * k), o = new Float32Array(W * H)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const p = at((x + (i + 0.5) / k) / PLACE.qr, (y + (j + 0.5) / k) / PLACE.qr), X = p.x - 0.5, Y = p.y - 0.5, xi = Math.floor(X), yi = Math.floor(Y)
    if (xi < 0 || yi < 0 || xi + 1 >= g.w || yi + 1 >= g.h) { o[j * W + i] = 255; continue }
    const fx = X - xi, fy = Y - yi, q = yi * g.w + xi
    o[j * W + i] = (g.data[q] * (1 - fx) + g.data[q + 1] * fx) * (1 - fy) + (g.data[q + g.w] * (1 - fx) + g.data[q + g.w + 1] * fx) * fy
  }
  return { data: o, w: W, h: H }
}
/** points across the page: A4, standing or lying */
export const pageWidth = (p: Pixels) => (p.width > p.height ? 841.89 : 595.28)

export function readPage(p: Pixels): Found {
  const g = grayOf(p), scale = p.width / pageWidth(p)
  // the mark stands at the upper left of the first page; the whole page only when it is not there
  const parts = [crop(p, 0, 0, Math.min(p.width, Math.round(330 * scale)), Math.min(p.height, Math.round(260 * scale))), p]
  let hit: ReturnType<typeof jsQR> = null; for (const x of parts) { hit = jsQR(x.data, x.width, x.height, { inversionAttempts: 'dontInvert' }); if (hit) break }
  const dots = readDots(g, pageWidth(p))
  if (!hit) return { qr: null, dots, weave: null, grains: null, scale }
  // a certificate's first page has its QR code in the coloured band on the right and none of the two layers beside it
  if (hit.location.topLeftCorner.x > p.width / 2 && p.width > p.height) { const u = /#s=([\w-]+)/.exec(hit.data)?.[1] ?? null; return { qr: { text: hit.data, payload: u, mark: u ? unpack(u)?.mark ?? null : null }, dots, weave: null, grains: null, scale } }
  const l = hit.location, at = placer([l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner]), payload = /#s=([\w-]+)/.exec(hit.data)?.[1] ?? null, S = PLACE.strip
  return { qr: { text: hit.data, payload, mark: payload ? unpack(payload)?.mark ?? null : null }, dots, scale,
    weave: readWeave(field(g, at, PLACE.weave, S, WEAVE.w, WEAVE.h, 8)), grains: field(g, at, PLACE.grains, S, GRAIN.mm, GRAIN.mm, (GRAIN.n / GRAIN.mm) * 3) }
}
/** the two layers that need the server's reference */
export const compare = (f: Found, ref: Reference) => ({ weave: f.weave ? weaveScore(f.weave, ref.bits) : null, grains: f.grains ? grainScore(f.grains, ref.grains) : null })

// ── two pictures of a page, compared: where the ink differs
export interface PageDiff { boxes: { x: number; y: number; w: number; h: number }[]; share: number; shift: { x: number; y: number } }
/** the mean darkness of blocks of `cell` pixels, with the picture moved by (dx, dy) */
function blocks(g: Gray, cell: number, cols: number, rows: number, dx: number, dy: number): Float32Array { const o = new Float32Array(cols * rows); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { let s = 0, n = 0; for (let y = r * cell + dy; y < (r + 1) * cell + dy; y += 1) for (let x = c * cell + dx; x < (c + 1) * cell + dx; x += 1) if (x >= 0 && y >= 0 && x < g.w && y < g.h) { s += 255 - (g.data[y * g.w + x] as number); n++ } o[r * cols + c] = n ? s / n : 0 } return o }
/** both pictures must have the same size in pixels (render or scale them to one width); a scan may sit a little aside */
export function pageDiff(a: Gray, b: Gray, limit = 34): PageDiff {
  const cell = 6, cols = Math.floor(a.w / cell), rows = Math.floor(a.h / cell), A = blocks(a, cell, cols, rows, 0, 0), reach = 9
  let best = { d: Infinity, x: 0, y: 0 }
  for (let y = -reach; y <= reach; y += 3) for (let x = -reach; x <= reach; x += 3) { const B = blocks(b, cell, cols, rows, x, y); let d = 0; for (let i = 0; i < A.length; i++) d += Math.abs(A[i] - B[i]); if (d < best.d) best = { d, x, y } }
  const coarse = { ...best }; for (let y = coarse.y - 2; y <= coarse.y + 2; y++) for (let x = coarse.x - 2; x <= coarse.x + 2; x++) { const B = blocks(b, cell, cols, rows, x, y); let d = 0; for (let i = 0; i < A.length; i++) d += Math.abs(A[i] - B[i]); if (d < best.d) best = { d, x, y } }
  const B = blocks(b, cell, cols, rows, best.x, best.y), bad = new Uint8Array(cols * rows)
  // a difference counts only when no neighbour of the other picture explains it (thin lines moved by a pixel)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; let near = 255, back = 255; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const q = (r + y) * cols + c + x; if (r + y < 0 || r + y >= rows || c + x < 0 || c + x >= cols) continue; near = Math.min(near, Math.abs(A[i] - B[q])); back = Math.min(back, Math.abs(B[i] - A[q])) } if (Math.max(near, back) > limit) bad[i] = 1 }
  // neighbouring blocks become one box
  const seen = new Uint8Array(bad.length), boxes: PageDiff['boxes'] = []; let n = 0
  for (let i = 0; i < bad.length; i++) if (bad[i] && !seen[i]) {
    const q = [i]; seen[i] = 1; let x1 = cols, y1 = rows, x2 = 0, y2 = 0, k = 0
    while (q.length) { const j = q.pop()!, c = j % cols, r = Math.floor(j / cols); k++; x1 = Math.min(x1, c); x2 = Math.max(x2, c); y1 = Math.min(y1, r); y2 = Math.max(y2, r); for (let y = -1; y <= 1; y++) for (let x = -3; x <= 3; x++) { const cc = c + x, rr = r + y, z = rr * cols + cc; if (cc >= 0 && rr >= 0 && cc < cols && rr < rows && bad[z] && !seen[z]) { seen[z] = 1; q.push(z) } } }
    n += k; boxes.push({ x: (x1 * cell) / a.w, y: (y1 * cell) / a.h, w: ((x2 - x1 + 1) * cell) / a.w, h: ((y2 - y1 + 1) * cell) / a.h })
  }
  return { boxes, share: n / bad.length, shift: { x: best.x, y: best.y } }
}
