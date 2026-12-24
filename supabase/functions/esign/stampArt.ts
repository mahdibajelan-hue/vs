/**
 * The designs of the electronic stamp, as a list of simple marks: the server draws the list into the PDF (stamp.ts) and the
 * browser draws the same list as a picture, so what is chosen in the dialog is what lands on the drawing. Pure; the QR code's
 * squares come from the caller. Points, origin at the top left.
 *   flower  the document's own rosette with the letters in it, beside the facts and the QR code
 *   medal   a round seal with a woven rim, and the QR code
 *   band    a low strip like a banknote's, for the edge of a title block
 * The rosette and the weave come from numbers only the server's key can make for a document (`seed`).
 */
import { rosette } from './mark.ts'

export type Style = 'flower' | 'medal' | 'band'
export type Kind = 'afd' | 'op'
export interface Face { k: Kind; /** AFD, AFC or OPR */ mark: string; title: string; en: string; /** number and revision */ doc: string; who: string; on: string; ref: string; /** the QR code's text; '' = none */ url: string; seed: number[] }
export const STYLES: Style[] = ['flower', 'medal', 'band']
export const isStyle = (s: unknown): s is Style => STYLES.includes(s as Style)
export const SIZE: Record<Style, { w: number; h: number }> = { flower: { w: 238, h: 66 }, medal: { w: 160, h: 102 }, band: { w: 300, h: 36 } }
export const GAP = 5

type Ink = { fill?: string; stroke?: string; sw?: number; o?: number; /** the paper of the stamp: a thin veil over the page, see layers() */ veil?: boolean }
export type Op =
  | ({ t: 'line'; pts: [number, number][]; close?: boolean } & Ink) | ({ t: 'rect'; x: number; y: number; w: number; h: number } & Ink) | ({ t: 'circle'; x: number; y: number; r: number } & Ink)
  /** one line inside [x, x + w], made smaller when it does not fit; `rtl` start = the right end */
  | { t: 'text'; s: string; x: number; y: number; w: number; size: number; bold?: boolean; color: string; align: 'start' | 'center' | 'end' }
  /** Latin letters on a circle, centred at the top or (read from outside too) at the bottom */
  | { t: 'arc'; s: string; x: number; y: number; r: number; size: number; color: string; bottom?: boolean }
  | { t: 'qr'; s: string; x: number; y: number; size: number }

const COLOR: Record<string, [string, string]> = { AFC: ['#0b6b3a', '#2f9e64'], AFD: ['#0f5c57', '#2a8c83'], OPR: ['#1d4ed8', '#6d8ff0'] }, INK = '#16182a', WHITE = '#ffffff'
export const colorOf = (mark: string) => (COLOR[mark] ?? COLOR.AFC)[0]
const TAU = 2 * Math.PI

function flower(seed: number[], x: number, y: number, R: number, cols: string[], sw: number, o = 1): Op[] {
  // the threads of mark.ts, a point fewer: the stamp is small and lies on every page
  return rosette(seed, x, y, R).map(([l, pts]): Op => ({ t: 'line', pts: pts.filter((_, i) => i % 2 === 0), stroke: cols[l % cols.length], sw, o }))
}
function weave(x: number, y: number, w: number, h: number, waves: number, threads: number, stroke: string, sw: number, o: number): Op[] {
  return Array.from({ length: threads }, (_, j) => { const ph = (j * TAU) / threads; return { t: 'line', stroke, sw, o, pts: Array.from({ length: 181 }, (_, i): [number, number] => { const s = i / 180, t = s * waves * TAU; return [x + s * w, y + h / 2 + (h / 2) * Math.sin(t + ph) * (0.62 + 0.38 * Math.cos(t / 2 + ph * 2))] }) } as Op })
}
function rim(cx: number, cy: number, r1: number, r2: number, n: number, stroke: string, sw: number): Op[] {
  return Array.from({ length: 7 }, (_, j) => { const ph = (j * TAU) / 7; return { t: 'line', close: true, stroke, sw, pts: Array.from({ length: 360 }, (_, i): [number, number] => { const t = (i / 360) * TAU, q = (r1 + r2) / 2 + ((r2 - r1) / 2) * Math.sin(n * t + ph) * (0.72 + 0.28 * Math.cos((n * t) / 2 + ph)); return [cx + q * Math.cos(t), cy + q * Math.sin(t)] }) } as Op })
}

export function artOf(style: Style, f: Face): Op[] {
  const [c, d] = COLOR[f.mark] ?? COLOR.AFC, { w: W, h: H } = SIZE[style], r = f.seed.length >= 8 ? f.seed : Array(8).fill(0.5) as number[]
  const text = (s: string, x: number, y: number, w: number, size: number, o: { bold?: boolean; color?: string; align?: 'start' | 'center' | 'end' } = {}): Op => ({ t: 'text', s, x, y, w, size, color: INK, align: 'start', ...o }), dot = (a: string, b: string) => [a, b].filter(Boolean).join(' · ')
  if (style === 'flower') return [
    { t: 'rect', x: 0, y: 0, w: W, h: H, fill: WHITE, veil: true }, ...weave(3, 3, W - 6, H - 6, 9 + Math.floor(r[6] * 4), 12, d, 0.3, 0.22), { t: 'rect', x: 0.8, y: 0.8, w: W - 1.6, h: H - 1.6, stroke: c, sw: 1.5 },
    { t: 'circle', x: 34, y: 33, r: 29.5, fill: WHITE }, ...flower(r, 34, 33, 29.5, [c, d, c], 0.42), { t: 'circle', x: 34, y: 33, r: 11.8, fill: c }, text(f.mark, 23.5, 36.3, 21, 9.2, { bold: true, color: WHITE, align: 'center' }),
    text(f.title, 68, 17.5, 108, 10.4, { bold: true, color: c }), text(f.who, 68, 30, 108, 6.8, { bold: true }), text(dot(f.on, f.ref), 68, 40.5, 108, 6.2), text(f.doc, 68, 51, 108, 6.8, { bold: true }), text(f.en, 68, 60, 108, 4.4, { color: c }),
    ...(f.url ? [{ t: 'qr', s: f.url, x: 182, y: 8.5, size: 49 } as Op] : []),
  ]
  if (style === 'medal') { const x = 51, y = 51; return [
    { t: 'circle', x, y, r: 50, fill: WHITE, veil: true }, ...rim(x, y, 40.6, 48.8, 26 + 2 * Math.floor(r[2] * 10), c, 0.32), { t: 'circle', x, y, r: 49.2, stroke: c, sw: 1.2 }, { t: 'circle', x, y, r: 40, stroke: c, sw: 0.9 },
    ...flower(r, x, y, 29, [c, d], 0.3, 0.5), { t: 'arc', s: f.en.toUpperCase(), x, y, r: 33.2, size: 5.2, color: c }, { t: 'arc', s: f.doc, x, y, r: 37.4, size: 5.4, color: c, bottom: true },
    { t: 'rect', x: 0, y: y - 11, w: 102, h: 22, fill: c }, text(f.mark, 10, y + 6.6, 82, 18.5, { bold: true, color: WHITE, align: 'center' }),
    { t: 'rect', x: x - 17, y: y - 21.5, w: 34, h: 8, fill: WHITE, o: 0.88 }, text(f.on, x - 17, y - 15.3, 34, 6.2, { bold: true, color: c, align: 'center' }), { t: 'rect', x: x - 29, y: y + 12, w: 58, h: 9.6, fill: WHITE, o: 0.9 }, text(f.title, x - 28, y + 19.2, 56, 6.6, { bold: true, color: c, align: 'center' }),
    ...(f.url ? [{ t: 'rect', x: 109, y: 24, w: 51, h: 63, fill: WHITE, veil: true } as Op, { t: 'qr', s: f.url, x: 111, y: 26, size: 47 } as Op, text(f.who, 109, 82.5, 51, 5, { bold: true, color: c, align: 'center' })] : []),
  ] }
  return [
    { t: 'rect', x: 0, y: 0, w: W, h: H, fill: WHITE, veil: true }, ...weave(62, 1.5, W - 64, H - 3, 11 + Math.floor(r[1] * 7), 12, d, 0.3, 0.6), { t: 'rect', x: 0, y: 0, w: 60, h: H, fill: c }, ...flower(r, 30, 18, 17.4, [WHITE], 0.25, 0.4), text(f.mark, 4, 24.2, 52, 16.5, { bold: true, color: WHITE, align: 'center' }),
    { t: 'rect', x: 68, y: 4.5, w: 190, h: 27, fill: WHITE, o: 0.9 }, text(f.title, 160, 15.5, 94, 8.4, { bold: true, color: c }), text(f.who, 160, 26.5, 94, 6.2, { bold: true }), text(f.doc, 72, 15.5, 84, 6.4, { bold: true, align: 'end' }), text(dot(f.on, f.ref), 72, 26.5, 84, 6, { align: 'end' }),
    { t: 'rect', x: 0.7, y: 0.7, w: W - 1.4, h: H - 1.4, stroke: c, sw: 1.3 }, ...(f.url ? [{ t: 'qr', s: f.url, x: 264, y: 3, size: 30 } as Op] : []),
  ]
}
/** the stamp's size on a sheet: natural on A4, larger on a drawing, never most of the page */
export const scaleOf = (style: Style, w: number, h: number) => Math.min(Math.max(0.7, Math.sqrt(Math.min(w, h) / 595)), (w * 0.62) / SIZE[style].w, (h * 0.4) / SIZE[style].h)
/**
 * A stamp is see-through, so what it is laid over can still be read: first a thin white veil that quiets the page under it, then
 * the ink, which darkens the page as ink does and never covers it, and last the QR code, kept strong enough for a phone.
 */
export const SHEER = { veil: 0.42, ink: 0.86, code: 0.8 }
export function layers(ops: Op[]): { veil: Op[]; ink: Op[]; code: Op[] } {
  const veil = (o: Op) => 'veil' in o && !!o.veil
  return { veil: ops.filter(veil), ink: ops.filter((o) => o.t !== 'qr' && !veil(o)), code: ops.filter((o) => o.t === 'qr') }
}
