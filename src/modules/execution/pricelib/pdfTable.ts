import { readingOrder, type Box } from '../../../lib/pdfWords'

/**
 * A price list printed to PDF, read back into rows by where the words stand on the page: the header tells the columns, a row number
 * begins a row, and the lines of a long description belong to the row they stand beside. Nothing is guessed: what is missing or
 * unreadable is said on the row («doubt») for a person to correct.
 */
export interface Bit { raw: string; box: Box }
export interface PdfRow { itemNo: string; description: string; unit: string; unitPrice: number; chapter: string; page: number; doubt: string }
const fold = (t: string) => t.normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
const mid = (b: Box) => b.y + b.h / 2, right = (b: Box) => b.x + b.w

/** the words of one cell in reading order, with a space where they stand apart */
export function cellText(bits: Bit[], ratio = 1): string {
  let out = '', before: Box | null = null
  for (const b of readingOrder([...bits].sort((a, c) => mid(a.box) - mid(c.box)))) {
    if (!b) { out += ' '; before = null; continue }
    if (before && Math.max(b.box.x - right(before), before.x - right(b.box)) * ratio > b.box.h * 0.2) out += ' '
    out += fold(b.raw); before = b.box
  }
  // brackets come mirrored out of a right-to-left line
  const first = /[()]/.exec(out)?.[0]; if (first === ')' && /[\u0600-\u06ff]/.test(out)) out = out.replace(/[()]/g, (c) => (c === '(' ? ')' : '('))
  if (/[\u0600-\u06ff]/.test(out)) out = out.replace(/(^|\s)([)\]])(?=\S)/g, (_, a, b) => a + (b === ')' ? '(' : '[')).replace(/(\S)([([])(?=\s|$|[،.؛])/g, (_, a, b) => a + (b === '(' ? ')' : ']'))
  return out.replace(/\s+/g, ' ').trim().replace(/^فصل ?-(\d+) ?/, 'فصل $1- ').replace(/ \.(\d+)$/, ' $1.').replace(/\.\)$/, ').')
}
function linesOf(bits: Bit[]): Bit[][] {
  const out: { y: number; h: number; bits: Bit[] }[] = []
  for (const b of [...bits].sort((a, c) => mid(a.box) - mid(c.box))) { const l = out[out.length - 1]; if (l && Math.abs(l.y - mid(b.box)) < Math.max(l.h, b.box.h) * 0.5) { l.bits.push(b); l.h = Math.max(l.h, b.box.h) } else out.push({ y: mid(b.box), h: b.box.h, bits: [b] }) }
  return out.map((l) => l.bits)
}
/** the pieces of a line that stand apart: header cells, figures */
function cells(line: Bit[], ratio: number, gap = 0.9): { bits: Bit[]; x1: number; x2: number; t: string }[] {
  const out: { bits: Bit[]; x1: number; x2: number }[] = []
  for (const b of [...line].sort((a, c) => a.box.x - c.box.x)) { const l = out[out.length - 1]; if (l && (b.box.x - l.x2) * ratio < b.box.h * gap) { l.bits.push(b); l.x2 = Math.max(l.x2, right(b.box)) } else out.push({ bits: [b], x1: b.box.x, x2: right(b.box) }) }
  return out.map((c) => ({ ...c, t: cellText(c.bits, ratio) }))
}
const HEAD: [('code' | 'desc' | 'unit' | 'price' | 'rest'), RegExp][] = [['price', /^بها[یي]? ?واحد|^بها ?(\(|$)/], ['desc', /شرح/], ['unit', /^واحد/], ['code', /شماره|کد/], ['rest', /مقدار|بهای? ?کل|ملاحظات|توضیحات/]]
type Cols = Record<'code' | 'desc' | 'unit' | 'price', [number, number]>
const UNITS = /^(متر|مترمربع|مترمکعب|متر مربع|متر مکعب|متر طول|مترطول|عدد|کیلوگرم|تن|سرجوش|سر جوش|دستگاه|شاخه|مقطوع|کیلومتر|نفر|ساعت|روز|هکتار|دسیمتر|اینچ|لیتر|اصله|نقطه|حلقه|سری|مجموعه|مورد|تن ?-? ?کیلومتر|مترمکعب ?-? ?کیلومتر)/

/** @param ratio page width ÷ page height: boxes are shares of the page, so widths and heights are compared through it */
export function rowsFromPages(pages: { bits: Bit[]; ratio: number }[]): { rows: PdfRow[]; warnings: string[] } {
  const rows: PdfRow[] = [], warnings: string[] = []
  let cols: Cols | null = null, chapter = '', noText = 0, noHead = 0, centred: boolean | null = null
  pages.forEach(({ bits: all, ratio }, pi) => {
    // digits are turned to 0–9 first: a figure keeps its own left-to-right order inside a Persian line
    const bits = all.filter((b) => b.raw.trim()).map((b) => ({ ...b, raw: fold(b.raw) })); if (!bits.length) { noText++; return }
    const lines = linesOf(bits)
    // the header: one line, or up to three when «بهای واحد» stands over «(ریال)»; a page may hold several tables, each with its own
    const head = (i: number): { cols: Cols; n: number } | null => {
      for (let n = 1; n <= 3 && i + n <= lines.length; n++) {
        const at: Partial<Record<string, [number, number]>> = {}
        if (n > 1 && mid(lines[i + n - 1][0].box) - mid(lines[i][0].box) > lines[i][0].box.h * 3.2) return null
        for (let k = 0; k < n; k++) for (const c of cells(lines[i + k], ratio)) for (const [key, re] of HEAD) if (!at[key] && re.test(c.t)) { at[key] = [c.x1, c.x2]; break }
        // «بهای» alone, its «واحد» on the line below: the money column nearest to the unit
        if (!at.price && at.unit && n === 3) { const money = [0, 1, 2].flatMap((k) => cells(lines[i + k], ratio)).filter((c) => /^بها/.test(c.t)).sort((a, b) => Math.abs(a.x1 - at.unit![0]) - Math.abs(b.x1 - at.unit![0]))[0]; if (money) at.price = [money.x1, money.x2] }
        if (at.desc && at.price && at.code) {
          // the rest of a two-line header («(ریال)») belongs to it
          while (i + n < lines.length && cells(lines[i + n], ratio).every((c) => /^(کل|واحد)? ?\(?(ریال|به ریال)?\)?$/.test(c.t))) n++
          return { cols: { code: at.code, desc: at.desc, unit: at.unit ?? [0, 0], price: at.price }, n }
        }
      }
      return null
    }
    const parts0: { cols: Cols; lines: Bit[][] }[] = cols ? [{ cols, lines: [] }] : []
    let loose: Bit[][] = []
    for (let i = 0; i < lines.length; i++) {
      const h = /شماره|شرح|بها|کد/.test(cellText(lines[i], ratio)) ? head(i) : null
      if (h) { cols = h.cols; const last = (parts0.at(-1)?.lines ?? loose), ch = last.at(-1); parts0.push({ cols: h.cols, lines: ch && /^فصل ?\S/.test(cellText(ch, ratio)) ? [last.pop()!] : [] }); i += h.n - 1; continue }
      (parts0.at(-1)?.lines ?? loose).push(lines[i])
    }
    loose = []
    if (!cols) { noHead++; return }
    for (const { cols: K, lines: body } of parts0) {
    // the row numbers of this page: figures of 5–9 digits under «شماره»
    const cc = (K.code[0] + K.code[1]) / 2, pc = (K.price[0] + K.price[1]) / 2, uc = K.unit[1] ? (K.unit[0] + K.unit[1]) / 2 : 0
    const anchors: { y: number; h: number; no: string; box: [number, number] }[] = []
    for (const l of body) for (const c of cells(l, ratio, 0.3)) { const t = c.t.replace(/[\s*]/g, ''); if (/^\d{5,9}$/.test(t) && Math.abs((c.x1 + c.x2) / 2 - cc) < 0.06) anchors.push({ y: mid(c.bits[0].box), h: c.bits[0].box.h, no: t, box: [c.x1, c.x2] }) }
    const codeEdge = anchors.length ? (cc > pc ? Math.min(...anchors.map((a) => a.box[0])) : Math.max(...anchors.map((a) => a.box[1]))) : cc
    const inPrice = (b: Box) => Math.abs(b.x + b.w / 2 - pc) < 0.075, dir = cc > pc ? 1 : -1
    // where the units end and the descriptions begin
    let edge = K.unit[1] ? (dir > 0 ? K.unit[1] : K.unit[0]) : dir > 0 ? K.price[1] : K.price[0]
    if (uc) for (const l of body) for (const c of cells(l, ratio, 0.6)) if (UNITS.test(c.t) && Math.abs((c.x1 + c.x2) / 2 - uc) < 0.035) edge = dir > 0 ? Math.max(edge, c.x2) : Math.min(edge, c.x1)
    const isUnit = (b: Box) => uc > 0 && Math.abs(b.x + b.w / 2 - uc) < 0.08 && (dir > 0 ? right(b) <= edge + 0.003 : b.x >= edge - 0.003)
    const isDesc = (b: Box) => (dir > 0 ? right(b) > edge + 0.003 && b.x < codeEdge - 0.002 : b.x < edge - 0.003 && right(b) > codeEdge + 0.002) && !inPrice(b)
    const parts = anchors.map(() => ({ desc: [] as Bit[], unit: [] as Bit[], price: [] as Bit[] })), heads = anchors.map(() => chapter)
    // a description may begin above its number (numbers set in the middle of the row)
    const firstDesc = body.find((l) => { const t = cellText(l, ratio); return !/^فصل/.test(t) && l.some((b) => isDesc(b.box)) })
    if (anchors.length && firstDesc && centred == null) centred = mid(firstDesc[0].box) < anchors[0].y - anchors[0].h * 0.6
    let lastChapterY = -1
    for (const l of body) {
      const t = cellText(l, ratio), y = mid(l[0].box)
      if (/^فصل ?\S/.test(t) && t.length < 160 && !anchors.some((a) => Math.abs(a.y - y) < a.h * 0.5)) { chapter = t; lastChapterY = y; anchors.forEach((a, i) => { if (a.y > y) heads[i] = chapter }); continue }
      if (!anchors.length) continue
      let k = -1
      if (centred) anchors.forEach((a, i) => { if (a.y > lastChapterY && (k < 0 || Math.abs(a.y - y) < Math.abs(anchors[k].y - y))) k = i })
      else anchors.forEach((a, i) => { if (a.y <= y + a.h * 0.5) k = i })
      if (k < 0) continue
      const near = Math.abs(anchors[k].y - y) < anchors[k].h * 14
      for (const b of l) if (near) { if (inPrice(b.box)) parts[k].price.push(b); else if (isUnit(b.box)) parts[k].unit.push(b); else if (isDesc(b.box)) parts[k].desc.push(b) }
    }
    anchors.forEach((a, i) => {
      const description = cellText(parts[i].desc, ratio), unit = cellText(parts[i].unit, ratio), priceBits = parts[i].price.filter((b) => Math.abs(mid(b.box) - a.y) < a.h * 0.7), pt = cellText(priceBits.length ? priceBits : parts[i].price, ratio)
      const digits = pt.replace(/[\s,٬،.]/g, ''), unitPrice = /^\d+$/.test(digits) ? Number(digits) : 0
      const doubt = [description.length < 6 && 'شرح خوانده نشد', !unit && 'واحد خوانده نشد', !unitPrice && 'بها خوانده نشد یا خالی است'].filter(Boolean).join('؛ ')
      rows.push({ itemNo: a.no, description, unit, unitPrice, chapter: heads[i], page: pi + 1, doubt })
    })
    }
  })
  if (noText) warnings.push(noText === pages.length ? 'این PDF اسکن (تصویر) است و متنی برای خواندن ندارد؛ فایل اکسل یا PDF متنی همان فهرست را بدهید.' : `${noText.toLocaleString('fa-IR')} صفحه متن ندارد (احتمالاً اسکن است) و خوانده نشد.`)
  if (!cols && noHead) warnings.push('جدولی با ستون‌های «شماره، شرح، واحد، بهای واحد» پیدا نشد.')
  const seen = new Map<string, number>(); for (const r of rows) seen.set(r.itemNo, (seen.get(r.itemNo) ?? 0) + 1)
  for (const r of rows) if ((seen.get(r.itemNo) ?? 0) > 1) r.doubt = [r.doubt, 'شمارهٔ ردیف تکراری است'].filter(Boolean).join('؛ ')
  return { rows, warnings }
}
