// The final paper of a strict document: written here, on the server, from the frozen content of the signed version. The
// authenticity mark (signed QR code, rosette, codes) stands at the top of the first page; every page has the strip with its
// own seal and a line of micro text. Under the words of every page lies a very pale watermark (the company's logo and the
// document's code); nothing is printed over the words or figures.
// The words themselves are shapes, not text: a PDF editor finds nothing it can type over. A copy that nobody sees lies in the
// same place, so searching, copying and reading aloud still work. (Whoever draws a new paper over it breaks the digital seal.)
import './proto.ts'
import { PDFDocument, type PDFFont, PDFName, type PDFPage, type PDFRef, PDFString, PDFOperator, PDFOperatorNames as Op, TextRenderingMode, asPDFNumber, beginText, drawObject, endText, fill, lineTo, moveTo, popGraphicsState, pushGraphicsState, rgb, setFillingColor, setFontAndSize, setLineWidth, setStrokingColor, setTextRenderingMode, showText, stroke } from 'npm:pdf-lib@1.17.1'
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1'
import qrcode from 'npm:qrcode-generator@1.4.4'
import { BOLD, LOGO, REGULAR } from './assets.ts'
import { cleanFa, dirOf, visualRuns, wrapText } from './faText.ts'
import { DOT, EMBLEM, GRAIN, dotsOf, grains, hide, png, recordOf, weave, WEAVE } from './hidden.ts'
import { fromB64, keyStream, type Mark, pageSeal, rosette, rosetteSeed, tagBits, tagMac } from './mark.ts'
import { CERT, certPage } from './certPage.ts'
import { AUTH, clock, fa, jalali, type Model, type Row, type Table } from './models.ts'
import { type SealKeys, sealPdf } from './pades.ts'

export interface Sig { role: string; name: string; position: string; at: string; auth: string; seal: string; note?: string | null; image?: string | null }
export interface SealJob { model: Model; code: string; version: number; check: string; hash: string; at: Date; signatures: Sig[]; secret: Uint8Array; pdf?: SealKeys
  /** a report about a document, not the document itself: no mark, only the strip with these words */ plain?: string
  /** a copy given to one person: its number is on the paper in plain sight and inside the hidden layers */ copy?: { no: number; name: string }
  /** the signed QR address, once the number of pages is known */ qr: (m: Pick<Mark, 'pages'>) => Promise<string> }
export interface Sealed { bytes: Uint8Array; pages: number; pageSeals: string[]; pageFacts: { page: number; from?: string; to?: string; rows: number; sum?: number }[]; tsa: boolean; signedPdf: boolean; qr: string }

const C = (h: string) => { const n = parseInt(h, 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255) }
const INK = C('16182a'), MUTED = C('5b6074'), NAVY = C('262a60'), LINE = C('d3d7e6'), SHADE = C('dfe2f3'), VIO = [C('5d4fb3'), C('262a60'), C('9184d9')], RED = C('b3231d'), WHITE = rgb(1, 1, 1)
const MM = 72 / 25.4

export async function makeSealed(job: SealJob): Promise<Sealed> {
  const { model: m } = job, doc = await PDFDocument.create(); doc.registerFontkit(fontkit)
  const f = { r: await doc.embedFont(fromB64(REGULAR), { subset: true }), b: await doc.embedFont(fromB64(BOLD), { subset: true }) }, logo = await doc.embedPng(fromB64(LOGO))
  const [W, H] = m.landscape ? [841.89, 595.28] : [595.28, 841.89], M = 34, inner = W - 2 * M, foot = M + 20
  const pages: { page: PDFPage; words: string[]; rows: Row[] }[] = []
  let page!: PDFPage, y = 0
  /** the watermark is the first thing drawn on a page, so everything else lies over it */
  const water = () => {
    const h = Math.min(W, H) * 0.42, w = (logo.width / logo.height) * h, size = 30, tw = f.b.widthOfTextAtSize(job.code, size)
    page.drawImage(logo, { x: (W - w) / 2, y: (H - h) / 2 - 14, width: w, height: h, opacity: 0.06 }); page.drawText(job.code, { x: (W - tw) / 2, y: (H + h) / 2 + 2, size, font: f.b, color: NAVY, opacity: 0.07 })
  }
  const next = () => { page = doc.addPage([W, H]); pages.push({ page, words: [], rows: [] }); y = H - M; if (!job.plain) water() }
  const cache = new Map<PDFFont, Map<string, number>>([[f.r, new Map()], [f.b, new Map()]])
  const wordW = (font: PDFFont, t: string) => { const k = cache.get(font)!; let w = k.get(t); if (w === undefined) { w = visualRuns(t, dirOf(t)).reduce((s, r) => s + font.widthOfTextAtSize(r.text, 1), 0); k.set(t, w) } return w }
  const width = (font: PDFFont, t: string) => { const p = t.split(' '); return p.reduce((s, x) => s + wordW(font, x), 0) + wordW(font, 'n') * 0.5 * (p.length - 1) }
  const lines = (t: string, w: number, font: PDFFont, size: number) => wrapText(cleanFa(t), w / size, (s) => width(font, s))
  // ── words as shapes: every letter once as a small drawing, placed wherever it stands; written onto the pages at the end
  type Glyph = { id: number; advanceWidth: number; path: { commands: { command: string; args: number[] }[] } }
  type Face = { unitsPerEm: number; layout: (t: string, f?: unknown) => { glyphs: Glyph[] } }
  const faceOf = (font: PDFFont) => (font as unknown as { embedder: { font: Face; fontFeatures?: unknown } }).embedder, tidy = (v: number, d = 2) => asPDFNumber(+v.toFixed(d))
  const letters = new Map<string, PDFRef>(), laid = new Map<PDFFont, Map<string, Glyph[]>>([[f.r, new Map()], [f.b, new Map()]])
  const drawn = new Map<PDFPage, { seen: PDFOperator[]; unseen: PDFOperator[]; used: Map<string, [PDFFont, Glyph]>; color: string; fonts: Map<PDFFont, PDFName> }>()
  // (drawn only at the very end: reading the shape of «ز» makes the font forget which letter its part «ر» is, and searching would miss it)
  const letter = (key: string, font: PDFFont, g: Glyph): PDFRef => {
    let ref = letters.get(key)
    if (ref === undefined) {
      const ops: PDFOperator[] = [], n = (...v: number[]) => v.map((q) => tidy(q, 0)); let cx = 0, cy = 0
      for (const { command: c, args: a } of g.path.commands) {
        if (c === 'moveTo') ops.push(PDFOperator.of(Op.MoveTo, n(...a))); else if (c === 'lineTo') ops.push(PDFOperator.of(Op.LineTo, n(...a)))
        else if (c === 'quadraticCurveTo') ops.push(PDFOperator.of(Op.AppendBezierCurve, n(cx + (a[0] - cx) * 2 / 3, cy + (a[1] - cy) * 2 / 3, a[2] + (a[0] - a[2]) * 2 / 3, a[3] + (a[1] - a[3]) * 2 / 3, a[2], a[3])))
        else if (c === 'bezierCurveTo') ops.push(PDFOperator.of(Op.AppendBezierCurve, n(...a))); else ops.push(PDFOperator.of(Op.ClosePath))
        if (a.length) [cx, cy] = a.slice(-2)
      }
      const em = faceOf(font).font.unitsPerEm
      ref = doc.context.register(doc.context.formXObject(ops.length ? [...ops, fill()] : [], { BBox: doc.context.obj([-em, -em, 3 * em, 2 * em]) })); letters.set(key, ref)
    }
    return ref
  }
  const shape = (on: PDFPage, t: string, x: number, at: number, size: number, font: PDFFont, color: ReturnType<typeof rgb>) => {
    let d = drawn.get(on); if (!d) drawn.set(on, d = { seen: [], unseen: [], used: new Map(), color: '', fonts: new Map() })
    const { font: face, fontFeatures } = faceOf(font), known = laid.get(font)!, z = size / face.unitsPerEm; let gs = known.get(t); if (!gs) known.set(t, gs = face.layout(t, fontFeatures).glyphs)
    if (!d.fonts.has(font)) d.fonts.set(font, on.node.newFontDictionary('Find', font.ref))
    d.unseen.push(setFontAndSize(d.fonts.get(font)!, +size.toFixed(2)), PDFOperator.of(Op.SetTextMatrix, [1, 0, 0, 1, x, at].map((v) => tidy(v))), showText(font.encodeText(t)))
    const c = JSON.stringify(color); if (d.color !== c) { d.seen.push(setFillingColor(color)); d.color = c }
    for (const g of gs) {
      const key = `${font === f.b ? 'B' : 'R'}${g.id}`
      if (t !== ' ') { d.used.set(key, [font, g]); d.seen.push(pushGraphicsState(), PDFOperator.of(Op.ConcatTransformationMatrix, [tidy(z, 6), tidy(0), tidy(0), tidy(z, 6), tidy(x), tidy(at)]), drawObject(key), popGraphicsState()) }
      x += g.advanceWidth * z
    }
  }
  /** all words of a page go into one drawing, so an editor meets a single object and not lines or figures */
  const writeShapes = () => { for (const [on, d] of drawn) {
    const { width, height } = on.getSize(), form = doc.context.register(doc.context.formXObject(d.seen, { BBox: doc.context.obj([0, 0, width, height]), Resources: doc.context.obj({ XObject: Object.fromEntries([...d.used].map(([key, [font, g]]) => [key, letter(key, font, g)])) }) }))
    on.pushOperators(pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible), ...d.unseen, endText(), popGraphicsState(), pushGraphicsState(), drawObject(on.node.newXObject('Words', form)), popGraphicsState())
  } }
  /** the fine net under a figure, as on a cheque: a patch laid over the figure to write another one hides it and shows */
  const net = (x: number, top: number, w: number, h: number, color: ReturnType<typeof rgb>) => { for (let l = 0; l < 6; l++) { const pts: [number, number][] = []; for (let a = 0; a <= w; a += 2.5) pts.push([x + a, top - h / 2 + (h / 2 - 1.2) * Math.sin((a / w) * 26 + (l * Math.PI) / 6) * Math.cos((a / w) * 5 + l)]); poly(page, pts, color, 0.22) } }
  /** one line inside [x, x + w]; `keep` false leaves it out of the words the page's seal covers (the strip itself) */
  const put = (t: string, x: number, at: number, w: number, size: number, o: { font?: PDFFont; color?: ReturnType<typeof rgb>; align?: 'start' | 'center' | 'end'; dir?: 'rtl' | 'ltr'; on?: PDFPage; keep?: boolean } = {}) => {
    const s = cleanFa(t); if (!s) return
    const font = o.font ?? f.r, dir = o.dir ?? dirOf(s), runs = visualRuns(s, dir), ws = runs.map((r) => font.widthOfTextAtSize(r.text, size)), sum = ws.reduce((a, b) => a + b, 0)
    let px = o.align === 'center' ? x + (w - sum) / 2 : (o.align === 'end') === (dir === 'rtl') ? x : x + w - sum
    runs.forEach((r, i) => { shape(o.on ?? page, r.text, px, at, size, font, o.color ?? INK); px += ws[i] })
    if (o.keep !== false && !o.on) pages[pages.length - 1].words.push(s)
  }
  const poly = (p: PDFPage, pts: [number, number][], color: ReturnType<typeof rgb>, w: number) => p.pushOperators(pushGraphicsState(), setStrokingColor(color), setLineWidth(w), ...pts.map(([a, b], i) => (i ? lineTo(a, b) : moveTo(a, b))), stroke(), popGraphicsState())
  const rule = (x1: number, y1: number, x2: number, y2: number, color = LINE, t = 0.5) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: t, color })

  const picture = async (s: Sig) => { if (!s.image?.startsWith('data:image/')) return null; try { const raw = fromB64(s.image.slice(s.image.indexOf(',') + 1)); return s.image.startsWith('data:image/png') ? await doc.embedPng(raw) : await doc.embedJpg(raw) } catch { return null /* the picture is not what makes the signature */ } }
  // ── a certificate has a page of its own before the paper; the paper follows as its annex
  let cover: { page: PDFPage; at: Awaited<ReturnType<typeof certPage>> } | null = null
  if (m.cover && !job.plain) {
    page = doc.addPage([CERT.W, CERT.H]); pages.push({ page, words: [], rows: [] })
    cover = { page, at: await certPage({ page, f, put, lines, logo, seed: await rosetteSeed(job.secret, job.code, job.version), image: picture, date: jalali, clock, auth: (a) => AUTH[a] ?? a }, m.cover, job.signatures) }
  }
  // ── first page: letterhead, then the mark's place beside the facts
  next()
  const lh = 44, lw = (logo.width / logo.height) * lh
  page.drawImage(logo, { x: W - M - lw, y: y - lh, width: lw, height: lh })
  put('شرکت مهندسی و توسعهٔ گاز ایران', M, y - 20, inner - lw - 8, 10, { font: f.b, color: NAVY, dir: 'rtl' }); put('Iranian Gas Engineering & Development Co.', M, y - 34, inner - lw - 8, 7, { color: MUTED, align: 'end' })
  const left = M + (m.landscape ? 180 : 112), span = (m.landscape ? W - M - 180 : W - M - lw - 158) - left
  let ty = y - 20; for (const l of lines(m.title, span, f.b, m.landscape ? 14 : 13)) { put(l, left, ty, span, m.landscape ? 14 : 13, { font: f.b, color: NAVY, align: 'center', dir: 'rtl' }); ty -= 21 }
  for (const l of lines(m.project, span, f.r, 9)) { put(l, left, ty + 3, span, 9, { color: VIO[0], align: 'center', dir: 'rtl' }); ty -= 13 }
  m.meta.forEach(([k, v], i) => put(`${k}: ${v}`, M, y - 14 - i * 15, 200, 9, { align: 'end', dir: 'rtl' }))
  y = Math.min(y - 54, ty - 2); rule(M, y, W - M, y, NAVY, 1.4); y -= 10
  const mw = 92 * MM, mh = 42.5 * MM, mark = { x: M, y: y - mh, page }
  const fx = job.plain ? 0 : mw + 16
  let fy = y - 14; for (const t of m.facts) for (const l of lines(t, inner - fx, f.r, 9.5)) { put(l, M + fx, fy, inner - fx, 9.5, { dir: 'rtl' }); fy -= 17 }
  y = (job.plain ? fy : Math.min(y - mh, fy)) - 14

  const room = (h: number) => { if (y - h < foot) next() }
  const heading = (t: string) => { const ls = lines(t, inner, f.b, 11); room(44 + ls.length * 16); for (const l of ls) { put(l, M, y - 11, inner, 11, { font: f.b, color: NAVY, dir: 'rtl' }); y -= 16 } y -= 4 }
  // ── the figures
  if (m.summary.length) {
    heading('خلاصه')
    for (const [label, rate, value, kind] of m.summary) {
      room(20)
      if (kind) page.drawRectangle({ x: M, y: y - 19, width: inner, height: 19, color: kind === 'key' ? NAVY : C('e8eaf6') })
      const o = { font: kind ? f.b : f.r, color: kind === 'key' ? WHITE : INK, dir: 'rtl' as const }
      put(label, M + inner * 0.45, y - 13, inner * 0.55 - 8, 9.5, o); put(rate, M + inner * 0.3, y - 13, inner * 0.14, 9.5, { ...o, align: 'center' }); put(value, M + 8, y - 13, inner * 0.28, 9.5, { ...o, align: 'end' })
      if (!job.plain) net(M + 3, y, inner * 0.28 + 8, 19, kind === 'key' ? C('6a70b4') : C('c3bde6'))
      y -= 19; if (!kind) rule(M, y, W - M, y)
    }
    if (m.words) for (const l of lines(m.words, inner - 16, f.b, 9)) { room(18); put(l, M + 8, y - 14, inner - 16, 9, { font: f.b, color: NAVY, dir: 'rtl' }); y -= 18 }
    y -= 14
  }
  const table = ({ cols, rows, title, heads = [] }: Table) => {
    const all = cols.reduce((s, c) => s + c.w, 0), size = m.landscape || cols.length > 7 ? 7.8 : 8.5, lead = size * 1.75, pad = 3.5, w = cols.map((c) => (c.w / all) * inner), x: number[] = []
    let at = W - M; w.forEach((k, i) => { at -= k; x[i] = at })
    // the header's rows, wrapped; repeated on every page
    const hd = [cols.map((c) => c.t), ...heads].map((r) => { const cell = r.map((t, i) => (t ? lines(t, w[i] - 2 * pad, f.b, size) : [])); return { cell, h: Math.max(1, ...cell.map((c) => c.length)) * lead + 2 * pad } })
    const head = () => hd.forEach((r) => { page.drawRectangle({ x: M, y: y - r.h, width: inner, height: r.h, color: NAVY }); r.cell.forEach((c, i) => c.forEach((t, k) => put(t, x[i] + pad, y - pad - size - 1 - k * lead, w[i] - 2 * pad, size, { font: f.b, color: WHITE, dir: 'rtl', align: cols[i].num ? 'center' : 'start' }))); y -= r.h })
    const top = hd.reduce((s, r) => s + r.h, 0)
    if (title) heading(title); room(top + 30); head()
    rows.forEach((row, ri) => {
      const font = row.group ? f.b : f.r, cell = row.cells.map((t, i) => (row.group ? [cleanFa(t)] : lines(String(t ?? ''), w[i] - 2 * pad, font, size)))
      // a cell longer than a page goes on under a new header
      for (let from = 0, first = true; first || from < Math.max(...cell.map((c) => c.length)); first = false) {
        const left = Math.max(1, ...cell.map((c) => c.length)) - from
        let fits = Math.floor((y - foot - 2 * pad - (row.group ? 24 : 0)) / lead)
        if (fits < left && (fits < 3 || left <= 12)) { next(); head(); fits = Math.floor((y - foot - 2 * pad) / lead) }
        const n = Math.min(left, Math.max(1, fits)), h = n * lead + 2 * pad
        if (row.group || ri % 2) page.drawRectangle({ x: M, y: y - h, width: inner, height: h, ...(row.group ? { color: C('e8eaf6') } : { color: SHADE, opacity: 0.35 }) })
        cell.forEach((c, i) => c.slice(from, from + n).forEach((t, k) => put(t, row.group && i === 2 ? x[i] : x[i] + pad, y - pad - size - k * lead, row.group && i === 2 ? w[i] + w[0] + w[1] - pad : w[i] - 2 * pad, size, { font, dir: row.group ? 'rtl' : cols[i].ltr ? 'ltr' : cols[i].num ? 'rtl' : undefined, align: cols[i].num ? 'center' : cols[i].ltr ? 'end' : 'start' })))
        y -= h; rule(M, y, W - M, y); from += n
      }
      if (!row.group) pages[pages.length - 1].rows.push(row)
    })
    y -= 16
  }
  const write = (list: ([string, string] | Table)[]) => { for (const p of list) {
    if (!Array.isArray(p)) { table(p); continue }
    heading(p[0]); for (const l of lines(p[1], inner, f.r, 10)) { room(18); put(l, M, y - 10, inner, 10); y -= 18 } y -= 8
  } }
  write([...(m.blocks ?? []), ...(m.table ? [m.table] : []), ...(m.parts ?? [])])
  // ── the signatures
  if (job.signatures.length) {
    const per = m.landscape ? 4 : Math.min(3, Math.max(2, job.signatures.length)), gap = 10, bw = (inner - gap * (per - 1)) / per, bh = 118
    for (let i = 0; i < job.signatures.length; i += per) {
      room(bh + 12)
      for (const [k, s] of job.signatures.slice(i, i + per).entries()) {
        const bx = W - M - bw - k * (bw + gap); let sy = y - 12
        page.drawRectangle({ x: bx, y: y - bh, width: bw, height: bh, borderColor: LINE, borderWidth: 0.8 })
        for (const l of lines(s.role, bw - 12, f.b, 8).slice(0, 2)) { put(l, bx + 6, sy, bw - 12, 8, { font: f.b, color: NAVY, dir: 'rtl' }); sy -= 13 }
        put(s.name, bx + 6, sy - 1, bw - 12, 9, { font: f.b }); sy -= 8
        const img = await picture(s)
        if (img) { const z = Math.min((bw - 24) / img.width, 36 / img.height); page.drawImage(img, { x: bx + (bw - img.width * z) / 2, y: sy - 3 - img.height * z, width: img.width * z, height: img.height * z }) }
        put(`امضا: ${jalali(s.at)} ساعت ${clock(s.at)}`, bx + 6, y - bh + 30, bw - 12, 7.5, { dir: 'rtl' }); put(`تأیید با ${AUTH[s.auth] ?? s.auth}`, bx + 6, y - bh + 18, bw - 12, 7.5, { dir: 'rtl', color: MUTED }); put(`${s.seal.slice(0, 10)}…${s.seal.slice(-10)}`, bx + 6, y - bh + 7, bw - 12, 6, { dir: 'ltr', color: MUTED, align: 'end' })
      }
      y -= bh + 12
    }
    if (m.pledge && job.signatures.every((s) => s.auth === 'totp' || s.auth === 'sms')) for (const l of lines(m.pledge, inner, f.r, 7.5)) { room(14); put(l, M, y - 6, inner, 7.5, { dir: 'rtl', color: MUTED }); y -= 13 }
  }
  if (m.after?.length) { y -= 6; write(m.after) }

  // ── the mark
  const n = pages.length, qr = await job.qr({ pages: n })
  if (!job.plain) {
  const p1 = mark.page, q = qrcode(0, 'M'); q.addData(qr); q.make()
  const squares = (cell: number) => { let path = ''; for (let r = 0; r < q.getModuleCount(); r++) for (let c = 0; c < q.getModuleCount(); c++) if (q.isDark(r, c)) { let e = c; while (e + 1 < q.getModuleCount() && q.isDark(r, e + 1)) e++; path += `M${(c * cell).toFixed(3)} ${(r * cell).toFixed(3)}H${((e + 1) * cell).toFixed(3)}V${((r + 1) * cell).toFixed(3)}H${(c * cell).toFixed(3)}Z`; c = e } return path }
  if (cover) { const o = cover.at.qr; cover.page.drawSvgPath(squares(o.size / q.getModuleCount()), { x: o.x, y: o.y + o.size, color: cover.at.ink, borderWidth: 0 }) }
  p1.drawRectangle({ x: mark.x, y: mark.y, width: mw, height: mh, borderColor: VIO[2], borderWidth: 0.9, color: WHITE })
  const qs = 27 * MM, cell = qs / q.getModuleCount(), qx = mark.x + mw - qs - 2 * MM, qy = mark.y + mh - qs - 2 * MM
  p1.drawSvgPath(squares(cell), { x: qx, y: qy + qs, color: INK, borderWidth: 0 })
  const seed = await rosetteSeed(job.secret, job.code, job.version), R = 12.5 * MM
  for (const [col, pts] of rosette(seed, mark.x + R + 1.5 * MM, mark.y + mh - R - 3 * MM, R)) poly(p1, pts, VIO[col], 0.22)
  const tx = mark.x + 2 * R + 3 * MM, tw = qx - tx - 2 * MM, on = p1, k = { on, keep: false as const }
  put('سند رسمی سامانهٔ فرین', tx, mark.y + mh - 13, tw, 8, { ...k, font: f.b, color: NAVY, dir: 'rtl' }); put('نسخهٔ نهایی امضاشده', tx, mark.y + mh - 25, tw, 6.8, { ...k, color: MUTED, dir: 'rtl' })
  put(job.code, tx, mark.y + mh - 40, tw, 8.6, { ...k, font: f.b, dir: 'ltr', align: 'end' }); put(`نسخهٔ ${fa(job.version)} · صدور ${jalali(job.at.toISOString())}`, tx, mark.y + mh - 52, tw, 6.6, { ...k, dir: 'rtl' })
  put(`کد کنترل: ${job.check}`, tx, mark.y + mh - 64, tw, 7.2, { ...k, font: f.b, dir: 'rtl' }); put('بدون بررسی، معتبر ندانید', tx, mark.y + mh - 77, tw, 6.2, { ...k, color: RED, dir: 'rtl' })
  }

  // ── the helping layers (hidden.ts): under the marks a band with the weave, the emblem and the copy pattern …
  const tag = { code: job.code, version: job.version, copy: job.copy?.no ?? 0 }
  if (!job.plain) {
    const paint = async (w: number, h: number, ink: (i: number) => number, [a, b]: [number[], number[]], more?: (rgb: Uint8Array) => void) => { const u = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) { const t = ink(i); for (let c = 0; c < 3; c++) u[i * 3 + c] = Math.round(a[c] * (1 - t) + b[c] * t) } more?.(u); return await doc.embedPng(await png(u, w, h)) }
    const p1 = mark.page, by = mark.y + 1.6 * MM, w = weave(await tagBits(job.secret, job.code, job.version)), VIOLET = [118, 104, 200], PAPER = [255, 255, 255]
    p1.drawImage(await paint(w.w, w.h, (i) => w.data[i] as number, [VIOLET, PAPER]), { x: mark.x + 2 * MM, y: by, width: WEAVE.w * MM, height: WEAVE.h * MM })
    const g = grains(await keyStream(job.secret, `grain|${job.code}|${job.version}`, Math.ceil(GRAIN.n ** 2 / 8)))
    p1.drawImage(await paint(GRAIN.n, GRAIN.n, (i) => 1 - g[i], [[22, 24, 42], PAPER]), { x: mark.x + mw - 2 * MM - GRAIN.mm * MM, y: by, width: GRAIN.mm * MM, height: GRAIN.mm * MM })
    const rec = recordOf({ ...tag, pages: n, hash: job.hash }), full = new Uint8Array(rec.length + 8); full.set(rec); full.set(await tagMac(job.secret, rec), rec.length)
    const E = EMBLEM, seedE = await rosetteSeed(job.secret, `e${job.code}`, job.version)
    p1.drawImage(await paint(E, E, (i) => { const dx = (i % E) - E / 2 + 0.5, dy = Math.floor(i / E) - E / 2 + 0.5, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy) / E; return d > 0.49 ? 1 : 0.55 + 0.4 * Math.sin(d * 46 + Math.sin(a * (5 + Math.floor(seedE[0] * 6))) * 2.4) }, [[38, 42, 96], [222, 217, 246]], (u) => hide(u, full)), { x: mark.x + mw - 2 * MM - 2 * GRAIN.mm * MM - 3 * MM, y: by, width: 10 * MM, height: 10 * MM })
  }
  // … and on every page the dots of the side margins, with a line only a PDF reader sees
  const num = (v: number) => asPDFNumber(+v.toFixed(2)), dotted = (W: number, H: number, to = W) => doc.context.register(doc.context.formXObject([pushGraphicsState(), setFillingColor(C('9a90cf')), ...dotsOf(tag, W, H).filter(([a]) => a < to).map(([a, b]) => PDFOperator.of(Op.AppendRectangle, [num(a - DOT.size / 2), num(H - b - DOT.size / 2), num(DOT.size), num(DOT.size)])), fill(), popGraphicsState()], { BBox: doc.context.obj([0, 0, W, H]) })), dots = job.plain ? null : dotted(W, H), coverDots = cover ? dotted(CERT.W, CERT.H, CERT.X) : null
  // ── the strip of every page: its line is micro text, its seal covers the page's words
  const pageSeals: string[] = [], tiny = 0.72, unit = `FARIN ${job.code} v${job.version} · `, unitW = f.r.widthOfTextAtSize(unit, tiny)
  for (const [i, p] of pages.entries()) {
    // the certificate's strip ends where its coloured band begins
    const front = p.page === cover?.page, inner = front ? CERT.X - 2 * M : W - 2 * M, reps = Math.ceil(inner / unitW)
    const s = await pageSeal(job.secret, job.code, job.version, i + 1, p.words.join('\n')); pageSeals.push(s)
    const o = { on: p.page, keep: false as const, color: MUTED, dir: 'rtl' as const }
    if (dots) {
      p.page.pushOperators(drawObject(p.page.node.newXObject('Dots', front && coverDots ? coverDots : dots)))
      const key = p.page.node.newFontDictionary('Hid', f.r.ref); p.page.pushOperators(beginText(), setTextRenderingMode(TextRenderingMode.Invisible), setFontAndSize(key, 1), PDFOperator.of(Op.SetTextMatrix, [1, 0, 0, 1, M, M + 9].map(num)), showText(f.r.encodeText(`FARIN ${job.code} v${job.version} p${i + 1} c${tag.copy} ${s}`)), setTextRenderingMode(TextRenderingMode.Fill), endText())
    }
    p.page.drawText(unit.repeat(reps - 1), { x: M, y: M + 6, size: tiny, font: f.r, color: NAVY })
    put(job.plain ?? `فرین · ${job.code} · نسخهٔ ${fa(job.version)}${job.copy ? ` · رونوشت ${fa(job.copy.no)}، ${job.copy.name}` : ''}`, M, M - 5, inner, 7, { ...o, font: f.b, color: NAVY }); put(`صفحهٔ ${fa(i + 1)} از ${fa(n)}`, M, M - 5, inner, 7, { ...o, align: 'center' }); if (!job.plain) put(`مهر صفحه: ${s}`, M, M - 5, inner, 7, { ...o, align: 'end' })
  }
  writeShapes()
  doc.setTitle(job.plain ?? `${job.code} v${job.version}`); doc.setProducer('Farin'); doc.setCreator('Farin — Document Authenticity'); doc.setSubject(`${job.code} | v${job.version} | sha256:${job.hash}`); doc.setCreationDate(job.at); doc.setModificationDate(job.at)
  // in plain letters inside the file: an altered copy still tells which document it was made from
  if (!job.plain) doc.catalog.set(PDFName.of('FarinDocument'), PDFString.of(`Farin ${job.code} v${job.version}`))
  const pageFacts = pages.map((p, i) => ({ page: i + 1, rows: p.rows.length, ...(p.rows.length ? { from: p.rows[0].id, to: p.rows[p.rows.length - 1].id } : {}), ...(p.rows.some((r) => r.amount != null) ? { sum: p.rows.reduce((s, r) => s + (r.amount ?? 0), 0) } : {}) }))
  if (job.pdf) { const x = await sealPdf(doc, job.pdf, { name: 'Farin PMIS', reason: m.reason, at: job.at }); return { ...x, pages: n, pageSeals, pageFacts, signedPdf: true, qr } }
  return { bytes: await doc.save({ useObjectStreams: false }), pages: n, pageSeals, pageFacts, tsa: false, signedPdf: false, qr }
}
