import type { ParsedBook } from '../lib/priceBookImport'
import { plain } from '../lib/linkSuggest'
import type { PdfRow } from './pdfTable'
import { classify, parentsOf, unitKey, type Kind } from './words'

/** One row of the shared reference. `parents`: the main rows a surcharge is added to; `condition`: when it is paid. */
export interface LibItem { id?: string; sort: number; itemNo: string; spec: string; chapter: string; chapterNo: string; description: string; unit: string; unitPrice: number; starred: boolean; kind: Kind; parents: string[]; surchargePct: number | null; condition: string; doubt: string }
export interface Draft { title: string; discipline: string; year: number | null; items: LibItem[]; warnings: string[] }

type Raw = Pick<LibItem, 'itemNo' | 'spec' | 'chapter' | 'chapterNo' | 'description' | 'unit' | 'unitPrice' | 'starred' | 'doubt'> & { remark: string; pct: number | null }
/** what each row is: a row of its own, or an addition to others — read from its words, every guess said as a doubt */
export function build(raw: Raw[]): LibItem[] {
  const kinds = new Map(raw.map((r) => [r, classify(r.description, r.remark)]))
  const isMain = (r: Raw) => kinds.get(r)!.kind === 'main'
  return raw.map((r, i) => {
    const c = kinds.get(r)!, base = { sort: i + 1, itemNo: r.itemNo, spec: r.spec, chapter: r.chapter, chapterNo: r.chapterNo, description: r.description, unit: r.unit, unitPrice: r.unitPrice, starred: r.starred }
    if (c.kind === 'main') return { ...base, kind: 'main' as const, parents: [], surchargePct: null, condition: '', doubt: r.doubt }
    const p = parentsOf(r, c, raw, isMain)
    // one parent with a price: the share of its price, when the list does not say it
    const one = p.rows.length === 1 && !p.doubt ? p.rows[0] : null
    const pct = c.pct ?? r.pct ?? (one && one.unitPrice > 0 && r.unitPrice > 0 && unitKey(one.unit) === unitKey(r.unit) ? Math.round((r.unitPrice / one.unitPrice) * 10000) / 100 : null)
    return { ...base, kind: c.kind, parents: [...new Set(p.rows.map((x) => x.itemNo))], surchargePct: pct, condition: c.condition, doubt: [r.doubt, p.doubt].filter(Boolean).join('؛ ') }
  })
}
const chapterNo = (c: string) => /(?:^|فصل )\s*(\d{1,2})\s*[-–]/.exec(plain(c))?.[1] ?? ''
export function draftOfWorkbook(b: ParsedBook): Draft {
  // the same number twice with other words (an estimate splits a row by place): the first one stands
  return { title: b.title, discipline: b.discipline, year: b.year, warnings: b.warnings.filter((w) => !/جمع محاسبه‌شده/.test(w)), items: build(b.items.map((i) => ({ itemNo: i.itemNo, spec: i.spec, chapter: i.chapter, chapterNo: i.chapterNo, description: i.description, unit: i.unit, unitPrice: i.unitPrice, starred: i.starred, remark: i.remark, pct: i.parentItemNo ? i.surchargePct : null, doubt: [!i.unit && 'واحد خالی است', !(i.unitPrice > 0) && 'بها خالی است'].filter(Boolean).join('؛ ') }))) }
}
export function draftOfPdf(rows: PdfRow[], fileName: string, warnings: string[] = []): Draft {
  const name = plain(fileName.replace(/\.pdf$/i, '')), seen = new Set<string>()
  return { title: fileName.replace(/\.pdf$/i, ''), discipline: '', year: Number(/(?:13|14)\d\d/.exec(name)?.[0]) || null, warnings, items: build(rows.filter((r) => !seen.has(r.itemNo) && seen.add(r.itemNo)).map((r) => ({ itemNo: r.itemNo, spec: '', chapter: r.chapter, chapterNo: chapterNo(r.chapter), description: r.description, unit: r.unit, unitPrice: r.unitPrice, starred: false, remark: '', pct: null, doubt: r.doubt }))) }
}

export interface Change { kind: 'price' | 'text' | 'unit' | 'new' | 'gone' | 'same'; now?: LibItem; before?: LibItem }
const key = (i: Pick<LibItem, 'itemNo' | 'spec'>) => `${plain(i.itemNo).replace(/^0+/, '')}|${plain(i.spec)}`
const say = (t: string) => plain(t).replace(/[\s()،,.؛:\-–"«»]/g, '')
/** the new year beside the last one: most rows only change their price; another text, unit, new and removed rows are for a person to see */
export function compare(before: LibItem[], now: LibItem[]): Change[] {
  const old = new Map(before.map((i) => [key(i), i])), out: Change[] = []
  for (const n of now) {
    const b = old.get(key(n)); if (!b) { out.push({ kind: 'new', now: n }); continue }
    old.delete(key(n))
    out.push({ kind: unitKey(b.unit) !== unitKey(n.unit) ? 'unit' : say(b.description) !== say(n.description) ? 'text' : b.unitPrice !== n.unitPrice ? 'price' : 'same', now: n, before: b })
  }
  for (const b of old.values()) out.push({ kind: 'gone', before: b })
  return out
}
