/**
 * Reads an inspection and test plan out of a workbook: which sheet, which columns, which rows are stages and which are points.
 * It proposes; the person sees the table, corrects it and saves it. What it could not read is said in `notes`, never guessed.
 */
export interface ItpPoint {
  /** the stage of making the point belongs to; the points of one stage may run side by side */
  stage: string; stageTitle: string
  no: string; title: string; procedure: string; reference: string; criteria: string; frequency: string; remarks: string
  /** what each side does: M the maker, C the client or consultant, T the third party. One code, or several with «/» */
  m: string; c: string; t: string
  /** names of the papers the contractor must attach to the request */
  papers: string[]
  /** «Release Note» itself, and the Final Book that is closed after it: they hold nothing back */
  release: boolean
}
export interface ParsedItp { sheet: string; title: string; /** «Manufacturer: …» on the sheet: the plan of one factory */ maker: string; docNo: string; rev: string; standard: string; points: ItpPoint[]; notes: string[] }
/** `merges`: the joined cells, as the workbook keeps them (zero based, both ends included) */
export interface Merge { s: { r: number; c: number }; e: { r: number; c: number } }
export interface SheetRows { name: string; rows: unknown[][]; merges?: Merge[] }

const text = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()
/** «1-1», «13..1», «۲‐۳» are the same kind of number: 1.1, 13.1, 2.3 */
export function itemNo(v: unknown): string {
  const s = text(v).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776)).replace(/[\s\-‐‑–—_/]+/g, '.').replace(/\.{2,}/g, '.').replace(/^\.|\.$/g, '')
  return /^\d+(\.\d+[a-z]?)*$/i.test(s) || /^[A-Z]$/.test(s) ? s : ''
}
/** the letters in the order of their weight; W/SW: a spot witness is a witness of a part */
const ORDER = ['H', 'W', 'SW', 'A', 'R', 'M']
/** null: the cell is words, not a code. '' : nothing asked of this side */
export function itpCode(v: unknown): string | null {
  const s = text(v).toUpperCase()
  if (!s || /^[\s.…\-–—*]+$/.test(s)) return ''
  if (!/^(SW|[HWRAM])([\s,،&+/\\.-]*(SW|[HWRAM]))*$/.test(s)) return null
  const has = new Set(s.match(/SW|[HWRAM]/g))
  return ORDER.filter((x) => has.has(x)).join('/')
}

const HEAD: Record<'no' | 'title' | 'procedure' | 'reference' | 'criteria' | 'frequency' | 'codes' | 'remarks', RegExp> = {
  no: /^(item|no\.?|row|ردیف|بند)/i, title: /activit|description|^test|شرح|فعالیت/i, procedure: /procedure|دستورالعمل/i, reference: /reference|ref\.? ?(doc|std|standard)|مرجع/i, criteria: /accept|criteria|پذیرش/i,
  frequency: /frequen|extent|میزان|تناوب/i, codes: /inspection (activit|stage|point|code)|نقاط بازرسی/i, remarks: /remark|note|توضیح|ملاحظات/i,
}
type Col = keyof typeof HEAD
type Side = 'm' | 'c' | 't'
interface Layout { from: number; col: Partial<Record<Col, number>>; end: Partial<Record<Col, number>>; side: Partial<Record<Side, number>> }

/** the row that names the columns, and the M / C / T row under it */
export function layoutOf(rows: unknown[][]): Layout | null {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cells = (rows[i] ?? []).map(text), col: Layout['col'] = {}
    // «Inspection Activities» holds the word activity too: the codes are looked for first
    const taken = new Set<number>()
    for (const k of ['codes', 'no', 'procedure', 'reference', 'criteria', 'frequency', 'remarks', 'title'] as Col[]) { const j = cells.findIndex((c, x) => c && !taken.has(x) && HEAD[k].test(c)); if (j >= 0) { col[k] = j; taken.add(j) } }
    if (col.no == null || col.title == null) continue
    for (const r of [i + 1, i, i + 2]) {
      const row = (rows[r] ?? []).map((c) => text(c).toUpperCase()), side: Layout['side'] = {}
      const at = (re: RegExp) => { const j = row.findIndex((c, x) => x > col.no! && re.test(c)); return j < 0 ? undefined : j }
      side.m = at(/^(M|MANUFACTURER.*|MAKER|VENDOR|سازنده)$/); side.c = at(/^(C|CLIENT|CONSULTANT|PURCHASER|کارفرما|مشاور)$/); side.t = at(/^(T|TPI|TPA|CLIENT ?\/ ?TPI|THIRD.*|بازرس.*)$/)
      if (side.m == null || (side.c == null && side.t == null)) continue
      const starts = [...Object.values(col), ...Object.values(side)].filter((x): x is number => x != null).sort((a, b) => a - b), end: Layout['end'] = {}
      for (const k of Object.keys(col) as Col[]) end[k] = starts.find((x) => x > col[k]!) ?? col[k]! + 1
      return { from: Math.max(i, r) + 1, col, end, side }
    }
  }
  return null
}

const join = (a: string, b: string) => (!b || a.includes(b) ? a : a ? `${a} ${b}` : b)
const FIELDS = ['procedure', 'reference', 'criteria', 'frequency', 'remarks'] as const

export function parseItpRows(rows: unknown[][], L: Layout, merges: Merge[] = []): { points: ItpPoint[]; notes: string[] } {
  const points: ItpPoint[] = [], notes: string[] = [], stages = new Map<string, string>(), words = new Set<string>(), borrowed: string[] = []
  let last: ItpPoint | null = null, lastNo = '', group = '', head = '', phase = '', fresh = false, shift = 0, high = 0
  // a code joined over several numbered rows belongs to each of them
  const above = (r: number, c: number) => { const m = merges.find((x) => x.s.c <= c && x.e.c >= c && x.s.r < r && x.e.r >= r); return m ? rows[m.s.r]?.[m.s.c] : '' }
  const cell = (r: unknown[], k: Col) => { const c = L.col[k]; if (c == null) return ''; let s = ''; for (let j = c; j < L.end[k]!; j++) s = join(s, text(r[j])); return s }
  for (let i = L.from; i < rows.length; i++) {
    const r = rows[i]
    const parts: string[] = []; for (let j = L.col.title!; j < L.end.title!; j++) parts.push(text(r?.[j]))
    const f = Object.fromEntries(FIELDS.map((k) => [k, cell(r ?? [], k)])) as Record<(typeof FIELDS)[number], string>
    let no = itemNo(r?.[L.col.no!])
    const code: Record<Side, string> = { m: '', c: '', t: '' }
    for (const k of ['m', 'c', 't'] as Side[]) {
      const at = L.side[k], raw = at == null ? '' : text(r?.[at]) || (no ? above(i, at) : ''), v = itpCode(raw)
      if (v == null) { f.remarks = join(f.remarks, text(raw)); words.add(text(raw)) } else code[k] = v
    }
    const title = parts.filter(Boolean).join(' — '), coded = !!(code.m || code.c || code.t)
    const wide = merges.find((m) => m.s.r === i && m.e.r === i && m.e.c - m.s.c >= 4)
    if (!no && !coded && wide) {
      // a line across the whole table names the phase the next rows belong to
      phase = text(r?.[wide.s.c]); fresh = true; last = null; group = ''; head = ''
      continue
    }
    if (!title && !coded && !no && FIELDS.every((k) => !f[k])) continue
    if (/^(legend|abbreviation|note ?\d*\s*:|h\s*[:=])/i.test(title) && !no && !coded) break
    if (no) {
      // a second table that counts from 1 again goes on from the first
      const top = Number(no.split('.')[0])
      if (fresh && top + shift <= high && points.some((p) => p.no === no)) { shift = high; notes.push(`شماره‌گذاری از «${phase}» دوباره از ۱ آغاز شده بود و از ${high + 1} ادامه یافت`) }
      if (shift && top) no = [top + shift, ...no.split('.').slice(1)].join('.')
      high = Math.max(high, top + shift || 0); fresh = false
    }
    if (!coded && no && title && Object.values(f).every((x) => !x || x === f.remarks)) {
      // a heading: «5  FINAL INSPECTION»; one below another heading («5.4 …») names a group
      const top = no.split('.')[0]
      if (no === top) { stages.set(top, phase ? `${phase} — ${title}` : title); head = '' } else head = title
      last = null; lastNo = no; group = ''
      continue
    }
    if (!coded && !no) {
      // the rest of the row above, written on lines of its own
      if (last) { if (title) last.title = join(last.title, title); for (const k of FIELDS) if (f[k]) last[k] = join(last[k], f[k]) }
      else if (title && lastNo) { const top = lastNo.split('.')[0]; if (stages.has(top) && lastNo === top) stages.set(top, join(stages.get(top)!, title)) }
      continue
    }
    if (parts.length > 1 && parts[0]) group = parts[0]
    else if (no) group = ''
    // under one activity joined over several rows, the row's own words stand in the next column
    let own = title
    if (!own) for (const k of ['reference', 'procedure', 'criteria'] as const) if (f[k]) { own = f[k]; f[k] = ''; borrowed.push(k); break }
    const full = parts.length > 1 && !parts[0] && group && title ? `${group} — ${title}` : own
    let n = no
    if (!n) { let k = 2; while (points.some((p) => p.no === `${lastNo}/${k}`)) k++; n = `${lastNo || points.length + 1}/${k}` } else lastNo = no
    if (points.some((p) => p.no === n)) { let k = 2; while (points.some((p) => p.no === `${n}/${k}`)) k++; notes.push(`شمارهٔ ${n} تکراری بود و ${n}/${k} شد`); n = `${n}/${k}` }
    const top = n.split(/[./]/)[0]
    const under = n.includes('.')
    if (!stages.has(top)) stages.set(top, phase ? `${phase} — ${full}` : full)
    last = { stage: top, stageTitle: '', no: n, title: under && head && n.split('.').length > 2 ? `${head} — ${full}` : full, ...f, ...code, papers: [], release: /release note|\bIRN\b|^final (data ?)?book\b/i.test(full) && !/pack|ship/i.test(full) }
    points.push(last)
  }
  for (const p of points) p.stageTitle = stages.get(p.stage) ?? p.title
  if (words.size) notes.push(`در ستون نقاط بازرسی به‌جای کد متن آمده و به ملاحظات رفت: ${[...words].slice(0, 5).join('، ')}`)
  if (borrowed.length) notes.push(`${borrowed.length} ردیف در ستون فعالیت عنوان نداشت و عنوان آن از ستون کناری برداشته شد`)
  const bare = points.filter((p) => !p.c && !p.t), noT = points.filter((p) => p.c && !p.t)
  if (bare.length) notes.push(`${bare.length} ایستگاه برای مشاور و بازرس کدی ندارد و در برنامه کنترل نمی‌شود: ${bare.slice(0, 6).map((p) => p.no).join('، ')}${bare.length > 6 ? ' …' : ''}`)
  if (noT.length) notes.push(`ستون بازرس (T) در ${noT.length} ایستگاه خالی یا «…» است؛ اگر بازرس باید حاضر باشد کد آن را بنویسید`)
  if (points.some((p) => [p.m, p.c, p.t].some((x) => x.split('/').includes('SW')))) notes.push('کد SW در برگهٔ تعاریف نیامده است؛ مانند Witness رفتار می‌کند. اگر منظور دیگری است، کد را عوض کنید')
  return { points, notes }
}

const after = (s: string, re: RegExp) => { const m = s.match(re); return m ? text(m[1]) : '' }
/** every plan in the workbook: a file may hold one sheet for each kind of the goods */
export function parseItp(sheets: SheetRows[], fileName = ''): ParsedItp[] {
  const cover = sheets.find((s) => /title|cover|جلد/i.test(s.name))?.rows.map((r) => (r ?? []).map(text).filter(Boolean).join(' ')).filter(Boolean) ?? []
  const std = cover.findIndex((l) => /reference standard/i.test(l)), until = cover.findIndex((l, i) => i > std && /^project/i.test(l))
  const covStd = std < 0 ? '' : join(after(cover[std], /:\s*(.*)$/), cover.slice(std + 1, until < 0 ? std + 1 : until).join('، '))
  const out: ParsedItp[] = []
  for (const s of sheets) {
    const L = layoutOf(s.rows)
    if (!L) continue
    const { points, notes } = parseItpRows(s.rows, L, s.merges)
    if (!points.length) continue
    const top = s.rows.slice(0, L.from).flat().map(text).filter(Boolean)
    const pick = (re: RegExp) => top.map((c) => after(c, re)).find(Boolean) ?? ''
    const rev = pick(/^rev(?:ision)?\.?\s*(?:no\.?)?\s*:?\s*([\w.]+)$/i), named = after(fileName, /rev[\s._-]*(\d+)/i)
    if (named && rev && named !== rev) notes.unshift(`در نام فایل ویرایش ${named} آمده ولی داخل فایل ویرایش ${rev} نوشته شده است؛ شمارهٔ درست را وارد کنید`)
    out.push({ sheet: s.name, maker: pick(/^(?:manufacturer|factory|سازنده|کارخانه)\s*:\s*(.+)$/i), title: pick(/equipment description\s*:?\s*(.+)$/i) || cover[2] || s.name, docNo: pick(/^doc(?:ument)?\.? ?no\.?\s*:?\s*(.+)$/i), rev, standard: pick(/reference standard[^:]*:\s*(.+)$/i) || covStd, points, notes })
  }
  return out
}

/** Excel file → sheets as they are shown, so «1.10» stays 1.10 */
export async function readItpFile(file: File): Promise<ParsedItp[]> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  return parseItp(wb.SheetNames.map((name) => ({ name, merges: wb.Sheets[name]['!merges'], rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', raw: false, blankrows: true }) })), file.name)
}
