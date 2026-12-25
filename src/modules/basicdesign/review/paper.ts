/**
 * PDF files written by the app itself (pdf-lib): the reply sheet, the cover letter, and the comment pages added to a
 * marked-up document. Vazirmatn (SIL Open Font License) is embedded, so a Persian file looks the same on every computer;
 * directions and letter joining are handled in faText.ts.
 */
import type { PaperParty } from '../../../lib/partyHead'
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import regular from 'vazirmatn/fonts/ttf/Vazirmatn-Regular.ttf?url'
import bold from 'vazirmatn/fonts/ttf/Vazirmatn-Bold.ttf?url'
import logoUrl from '../../office/assets/nigc-logo.png?url'
import { qrSvg } from '../../office/lib/letterhead'
import { cleanFa, dirOf, visualRuns, wrapText, type Dir } from './faText'

export interface Faces { r: PDFFont; b: PDFFont }
const bytes = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`font ${r.status}`); return r.arrayBuffer() }
export async function facesFor(doc: PDFDocument): Promise<Faces> {
  doc.registerFontkit(fontkit)
  const [r, b] = await Promise.all([bytes(regular), bytes(bold)])
  return { r: await doc.embedFont(r, { subset: true }), b: await doc.embedFont(b, { subset: true }) }
}
export const hex = (c: string): RGB => { const n = parseInt(c.slice(1), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255) }
const INK = hex('#16182a'), MUTED = hex('#5b6074'), NAVY = hex('#1e2a5a'), LINE = hex('#d3d7e6'), SOFT = hex('#f4f5fb'), WHITE = rgb(1, 1, 1)

const widths = new WeakMap<PDFFont, Map<string, number>>()
/** width of a text at 1 pt, word by word from memory */
export function widthOf(f: PDFFont, text: string): number {
  let m = widths.get(f); if (!m) widths.set(f, m = new Map())
  let w = 0; const parts = text.split(' ')
  for (const x of parts) { let k = m.get(x); if (k === undefined) { k = visualRuns(x, dirOf(x)).reduce((s, r) => s + f.widthOfTextAtSize(r.text, 1), 0); m.set(x, k) } w += k }
  let sp = m.get(' '); if (sp === undefined) { sp = f.widthOfTextAtSize(' ', 1); m.set(' ', sp) }
  return w + sp * (parts.length - 1)
}
export type Align = 'start' | 'center' | 'end'
/** one line inside [x, x + width]; «start» is the side its direction begins on */
export function drawLine(page: PDFPage, text: string, o: { x: number; y: number; width: number; size: number; font: PDFFont; color?: RGB; dir?: Dir; align?: Align }) {
  const t = cleanFa(text), dir = o.dir ?? dirOf(t), runs = visualRuns(t, dir)
  const w = runs.map((r) => o.font.widthOfTextAtSize(r.text, o.size)), sum = w.reduce((a, b) => a + b, 0)
  const side = o.align === 'center' ? 'c' : (o.align === 'end') === (dir === 'rtl') ? 'l' : 'r'
  let x = side === 'l' ? o.x : side === 'r' ? o.x + o.width - sum : o.x + (o.width - sum) / 2
  runs.forEach((r, i) => { page.drawText(r.text, { x, y: o.y, size: o.size, font: o.font, color: o.color ?? INK }); x += w[i] })
}
export const linesOf = (text: string, width: number, f: PDFFont, size: number) => wrapText(cleanFa(text), width / size, (s) => widthOf(f, s))

export interface Col { title: string; w: number; align?: Align; dir?: Dir }
export type Cell = string | { t: string; color?: string; bold?: boolean; dir?: Dir }
export interface PaperOpts { dir: Dir; landscape?: boolean; title: string; sub?: string; company: string; meta?: [string, string][]; foot: string; pageWord: (n: string, all: string) => string; digits: (n: number) => string; band?: boolean; /** a sheet the parties share: their logos and names in place of the company's head */ parties?: PaperParty[] }

const ROLE_EN: Record<string, string> = { مشاور: 'Consultant', کارفرما: 'Employer', پیمانکار: 'Contractor' }
/** any uploaded logo (SVG, WebP, JPEG, PNG) as PNG, which is what a PDF takes */
async function pngOf(url: string): Promise<ArrayBuffer> {
  const im = new Image(); im.src = url; await im.decode()
  const k = Math.min(1, 600 / Math.max(im.naturalWidth || 300, 1)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round((im.naturalWidth || 300) * k)); c.height = Math.max(1, Math.round((im.naturalHeight || 150) * k))
  c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height)
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png')); if (!b) throw new Error('logo'); return b.arrayBuffer()
}

export class Paper {
  page!: PDFPage; y = 0
  readonly W: number; readonly H: number; readonly M = 40
  private mine: PDFPage[] = []
  readonly doc: PDFDocument; readonly f: Faces; readonly o: PaperOpts; private logo: PDFImage | null; private marks: (PDFImage | null)[] = []
  private constructor(doc: PDFDocument, f: Faces, o: PaperOpts, logo: PDFImage | null, marks: (PDFImage | null)[] = []) { this.marks = marks; this.doc = doc; this.f = f; this.o = o; this.logo = logo; [this.W, this.H] = o.landscape ? [841.89, 595.28] : [595.28, 841.89]; this.next(); this.head() }
  static async create(o: PaperOpts, doc?: PDFDocument, faces?: Faces) {
    const d = doc ?? await PDFDocument.create(), f = faces ?? await facesFor(d)
    if (o.parties?.length) return new Paper(d, f, o, null, await Promise.all(o.parties.map((p) => (p.logo ? pngOf(p.logo).then((b) => d.embedPng(b)).catch(() => null) : null))))
    const logo = await bytes(logoUrl).then((b) => d.embedPng(b)).catch(() => null)
    return new Paper(d, f, o, logo)
  }
  get inner() { return this.W - 2 * this.M }
  next() { this.page = this.doc.addPage([this.W, this.H]); this.mine.push(this.page); this.y = this.H - this.M }
  room(h: number) { if (this.y - h < this.M + 18) this.next() }
  gap(h: number) { this.y -= h }
  /** a QR code; returns nothing and moves nothing: the caller leaves the room */
  qr(url: string, x: number, top: number, size: number) {
    const svg = qrSvg(url), n = Number(/viewBox="0 0 (\d+)/.exec(svg)?.[1] ?? 1), c = size / n
    // the dark runs of each row; the first path of the picture is its white ground
    for (const m of (svg.split(' d="').pop() ?? '').matchAll(/M(\d+)[ ,](\d+) ?h(\d+)v1/g)) this.page.drawRectangle({ x: x + Number(m[1]) * c, y: top - (Number(m[2]) + 1) * c, width: Number(m[3]) * c, height: c * 1.02, color: rgb(0.07, 0.09, 0.15) })
  }
  /** a signature, on the side a letter is signed */
  async picture(url: string, h: number) {
    const raw = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)), im = await (/^data:image\/jpe?g/.test(url) ? this.doc.embedJpg(raw) : this.doc.embedPng(raw)), k = Math.min(h / im.height, 170 / im.width), w = im.width * k
    this.gap(8); this.page.drawImage(im, { x: this.o.dir === 'rtl' ? this.M : this.W - this.M - w, y: this.y - im.height * k, width: w, height: im.height * k }); this.gap(im.height * k + 4)
  }
  private partyRow(ps: PaperParty[]) {
    const w = this.inner / ps.length, any = this.marks.some(Boolean), h = any ? 66 : 32, top = this.y, rtl = this.o.dir === 'rtl', en = !rtl
    this.page.drawRectangle({ x: this.M, y: top - h, width: this.inner, height: h, borderColor: LINE, borderWidth: 0.7 })
    ps.forEach((p, i) => {
      const x = rtl ? this.W - this.M - (i + 1) * w : this.M + i * w, m = this.marks[i]
      if (i) this.page.drawLine({ start: { x: rtl ? x + w : x, y: top }, end: { x: rtl ? x + w : x, y: top - h }, thickness: 0.7, color: LINE })
      if (m) { const k = Math.min(32 / m.height, 100 / m.width); this.page.drawImage(m, { x: x + (w - m.width * k) / 2, y: top - 4 - m.height * k, width: m.width * k, height: m.height * k }) }
      drawLine(this.page, p.name, { x: x + 4, y: top - h + 17, width: w - 8, size: 8.6, font: this.f.b, align: 'center' })
      drawLine(this.page, en ? ROLE_EN[p.role] ?? p.role : p.role, { x: x + 4, y: top - h + 6, width: w - 8, size: 7, font: this.f.r, color: MUTED, align: 'center' })
    })
    this.y = top - h - 8
  }
  private head() {
    if (this.o.parties?.length) this.partyRow(this.o.parties)
    const { M, W, o } = this, rtl = o.dir === 'rtl', top = this.y
    if (this.logo) { const h = 42, w = (this.logo.width / this.logo.height) * h; this.page.drawImage(this.logo, { x: rtl ? W - M - w : M, y: top - h, width: w, height: h }); }
    if (!o.parties?.length) drawLine(this.page, o.company, { x: M + (rtl ? 0 : 58), y: top - 25, width: this.inner - 58, size: 9.5, font: this.f.b, color: NAVY, dir: o.dir })
    let y = top - 10
    for (const [k, v] of o.meta ?? []) { drawLine(this.page, `${k}: ${v}`, { x: M, y, width: this.inner, size: 8.5, font: this.f.r, color: INK, dir: o.dir, align: 'end' }); y -= 14 }
    this.y = Math.min(top - 52, y - 2)
    if (o.title) { drawLine(this.page, o.title, { x: M, y: top - 26, width: this.inner, size: 15, font: this.f.b, color: NAVY, dir: o.dir, align: 'center' }); if (o.sub) drawLine(this.page, o.sub, { x: M + 120, y: top - 43, width: this.inner - 240, size: 9, font: this.f.r, color: MUTED, align: 'center' }) }
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: W - M, y: this.y }, thickness: 1.4, color: NAVY })
    this.y -= 18
  }
  text(text: string, o: { size?: number; bold?: boolean; color?: string; align?: Align; lead?: number; dir?: Dir; after?: number; inset?: number } = {}) {
    const size = o.size ?? 10.5, font = o.bold ? this.f.b : this.f.r, lead = o.lead ?? size * 1.95, inset = o.inset ?? 0
    for (const para of text.split('\n')) {
      const dir = o.dir ?? (para.trim() ? dirOf(para) : this.o.dir)
      for (const l of linesOf(para, this.inner - 2 * inset, font, size)) { this.room(lead); drawLine(this.page, l, { x: this.M + inset, y: this.y - size, width: this.inner - 2 * inset, size, font, color: o.color ? hex(o.color) : INK, dir, align: o.align }); this.y -= lead }
    }
    this.y -= o.after ?? 0
  }
  /** a table whose header repeats on every page; a row taller than the page goes on over the next one */
  table(cols: Col[], rows: Cell[][], size = 8, titled = true) {
    const total = cols.reduce((s, c) => s + c.w, 0), lead = size * 1.75, pad = 4, rtl = this.o.dir === 'rtl'
    const w = cols.map((c) => (c.w / total) * this.inner), x: number[] = []
    let at = rtl ? this.W - this.M : this.M
    w.forEach((k, i) => { if (rtl) { at -= k; x[i] = at } else { x[i] = at; at += k } })
    const header = () => {
      if (!titled) { this.page.drawLine({ start: { x: this.M, y: this.y }, end: { x: this.W - this.M, y: this.y }, thickness: 0.5, color: LINE }); return }
      const ls = cols.map((c, i) => linesOf(c.title, w[i] - 2 * pad, this.f.b, size)), h = Math.max(...ls.map((l) => l.length)) * lead + 2 * pad
      this.page.drawRectangle({ x: this.M, y: this.y - h, width: this.inner, height: h, color: NAVY })
      ls.forEach((l, i) => l.forEach((t, k) => drawLine(this.page, t, { x: x[i] + pad, y: this.y - pad - size - k * lead, width: w[i] - 2 * pad, size, font: this.f.b, color: WHITE, dir: this.o.dir, align: cols[i].align })))
      this.y -= h
    }
    this.room(70); header()
    rows.forEach((row, ri) => {
      let cells = row.map((c, i) => { const k = typeof c === 'string' ? { t: c } : c; const font = k.bold ? this.f.b : this.f.r; return { ...k, font, lines: linesOf(k.t, w[i] - 2 * pad, font, size), dirs: k.dir ?? cols[i].dir } })
      const full = this.H - 2 * this.M - 60
      const need = Math.max(...cells.map((c) => c.lines.length)) * lead + 2 * pad
      if (this.y - Math.min(need, full) < this.M + 18 && !(need > full && this.y - this.M > 160)) { this.next(); header() }
      for (;;) {
        const fit = Math.max(1, Math.floor((this.y - this.M - 18 - 2 * pad) / lead)), h = Math.min(fit, Math.max(...cells.map((c) => c.lines.length))) * lead + 2 * pad
        if (ri % 2) this.page.drawRectangle({ x: this.M, y: this.y - h, width: this.inner, height: h, color: SOFT })
        cells.forEach((c, i) => c.lines.slice(0, fit).forEach((t, k) => drawLine(this.page, t, { x: x[i] + pad, y: this.y - pad - size - k * lead, width: w[i] - 2 * pad, size, font: c.font, color: c.color ? hex(c.color) : INK, dir: c.dirs ?? (dirOf(c.t) as Dir), align: cols[i].align })))
        this.y -= h
        this.page.drawLine({ start: { x: this.M, y: this.y }, end: { x: this.W - this.M, y: this.y }, thickness: 0.5, color: LINE })
        cells = cells.map((c) => ({ ...c, lines: c.lines.slice(fit) }))
        if (!cells.some((c) => c.lines.length)) break
        this.next(); header()
      }
    })
    this.y -= 10
  }
  /** page numbers and the footer line, once everything is on paper */
  finish() {
    const n = this.mine.length
    this.mine.forEach((p, i) => {
      p.drawLine({ start: { x: this.M, y: this.M + 6 }, end: { x: this.W - this.M, y: this.M + 6 }, thickness: 0.5, color: LINE })
      drawLine(p, this.o.foot, { x: this.M, y: this.M - 6, width: this.inner, size: 7.5, font: this.f.r, color: MUTED, dir: this.o.dir })
      drawLine(p, this.o.pageWord(this.o.digits(i + 1), this.o.digits(n)), { x: this.M, y: this.M - 6, width: this.inner, size: 7.5, font: this.f.r, color: MUTED, dir: this.o.dir, align: 'end' })
    })
  }
}
export function saveFile(data: BlobPart, name: string, type: string) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data], { type }))
  a.href = u; a.download = name.replace(/[\\/:*?"<>|]+/g, '-'); a.click(); setTimeout(() => URL.revokeObjectURL(u), 60_000)
}
