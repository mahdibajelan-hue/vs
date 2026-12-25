import type { Material } from '../../types'
import { jalaliToIso } from '../../../../lib/jalali'
import { compareSpecs, contradict, keyText, plain, readSpecs, unitFactor, unitKey, type Specs } from './specs'

export interface MtoRowIn { lineNo?: string; materialCode: string; description?: string; spec?: string; size?: string; rating?: string; unit?: string; qty: number; unitPrice?: number; currency?: string; fxRate?: number; facility?: string; area?: string; pipelineNo?: string; isometricNo?: string; pidNumber?: string; tagNumber?: string; front?: string; usageLocation?: string; needDate?: string | null; groupCode?: string; /** only in the list of the employer */ supplySource?: string; supplyPlace?: string; deliveryDate?: string | null; needsTest?: string }
export type MtoField = keyof MtoRowIn

// ───────────── the sheet: which row holds the titles, which column is what
export const MTO_FIELD_LABEL_FA: Record<MtoField, string> = { lineNo: 'شماره ردیف', materialCode: 'کد کالا', description: 'شرح', groupCode: 'گروه کالا', spec: 'مشخصات فنی', size: 'سایز', rating: 'کلاس فشار', unit: 'واحد', qty: 'مقدار', unitPrice: 'قیمت واحد', currency: 'ارز', fxRate: 'ضریب تبدیل به ریال', facility: 'ایستگاه', area: 'بخش اجرایی', pipelineNo: 'شماره خط', isometricNo: 'ایزومتریک', pidNumber: 'نقشه', tagNumber: 'تگ', front: 'جبهه کاری', usageLocation: 'محل مصرف', needDate: 'تاریخ نیاز', supplySource: 'روش تأمین (انبار یا خرید)', supplyPlace: 'انبار یا محل کالا', deliveryDate: 'تاریخ تحویل کارفرما', needsTest: 'نیاز به تست یا اورهال' }
/** columns that only the list of the employer's goods has */
export const EMPLOYER_ONLY: MtoField[] = ['supplySource', 'supplyPlace', 'deliveryDate', 'needsTest']
const HEADERS: Record<MtoField, string[]> = {
  lineNo: ['ردیف', 'شماره ردیف', 'ردیف پیمان', 'شماره ردیف پیمان', 'شماره قلم', 'item no', 'item', 'row no', 'row', 'no', 'contract line', 'pos'],
  materialCode: ['کد', 'کد کالا', 'شماره کالا', 'کد متریال', 'code', 'material code', 'item code', 'mesc', 'mesc no', 'part no', 'ident code', 'commodity code'], description: ['شرح', 'شرح کالا', 'توضیح', 'نام کالا', 'description', 'desc', 'material description', 'item description'],
  spec: ['مشخصات', 'مشخصات فنی', 'spec', 'specification', 'جنس', 'متریال', 'material', 'grade', 'گرید', 'ضخامت', 'thickness', 'thk', 'wt', 'wall thickness', 'رده', 'sch', 'schedule', 'standard', 'استاندارد', 'end', 'ends', 'facing', 'نوع اتصال'],
  size: ['سایز', 'قطر', 'اندازه', 'size', 'nps', 'dn', 'size inch', 'nominal size', 'od'], rating: ['کلاس', 'کلاس فشار', 'کلاس فشاری', 'rating', 'class', 'pressure class'],
  unit: ['واحد', 'یکا', 'واحد اندازه گیری', 'unit', 'uom', 'units'], qty: ['مقدار', 'تعداد', 'مقدار کل', 'تعداد کل', 'جمع مقدار', 'جمع', 'مقدار پیمان', 'مقدار طراحی', 'qty', 'quantity', 'total qty', 'total quantity', 'q ty', 'net qty'],
  unitPrice: ['قیمت', 'قیمت واحد', 'بهای واحد', 'فی', 'نرخ', 'مبلغ واحد', 'price', 'unit price', 'unit rate', 'rate'], currency: ['ارز', 'نوع ارز', 'واحد پول', 'currency'], fxRate: ['ضریب تبدیل', 'ضریب تبدیل به ریال', 'نرخ ارز', 'نرخ تسعیر', 'fx rate', 'exchange rate'],
  facility: ['ایستگاه', 'تاسیسات', 'facility', 'station', 'unit area', 'سایت'], area: ['بخش', 'بخش اجرایی', 'area', 'ناحیه'], pipelineNo: ['خط', 'شماره خط', 'خط لوله', 'line', 'line no', 'line number', 'pipeline'], isometricNo: ['ایزومتریک', 'ایزو', 'شماره ایزومتریک', 'iso', 'isometric', 'iso no', 'isometric no'],
  pidNumber: ['نقشه', 'شماره نقشه', 'نقشه p&id', 'p&id', 'pid', 'p id', 'drawing', 'drawing no', 'dwg no'], tagNumber: ['تگ', 'شماره تگ', 'tag', 'tag no', 'tag number'], front: ['جبهه', 'جبهه کاری', 'front'], usageLocation: ['محل مصرف', 'محل نصب', 'موقعیت', 'location', 'usage'],
  needDate: ['تاریخ نیاز', 'need date', 'ros date'], groupCode: ['گروه', 'گروه کالا', 'group', 'category', 'دسته'],
  supplySource: ['روش تامین', 'نحوه تامین', 'منبع تامین', 'منبع', 'تامین از', 'source', 'supply source'], supplyPlace: ['انبار', 'نام انبار', 'محل کالا', 'محل نگهداری', 'انبار کارفرما', 'warehouse', 'store', 'stock location'],
  deliveryDate: ['تاریخ تحویل', 'تاریخ تحویل کارفرما', 'تاریخ ارسال', 'موعد تحویل', 'delivery date', 'delivery'], needsTest: ['نیاز به تست', 'تست', 'اورهال', 'نیاز به تست یا اورهال', 'تست و اورهال', 'نیاز به تست اورهال تعمیر', 'test', 'overhaul', 'test required'],
}
const head = (h: unknown) => plain(h).replace(/[^\p{L}\p{N}&]+/gu, ' ').trim()
const LOOKUP = new Map((Object.entries(HEADERS) as [MtoField, string[]][]).flatMap(([k, syn]) => syn.map((s) => [head(s), k] as const)))
const known = (k: MtoField | undefined, employer: boolean) => (k && (employer || !EMPLOYER_ONLY.includes(k)) ? k : null)
const fieldOf = (h: unknown, employer = false): MtoField | null => {
  const x = head(h); if (!x) return null
  const hit = known(LOOKUP.get(x), employer); if (hit) return hit
  if (/کل|total|amount|مبلغ/.test(x) && /قیمت|بها|price|مبلغ|amount/.test(x)) return null // a row total is never the unit price
  let best: MtoField | null = null, len = 2
  for (const [s, k] of LOOKUP) if (s.length > len && known(k, employer) && (x.startsWith(`${s} `) || x.endsWith(` ${s}`))) { best = k; len = s.length }
  return best
}
export type Grid = unknown[][]
/** the row that names the most columns, among the first rows of the sheet (titles and logos often stand above it) */
export function findHeaderRow(g: Grid, employer = false): number {
  let best = 0, score = 0
  for (let i = 0; i < Math.min(g.length, 30); i++) { const n = new Set((g[i] ?? []).map((h) => fieldOf(h, employer)).filter(Boolean)).size; if (n > score) { score = n; best = i } }
  return best
}
/** one field per column; only the specification may be spread over several columns */
export function guessColumns(headers: unknown[], employer = false): (MtoField | null)[] {
  const used = new Set<MtoField>(); const out: (MtoField | null)[] = headers.map(() => null)
  for (const exact of [true, false]) headers.forEach((h, i) => { const k = exact ? known(LOOKUP.get(head(h)), employer) : fieldOf(h, employer); if (out[i] || !k || (k !== 'spec' && used.has(k))) return; out[i] = k; used.add(k) })
  return out
}
/** A number as people type it: Persian digits, 1,200 or 1٬200, decimals with . or ٫ or the hand-written 12/5. NaN when it is not one number. */
export function readNumber(x: unknown): number {
  if (typeof x === 'number') return x
  const t = plain(x).replace(/٬/g, ',').replace(/\s/g, ''); if (!t) return NaN
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ''))
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t)
  if (/^\d+[/,]\d+$/.test(t) && /[۰-۹٠-٩]/.test(String(x))) return Number(t.replace(/[/,]/, '.'))
  return NaN
}
/** Jalali or Gregorian text, or an Excel day number → ISO; null when it is no date */
export function readDate(x: unknown): string | null {
  if (typeof x === 'number') return x > 30000 && x < 70000 ? new Date(Math.round((x - 25569) * 86400000)).toISOString().slice(0, 10) : null
  const m = plain(x).match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/); if (!m) return null
  const [y, mo, d] = m.slice(1).map(Number); if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return y < 1700 ? jalaliToIso(y, mo, d) : `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
const currencyOf = (x: string) => { const s = plain(x).toUpperCase(); return /€|یورو|EUR/.test(s) ? 'EUR' : /\$|دلار|USD/.test(s) ? 'USD' : /درهم|AED/.test(s) ? 'AED' : /یوان|CNY|RMB/.test(s) ? 'CNY' : /ریال|IRR|RIAL/.test(s) ? 'IRR' : s }
export interface ReadResult { rows: (MtoRowIn & { rowNo: number })[]; errors: { row: number; message: string }[]; /** titles, sub-totals and empty rows */ skipped: number; noUnit: number }
/** Turns the sheet into rows with the columns the person confirmed. Every problem row is reported with its number in the file. */
export function readMto(g: Grid, headerRow: number, cols: (MtoField | null)[]): ReadResult {
  const out: ReadResult = { rows: [], errors: [], skipped: 0, noUnit: 0 }
  const names = (g[headerRow] ?? []).map(head)
  for (let i = headerRow + 1; i < g.length; i++) {
    const cell: Partial<Record<MtoField, unknown>> = {}
    cols.forEach((k, c) => {
      if (!k) return
      const v = g[i]?.[c]; if (v == null || String(v).trim() === '') return
      if (k !== 'spec') { cell[k] ??= v; return }
      // a bare «40» under «SCH» means nothing without its title
      const generic = ['مشخصات', 'مشخصات فنی', 'spec', 'specification', 'جنس', 'متریال', 'material', 'grade', 'گرید', 'استاندارد', 'standard'].includes(names[c])
      cell.spec = [cell.spec, generic || !/^[\d./ -]+$/.test(plain(v)) ? String(v).trim() : `${/رده/.test(names[c]) ? 'sch' : /ضخامت|thick|wt/.test(names[c]) ? 'thk' : names[c]} ${String(v).trim()}`].filter(Boolean).join(' ')
    })
    const s = (k: MtoField) => String(cell[k] ?? '').trim()
    const named = s('materialCode') || s('description')
    if (cell.qty == null || !named || /^(?:جمع|مجموع|sub ?total|total)(?:$|[\s:])/.test(plain(named))) { if (named && cell.qty == null && (s('unit') || cell.unitPrice != null)) out.errors.push({ row: i + 1, message: 'مقدار خالی است' }); else out.skipped++; continue }
    const qty = readNumber(cell.qty); if (!(qty >= 0)) { out.errors.push({ row: i + 1, message: `مقدار «${s('qty')}» عدد معتبر نیست` }); continue }
    const price = cell.unitPrice == null ? undefined : readNumber(cell.unitPrice), fx = cell.fxRate == null ? undefined : readNumber(cell.fxRate)
    if (price !== undefined && !(price >= 0)) { out.errors.push({ row: i + 1, message: `قیمت «${s('unitPrice')}» عدد معتبر نیست` }); continue }
    if (fx !== undefined && !(fx > 0)) { out.errors.push({ row: i + 1, message: `ضریب تبدیل «${s('fxRate')}» عدد معتبر نیست` }); continue }
    if (cell.deliveryDate != null && !readDate(cell.deliveryDate)) { out.errors.push({ row: i + 1, message: `تاریخ تحویل «${s('deliveryDate')}» خوانده نشد` }); continue }
    if (cell.needDate != null && !readDate(cell.needDate)) { out.errors.push({ row: i + 1, message: `تاریخ «${s('needDate')}» خوانده نشد` }); continue }
    if (!s('unit')) out.noUnit++
    out.rows.push({ rowNo: i + 1, lineNo: s('lineNo'), materialCode: s('materialCode'), description: s('description'), spec: s('spec'), size: s('size'), rating: s('rating'), unit: s('unit'), qty, unitPrice: price, currency: s('currency') ? currencyOf(s('currency')) : undefined, fxRate: fx, facility: s('facility'), area: s('area'), pipelineNo: s('pipelineNo'), isometricNo: s('isometricNo'), pidNumber: s('pidNumber'), tagNumber: s('tagNumber'), front: s('front'), usageLocation: s('usageLocation'), needDate: cell.needDate == null ? null : readDate(cell.needDate), groupCode: s('groupCode'),
      ...(cols.some((k) => k && EMPLOYER_ONLY.includes(k)) ? { supplySource: s('supplySource'), supplyPlace: s('supplyPlace'), deliveryDate: cell.deliveryDate == null ? null : readDate(cell.deliveryDate), needsTest: s('needsTest') } : {}) })
  }
  return out
}

// ───────────── the contract MTO: new lines are created, differences of known lines become change requests
type Placed = Pick<Material, 'facility' | 'usageLocation' | 'pipelineNo' | 'tagNumber'>
const placeKey = (m: Partial<Placed>) => `${keyText(m.facility)}|${keyText(m.usageLocation || m.pipelineNo || m.tagNumber)}`
const wordsOf = (m: Partial<Pick<Material, 'description' | 'size' | 'rating' | 'spec'>>) => keyText([m.description, m.size, m.rating, m.spec].filter(Boolean).join(' '))
export interface ContractPlan { create: MtoRowIn[]; changes: { material: Material; field: 'contract_qty' | 'unit_price'; from: number; to: number }[]; unchanged: number; /** contract items the file does not mention */ missing: number; errors: { row: number; message: string }[] }
export function planContract(existing: Material[], rows: (MtoRowIn & { rowNo?: number })[]): ContractPlan {
  const plan: ContractPlan = { create: [], changes: [], unchanged: 0, missing: 0, errors: [] }
  const used = new Set<string>(), fresh = new Set<string>()
  const byCode = new Map<string, Material[]>(), byWords = new Map<string, Material[]>()
  const push = (mp: Map<string, Material[]>, k: string, m: Material) => { if (k) mp.set(k, [...(mp.get(k) ?? []), m]) }
  for (const m of existing) { push(byCode, keyText(m.materialCode), m); push(byWords, wordsOf(m), m) }
  rows.forEach((r, i) => {
    const row = r.rowNo ?? i + 1, code = keyText(r.materialCode), words = wordsOf(r), place = placeKey(r), line = keyText(r.lineNo)
    const self = `${code || words}|${line}|${place}`
    if (fresh.has(self)) return void plan.errors.push({ row, message: 'همین کالا با همین شماره ردیف و محل، بالاتر در فایل آمده است' })
    fresh.add(self)
    let hit = (code && byCode.get(code)) || byWords.get(words) || []
    // the same goods on several contract lines: line number first, then place
    for (const f of [(m: Material) => line !== '' && keyText(m.lineNo) === line, (m: Material) => placeKey(m) === place, (m: Material) => wordsOf(m) === words]) if (hit.length > 1) { const x = hit.filter(f); if (x.length) hit = x }
    if (hit.length === 1 && line && keyText(hit[0].lineNo) && keyText(hit[0].lineNo) !== line && placeKey(hit[0]) !== place) hit = [] // another line for another place
    hit = hit.filter((m) => !used.has(m.id))
    if (hit.length > 1) return void plan.errors.push({ row, message: `${hit.length.toLocaleString('fa-IR')} قلم با همین مشخصات در بانک هست؛ شماره ردیف یا محل مصرف را در فایل بنویسید` })
    const m = hit[0]; if (!m) return void plan.create.push(r)
    used.add(m.id)
    const n = plan.changes.length
    if ((m.contractQty ?? 0) !== r.qty) plan.changes.push({ material: m, field: 'contract_qty', from: m.contractQty ?? 0, to: r.qty })
    if (r.unitPrice !== undefined && r.unitPrice !== m.unitPrice) plan.changes.push({ material: m, field: 'unit_price', from: m.unitPrice, to: r.unitPrice })
    if (plan.changes.length === n) plan.unchanged++
  })
  plan.missing = existing.filter((m) => (m.contractQty ?? 0) > 0 && !used.has(m.id)).length
  return plan
}

// ───────────── the design MTO: every row keeps its place; it is joined to the bank by what it is
export interface DesignRow { id: string; materialCode: string; description: string; size: string; rating: string; spec: string; unit: string; qty: number; facility: string; usageLocation: string; pipelineNo: string; tagNumber: string }
/** the same goods written the same way — decisions are taken once for all rows that share it */
export const signature = (r: Pick<DesignRow, 'materialCode' | 'description' | 'size' | 'rating' | 'spec' | 'unit'>): string => `${keyText(r.materialCode)}|${wordsOf(r)}|${unitKey(r.unit)}`
export interface Link { materialId: string; qty: number; /** contract units in one design unit */ factor: number }
export interface Candidate { materialId: string; score: number; notes: string[]; factor: number | null }
export interface Match { links: Link[]; how: 'auto' | 'memory' | null; candidates: Candidate[] }
/** decisions a person took on earlier revisions: signature → item and factor */
export type Memory = Map<string, { materialId: string; factor: number }>

export function matchDesign(rows: DesignRow[], materials: Material[], memory: Memory = new Map()): Map<string, Match> {
  const specs = materials.map((m) => ({ m, s: readSpecs(m), code: keyText(m.materialCode) }))
  const byId = new Map(materials.map((m) => [m.id, m]))
  const cache = new Map<string, { same: { m: Material; factor: number | null; twin: boolean }[]; cand: Candidate[] }>()
  const out = new Map<string, Match>()
  for (const r of rows) {
    const sig = signature(r)
    let c = cache.get(sig)
    if (!c) {
      const s: Specs = readSpecs(r), code = keyText(r.materialCode)
      const cmp = specs.filter((x) => !contradict(s, x.s)).map(({ m, s: t, code: k }) => ({ m, k: compareSpecs(s, t, !!code && code === k), full: compareSpecs(s, t).verdict === 'same', factor: unitFactor(r.unit, m.unit) })).filter((x) => x.k.verdict !== 'no')
      let same = cmp.filter((x) => x.k.verdict === 'same'); if (same.some((x) => x.full)) same = same.filter((x) => x.full)
      c = { same: same.map((x) => ({ m: x.m, factor: x.factor, twin: x.full })), cand: cmp.sort((a, b) => b.k.score - a.k.score).slice(0, 8).map((x) => ({ materialId: x.m.id, score: x.k.score, factor: x.factor, notes: [...x.k.notes, ...(x.factor == null ? [`واحد فرق دارد (${r.unit || '—'} / ${x.m.unit || '—'})؛ ضریب تبدیل لازم است`] : [])] })) }
      cache.set(sig, c)
    }
    const mem = memory.get(sig)
    if (mem && byId.has(mem.materialId)) { out.set(r.id, { links: [{ materialId: mem.materialId, qty: r.qty, factor: mem.factor }], how: 'memory', candidates: c.cand }); continue }
    let hit = c.same
    // the same goods on several contract lines: only the place can tell them apart
    if (hit.length > 1) { const st = keyText(r.facility), at = placeKey(r); const x = hit.filter((h) => placeKey(h.m) === at && at !== '|'); hit = x.length ? x : st ? hit.filter((h) => keyText(h.m.facility) === st) : hit }
    const one = hit.length === 1 && hit[0].factor != null ? hit[0] : null
    out.set(r.id, { links: one ? [{ materialId: one.m.id, qty: r.qty, factor: one.factor! }] : [], how: one ? 'auto' : null, candidates: c.same.length > 1 ? c.cand.map((k) => (c!.same.some((h) => h.m.id === k.materialId) ? { ...k, notes: ['همین کالا در چند ردیف پیمان هست', ...k.notes] } : k)) : c.cand })
  }
  return out
}
/** What a person decided before, when it was the same every time. */
export function buildMemory(old: { sig: string; links: Link[] }[]): Memory {
  const m: Memory = new Map(), bad = new Set<string>()
  for (const { sig, links } of old) {
    if (links.length !== 1) { bad.add(sig); continue }
    const k = m.get(sig), l = links[0]
    if (k && (k.materialId !== l.materialId || k.factor !== l.factor)) bad.add(sig); else m.set(sig, { materialId: l.materialId, factor: l.factor })
  }
  for (const s of bad) m.delete(s)
  return m
}
/** Spreads design rows over several contract lines of the same goods: each line is filled up to its contract quantity, the last takes what is left. */
export function splitAcross(rows: { id: string; qty: number }[], targets: { id: string; contractQty: number; factor: number }[]): Map<string, Link[]> {
  const out = new Map<string, Link[]>(), room = targets.map((t) => t.contractQty / t.factor)
  let k = 0
  for (const r of rows) {
    let left = r.qty; const links: Link[] = []
    while (left > 1e-9) {
      const last = k >= targets.length - 1, take = last ? left : Math.min(left, room[k])
      if (take > 1e-9) { links.push({ materialId: targets[k].id, qty: take, factor: targets[k].factor }); room[k] -= take; left -= take }
      if (!last && room[k] <= 1e-9) k++
    }
    out.set(r.id, links.length ? links : [{ materialId: targets[k].id, qty: 0, factor: targets[k].factor }])
  }
  return out
}
export interface RevisionDiff { sig: string; title: string; unit: string; from: number; to: number }
/** what changed between two revisions of the design, per goods */
export function compareRevisions(a: (Pick<DesignRow, 'description' | 'materialCode' | 'size' | 'unit' | 'qty'> & { sig: string })[], b: typeof a): RevisionDiff[] {
  const m = new Map<string, RevisionDiff>()
  const add = (xs: typeof a, k: 'from' | 'to') => { for (const x of xs) { const d = m.get(x.sig) ?? { sig: x.sig, title: [x.description || x.materialCode, x.size].filter(Boolean).join(' · '), unit: x.unit, from: 0, to: 0 }; d[k] += x.qty; m.set(x.sig, d) } }
  add(a, 'from'); add(b, 'to')
  return [...m.values()].filter((d) => Math.abs(d.from - d.to) > 1e-9).sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from))
}
