// The electronic approval stamp on a drawing or a report: AFD (basic design) or AFC (detailed design) by the side that has
// approved it, and the operator's stamp under it, in one of the designs of stampArt.ts. A stamp is drawn once as a small page
// and laid over the document's pages, which are not changed: upright on turned pages too, and growing with the sheet
// (A4 … A0). The file then carries the organisation's digital seal (pades.ts).
import './proto.ts'
import { BlendMode, degrees, LineCapStyle, PDFDocument, type PDFEmbeddedPage, PDFName, PDFRawStream, type PDFFont, type PDFPage, popGraphicsState, pushGraphicsState, rgb, closePath, fill, lineTo, moveTo, setFillingColor, setLineWidth, setStrokingColor, stroke } from 'npm:pdf-lib@1.17.1'
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1'
import qrcode from 'npm:qrcode-generator@1.4.4'
import { BOLD, REGULAR } from './assets.ts'
import { cleanFa, dirOf, visualRuns } from './faText.ts'
import { fromB64 } from './mark.ts'
import { sealPdf, type SealKeys } from './pades.ts'
import { artOf, type Face, GAP, layers, type Op, scaleOf, SHEER, SIZE, type Style } from './stampArt.ts'

export interface Place { /** 0 left … 1 right, 0 bottom … 1 top: the share of the free room of the page */ x: number; y: number; pages: 'all' | 'first' }
const C = (h: string) => { const n = parseInt(h.slice(1), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255) }

/** a point of the page as it is seen (from its lower left corner) in the page's own coordinates */
export function seen(box: { x: number; y: number; width: number; height: number }, rot: number, u: number, v: number): [number, number] {
  const r = ((rot % 360) + 360) % 360
  return r === 90 ? [box.x + box.width - v, box.y + u] : r === 180 ? [box.x + box.width - u, box.y + box.height - v] : r === 270 ? [box.x + v, box.y + box.height - u] : [box.x + u, box.y + v]
}
/** the list of stampArt.ts on a page of its own size (its origin is at the top left, the page's at the bottom left) */
function paint(page: PDFPage, ops: Op[], f: { r: PDFFont; b: PDFFont }) {
  const H = page.getHeight()
  for (const o of ops) {
    const ink = 'o' in o || 'fill' in o || 'stroke' in o ? { ...(o.fill ? { color: C(o.fill), opacity: o.o ?? 1 } : {}), ...(o.stroke ? { borderColor: C(o.stroke), borderWidth: o.sw ?? 1, borderOpacity: o.o ?? 1 } : {}) } : {}
    if (o.t === 'rect') page.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, ...ink })
    else if (o.t === 'circle') page.drawCircle({ x: o.x, y: H - o.y, size: o.r, ...ink })
    else if (o.t === 'line') {
      // pale threads: the opacity over white paper as a colour, which keeps the file small
      const k = o.o ?? 1, n = parseInt((o.stroke ?? o.fill ?? '#000000').slice(1), 16), mix = (v: number) => (v / 255) * k + (1 - k), solid = o.stroke === '#ffffff'
      if (solid) { page.drawSvgPath(o.pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('') + (o.close ? 'Z' : ''), { x: 0, y: H, borderColor: C(o.stroke!), borderWidth: o.sw, borderOpacity: k }); continue }
      const col = rgb(mix(n >> 16 & 255), mix(n >> 8 & 255), mix(n & 255)), two = (v: number) => Math.round(v * 100) / 100
      page.pushOperators(pushGraphicsState(), ...(o.stroke ? [setStrokingColor(col), setLineWidth(o.sw ?? 1)] : [setFillingColor(col)]), ...o.pts.map(([x, y], i) => (i ? lineTo(two(x), two(H - y)) : moveTo(two(x), two(H - y)))), ...(o.close ? [closePath()] : []), o.stroke ? stroke() : fill(), popGraphicsState())
    } else if (o.t === 'text') {
      const s = cleanFa(o.s); if (!s) continue
      const font = o.bold ? f.b : f.r, dir = dirOf(s), runs = visualRuns(s, dir), one = runs.reduce((a, r) => a + font.widthOfTextAtSize(r.text, 1), 0), z = Math.min(o.size, o.w / Math.max(one, 0.01)), free = o.w - one * z
      // «start» is the right end for the whole stamp, also for a number in Latin letters: the lines stand under one another
      let at = o.x + (o.align === 'center' ? free / 2 : o.align === 'start' ? free : 0)
      for (const r of runs) { page.drawText(r.text, { x: at, y: H - o.y, size: z, font, color: C(o.color) }); at += font.widthOfTextAtSize(r.text, z) }
    } else if (o.t === 'arc') {
      const gap = o.size * 0.1, ws = [...o.s].map((c) => f.b.widthOfTextAtSize(c, o.size) + gap), all = ws.reduce((a, b) => a + b, 0), max = (o.bottom ? 2 : 2.35) * o.r, k = Math.min(1, max / all)
      let a = -(all * k) / 2 / o.r
      for (const [i, ch] of [...o.s].entries()) {
        const w = (ws[i] * k) / o.r, m = a + (w - (gap * k) / o.r) / 2 - ((f.b.widthOfTextAtSize(ch, o.size * k)) / 2) / o.r; a += w
        const at = o.bottom ? -Math.PI / 2 + m : Math.PI / 2 - m // from the centre, counter-clockwise, y up
        page.drawText(ch, { x: o.x + o.r * Math.cos(at), y: H - o.y + o.r * Math.sin(at), size: o.size * k, font: f.b, color: C(o.color), rotate: degrees((o.bottom ? m : -m) * 180 / Math.PI) })
      }
    } else if (o.t === 'qr') {
      const q = qrcode(0, 'M'); q.addData(o.s); q.make(); const n = q.getModuleCount(), c = o.size / n; let d = ''
      for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) { let e = k; while (e + 1 < n && q.isDark(r, e + 1)) e++; d += `M${(k * c).toFixed(3)} ${(r * c).toFixed(3)}H${((e + 1) * c).toFixed(3)}V${((r + 1) * c).toFixed(3)}H${(k * c).toFixed(3)}Z`; k = e }
      page.drawRectangle({ x: o.x - 2, y: H - o.y - o.size - 2, width: o.size + 4, height: o.size + 4, color: C('#ffffff'), opacity: SHEER.code }); page.drawSvgPath(d, { x: o.x, y: H - o.y, color: C('#111827'), borderWidth: 0, borderLineCap: LineCapStyle.Butt })
    }
  }
}
/** a layer is mixed with the page as a whole, not mark by mark: white letters on a coloured field stay letters */
async function asOne(doc: PDFDocument, look: PDFEmbeddedPage) {
  await look.embed(); const x = doc.context.lookup(look.ref)
  if (x instanceof PDFRawStream) x.dict.set(PDFName.of('Group'), doc.context.obj({ Type: 'Group', S: 'Transparency', CS: 'DeviceRGB', I: true, K: false }))
  else throw new Error('مهر آماده نشد')
}
export async function stampPdf(source: Uint8Array, faces: Face[], style: Style, at: Place, o: { title: string; reason: string; org: string; when: Date; keys?: SealKeys }): Promise<Uint8Array> {
  let doc: PDFDocument
  try { doc = await PDFDocument.load(source, { ignoreEncryption: true, updateMetadata: false }) } catch { throw new Error('فایل PDF خوانده نمی‌شود') }
  if (doc.isEncrypted) throw new Error('فایل PDF قفل (رمزدار) است و مهر روی آن درج نمی‌شود')
  const art = await PDFDocument.create(); art.registerFontkit(fontkit)
  const f = { r: await art.embedFont(fromB64(REGULAR), { subset: true }), b: await art.embedFont(fromB64(BOLD), { subset: true }) }, { w: SW, h: SH } = SIZE[style]
  for (const face of faces) { const l = layers(artOf(style, face)); for (const part of [l.veil, l.ink, l.code]) paint(art.addPage([SW, SH]), part, f) }
  const looks = await doc.embedPdf(await art.save(), faces.flatMap((_, i) => [3 * i, 3 * i + 1, 3 * i + 2]))
  for (const look of looks) await asOne(doc, look)
  for (const page of at.pages === 'first' ? doc.getPages().slice(0, 1) : doc.getPages()) {
    const box = page.getCropBox(), rot = page.getRotation().angle, turned = rot % 180 !== 0, w = turned ? box.height : box.width, h = turned ? box.width : box.height
    const k = scaleOf(style, w, h), m = 10 * k, u = m + Math.min(1, Math.max(0, at.x)) * Math.max(0, w - 2 * m - SW * k)
    // the place is the first stamp's; the operator's goes under it, or over it where there is no room below
    const step = (SH + GAP) * k, v = m + Math.min(1, Math.max(0, at.y)) * Math.max(0, h - 2 * m - SH * k), down = v - step * (faces.length - 1) >= m
    faces.forEach((_, i) => { const [x, y] = seen(box, rot, u, v + (down ? -1 : 1) * i * step), at = { x, y, width: SW * k, height: SH * k, rotate: degrees(rot) }; page.drawPage(looks[3 * i], { ...at, opacity: SHEER.veil }); page.drawPage(looks[3 * i + 1], { ...at, opacity: SHEER.ink, blendMode: BlendMode.Multiply }); page.drawPage(looks[3 * i + 2], at) })
  }
  if (!o.keys) return doc.save()
  // forms and older signatures cannot stay valid under a new seal; the pages keep their looks
  return (await sealPdf(doc, o.keys, { name: o.org, reason: o.reason, at: o.when })).bytes
}
