// The first page of a design freeze certificate, on lying A4: the text on white paper and, down the right side, a coloured
// security band with the seal, the certificate's number and the signed QR code. Basic design is green, detailed design
// violet. The seal's petals and threads are drawn from the numbers only the server's key can make for this document; the
// lists and the fingerprints follow on the next pages (sealedPdf.ts).
import { clip, closePath, endPath, type PDFFont, type PDFImage, type PDFPage, lineTo, moveTo, popGraphicsState, pushGraphicsState, rgb, setLineWidth, setStrokingColor, stroke } from 'npm:pdf-lib@1.17.1'
import { TITLES } from './certTitles.ts'
import { rosette } from './mark.ts'
import type { Sig } from './sealedPdf.ts'

export interface Cover { stage: 'basic' | 'detail'; code: string; project: string; /** the paragraph under the project's name */ text: string; small: string; numbers: [string, string][]; rev: string; /** the signer who stands over the others and signs after them */ lead?: string }
type Put = (t: string, x: number, at: number, w: number, size: number, o?: { font?: PDFFont; color?: ReturnType<typeof rgb>; align?: 'start' | 'center' | 'end'; dir?: 'rtl' | 'ltr'; keep?: boolean }) => void
export interface Kit { page: PDFPage; f: { r: PDFFont; b: PDFFont }; put: Put; lines: (t: string, w: number, font: PDFFont, size: number) => string[]; logo: PDFImage; seed: number[]; image: (s: Sig) => Promise<PDFImage | null>; date: (iso: string) => string; clock: (iso: string) => string; auth: (k: string) => string }
export const CERT = { W: 841.89, H: 595.28, /** where the band begins */ X: 603.8 }

const C = (h: string) => { const n = parseInt(h, 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255) }
const PAL = { basic: { ink: '0c3b3a', main: '0f5c57', mid: '2a8c83', top: '13706a' }, detail: { ink: '1b1f54', main: '2c3286', mid: '5b63c4', top: '383fa3' } }, GOLD = ['8f6a1c', 'b0872f', 'd9b765', 'f0dda0', 'c79c42', '8a6518'], TAU = 2 * Math.PI
const mixHex = (a: string, b: string, t: number) => [0, 2, 4].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')
const goldAt = (t: number) => { const s = Math.min(0.9999, Math.max(0, t)) * (GOLD.length - 1), i = Math.floor(s); return mixHex(GOLD[i], GOLD[i + 1], s - i) }

/** the outline of a flower with n round petals */
function lobed(cx: number, cy: number, R: number, n: number, depth: number, sharp: number, steps = 720): [number, number][] {
  const rot = Math.PI / 2 + Math.PI / n
  return Array.from({ length: steps }, (_, i) => { const t = (i / steps) * TAU, q = R * (1 - depth * (1 - Math.pow(Math.abs(Math.sin((n * t) / 2)), sharp))); return [cx + q * Math.cos(t + rot), cy + q * Math.sin(t + rot)] })
}
const svg = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${(-y).toFixed(2)}`).join('') + 'Z'

export async function certPage(k: Kit, c: Cover, sigs: Sig[]): Promise<{ /** the QR code's place, for when its text is known */ qr: { x: number; y: number; size: number }; ink: ReturnType<typeof rgb> }> {
  const { page: p, f, put, seed } = k, { W, H, X } = CERT, pal = PAL[c.stage], B = W - X, ink = C(pal.ink), main = C(pal.main), gold = C('b0872f'), muted = C('4b5563'), white = rgb(1, 1, 1)
  const thread = (pts: [number, number][], col: ReturnType<typeof rgb>, w: number, close = false) => p.pushOperators(pushGraphicsState(), setStrokingColor(col), setLineWidth(w), ...pts.map(([x, y], i) => (i ? lineTo(+x.toFixed(2), +y.toFixed(2)) : moveTo(+x.toFixed(2), +y.toFixed(2)))), ...(close ? [closePath()] : []), stroke(), popGraphicsState())
  const window = (x: number, y: number, w: number, h: number, draw: () => void) => { p.pushOperators(pushGraphicsState(), moveTo(x, y), lineTo(x + w, y), lineTo(x + w, y + h), lineTo(x, y + h), closePath(), clip(), endPath()); draw(); p.pushOperators(popGraphicsState()) }
  /** many more threads than the small rosette, from the same numbers */
  const bloom = (cx: number, cy: number, R: number, cols: ReturnType<typeof rgb>[], w: number, copies: number) => { for (let j = 0; j < copies; j++) for (const [l, pts] of rosette(seed, 0, 0, R)) { const a = (j / copies) * (TAU / 4 / (7 + Math.floor(seed[l] * 8.99))), s = Math.sin(a), q = Math.cos(a); thread(pts.map(([x, y]) => [cx + x * q - y * s, cy + x * s + y * q]), cols[l], w) } }

  // ── the paper: a pale bloom in the lower corner
  const pale = (hex: string, t: number) => C(mixHex(hex, 'ffffff', t))
  window(0, 0, X, H, () => bloom(50, 10, 295, [pale(pal.main, 0.85), pale(pal.mid, 0.84), pale('b0872f', 0.82)], 0.4, 2))
  // ── the band
  const strips = 60; for (let i = 0; i < strips; i++) p.drawRectangle({ x: X, y: H - ((i + 1) * H) / strips, width: B, height: H / strips + 0.6, color: C(mixHex(pal.top, pal.ink, i / (strips - 1))) })
  const mx = X + B / 2 + 8, my = H - 214
  window(X, 0, B, H, () => { bloom(X + B / 2, my, 272, [C(mixHex(pal.main, 'ffffff', 0.2)), C(mixHex(pal.main, 'f3e2ab', 0.24)), C(mixHex(pal.main, 'ffffff', 0.16))], 0.4, 3) })
  for (let j = 0; j < 8; j++) { const ph = (j * TAU) / 8; thread(Array.from({ length: 900 }, (_, i): [number, number] => { const s = i / 899, t = s * 20 * TAU; return [X + 15 + 9.5 * Math.sin(t + ph) * (0.62 + 0.38 * Math.cos(t / 2 + ph * 2)), s * H] }), C(mixHex(pal.main, 'f3e2ab', 0.62)), 0.32) }
  for (let i = 0; i < 160; i++) p.drawRectangle({ x: X - 3, y: (i * H) / 160, width: 3.2, height: H / 160 + 0.5, color: C(goldAt(0.5 + 0.5 * Math.sin((i / 160) * TAU * 1.5))) })

  // ── the seal
  const R = 80, n = 12 + 2 * Math.floor(seed[0] * 3.99)
  for (let i = 0; i < n * 2; i++) { const t = (i / (n * 2)) * TAU + Math.PI / 2, b = R * (i % 2 ? 1.1 : 1.2), X1 = Math.cos(t), Y1 = Math.sin(t); p.drawLine({ start: { x: mx + R * X1, y: my + R * Y1 }, end: { x: mx + b * X1, y: my + b * Y1 }, thickness: 0.7, color: C('c79c42') }); p.drawCircle({ x: mx + b * X1, y: my + b * Y1, size: R * (i % 2 ? 0.012 : 0.021), color: C('d9b765') }) }
  /** gold, brighter where the light falls: the shape cut into slices that turn with the light */
  const golden = (pts: [number, number][], cx: number, cy: number) => { for (let i = 0; i < pts.length; i += 6) { const s = pts.slice(i, i + 8); if (s.length < 8) s.push(...pts.slice(0, 8 - s.length)); const a = Math.atan2(s[3][1] - cy, s[3][0] - cx); p.drawSvgPath(svg([[cx, cy], ...s]), { x: 0, y: 0, color: C(goldAt(0.5 + 0.5 * Math.sin(2 * a + 0.9))), borderWidth: 0 }) } }
  golden(lobed(mx, my, R * 1.035, n, 0.13, 0.55), mx, my); p.drawSvgPath(svg(lobed(mx, my, R * 0.985, n, 0.13, 0.55)), { x: 0, y: 0, color: main, borderWidth: 0 })
  for (let j = 0; j < 8; j++) { const ph = (j * TAU) / 8; thread(Array.from({ length: 900 }, (_, i): [number, number] => { const t = (i / 900) * TAU, q = R * (0.75 + 0.09 * Math.sin(n * 2 * t + ph) * (0.72 + 0.28 * Math.cos(n * t + ph))); return [mx + q * Math.cos(t), my + q * Math.sin(t)] }), C(mixHex(pal.main, 'ffffff', 0.6)), 0.35, true) }
  golden(Array.from({ length: 360 }, (_, i): [number, number] => [mx + R * 0.645 * Math.cos((i / 360) * TAU), my + R * 0.645 * Math.sin((i / 360) * TAU)]), mx, my); p.drawCircle({ x: mx, y: my, size: R * 0.622, color: white })
  bloom(mx, my, R * 0.615, [C(pal.mid), main, gold], 0.3, 2)
  golden(lobed(mx, my, R * 0.38, n, 0.1, 0.6), mx, my); p.drawSvgPath(svg(lobed(mx, my, R * 0.355, n, 0.1, 0.6)), { x: 0, y: 0, color: ink, borderWidth: 0 })
  const last = sigs.reduce((m, s) => (s.at > m ? s.at : m), ''), CW = { font: f.b, align: 'center' as const }
  put('تثبیت شد', mx - 27, my - 1, 54, 12.5, { ...CW, color: C('f6e7b8') }); put(k.date(last), mx - 27, my - 14, 54, 7.4, { align: 'center', color: white })

  // ── the number and the QR code
  put(`شمارهٔ گواهی · بازنگری ${c.rev}`, X + 30, 214, B - 40, 8.5, { align: 'center', color: C(mixHex(pal.main, 'ffffff', 0.8)) }); const cs = Math.min(12.5, (B - 48) / f.b.widthOfTextAtSize(c.code, 1)); put(c.code, X + 30, 198, B - 40, cs, { ...CW, dir: 'ltr', color: C('f6e7b8') })
  const qs = 84, qx = mx - qs / 2, qy = 96; p.drawRectangle({ x: qx - 5, y: qy - 5, width: qs + 10, height: qs + 10, color: white })
  put('با تلفن همراه بررسی کنید', X + 30, 74, B - 40, 8.6, { ...CW, color: white }); put('بدون بررسی، معتبر ندانید', X + 30, 60, B - 40, 7.6, { align: 'center', color: C('f6e7b8') })

  // ── the text
  const E = X - 52, L = 46, span = E - L, lh = 46, lw = (k.logo.width / k.logo.height) * lh
  p.drawImage(k.logo, { x: E - lw, y: H - 84, width: lw, height: lh }); put('شرکت مهندسی و توسعهٔ گاز ایران', L, H - 58, span - lw - 12, 10.5, { font: f.b, color: ink, dir: 'rtl' }); put('Iranian Gas Engineering & Development Co.', L, H - 72, span - lw - 12, 7.6, { color: muted, dir: 'ltr', align: 'end' })
  /** lines of like length: no single word is left alone on the last one */
  const even = (t: string, z: number) => { const n = k.lines(t, span, f.r, z).length; let w = span; while (n > 1 && w > span * 0.5 && k.lines(t, w - 12, f.r, z).length === n) w -= 12; return k.lines(t, w, f.r, z) }
  // both titles run the same width: the English one is as much in sight as the Persian
  const T = TITLES[c.stage], tw = Math.min(span, 440), a = tw / T.fa.w, b = tw / T.en.w
  p.drawSvgPath(T.fa.d, { x: E - tw, y: H - 146, scale: a, color: ink, borderWidth: 0 }); p.drawSvgPath(T.en.d, { x: E - tw, y: H - 184, scale: b, color: gold, borderWidth: 0 })
  p.drawRectangle({ x: E - 86, y: H - 204, width: 86, height: 2.6, color: gold })
  let y = H - 230; put('اعطا به پروژهٔ', L, y, span, 10.5, { color: muted, dir: 'rtl' })
  const size = [21, 18, 15, 13].find((s) => k.lines(c.project, span, f.b, s).length <= (s > 15 ? 1 : 2)) ?? 13
  y -= 10; for (const l of k.lines(c.project, span, f.b, size).slice(0, 3)) { y -= size * 1.25; put(l, L, y, span, size, { font: f.b, color: main, dir: 'rtl' }) }
  y -= 10; for (const l of even(c.text, 10.8)) { y -= 18; put(l, L, y, span, 10.8, { dir: 'rtl' }) }
  for (const l of even(c.small, 8.6)) { y -= 15; put(l, L, y, span, 8.6, { color: muted, dir: 'rtl' }) }

  // ── the signatures: those who confirmed stand in one row; the head of the project over them, reached by their lines, for he
  // signs last and on the strength of theirs
  const lead = sigs.find((s) => s.role === c.lead) ?? sigs.find((s) => /مجری/.test(s.role)), row = sigs.filter((s) => s !== lead).slice(0, 8), rows = Math.max(1, Math.ceil(row.length / 4)), foot = 52, sh = rows > 1 ? 62 : 80, top = foot + rows * sh
  const paper = async (s: Sig, x: number, line: number, box: number, high: number, big: boolean) => {
    const img = await k.image(s), o = { align: 'center' as const }, z1 = big ? 1.22 : 1
    if (img) { const z = Math.min((box - 20) / img.width, high / img.height); p.drawImage(img, { x: x + (box - img.width * z) / 2, y: line + 1.5, width: img.width * z, height: img.height * z }) }
    p.drawLine({ start: { x: x + (big ? 16 : 0), y: line }, end: { x: x + box - (big ? 16 : 0), y: line }, thickness: 0.8, color: gold })
    const role = k.lines(s.role, box * 1.12, f.b, 8 * z1)[0] ?? '', fits = Math.min(8 * z1, (8 * z1 * box) / Math.max(1, role.length * 8 * z1 * 0.42))
    put(role, x, line - 11.5 * z1, box, fits, { ...o, font: f.b, color: big ? main : ink, dir: 'rtl' }); put(s.name, x, line - 23 * z1, box, 8.4 * z1, { ...o, ...(big ? { font: f.b } : {}) })
    put(`${k.auth(s.auth)} · ${k.date(s.at)} ${k.clock(s.at)}`, x, line - 33 * z1, box, 6 * (big ? 1.08 : 1), { ...o, color: C('6b7280'), dir: 'rtl' }); put(`${s.seal.slice(0, 8)}…${s.seal.slice(-8)}`, x, line - (big ? 48 : 41), box, 5.2, { ...o, color: C('9ca3af'), dir: 'ltr' })
  }
  const mids: number[] = []
  for (const [i, s] of row.entries()) { const inRow = Math.min(4, row.length - Math.floor(i / 4) * 4), w = Math.min((span + 14) / inRow, 190), x = L + (span + w * inRow) / 2 - ((i % 4) + 1) * w; if (i < 4) mids.push(x + w / 2); await paper(s, x + 7, foot + (rows - 1 - Math.floor(i / 4)) * sh + 44, w - 14, sh - 48, false) }
  const mid = L + span / 2, ny = lead ? top + 58 : Math.min(y - 40, top + 44)
  if (lead) {
    const bw = 206, low = top + 13, high = Math.min(low + 100, y - 15), bx = mid - bw / 2
    // the lines of the row rise to him
    if (mids.length) { p.drawLine({ start: { x: Math.min(...mids, mid), y: top + 5 }, end: { x: Math.max(...mids, mid), y: top + 5 }, thickness: 0.8, color: gold }); for (const x of mids) p.drawLine({ start: { x, y: top - 3 }, end: { x, y: top + 5 }, thickness: 0.8, color: gold }); p.drawLine({ start: { x: mid, y: top + 5 }, end: { x: mid, y: low }, thickness: 0.8, color: gold }); p.drawSvgPath('M-3.4 0L0 -5L3.4 0Z', { x: mid, y: low - 4, color: gold, borderWidth: 0 }) }
    p.drawRectangle({ x: bx, y: low, width: bw, height: high - low, color: pale(pal.main, 0.95), borderColor: gold, borderWidth: 1.4 }); p.drawRectangle({ x: bx + 3, y: low + 3, width: bw - 6, height: high - low - 6, borderColor: C('d9b765'), borderWidth: 0.4 })
    p.drawRectangle({ x: mid - 34, y: high - 7, width: 68, height: 14, color: main }); put('تصویب نهایی', mid - 34, high - 3.4, 68, 8, { ...CW, color: C('f6e7b8') })
    await paper(lead, bx + 8, low + 56, bw - 16, high - low - 68, true)
  }
  // the figures stand on both sides of him
  c.numbers.forEach(([v, t], i) => { const right = i === 0, w = 120, x = lead ? (right ? E - w : L) : E - (i + 1) * (span / 2), o = lead ? { align: (right ? 'start' : 'end') as 'start' | 'end' } : {}; put(v, x, ny, w, 18, { ...o, font: f.b, color: main, dir: 'rtl' }); put(t, x, ny - 15, w, 8.4, { ...o, color: muted, dir: 'rtl' }) })
  return { qr: { x: qx, y: qy, size: qs }, ink }
}
