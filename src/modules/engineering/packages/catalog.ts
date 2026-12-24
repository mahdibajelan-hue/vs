/**
 * The ready work packages of a pipeline project, and the rules that put the rows of the price list and the documents in them.
 * A row is read by its price book, chapter and words; a document by its type, discipline and title. The rules only suggest:
 * a person confirms or removes, and what people decided in earlier projects (learned) goes before the rules. Pure.
 */
import { titleKey } from '../lib/linkTemplates'

export interface PackDef { key: string; title: string; lead: number }
/** in the order of the work */
export const PACKS: PackDef[] = [
  { key: 'row', title: 'مسیر، تحویل زمین و باندسازی', lead: 21 },
  { key: 'site', title: 'خاکی و محوطه‌سازی ایستگاه‌ها', lead: 14 },
  { key: 'string', title: 'ریسه لوله', lead: 14 },
  { key: 'weld', title: 'خم‌کاری و جوشکاری خط', lead: 21 },
  { key: 'ndt', title: 'آزمایش غیرمخرب جوش', lead: 14 },
  { key: 'trench', title: 'حفر کانال', lead: 14 },
  { key: 'coat', title: 'عایق‌کاری و لوله‌گذاری', lead: 14 },
  { key: 'backfill', title: 'خاک‌ریزی کانال و نشانه‌گذاری', lead: 14 },
  { key: 'cross', title: 'عبور از موانع و تقاطع‌ها', lead: 30 },
  { key: 'concrete', title: 'فونداسیون و بتن', lead: 21 },
  { key: 'steel', title: 'سازهٔ فلزی و رنگ', lead: 21 },
  { key: 'build', title: 'ساختمان‌ها', lead: 30 },
  { key: 'valve', title: 'شیرهای میان‌مسیری', lead: 21 },
  { key: 'trap', title: 'لانچر و رسیور توپک', lead: 30 },
  { key: 'piping', title: 'پایپینگ و تجهیزات ایستگاه', lead: 30 },
  { key: 'cp', title: 'حفاظت کاتدی', lead: 21 },
  { key: 'elec', title: 'برق، روشنایی و اتصال زمین', lead: 21 },
  { key: 'inst', title: 'ابزار دقیق و مخابرات', lead: 21 },
  { key: 'hydro', title: 'هیدروتست، خشک‌کردن و راه‌اندازی', lead: 30 },
]

export interface ActIn { id: string; itemNo: string; title: string; chapter: string; book: string; parentId: string | null }
export interface DocIn { id: string; docNo: string; title: string; discipline: string; category: string }

/** letters without spaces, half-spaces and spelling variants: the price books write the same word in many ways */
const squash = (s: string) => titleKey(s.replace(/ھ/g, 'ه').replace(/ۀ|ة/g, 'ه')).replace(/\s+/g, '')
/** a surcharge: it goes with its chapter, but says nothing about when the work starts */
export const isMinor = (a: Pick<ActIn, 'title' | 'parentId'>) => !!a.parentId || squash(a.title).startsWith('اضافهبها')

/** the package of a row; null = none (haulage, loading), undefined = the rules do not know it */
export function packOfRow(a: ActIn): string | null | undefined {
  const b = squash(a.book), c = squash(a.chapter), t = squash(a.title), all = c + t, pipe = /خطوطلوله|خطلوله/.test(b) || /خطلوله|خطوطلوله/.test(c)
  if (/حمل(ونقل)?$/.test(c) || /^(حمل|بارگیری)/.test(t)) return null
  if (/عبورازموانع|تقاطع/.test(c) || /جکینگ|hdd|حفاریافقی/.test(t)) return 'cross'
  if (/کاتد/.test(all)) return 'cp'
  if (/لانچر|رسیور|(پرتاب|دریافت)توپک/.test(t)) return 'trap'
  if (/کنترلکیفیتجوش|غیرمخرب/.test(c) || /پرتونگاری|التراسونیک/.test(t)) return 'ndt'
  if (/ابزاردقیق|مخابرات|فیبرنوری|تلهمتری|اسکادا/.test(all)) return 'inst'
  if (/کارهایبرق|تاسیساتبرق|کابل|روشنایی|اتصالزمین|برقگیر|^برق$/.test(c)) return /کانال|ترانشه/.test(t) ? 'site' : 'elec'
  if (/ساختمان/.test(c)) return 'build'
  if (/شیرآلات|شیرهایمیانمسیری/.test(c) || /^نصبشیر/.test(t)) return pipe ? 'valve' : 'piping'
  if (/^فصل.*آزمایشوراهاندازی|هیدرو(استات|تست)|^پیشراهاندازی|^راهاندازی/.test(c) || /هیدرو(استات|تست)|توپکرانی|خشککردن/.test(t)) return 'hydro'
  if (/قالببندی|میلگرد|بتن|بنایی|سنگلاشه/.test(c) || /میلگرد|^بتن|تهیهواجرایبتن|قالببندی/.test(t)) return 'concrete'
  if (/نرده|سیمخاردار|حفاظ|فنس|دروازه/.test(t)) return 'site'
  if (/فولادی|فلزی|سازه|رنگ/.test(c)) return 'steel'
  if (/عایق|پوشش|لولهگذاری/.test(c)) return 'coat'
  if (/ریسه/.test(c)) return 'string'
  if (/جوشکاری|برشوپخ|خمکاری/.test(c)) return pipe ? 'weld' : 'piping'
  if (/خاکی|خاکبرداری|خاکریز/.test(c)) {
    if (pipe) return /پرکردن|خاکریز|سرند|ریختن|نوارخطر|تختهسنگ/.test(t) && !/^حفاری/.test(t) ? 'backfill' : 'trench'
    return /راهوباند|راهداری/.test(b) ? 'row' : 'site'
  }
  if (/تخریب|ژئوسنتتیک|ژئوتکستایل|راهسازی/.test(c)) return 'row'
  if (/زیرسازی|آسفالت|محوطه/.test(c)) return 'site'
  if (/لولهکشی|پایپینگ|تجهیزات|کمپرسور|توربین|پمپ/.test(c)) return 'piping'
  return undefined
}

/** documents nobody on the site waits for: buying, calculation, planning and management papers */
const OFFICE_TYPE = new Set(['TBE', 'TCL', 'MTR', 'VDR', 'MTO', 'CRI', 'STD', 'WBS', 'PFD', 'PHS', 'DSH', 'CAL', 'LIS'])
const OFFICE = /bid evalu|clarification|requisition|vendor doc|material take off|\bmto\b|design criteria|design basis|data ?sheets?|calculation|numbering|coordination|reporting procedure|time schedule|\bwbs\b|\bmdl\b|\bas built\b|data book|endorsement|philosophy|simulation|codes and standards|risk assessment|crisis|emergency|operating and maint|symbol|stress analysis|load list|index|محاسبات|برگه داده|استعلام/
/** what a specification must be about to be needed at work; the others are for buying */
const WORK_SPEC = /construct|weld|\bwps\b|coating|fbe|epoxy|rock shield|concrete|foundation|earth|steel|install|cathodic|lightning|hydro ?test|پوشش|جوش|اجرا/
export function isOffice(d: DocIn): boolean {
  const t = titleKey(d.title), seg = d.docNo.toUpperCase().split(/[-_\s]+/), type = d.category.toUpperCase() || seg.find((x) => OFFICE_TYPE.has(x)) || ''
  return OFFICE_TYPE.has(type) || OFFICE.test(t) || ((type === 'SPC' || /^specification for/.test(t)) && !WORK_SPEC.test(t))
}

/** title words of each package; `not` keeps a word of another trade out */
const DOCS: Record<string, { is: RegExp; not?: RegExp; disc?: string[] }> = {
  row: { is: /route plan|plan profile|strip map|alignment|نواری|مسیر km|land acquisition|survey|access road|geotextile|irish crossing|slope|right of way|gabion|ژئوتکستایل/, not: /backfill|station|ایستگاه/ },
  site: { is: /grading|paving|wall gate|fence|earth ?works|محوطه|راه دسترسی/ },
  string: { is: /pipeline construction|itp for pipeline pipe/ },
  weld: { is: /weld|\bwps\b|\bpqr\b|pipeline construction|bend|جوشکاری/ },
  ndt: { is: /radiograph|\bndt\b|\brt\b|پرتونگاری|pipeline weld/ },
  trench: { is: /pipeline construction|trench|ditch|تیپ کانال|qanat|underground structure|geotech|ژئوتکنیک|ccw|c c w|s o w/, not: /رودخانه|river|station/ },
  coat: { is: /coating|\bfbe\b|epoxy|3lpe|rock shield|field joint|پوشش|holiday/ },
  backfill: { is: /backfill|خاکریز|warning|marker|padding|geotextile|pipeline construction/ },
  cross: { is: /crossing|cased|casing|jacking|\bhdd\b|river|گذر|تقاطع/, not: /marker/ },
  concrete: { is: /foundation|anchor block|concrete|structure drawing|فونداسیون/, not: /steel|warning/ },
  steel: { is: /steel work|platform|pipe support|support drawing|سازه|steel structure/ },
  build: { is: /building|architect|warehouse|guard house|hvac|ساختمان/, not: /system/ },
  valve: { is: /\blbv\b|l b v|line brake|line break|\bmlv\b|valve support|blow down cap|underground manual valve|barred tee|insulating joint|anchor flange|شیرهای/, disc: ['piping', 'mechanical', 'process', 'pipeline', 'civil'], not: /grading|paving|wall|road|foundation/ },
  trap: { is: /launcher|receiver|\bpig\b|l r\b|لانچر|رسیور/, disc: ['piping', 'mechanical', 'process'] },
  piping: { is: /piping plan|isometric|support|plot plan|general arrangement|\bp id\b|tie in|itp for (pipe|manual valves|fittings)$|run test|ایستگاه|چیدمان/, not: /launcher|receiver|\blbv\b|line brake|\bmlv\b|میان مسیری/, disc: ['piping', 'mechanical', 'process'] },
  cp: { is: /cathodic|کاتد|anode|آند|insulating joint/ },
  elec: { is: /./, disc: ['electrical'] },
  inst: { is: /./, disc: ['instrument', 'telecom'] },
  hydro: { is: /hydro ?(static|test)|pressure test|commission|dewater|drying|هیدرو|راه ?اندازی/ },
}
export function packsOfDoc(d: DocIn): string[] {
  if (isOffice(d)) return []
  const t = titleKey(d.title), disc = d.discipline.toLowerCase()
  return PACKS.filter((p) => { const r = DOCS[p.key]; return r.is.test(t) && !r.not?.test(t) && (!r.disc || r.disc.includes(disc)) }).map((p) => p.key)
}

/** what ex_pkg_learned returns; `from`: null = every reviewed project, 'none' = the rules alone, or one project */
export interface Learned { projects: { id: string; n: number; name: string | null }[]; packs: { p: string; k: string; t: string; l: number; s: number }[]; docs: { p: string; k: string; t: string; y: boolean }[]; rows: { p: string; k: string | null; i: string; t: string }[] }
export const NO_LEARNED: Learned = { projects: [], packs: [], docs: [], rows: [] }
export interface Plan { packs: (PackDef & { sort: number })[]; acts: { id: string; key: string | null }[]; /** rows the rules do not know */ unknown: string[]; docs: { key: string; id: string; src: 'rule' | 'learned' }[] }

/** the whole suggestion for a project: its packages, the place of each row, the documents of each package */
export function planPackages(acts: ActIn[], docs: DocIn[], learned: Learned = NO_LEARNED, from: string | null = null, have: PackDef[] = []): Plan {
  const ok = (p: string) => from === null || from === p
  const vote = new Map<string, Map<string, number>>() // title → package → yes − no
  for (const x of learned.docs) if (ok(x.p)) { const k = titleKey(x.t), m = vote.get(k) ?? new Map<string, number>(); m.set(x.k, (m.get(x.k) ?? 0) + (x.y ? 1 : -1)); vote.set(k, m) }
  const moved = new Map<string, string | null>()
  for (const x of learned.rows) if (ok(x.p)) moved.set(`${x.i}|${titleKey(x.t)}`, x.k)
  const defs = new Map<string, PackDef>(PACKS.map((p) => [p.key, p]))
  for (const x of learned.packs) if (ok(x.p)) defs.set(x.k, { key: x.k, title: defs.get(x.k)?.title ?? x.t, lead: x.l })
  for (const p of have) defs.set(p.key, p)

  const place: Plan['acts'] = [], unknown: string[] = []
  for (const a of acts) {
    const mk = `${a.itemNo}|${titleKey(a.title)}`, m = moved.get(mk), k = moved.has(mk) && (m == null || defs.has(m)) ? m : packOfRow(a)
    if (k === undefined) unknown.push(a.id); else place.push({ id: a.id, key: k ?? null })
  }
  const live = new Set([...place.flatMap((x) => (x.key ? [x.key] : [])), ...have.map((p) => p.key)])
  const out: Plan['docs'] = []
  for (const d of docs) {
    const v = vote.get(titleKey(d.title)), rule = packsOfDoc(d)
    for (const k of new Set([...rule, ...(v?.keys() ?? [])])) {
      const n = v?.get(k) ?? 0
      if (live.has(k) && n >= 0 && (n > 0 || rule.includes(k))) out.push({ key: k, id: d.id, src: n > 0 ? 'learned' : 'rule' })
    }
  }
  const order = [...defs.keys()]
  return { packs: order.filter((k) => live.has(k)).map((k) => ({ ...defs.get(k)!, sort: order.indexOf(k) + 1 })), acts: place, unknown, docs: out }
}
