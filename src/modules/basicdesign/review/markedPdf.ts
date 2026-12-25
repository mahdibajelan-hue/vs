/** The document with its comments on it: the original pages untouched underneath (vector, searchable), the markings and numbered pins over them, a pop-up note on every pin for any PDF reader, and the table of the comments at the end. */
import type { PaperParty } from '../../../lib/partyHead'
import { degrees, LineCapStyle, lineTo, moveTo, PDFDocument, PDFHexString, PDFName, popGraphicsState, pushGraphicsState, setLineCap, setLineJoin, setLineWidth, setStrokingColor, stroke, LineJoinStyle, type PDFPage } from 'pdf-lib'
import { COMPANY_EN, COMPANY_FA } from '../../../lib/reportPaper'
import type { BdComment } from '../bdFlow'
import { cleanFa } from './faText'
import { drawLine, facesFor, hex, linesOf, Paper } from './paper'
import { arrowHead, boundsOf, linesFor, pinAt, wordsBox, STATUS, toPdf, type Geom, type Shape } from './reviewCore'
import { HEAD, say, type OutLang, type SheetLine } from './sheet'

type Pt = [number, number]
/** a marking as plain lines, in points of the page as it is shown */
export function strokesOf(shape: Shape, geom: Geom, w: number, h: number): Pt[][] {
  const g = geom.map(([x, y]): Pt => [x * w, y * h]), b = boundsOf(g), X = b.x + b.w, Y = b.y + b.h
  if (shape === 'pen') return [g]
  if (shape === 'box') return [[[b.x, b.y], [X, b.y], [X, Y], [b.x, Y], [b.x, b.y]]]
  if (shape === 'arrow') { const a = g[0], z = g[g.length - 1], [p, q] = arrowHead(a, z, 10); return [[a, z], [p, z, q]] }
  if (shape !== 'cloud') return linesFor(shape, g, w)
  const out: Pt[] = [], c: Pt[] = [[b.x, b.y], [X, b.y], [X, Y], [b.x, Y]], arc = Math.max(7, Math.min(16, (b.w + b.h) / 14))
  for (let s = 0; s < 4; s++) {
    const [x1, y1] = c[s], [x2, y2] = c[(s + 1) % 4], len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.round(len / arc)), dx = (x2 - x1) / n, dy = (y2 - y1) / n
    for (let i = 0; i < n; i++) for (let k = 0; k <= 8; k++) { const t = (k / 8) * Math.PI, along = (1 - Math.cos(t)) / 2, up = Math.sin(t) * 0.38; out.push([x1 + dx * (i + along) + dy * up, y1 + dy * (i + along) - dx * up]) }
  }
  out.push(out[0])
  return [out]
}
export interface MarkedOpts { lang: OutLang; roots: BdComment[]; lines: SheetLine[]; /** where a comment stands in this file */ placeOf: (c: BdComment) => { page: number; shape: Shape; geom: Geom } | null; docNo: string; title: string; rev: string; date: string; digits: (t: string) => string; withTable: boolean; parties?: PaperParty[] }
export async function markedPdf(source: ArrayBuffer, o: MarkedOpts): Promise<Uint8Array> {
  const doc = await PDFDocument.load(source, { ignoreEncryption: true, updateMetadata: false })
  if (doc.isEncrypted) throw new Error('این PDF قفل شده است و نشانه‌گذاری روی آن نوشته نمی‌شود؛ نسخهٔ بدون رمز آن لازم است.')
  const f = await facesFor(doc), pages = doc.getPages(), byId = new Map(o.lines.map((l) => [l.id, l]))
  for (const c of o.roots) {
    const at = o.placeOf(c), page: PDFPage | undefined = at ? pages[at.page - 1] : undefined
    if (!at || !page) continue
    const box = page.getCropBox(), rot = page.getRotation().angle, view = { x: box.x, y: box.y, w: box.width, h: box.height }, turned = rot % 180 !== 0
    const w = turned ? box.height : box.width, h = turned ? box.width : box.height, put = ([x, y]: Pt) => toPdf([x / w, y / h], view, rot), col = hex(at.shape === 'check' ? '#16a34a' : STATUS[c.status].color)
    if (at.shape === 'highlight') for (let i = 0; i + 1 < at.geom.length; i += 2) {
      const [a, b] = [toPdf(at.geom[i], view, rot), toPdf(at.geom[i + 1], view, rot)]
      page.drawRectangle({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(a[0] - b[0]), height: Math.abs(a[1] - b[1]), color: col, opacity: 0.28 })
    }
    for (const line of strokesOf(at.shape, at.geom, w, h)) page.pushOperators(pushGraphicsState(), setStrokingColor(col), setLineWidth(1.5), setLineCap(LineCapStyle.Round), setLineJoin(LineJoinStyle.Round), ...line.map((p, i) => { const [x, y] = put(p); return i ? lineTo(x, y) : moveTo(x, y) }), stroke(), popGraphicsState())
    const words = rot % 360 === 0 ? wordsBox(at.shape, at.geom) : null // on a turned page the table and the pin carry the words
    if (words) {
      const bw = words.w * w, bh = words.h * h, size = Math.max(6, Math.min(10, w * 0.0125)), lead = size * 1.55, [bx, by] = toPdf([words.x, words.y], view, rot)
      page.drawRectangle({ x: bx + 0.8, y: by - bh + 0.8, width: bw - 1.6, height: bh - 1.6, color: hex('#ffffff'), opacity: 0.94 })
      const all = linesOf(c.body, bw - 8, f.r, size), fit = Math.max(1, Math.floor((bh - 4) / lead)), cut = all.slice(0, fit)
      if (all.length > fit) cut[fit - 1] = `${cut[fit - 1].replace(/\s+\S*$/, '')} …`
      cut.forEach((l, i) => drawLine(page, l, { x: bx + 4, y: by - 3 - size - i * lead, width: bw - 8, size, font: f.r, color: col }))
    }
    if (at.shape === 'check') continue // the reviewer's own tick: no number, no note
    const [px, py] = pinAt(at.shape, at.geom), l = byId.get(c.id), no = l?.no ?? '', R = Math.max(8, Math.min(14, w / 80)), size = R * (no.length > 2 ? 0.8 : 1.05), mid = put([Math.min(w - R, Math.max(R, px * w)), Math.min(h - R, Math.max(R, py * h))])
    page.drawCircle({ x: mid[0], y: mid[1], size: R, color: c.mandatory ? col : hex('#ffffff'), borderColor: col, borderWidth: 1.5 })
    const tw = f.b.widthOfTextAtSize(no, size), a = (rot * Math.PI) / 180, ox = -tw / 2, oy = -size * 0.35
    page.drawText(no, { x: mid[0] + ox * Math.cos(a) - oy * Math.sin(a), y: mid[1] + ox * Math.sin(a) + oy * Math.cos(a), size, font: f.b, color: c.mandatory ? hex('#ffffff') : col, rotate: degrees(rot) })
    // the text itself on the pin, shown by Acrobat, AutoCAD and other readers
    const note = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Square', Rect: [mid[0] - R, mid[1] - R, mid[0] + R, mid[1] + R], BS: { W: 0 }, F: 4, C: [col.red, col.green, col.blue],
      T: PDFHexString.fromText(`${c.authorName || 'Farin'} — ${no}`), Contents: PDFHexString.fromText(cleanFa([l?.body, l?.answer && `» ${l.answer}`].filter(Boolean).join('\n'))) }))
    page.node.addAnnot(note)
  }
  if (o.withTable && o.lines.length) await commentTable(doc, f, o)
  doc.setTitle(`${o.docNo} Rev ${o.rev} — comments`); doc.catalog.set(PDFName.of('Lang'), PDFHexString.fromText(o.lang === 'en' ? 'en' : 'fa'))
  return doc.save()
}
async function commentTable(doc: PDFDocument, f: Awaited<ReturnType<typeof facesFor>>, o: MarkedOpts) {
  const en = o.lang === 'en', H = (k: keyof typeof HEAD) => say(o.lang, HEAD[k], '\n')
  const p = await Paper.create({ dir: en ? 'ltr' : 'rtl', landscape: true, title: say(o.lang, { fa: 'فهرست کامنت‌ها', en: 'Comment list' }), sub: `${o.docNo} · Rev ${o.rev}`, company: en ? COMPANY_EN : COMPANY_FA, meta: [[en ? 'Date' : 'تاریخ', o.date], [en ? 'Comments' : 'تعداد', o.digits(String(o.lines.length))]],
    foot: o.title, parties: o.parties, digits: (n) => o.digits(String(n)), pageWord: (n, all) => (en ? `Page ${n} of ${all}` : `صفحهٔ ${n} از ${all}`) }, doc, f)
  p.table([{ title: H('no'), w: 5.4, align: 'center' }, { title: H('page'), w: 6.6, align: 'center' }, { title: H('disc'), w: 10 }, { title: H('kind'), w: 13 }, { title: H('level'), w: 9 }, { title: H('body'), w: 34 }, { title: H('answer'), w: 27 }, { title: H('state'), w: 11 }],
    o.lines.map((l) => [{ t: l.no, bold: true }, l.page, l.disc, l.kind, { t: l.level, bold: l.mandatory }, l.body, l.answer, { t: l.state, color: l.color, bold: true }]), 8.5)
  p.finish()
}
