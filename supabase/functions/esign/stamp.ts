// The electronic approval stamp on a drawing or a report: AFD (basic design) or AFC (detailed design) by the side that has
// approved it, and the operator's stamp under it. The pages themselves are not changed; the stamp is drawn over them, upright
// on turned pages too, and grows with the sheet (A4 … A0). The file then carries the organisation's digital seal (pades.ts).
import './proto.ts'
import { degrees, PDFDocument, type PDFFont, type PDFPage, rgb } from 'npm:pdf-lib@1.17.1'
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1'
import { BOLD, REGULAR } from './assets.ts'
import { cleanFa, dirOf, visualRuns } from './faText.ts'
import { fromB64 } from './mark.ts'
import { sealPdf, type SealKeys } from './pades.ts'

export interface Place { /** 0 left … 1 right, 0 bottom … 1 top: the share of the free room of the page */ x: number; y: number; pages: 'all' | 'first' }
export interface Stamp { k: 'afd' | 'op'; /** the big letters */ mark: string; title: string; lines: string[] }
const C = (h: string) => { const n = parseInt(h, 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255) }
const COLOR = { afd: C('0b6b3a'), op: C('1d4ed8') }, INK = C('16182a'), WHITE = rgb(1, 1, 1)
export const W = 176, H = 62, GAP = 5

/** a point of the page as it is seen (from its lower left corner) in the page's own coordinates */
export function seen(box: { x: number; y: number; width: number; height: number }, rot: number, u: number, v: number): [number, number] {
  const r = ((rot % 360) + 360) % 360
  return r === 90 ? [box.x + box.width - v, box.y + u] : r === 180 ? [box.x + box.width - u, box.y + box.height - v] : r === 270 ? [box.x + v, box.y + box.height - u] : [box.x + u, box.y + v]
}
/** the stamp's size on a sheet: natural on A4, larger on a drawing, never half the page */
export const scaleOf = (w: number, h: number) => Math.min(Math.max(0.7, Math.sqrt(Math.min(w, h) / 595)), (w * 0.6) / W, (h * 0.4) / H)

function draw(page: PDFPage, f: { r: PDFFont; b: PDFFont }, s: Stamp, u0: number, v0: number, k: number) {
  const box = page.getCropBox(), rot = page.getRotation().angle, rotate = degrees(rot), color = COLOR[s.k]
  const rect = (u: number, v: number, w: number, h: number, o: { color?: ReturnType<typeof rgb>; opacity?: number; borderColor?: ReturnType<typeof rgb>; borderWidth?: number }) => { const [x, y] = seen(box, rot, u0 + u * k, v0 + v * k); page.drawRectangle({ x, y, width: w * k, height: h * k, rotate, ...o, ...(o.borderWidth ? { borderWidth: o.borderWidth * k } : {}) }) }
  /** one line inside [u, u + w], made smaller when it does not fit */
  const text = (t: string, u: number, v: number, w: number, size: number, o: { font?: PDFFont; color?: ReturnType<typeof rgb>; align?: 'center' | 'start' } = {}) => {
    const font = o.font ?? f.r, dir = dirOf(cleanFa(t)), runs = visualRuns(cleanFa(t), dir), one = runs.reduce((a, r) => a + font.widthOfTextAtSize(r.text, 1), 0), z = Math.min(size, w / Math.max(one, 0.01))
    let at = o.align === 'center' ? u + (w - one * z) / 2 : dir === 'rtl' ? u + w - one * z : u
    for (const r of runs) { const [x, y] = seen(box, rot, u0 + at * k, v0 + v * k); page.drawText(r.text, { x, y, size: z * k, font, color: o.color ?? INK, rotate }); at += font.widthOfTextAtSize(r.text, z) }
  }
  rect(0, 0, W, H, { color: WHITE, opacity: 0.88, borderColor: color, borderWidth: 1.6 }); rect(3, 3, W - 6, H - 6, { borderColor: color, borderWidth: 0.5 })
  rect(3, H - 23, W - 6, 20, { color })
  text(s.mark, 8, H - 18.5, 50, 15, { font: f.b, color: WHITE, align: 'center' }); text(s.title, 62, H - 16.5, W - 70, 8.5, { font: f.b, color: WHITE, align: 'center' })
  s.lines.slice(0, 3).forEach((l, i) => text(l, 8, H - 33.5 - i * 10.4, W - 16, i ? 7 : 7.6, { font: i ? f.r : f.b }))
}
export async function stampPdf(source: Uint8Array, stamps: Stamp[], at: Place, o: { title: string; reason: string; org: string; when: Date; keys?: SealKeys }): Promise<Uint8Array> {
  let doc: PDFDocument
  try { doc = await PDFDocument.load(source, { ignoreEncryption: true, updateMetadata: false }) } catch { throw new Error('فایل PDF خوانده نمی‌شود') }
  if (doc.isEncrypted) throw new Error('فایل PDF قفل (رمزدار) است و مهر روی آن درج نمی‌شود')
  doc.registerFontkit(fontkit)
  const f = { r: await doc.embedFont(fromB64(REGULAR), { subset: true }), b: await doc.embedFont(fromB64(BOLD), { subset: true }) }
  for (const page of at.pages === 'first' ? doc.getPages().slice(0, 1) : doc.getPages()) {
    const box = page.getCropBox(), turned = page.getRotation().angle % 180 !== 0, w = turned ? box.height : box.width, h = turned ? box.width : box.height
    const k = scaleOf(w, h), m = 10 * k, u = m + Math.min(1, Math.max(0, at.x)) * Math.max(0, w - 2 * m - W * k)
    // the place is the first stamp's; the operator's goes under it, or over it where there is no room below
    const step = (H + GAP) * k, v = m + Math.min(1, Math.max(0, at.y)) * Math.max(0, h - 2 * m - H * k), down = v - step * (stamps.length - 1) >= m
    stamps.forEach((s, i) => draw(page, f, s, u, v + (down ? -1 : 1) * i * step, k))
  }
  if (!o.keys) return doc.save()
  // forms and older signatures cannot stay valid under a new seal; the pages keep their looks
  return (await sealPdf(doc, o.keys, { name: o.org, reason: o.reason, at: o.when })).bytes
}
