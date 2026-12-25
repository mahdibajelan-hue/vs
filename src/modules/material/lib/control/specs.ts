/**
 * Reads the technical identity of a commodity out of the way people write it (Persian or English), so that two lists that do not share
 * a code can be compared: kind, size, class, schedule / thickness, grade, ends, manufacture. It only says «same» when nothing contradicts and nothing is missing.
 */
export interface Specs {
  type: string | null; size: string | null; /** the size was written plainly (6", DN150), not guessed from a bare number that can be either */ sizeSure: boolean
  cls: string | null; wall: string | null; len: string | null; grade: string[]; family: string | null; face: string | null; conn: string | null; build: string | null
  /** words and numbers that were not understood; two items that differ here are never joined without a person */ rest: string[]
  text: string
}
export interface SpecSource { description?: string; size?: string; spec?: string; rating?: string }

const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩'
/** one spelling for digits, Arabic letters, half spaces, inch marks, fractions and the times sign */
export function plain(s: unknown): string {
  return String(s ?? '').replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/[٠-٩]/g, (d) => String(AR.indexOf(d))).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه').replace(/[أإآ]/g, 'ا')
    .replace(/[\u064b-\u0652\u0654\u0640]/g, '').replace(/[\u200c\u200f\u200e\u00a0]/g, ' ').replace(/٫/g, '.').replace(/[”“″‟]|''|’’/g, '"').replace(/[×✕]/g, 'x')
    .replace(/(\d)?\s*([½¼¾])/g, (_, a: string | undefined, f: string) => `${a ? `${a} ` : ''}${{ '½': '1/2', '¼': '1/4', '¾': '3/4' }[f]}`)
    .toLowerCase().replace(/\s+/g, ' ').trim()
}
export const keyText = (s: unknown): string => plain(s).replace(/[^\p{L}\p{N}./"#]+/gu, ' ').trim()

// the first that fits wins, so the more specific one stands first; `w` turns a Persian word into one that also accepts a space inside
const TYPES: [string, RegExp][] = [
  ['spectacle', /spectacle(?: blind)?|figure 8|عینکی/g], ['spacer', /paddle (?:blind|spacer)|spacer ring|spade/g],
  ['valve:gate', /gate valve|valve,? gate|شیر (?:الات )?(?:کشویی|دروازه ای)/g], ['valve:globe', /globe valve|valve,? globe|شیر (?:کروی|بشقابی)/g], ['valve:ball', /ball valve|valve,? ball|شیر توپی/g],
  ['valve:check', /(?:check|non return) valve|valve,? check|شیر (?:یک ?طرفه|خودکار)/g], ['valve:butterfly', /butterfly valve|valve,? butterfly|شیر پروانه ای/g], ['valve:plug', /plug valve|valve,? plug|شیر سماوری/g],
  ['valve:needle', /needle valve|valve,? needle|شیر سوزنی/g], ['valve:relief', /(?:relief|safety) valve|شیر (?:اطمینان|تخلیه فشار)/g], ['valve:control', /control valve|شیر کنترل(?:ی)?/g], ['valve', /valve|شیر(?:الات)?(?![\p{L}])/gu],
  ['stud', /stud ?bolts?|studs?|استاد ?بولت|پیچ دو سر دنده/g],
  ['flange:blind', /blind flange|flange,? blind|(?:فلنج|فلانج) کور/g], ['flange:wn', /(?:weld(?:ing)? neck|w\.?n\.?) flange|flange,? ?(?:weld(?:ing)? neck|w\.?n\b\.?)|(?:فلنج|فلانج) (?:گلودار|گردن ?دار|گلو جوشی)/g], ['flange:so', /(?:slip on|s\.?o\.?) flange|flange,? ?(?:slip on|s\.?o\b\.?)|(?:فلنج|فلانج) اسلیپ ?ان/g],
  ['flange:sw', /(?:socket weld|sw) flange|flange,? ?(?:socket weld|sw\b)/g], ['flange:thd', /threaded flange|flange,? threaded|(?:فلنج|فلانج) (?:دنده ای|رزوه ای)/g],
  ['sleeve', /(?:heat )?shrink(?:able)? ?sleeves?|(?:شیرینک|حرارتی) ?(?:اسلیو|غلاف)|(?:اسلیو|غلاف) ?(?:شیرینک|حرارتی)/g], ['gasket', /gaskets?|گسکت|واشر (?:اب ?بندی|فلنج)|واشر(?= +spw)/g], ['insulating', /insulat(?:ing|ion) (?:joint|kit|gasket)|اتصال عایقی|مفصل عایقی/g], ['flange', /flanges?|فلنج|فلانج/g],
  ['bolt', /(?:hex |machine )?bolts?|پیچ/g], ['nut', /(?:hex )?nuts?|مهره/g], ['washer', /washers?|واشر/g],
  ['elbow:45', /45 ?(?:deg(?:ree)?s?|°|درجه)?\.? ?(?:l\.?r\.? |s\.?r\.? )?(?:elbow|elb|زانو(?:یی)?)|(?:elbow|elb|زانو(?:یی)?),? ?45 ?(?:deg(?:ree)?s?|°|درجه)?/g], ['elbow:90', /90 ?(?:deg(?:ree)?s?|°|درجه)?\.? ?(?:l\.?r\.? |s\.?r\.? )?(?:elbow|elb|زانو(?:یی)?)|(?:elbow|elb|زانو(?:یی)?),? ?90 ?(?:deg(?:ree)?s?|°|درجه)?/g], ['elbow', /elbow|elb\b|زانو(?:یی)?/g],
  ['bend', /(?:hot |cold )?bends?|خم/g], ['tee', /(?:equal |reducing |red\.? |barred |straight )?tees?(?![a-z])(?:,? (?:equal|reducing|barred|straight))?|سه ?راه(?:ی)?(?: (?:مساوی|تبدیل(?:ی)?|نامساوی))?/g],
  ['reducer:ecc', /ecc(?:entric|\.)? ?reducer|reducer,? ?ecc(?:entric|\.)?|(?:تبدیل|کاهنده) (?:خارج از مرکز|غیر هم ?مرکز)/g], ['reducer:con', /con(?:c|centric|\.)*\.? ?reducer|reducer,? ?conc?(?:entric|\.)?|(?:تبدیل|کاهنده) هم ?مرکز/g], ['reducer', /reducers?|تبدیل|کاهنده/g],
  ['olet:weld', /weld ?olet|ولدولت/g], ['olet:sock', /sock(?:et)? ?olet|ساکولت/g], ['olet:thread', /thread ?olet|تردولت/g], ['nipple', /nipples?|نیپل/g], ['coupling', /couplings?|کوپلینگ|بوشن/g], ['union', /unions?|مهره ماسوره/g], ['cap', /(?:end )?caps?(?![a-z])|کپ(?![\p{L}])|درپوش/gu],
  ['plug', /plugs?/g], ['transmitter', /transmitters?|ترانسمیتر/g], ['gauge', /gauges?|گیج/g], ['strainer', /strainers?|صافی/g], ['cable', /cables?|کابل/g], ['electrode', /electrodes?|welding rod|الکترود/g],
  ['plate', /plates?|sheets?|ورق/g], ['pipe', /(?:line ?)?pipes?|لوله/g],
]
const NPS: Record<string, number> = { 6: .125, 8: .25, 10: .375, 15: .5, 20: .75, 25: 1, 32: 1.25, 40: 1.5, 50: 2, 65: 2.5, 80: 3, 90: 3.5, 100: 4, 125: 5, 150: 6, 200: 8, 250: 10, 300: 12, 350: 14, 400: 16, 450: 18, 500: 20, 550: 22, 600: 24, 650: 26, 700: 28, 750: 30, 800: 32, 850: 34, 900: 36, 950: 38, 1000: 40, 1050: 42, 1100: 44, 1150: 46, 1200: 48, 1300: 52, 1400: 56, 1500: 60 }
const N = String.raw`\d+(?:[ -]\d+\/\d+|\/\d+|\.\d+)?`, U = String.raw`(?:"|inch(?:es)?|in(?![a-z])|اینچ)`
const val = (s: string): number => { let t = 0; for (const p of s.trim().split(/[ -]/)) { const [a, b] = p.split('/').map(Number); t += b ? a / b : a } return t }
const inch = (n: number) => String(Math.round(n * 1000) / 1000)
const sizeOf = (ns: number[]) => [...new Set(ns.map(inch))].sort((a, b) => Number(b) - Number(a)).join('x')

function readSize(t: string): { size: string | null; rest: string; sure: boolean } {
  let size: string | null = null
  const cut = (re: RegExp, f: (m: string[]) => number[]) => { t = t.replace(re, (...m) => { const ns = f(m as string[]); if (size == null) { size = sizeOf(ns); return ' ' } return sizeOf(ns) === size ? ' ' : m[0] }) }
  cut(/(?<![a-z])dn ?-?(\d+)(?: ?x ?(?:dn ?)?(\d+)(?! ?mm))?/g, (m) => [m[1], m[2]].filter(Boolean).map((x) => NPS[x] ?? Number(x) / 25))
  if (size == null) cut(/(?<![a-z])nps ?(\d+(?:\.\d+|[ -]\d+\/\d+|\/\d+)?)/g, (m) => [val(m[1])])
  if (size == null) cut(new RegExp(`(?<![\\d./])(${N}) ?${U}? ?x ?(${N}) ?${U}`, 'g'), (m) => [val(m[1]), val(m[2])])
  cut(new RegExp(`(?<![\\d./])(${N}) ?${U}`, 'g'), (m) => [val(m[1])])
  return { size, rest: t, sure: size != null }
}
/** a size column often holds a bare number: 6 is inches, 150 is DN; 15, 20, 25, 32, 40 can be either and are not trusted */
function readSizeCell(cell: string): { size: string | null; sure: boolean } {
  const r = readSize(plain(cell)); if (r.size != null) return r
  const m = plain(cell).match(new RegExp(`^(${N})(?: ?x ?(${N}))?$`)); if (!m) return { size: null, sure: false }
  const ns = [m[1], m[2]].filter(Boolean).map(val), dn = ns.every((x) => NPS[x] != null) && ns.some((x) => x >= 50 && ![52, 56, 60].includes(x))
  return { size: sizeOf(dn ? ns.map((x) => NPS[x]) : ns), sure: dn || !ns.some((x) => [15, 20, 25, 32, 40].includes(x)) }
}
/** trade words that Persian and English lists write differently, brought to one word before anything else is read */
const SAME: [RegExp, string][] = [
  [/spiral ?-?wound|(?<![a-z])sp\.? ?w(?:d|ound)?(?![a-z])|اسپیرال(?: ?وند| ?وانده)?/g, ' spw '], [/graphite|گرافیت(?:ی)?/g, ' graphite '],
  [/(?:w\/|with|c\/w|با) ?(?:2|two|دو) ?(?:heavy )?(?:hex )?(?:nuts?|مهره)/g, ' 2nut '], [/(?:پلی ?اتیلن ?)?(?:3|سه) ?لایه(?: ?پلی ?اتیلن)?|3 ?-?lpe|(?:3|three) ?-?layer(?: ?(?:pe|polyethylene))?/g, ' 3lpe '],
  [/شعاع ?بلند/g, ' long radius '], [/شعاع ?کوتاه/g, ' short radius '],
]
const STOP = new Set('body بدنه x of for and with the type acc to as per from in from no size dia od nominal steel material end ends ansi asme astm api از با و برای نوع مطابق طبق در به جنس فولاد فولادی سایز قطر کلاس استاندارد صنعتی از'.split(' '))
const GRADES: RegExp[] = [/(?<![a-z\d])(?:astm ?)?a ?-?(?:105n?|106|53|193|194|182|216|234|333|350|351|352|420|516|672|694|860)(?![\d])(?:[ -]*(?:gr(?:ade)?\.? ?)?(?:b7m?|b8m?|2hm?|wpl ?6|wphy ?-?\d+|wpb|wcb|wcc|lcb|lcc|lf ?2|lf ?3|f ?\d+l?|cf8m?|[abc6]|70|60)(?![a-z\d]))?/g,
  /(?<![a-z\d])(?:api ?)?5l ?-?(?:gr(?:ade)?\.? ?)?(?:x ?-?\d{2}|b(?![a-z]))m?(?:[ -]?psl ?-?[12])?/g, /(?<![a-z\d])(?:l\d{3}|x ?-?(?:42|46|52|56|60|65|70|80))(?!\d)m?(?:[ -]?psl ?-?[12])?/g, /(?<![a-z\d])(?:ss|aisi|tp|استیل) ?-?(?:304|316|321|347)l?/g, /(?<![a-z\d])(?:wphy ?-?\d+|wpb|wpl ?6|wcb|lcb|lcc|cf8m?|b7m?|2hm?|f\d\dl?)(?![a-z\d])/g]
const canon = (g: string) => { const s = g.replace(/astm|api|aisi|grade|gr\.?|استیل|[ .-]/g, ''); const x = s.match(/x(\d{2})/); if (x) return `x${x[1]}${/psl2/.test(s) ? 'psl2' : /psl1/.test(s) ? 'psl1' : ''}`; return s.replace(/^(?:ss|tp)(?=3)/, 'ss') }

export function readSpecs(src: SpecSource): Specs {
  const text = keyText([src.description, src.size, src.rating, src.spec].filter(Boolean).join(' '))
  let t = ` ${plain([src.description, src.spec].filter(Boolean).join(' ; '))} `.replace(/(اینچ|") ?(?:در|به) ?(?=\d)/g, '$1 x ')
  for (const [re, w] of SAME) t = t.replace(re, w)
  const take = (re: RegExp): string[] | null => { let hit: string[] | null = null; t = t.replace(re, (...m) => { if (hit) return m[0]; hit = m.slice(0, -2).map((x) => (typeof x === 'string' ? x : '')); return ' ' }); return hit }
  const drop = (re: RegExp) => { const had = t.search(re) >= 0; t = t.replace(re, ' '); return had }
  // grades first: «api 5l x65», «a182 f11» would otherwise read as sizes or classes
  const grade = new Set<string>()
  for (const re of GRADES) t = t.replace(re, (m) => { grade.add(canon(m)); return ' ' })
  // class
  const pick = (m: string[] | null) => m && (m.slice(1).find(Boolean) ?? null)
  const CLS = /(?<![a-z])(?:class|cl|rating|ansi)\.? ?#? ?(\d{3,4})(?!\d)(?: ?(?:#|lbs?))?|کلاس (?:فشاری )?(\d{3,4})(?!\d)|(?<![\d.])(\d{3,4}) ?(?:#|lbs?(?![a-z]))|# ?(\d{3,4})(?!\d)/g, PN = /(?<![a-z])pn ?-?(\d+(?:\.\d+)?)/g
  let cls = pick(take(CLS)); if (cls) { t = t.replace(CLS, (...m) => (pick(m.slice(0, -2) as string[]) === cls ? ' ' : m[0])) } else { const p = take(PN); cls = p ? `pn${p[1]}` : null }
  if (src.rating) { const r = plain(src.rating); const c = r.match(/^(?:class|cl|کلاس|ansi)?\.? ?#? ?(\d{3,4}) ?(?:#|lbs?)?$/)?.[1] ?? (r.match(/^pn ?-?(\d+)/) ? `pn${r.match(/^pn ?-?(\d+)/)![1]}` : null); if (c && !cls) cls = c; else if (c !== cls || !c) t += ` ${r} ` }
  // wall: schedule or thickness
  let wall: string | null = null
  const sch = take(/(?<![a-z])sch(?:edule)?\.? ?-?:? ?(\d+s?|std|xs|xxs)(?![a-z\d])|(?<![a-z])(std|xs|xxs)(?![a-z])(?: ?w\.?t\.?)?|رده (\d+)(?!\d)/g)
  if (sch) wall = `sch${pick(sch)}`
  const MM = String.raw`(mm|میلی ?متر|"|in(?:ch)?(?![a-z])|اینچ)`
  const th = take(new RegExp(`(?:(?<![a-z])(?:thk|thickness|w\\.?t|wall)|ضخامت)\\.? ?[:=]? ?(${N}) ?${MM}?|(?<![\\d./x])(${N}) ?${MM} ?(?:thk|w\\.?t|thickness|ضخامت)`, 'g'))
  if (th) { const n = val(th[1] || th[3]), u = th[2] || th[4]; const mm = /mm|میلی/.test(u ?? '') || (!u && n >= 2) ? n : n * 25.4; if (!wall) wall = `${Math.round(mm * 10) / 10}mm` }
  // bolt length: 3/4" x 110 mm
  const ln = take(/x ?(\d+(?:\.\d+)?) ?(?:mm|میلی ?متر)(?!2)(?: ?(?:lg|long|طول))?|(?:length|طول) ?[:=]? ?(\d+(?:\.\d+)?) ?(?:mm|میلی ?متر)/g), len = ln ? String(Number(pick(ln))) : null
  let type: string | null = null
  for (const [k, re] of TYPES) if (t.search(re) >= 0) { type = k; t = t.replace(re, ' '); break }
  if (type?.startsWith('elbow') && /(?<![a-z])s\.?r\.?(?![a-z])|short radius/.test(t)) type += ':sr'
  if (type?.startsWith('elbow')) drop(/(?<![a-z])[ls]\.?r\.?(?![a-z])|(?:long|short) radius/g)
  const face = take(/(?<![a-z])(rtj|rf|ff)(?![a-z])|(ring type joint)|(raised face)|(flat face)/g), conn = take(/(?<![a-z])(bw|sw|npt|thd)(?![a-z])|(butt ?-?weld(?:ed)?|لب به لب)|(socket ?-?weld(?:ed)?|ساکت ?ولد)|(threaded|screwed|دنده ای|رزوه ای)/g)
  const built = take(/(seamless|smls|بدون درز|مانیسمان)|((?<![a-z])[dlhs]?saw[lh]?(?![a-z]))|((?<![a-z])erw(?![a-z]))/g)
  if (built) drop(/درز ?جوش|درز ?دار|(?<![a-z])welded(?![a-z])/g)
  // bevelled ends are how line pipe comes; other ends stay a difference
  if (type === 'pipe') drop(/(?<![a-z])be(?![a-z])|bevel(?:l?ed)?(?: ends?)?|(?:سر|لبه?) ?پخ/g)
  const cs = drop(/carbon steel|(?<![a-z])c\.?s\.?(?![a-z])|کربن استیل|(?:فولاد )?کربنی/g), ss = drop(/stainless(?: steel)?|(?<![a-z])s\.?s\.?(?![a-z])|استنلس(?: استیل)?|ضد زنگ/g)
  const g = [...grade], family = ss || g.some((x) => /^ss|^a182f3|^f3\d\d|cf8|^a351/.test(x)) ? 'ss' : g.some((x) => /^a3(?:33|50|52)|^a420|lcb|lcc|lf2|wpl/.test(x)) ? 'lt' : cs || g.length ? 'cs' : null
  // size: its own column wins; a different size in the text makes it unsure
  const inText = readSize(t); t = inText.rest
  const cell = src.size ? readSizeCell(src.size) : { size: null, sure: false }
  if (src.size && cell.size == null) t += ` ${plain(src.size)} `
  const size = cell.size ?? inText.size, sizeSure = cell.size != null && inText.size != null ? cell.size === inText.size : cell.size != null ? cell.sure : inText.sure
  const rest = [...new Set(t.split(/[^\p{L}\p{N}./]+/u).map((w) => w.replace(/^[./]+|[./]+$/g, '')).filter((w) => w && !STOP.has(w)))].sort()
  return { type, size, sizeSure, cls, wall, len, grade: g.sort(), family,
    face: face ? (face[1] || (face[2] ? 'rtj' : face[3] ? 'rf' : 'ff')) : null, conn: conn ? (conn[1] === 'npt' ? 'thd' : conn[1] || (conn[2] ? 'bw' : conn[3] ? 'sw' : 'thd')) : null,
    build: built ? (built[1] ? 'smls' : built[3] ? 'erw' : /l/.test(built[2]) ? 'lsaw' : /[hs]saw|sawh/.test(built[2]) ? 'hsaw' : 'saw') : null, rest, text }
}

export type Verdict = 'same' | 'maybe' | 'no'
export interface Comparison { verdict: Verdict; score: number; /** what stands between the two, in words */ notes: string[] }
const GRAMS = new Map<string, Set<string>>()
const grams = (s: string) => { const had = GRAMS.get(s); if (had) return had; if (GRAMS.size > 20000) GRAMS.clear(); const o = new Set<string>(), x = s.replace(/\s+/g, ' '); GRAMS.set(s, o); for (let i = 0; i < x.length - 2; i++) o.add(x.slice(i, i + 3)); return o }
const dice = (a: string, b: string) => { const A = grams(a), B = grams(b); if (!A.size || !B.size) return a === b && a ? 1 : 0; let n = 0; for (const x of A) if (B.has(x)) n++; return (2 * n) / (A.size + B.size) }
const kin = (a: string, b: string) => a === b || a.startsWith(`${b}:`) || b.startsWith(`${a}:`)

/** cheap test before the full comparison: the two contradict each other on something that is never bridged */
export const contradict = (a: Specs, b: Specs): boolean => (!!a.type && !!b.type && !kin(a.type, b.type)) || (!!a.size && !!b.size && a.size !== b.size) || (!!a.cls && !!b.cls && a.cls !== b.cls) || (!!a.len && !!b.len && a.len !== b.len)

/** `d` is the design line, `c` the contract item. A different kind, size, class, wall or length is «no» whatever the rest says. */
export function compareSpecs(d: Specs, c: Specs, sameCode = false): Comparison {
  const notes: string[] = []
  let no = false, open = false
  const hard = (label: string, a: string | null, b: string | null, same = (x: string, y: string) => x === y) => {
    if (a && b && !same(a, b)) { no = true; notes.push(`${label} فرق دارد (${a.replace(':', ' ')} / ${b.replace(':', ' ')})`) }
    else if (!!a !== !!b) { open = true; notes.push(`${label} فقط در ${a ? 'طراحی' : 'پیمان'} نوشته شده (${(a ?? b)!.replace(':', ' ')})`) }
    else if (a && b && a !== b) { open = true; notes.push(`${label} دقیق نیست (${a.replace(':', ' ')} / ${b.replace(':', ' ')})`) }
  }
  hard('نوع', d.type, c.type, kin); hard('سایز', d.size, c.size); hard('کلاس', d.cls, c.cls); hard('طول', d.len, c.len)
  if (d.wall && c.wall && d.wall.startsWith('sch') !== c.wall.startsWith('sch')) { open = true; notes.push(`ضخامت به دو شکل نوشته شده (${d.wall} / ${c.wall})`) } else hard('ضخامت', d.wall, c.wall)
  if (d.size && c.size && !(d.sizeSure && c.sizeSure)) { open = true; notes.push('واحد سایز (اینچ یا DN) روشن نیست') }
  const soft = (label: string, a: string, b: string) => { if (a !== b) { open = true; notes.push(a && b ? `${label} فرق دارد (${a} / ${b})` : `${label} فقط در ${a ? 'طراحی' : 'پیمان'} نوشته شده (${a || b})`) } }
  soft('جنس', d.grade.join('+') || d.family || '', c.grade.join('+') || c.family || ''); soft('سطح فلنج', d.face ?? '', c.face ?? ''); soft('نوع اتصال', d.conn ?? '', c.conn ?? ''); soft('نوع ساخت', d.build ?? '', c.build ?? '')
  const only = (a: string[], b: string[]) => a.filter((x) => !b.includes(x)), x = only(d.rest, c.rest), y = only(c.rest, d.rest)
  if (x.length || y.length) { open = true; notes.push(`واژه‌های متفاوت: ${[...x, ...y].slice(0, 6).join('، ')}`) }
  const twin = d.text !== '' && d.text === c.text, sim = dice(d.text, c.text)
  const pt = (a: string | null, b: string | null, w: number) => (a && b ? (a === b ? w : 0) : a || b ? w / 3 : 0)
  const score = Math.min(1, (d.type && c.type && kin(d.type, c.type) ? 0.25 : 0) + pt(d.size, c.size, 0.25) + pt(d.cls, c.cls, 0.1) + pt(d.wall, c.wall, 0.08) + (d.grade.some((q) => c.grade.includes(q)) ? 0.07 : 0) + 0.25 * sim + (sameCode ? 0.4 : 0))
  if (no) return { verdict: 'no', score, notes }
  if (twin && (d.sizeSure && c.sizeSure || !d.size)) return { verdict: 'same', score: 1, notes: ['شرح و مشخصات یکی است'] }
  if (sameCode) return { verdict: 'same', score: 1, notes: ['کد کالا یکی است', ...notes] }
  if (!open && d.type) return { verdict: 'same', score: 1, notes: ['همهٔ مشخصات یکی است'] }
  const near = d.type && c.type ? !!(d.size && c.size) || sim >= 0.35 : sim >= 0.45
  return { verdict: near ? 'maybe' : 'no', score, notes }
}

const UNITS: [string, RegExp][] = [['m', /^(?:m|mtr|meters?|metres?|lm|متر(?: طول)?)$/], ['km', /^(?:km|کیلومتر)$/], ['kg', /^(?:kg|kgs|کیلو(?:گرم)?)$/], ['ton', /^(?:ton|tons|tonnes?|mt|t|تن)$/], ['m2', /^(?:m2|m²|sqm|متر ?مربع)$/], ['m3', /^(?:m3|m³|cum|متر ?مکعب)$/], ['set', /^(?:sets?|ست|دست)$/], ['joint', /^(?:joints?|jt|jts|شاخه)$/], ['ea', /^(?:ea|each|pcs?|pieces?|no|nos|عدد|دستگاه|قطعه)$/]]
export const unitKey = (u: unknown): string => { const t = plain(u).replace(/\.$/, ''); return UNITS.find(([, re]) => re.test(t))?.[0] ?? t }
/** how many contract units one design unit is; null when only a person can say (metre ↔ joint ↔ kilogram) */
export function unitFactor(from: unknown, to: unknown): number | null {
  const a = unitKey(from), b = unitKey(to); if (!a || !b) return null; if (a === b) return 1
  return ({ 'ton>kg': 1000, 'kg>ton': 0.001, 'km>m': 1000, 'm>km': 0.001 } as Record<string, number>)[`${a}>${b}`] ?? null
}
/** kind used by the item card */
export const commodityOf = (type: string | null): string => { const k = (type ?? '').split(':')[0]; return k === 'pipe' ? 'pipe' : k === 'valve' ? 'valve' : k === 'flange' || k === 'spectacle' ? 'flange' : k === 'gasket' ? 'gasket' : ['stud', 'bolt', 'nut', 'washer'].includes(k) ? 'bolt_nut' : ['elbow', 'bend', 'tee', 'reducer', 'olet', 'nipple', 'coupling', 'union', 'cap', 'plug'].includes(k) ? 'fitting' : ['transmitter', 'gauge'].includes(k) ? 'instrument' : 'other' }
