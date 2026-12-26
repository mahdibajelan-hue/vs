import { plain } from '../lib/linkSuggest'

/**
 * The words of price-list rows, read by fixed rules: which rows are the same work in another size («family»), which row is a
 * surcharge, on what it is added and under which condition.
 */
export type Kind = 'main' | 'surcharge' | 'deduct'
export type SlotOp = 'eq' | 'max' | 'min' | 'range'
/** a figure inside a row's words: its name (قطر، ضخامت، …), how it bounds (exactly, up to, from) and its value */
export interface Slot { name: string; op: SlotOp; v: number; to?: number }
export interface Family { key: string; slots: Slot[] }

const NAMES: [RegExp, string][] = [
  [/قطر|سایز|اینچ/, 'قطر'], [/ضخامت/, 'ضخامت'], [/عمق/, 'عمق'], [/ارتفاع/, 'ارتفاع'], [/عرض/, 'عرض'], [/طول/, 'طول'], [/وزن/, 'وزن'], [/کلاس/, 'کلاس'], [/فشار/, 'فشار'], [/مقطع|سطح/, 'مقطع'],
  [/ولتاژ|ولت/, 'ولتاژ'], [/ظرفیت|دبی/, 'ظرفیت'], [/فاصله|مسافت/, 'فاصله'], [/قدرت|توان/, 'توان'], [/شیب/, 'شیب'], [/رشته/, 'رشته'],
]
const nameOf = (before: string, after: string): string => {
  // the nearest name before the figure, else the unit that follows it
  let at = -1, name = ''
  for (const [re, n] of NAMES) { const g = new RegExp(re.source, 'g'); let m: RegExpExecArray | null; while ((m = g.exec(before))) if (m.index > at) { at = m.index; name = n } }
  if (name) return name
  return /^ ?(اینچ|")/.test(after) ? 'قطر' : ''
}
/** words that only point («به شرح», punctuation, brackets) do not make another family */
const tidy = (t: string) => t.replace(/[()[\]«»"'،؛:.\-–_/\\*+]/g, ' ').replace(/ (ی|ء) /g, ' ').replace(/\s+/g, ' ').trim()
const NUM = /\d+(?:[./]\d+)?/g
const val = (s: string) => (/^0\/\d+$/.test(s) ? Number(s.replace('/', '.')) : s.includes('/') ? (() => { const [a, b] = s.split('/').map(Number); return b ? a / b : a })() : Number(s))

/** square and cubic units keep no figure of their own, and «10 < S <= 25» is «بیش از 10 تا 25» */
const prep = (title: string) => plain(title).replace(/(\d)[,٬](?=\d{3}\b)/g, '$1').replace(/\b(mm|cm|m)\s?[23]\b/gi, '$1').replace(/m([²³])/gi, 'm')
  .replace(/(\d+(?:\.\d+)?) ?<=? ?s ?<=? ?(\d+(?:\.\d+)?)/gi, 'مقطع بیش از $1 تا $2').replace(/\bs ?>=? ?(\d)/gi, 'مقطع بیش از $1').replace(/\bs ?<=? ?(\d)/gi, 'مقطع تا $1')
export function familyOf(title: string): Family {
  const t = prep(title), slots: Slot[] = []
  const parts: string[] = []; let at = 0
  const ms = [...t.matchAll(NUM)]
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i], before = t.slice(Math.max(0, m.index - 42), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 14)
    parts.push(t.slice(at, m.index), '#'); at = m.index + m[0].length
    const nx = ms[i + 1], between = nx ? t.slice(at, nx.index) : ''
    // «بیش از 8 تا 12»، «از 2 تا 4»، «8 درصد تا 15 درصد»: one range
    if (nx && /^[^\d#]{0,22}(?:تا|الی)(?: و خود)? ?(?:و? ?شامل)? ?$/.test(between) && /(بیش(تر)? از|بالای|از|بزرگ ?تر از)[^\d]{0,16}$/.test(before)) {
      slots.push({ name: nameOf(before, after), op: 'range', v: val(m[0]), to: val(nx[0]) }); parts.push(between, '#'); at = nx.index + nx[0].length; i++; continue
    }
    const op: SlotOp = /(?:^| )(?:تا|حداکثر|کمتر از|کوچک ?تر از)[^\d]{0,24}$/.test(before.slice(-30)) && !/ (?:به|برای) (?:قطر|سایز) ?$/.test(before) ? 'max' : /(بیش(تر)? از|بالای|بزرگ ?تر از|حداقل|از)[^\d]{0,16}$/.test(before.slice(-24)) ? 'min' : 'eq'
    slots.push({ name: nameOf(before, after), op, v: val(m[0]) })
  }
  parts.push(t.slice(at))
  return { key: tidy(parts.join(' ')).replace(/# (?=#)/g, '#'), slots }
}
/** does a value belong to a row with this bound? the lower edge of «up to» rows is the next smaller row, given by the caller */
export const slotText = (s: Slot): string => { const f = (n: number) => n.toLocaleString('fa-IR', { maximumFractionDigits: 3 }); return `${s.name || 'عدد'} ${s.op === 'range' ? `${f(s.v)} تا ${f(s.to!)}` : s.op === 'max' ? `تا ${f(s.v)}` : s.op === 'min' ? `بیش از ${f(s.v)}` : f(s.v)}` }

export const unitKey = (u: string): string => {
  const t = plain(u).toLowerCase()
  return /متر ?مکعب|m3|m³/.test(t) ? 'm3' : /متر ?مربع|m2|m²/.test(t) ? 'm2' : /اینچ ?قطر|inch ?-?dia|dia ?-?inch/.test(t) ? 'dia' : /کیلو ?متر|^km/.test(t) ? 'km' : /متر|^m$/.test(t) ? 'm' : /سر ?جوش|joint/.test(t) ? 'joint' : /کیلو ?گرم|^kg/.test(t) ? 'kg' : /^تن$|^ton/.test(t) ? 'ton' : /دستگاه|عدد|شاخه|مورد|^no\.?$|^set$|سری|مجموعه|اصله|حلقه|نقطه/.test(t) ? 'no' : t
}

const START = /^(?:\d+ ?[-–.] ?)?(اضافه ?بها|کسر ?بها)ء?/
export interface Classified { kind: Kind; /** row numbers it names */ codes: [string, string?][]; /** the words of the rows it is added to */ on: string; condition: string; pct: number | null }
const CUT = / (?:در ?صورتی? ?که|در صورت|هرگاه|چنانچه|بابت|برای|به ازای|به ازا|مطابق|با استفاده|جهت|وقتی|اگر|که در)(?: |$)/
export function classify(description: string, remark = ''): Classified {
  const t = plain(description), head = START.exec(t)
  if (!head) return { kind: 'main', codes: [], on: '', condition: '', pct: null }
  const kind: Kind = /کسر/.test(head[1]) ? 'deduct' : 'surcharge'
  let rest = t.slice(head[0].length).replace(/^(?:ی|یی)?(?= )/, '').trim()
  const codes: [string, string?][] = []
  const pct = /(\d+(?:\.\d+)?) ?(?:%|٪|درصد)/.exec(plain(remark)) ?? /(\d+(?:\.\d+)?) ?(?:%|٪|درصد) ?(?:بهای|قیمت)/.exec(t)
  const ref = /^(?:نسبت )?به (?:بهای |قیمت )?ردیف ?(?:های|ها|هایی)?( شماره ?(?:های)?)? ?/.exec(rest)
  let on = '', condition = rest
  if (ref) {
    rest = rest.slice(ref[0].length)
    const list = /^((?:\d{4,}|[ ،,و]|الی|تا|لغایت|-|–)+)/.exec(rest)
    if (list && /\d{4,}/.test(list[1])) {
      for (const m of list[1].matchAll(/(\d{4,})(?: ?(?:الی|تا|لغایت|-|–) ?(\d{4,}))?/g)) codes.push(m[2] ? [m[1], m[2]] : [m[1]])
      condition = rest.slice(list[1].length).trim()
    } else { const c = CUT.exec(` ${rest}`), i = c ? c.index : rest.search(/[،,(]/); on = (i < 0 ? rest : rest.slice(0, Math.max(0, i - 0))).replace(/[،,]\s*$/, '').trim(); condition = i < 0 ? '' : rest.slice(i).replace(/^[،, ]+/, '').trim() }
  } else for (const m of plain(remark).matchAll(/ردیف(?:های)? ?(\d{4,})/g)) codes.push([m[1]])
  return { kind, codes, on, condition: condition.replace(/^[،,. ]+|[. ]+$/g, ''), pct: pct ? Number(pct[1]) : null }
}

export interface RowLike { itemNo: string; description: string; unit: string; chapterNo?: string; chapter?: string; remark?: string }
const bare = (c: string) => plain(c).replace(/^0+/, '')
const STOP = new Set(['با', 'به', 'از', 'در', 'و', 'یا', 'هر', 'های', 'ها', 'برای', 'این', 'که', 'تا', 'بر', 'روی', 'نوع', 'ردیف', 'مربوط', 'مربوطه', 'فصل', 'است', 'آن', 'اینچ', 'عملیات', 'انواع', 'کلیه'])
/** the words that carry the meaning, without joining letters: «بتن ریزی» and «بتن‌ریزی» are the same */
export const tokens = (t: string): string[] => tidy(plain(t)).split(' ').map((w) => w.replace(/(های|ها|ی|ات)$/, (x) => (w.length - x.length >= 3 ? '' : x))).filter((w) => w.length > 1 && !STOP.has(w))
/**
 * The main rows a surcharge is added to: the numbers it names (also «… تا …»), else the rows of its own chapter whose words are those it
 * names, else — said as a doubt — every main row of its chapter with its unit.
 */
export function parentsOf<T extends RowLike>(row: T, c: Classified, rows: T[], isMain: (r: T) => boolean): { rows: T[]; doubt: string } {
  const mains = rows.filter((r) => r !== row && isMain(r))
  if (c.codes.length) {
    const hit = mains.filter((r) => c.codes.some(([a, b]) => { const x = bare(r.itemNo), y = bare(a); if (!b) return x === y || (y.length >= 5 && x.endsWith(y)); const z = bare(b); return x.length === y.length && x >= y && x <= z }))
    return { rows: hit, doubt: hit.length ? '' : `ردیف ${c.codes[0][0]} در این فهرست نیست` }
  }
  const near = mains.filter((r) => (row.chapterNo ? r.chapterNo === row.chapterNo : r.chapter === row.chapter) || (bare(r.itemNo).length === bare(row.itemNo).length && bare(r.itemNo).slice(0, -3) === bare(row.itemNo).slice(0, -3)))
  if (c.on) {
    const want = tokens(c.on), nums = want.filter((w) => /^\d/.test(w)), text = want.filter((w) => !/^\d/.test(w))
    const hit = near.filter((r) => { const d = ` ${tidy(plain(r.description))} `, joined = d.replace(/ /g, ''); return nums.every((n) => d.includes(` ${n} `)) && text.every((w) => joined.includes(w)) })
    if (hit.length) return { rows: hit, doubt: '' }
  }
  const same = near.filter((r) => unitKey(r.unit) === unitKey(row.unit))
  return { rows: same, doubt: same.length ? 'ردیف اصلی در متن نیامده؛ همهٔ ردیف‌های هم‌واحد همین فصل فرض شد' : 'ردیف اصلی پیدا نشد' }
}
