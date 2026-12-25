import type { CcRow, CorLetter, CorPerson, CorSettings, Layout, Look, LetterDraft, LetterStatus, WorkItem, Slogan } from '../types'

export const STATUS_FA: Record<LetterStatus, { label: string; tone: 'neutral' | 'good' | 'warn' | 'bad' }> = {
  draft: { label: 'پیش‌نویس', tone: 'neutral' }, to_sign: { label: 'منتظر امضا', tone: 'warn' }, issued: { label: 'صادرشده', tone: 'good' }, registered: { label: 'ثبت‌شده', tone: 'good' }, void: { label: 'باطل', tone: 'bad' },
}
export const PURPOSE_FA = { action: 'جهت اقدام', reply: 'جهت تهیهٔ پاسخ', info: 'جهت اطلاع' } as const
export const WORK_FA: Record<WorkItem['kind'], string> = { accord: 'توافق‌نامه برای امضای شما', accord_in: 'توافق‌نامهٔ رسیده', sign: 'منتظر امضای شما', returned: 'برای اصلاح برگشته', action: 'ارجاع: اقدام', reply: 'ارجاع: تهیهٔ پاسخ', info: 'ارجاع: اطلاع', overdue: 'مهلت پاسخ گذشته' }
export const HONORS = ['جناب آقای', 'سرکار خانم', 'جناب آقای مهندس', 'سرکار خانم مهندس', 'جناب آقای دکتر', 'سرکار خانم دکتر', 'مدیریت محترم', 'ریاست محترم', 'شرکت محترم', '']
/** the letters of no project (the office, general): people of «همهٔ پروژه‌ها» only. In the database their project is empty and their files stand under the zero id. */
export const GENERAL = 'general'
export const GENERAL_FA = 'دفتر / عمومی'
export const NO_PROJECT = '00000000-0000-0000-0000-000000000000'
/** where a letter was made, when it was not written here */
export const sourceFa = (m: string | null): string => (!m ? '' : m.startsWith('mtl_') ? 'کنترل متریال' : `${m.startsWith('bd_') ? 'طراحی پایه' : 'طراحی تفصیلی'}، ${{ letter: 'بررسی مدارک', pack: 'نظرخواهی از بهره‌بردار', remind: 'یادآوری به بهره‌بردار', release: 'ارسال مدارک مهرشده', transmittal: 'ترانسمیتال' }[m.slice(3)] ?? ''}`)
/** the letters that go out with a step of design: their paper is made right after, by the signer */
export const isStepLetter = (m: string | null): boolean => /^(bd|dd)_(pack|remind|release)$/.test(m ?? '')
export const isTransmittal = (m: string | null): boolean => /^(bd|dd)_transmittal$/.test(m ?? '')
export const USE_FA: Record<string, string> = { claim: 'ادعای مالی', delay: 'اخطار تأخیر', change: 'مدیریت تغییر', quote: 'قیمت خرید جدید', inquiry: 'پاسخ استعلام کالا' }
export const STEP_FA: Record<string, string> = { create: 'ایجاد شد', send: 'برای امضا فرستاده شد', return: 'برای اصلاح برگشت', issue: 'امضا و صادر شد', deliver: 'در سامانه ابلاغ شد', register: 'ثبت شد', void: 'باطل شد', refer: 'ارجاع شد', done: 'ارجاع انجام شد', cover: 'نامهٔ پوششی ثبت شد', nofollow: 'پیگیری پاسخ بسته شد' }

export const DEFAULT_LAYOUT: Layout = {
  style: 'modern', nameFont: 'titr', company: 'شرکت مهندسی و توسعه گاز ایران', unit: '', address: 'تهران، خیابان طالقانی، چهارراه مفتح، ساختمان شهید صادق‌زاده، شماره ۲۰۰ • تلفن ۸۱۳۱۰ • nigceng.ir', logo: '',
  accent: '#262a60', basmala: 'باسمه تعالی', opening: 'با سلام و احترام', closing: 'با تشکر و احترام', band: true, bandText: 'Iranian Gas Engineering & Development Co.', qr: true, fontSize: 11, toSize: 12, subjectSize: 12, projectSize: 12, lead: 2,
}
export const STYLE_FA: Record<Layout['style'], string> = { modern: 'مدرن', classic: 'اداری کلاسیک (نشان در وسط)', iran: 'سربرگ اداری فرین (طرح تمام‌صفحه)', industrial: 'سربرگ مدرن و صنعتی فرین (طرح تمام‌صفحه)' }
export const NAME_FA: Record<Layout['nameFont'], string> = { titr: 'تیتر', sahel: 'ساحل ضخیم', vazir: 'وزیرمتن ضخیم', kufi: 'کوفی' }
export const isDrawn = (s: Layout['style']): s is 'iran' | 'industrial' => s === 'iran' || s === 'industrial'
/** what changes with the letterhead: a drawn one has its own colour, larger text and no address */
export const styleLook = (style: Layout['style'], k: Layout): Partial<Layout> => {
  const d = DEFAULT_LAYOUT, was = isDrawn(k.style)
  if (isDrawn(style)) return { style, accent: style === 'iran' ? '#172b4d' : '#17365f', ...(was ? {} : { fontSize: 12, toSize: 13, subjectSize: 13, projectSize: 13, address: '' }) }
  return !was ? { style } : { style, accent: d.accent, fontSize: d.fontSize, toSize: d.toSize, subjectSize: d.subjectSize, projectSize: d.projectSize, address: k.address || d.address }
}
/** the parts of a letter whose size is set one by one: the text, and the three titles, which are a little larger unless somebody chose otherwise */
export const SIZES = [['fontSize', 'متن نامه'], ['toSize', 'گیرنده'], ['subjectSize', 'موضوع'], ['projectSize', 'نام پروژه']] as const
export const SIZE_RANGE: [number, number] = [8, 18], LEAD_RANGE: [number, number] = [1.4, 2.8]
const within = (v: unknown, [a, b]: [number, number], or: number): number => { const n = Number(v); return n ? Math.min(b, Math.max(a, Math.round(n * 20) / 20)) : or }
/** A stored look may be older than the fields the app knows, or damaged: everything unknown falls back. */
export function toLayout(x: unknown): Layout {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, d = DEFAULT_LAYOUT
  const s = (k: keyof Layout) => (typeof o[k] === 'string' ? (o[k] as string) : (d[k] as string)), b = (k: keyof Layout) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : (d[k] as boolean))
  const text = within(o.fontSize, SIZE_RANGE, d.fontSize), title = (k: 'toSize' | 'subjectSize' | 'projectSize') => within(o[k], SIZE_RANGE, Math.min(SIZE_RANGE[1], text + 1))
  return {
    style: Object.hasOwn(STYLE_FA, String(o.style)) ? (o.style as Layout['style']) : 'modern', nameFont: Object.hasOwn(NAME_FA, String(o.nameFont)) ? (o.nameFont as Layout['nameFont']) : 'titr', company: s('company'), unit: s('unit'), address: s('address'), logo: /^data:image\/(png|jpeg|webp);base64,/.test(s('logo')) ? s('logo') : '',
    accent: /^#[0-9a-f]{6}$/i.test(s('accent')) ? s('accent') : d.accent, basmala: s('basmala'), opening: s('opening'), closing: s('closing'), band: b('band'), bandText: s('bandText'), qr: b('qr'),
    fontSize: text, toSize: title('toSize'), subjectSize: title('subjectSize'), projectSize: title('projectSize'), lead: within(o.lead, LEAD_RANGE, d.lead),
  }
}
export const toLook = (x: unknown): Look => {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
  return { ...Object.fromEntries(SIZES.filter(([k]) => Number(o[k])).map(([k]) => [k, within(o[k], SIZE_RANGE, 11)])), ...(Number(o.lead) ? { lead: within(o.lead, LEAD_RANGE, 2) } : {}), ...(typeof o.top === 'string' ? { top: o.top.slice(0, 120) } : {}) }
}
/** the template's look with what the writer of this letter changed */
export const dressed = (k: Layout, x: Look | undefined): Layout => ({ ...k, ...Object.fromEntries(SIZES.filter(([z]) => x?.[z]).map(([z]) => [z, x![z]!])), ...(x?.lead ? { lead: x.lead } : {}), ...(x?.top !== undefined ? { basmala: x.top } : {}) })
/** the slogans whose days hold this one, the shortest occasion first */
export const slogansOn = (list: Slogan[], day: string): Slogan[] => list.filter((x) => x.from <= day && day <= x.to).sort((a, b) => (Date.parse(a.to) - Date.parse(a.from)) - (Date.parse(b.to) - Date.parse(b.from)))

/** «جناب آقای مهندس نام» and under it the position and the organisation */
export function recipientLines(l: Pick<CorLetter, 'toHonor' | 'toName' | 'toTitle' | 'toOrg'>): string[] {
  const first = [l.toHonor, l.toName].filter((x) => x.trim()).join(' ')
  // «مدیریت محترم» without a name reads on into the position
  return l.toName.trim() ? [first, l.toTitle, l.toOrg].filter((x) => x.trim()) : [[l.toHonor, l.toTitle || l.toOrg].filter((x) => x.trim()).join(' '), l.toTitle ? l.toOrg : ''].filter((x) => x.trim())
}
/** a copy as it stands on the paper: «جناب آقای مهندس نام، سمت، جهت اطلاع» */
export const ccText = (rows: CcRow[]): string => rows.filter((r) => r.shown || !r.user).map((r) => [[r.honor, r.name].map((x) => x.trim()).filter(Boolean).join(' '), r.title.trim(), r.note.trim()].filter(Boolean).join('، ')).filter(Boolean).join('\n')
/** the copies of a letter written before there were rows, or of a template: each line is a name as it stands */
export const ccRows = (l: { cc: string; ccList?: CcRow[] }): CcRow[] => (l.ccList?.length && ccText(l.ccList) === l.cc ? l.ccList : l.cc.split('\n').map((t) => t.replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean).map((name) => ({ user: null, honor: '', name, title: '', note: '', shown: true })))
export const toCcRows = (x: unknown): CcRow[] => (Array.isArray(x) ? x as Record<string, unknown>[] : []).map((r) => { const s = (k: string) => (typeof r?.[k] === 'string' ? r[k] as string : ''); return { user: s('user') || null, honor: s('honor'), name: s('name'), title: s('title'), note: s('note'), shown: r?.shown !== false } })
/** the letters worth offering for what was typed: the newest first, a number that begins or ends so before the others */
export function offers(list: CorLetter[], q: string, max = 12): CorLetter[] {
  const n = norm(q).replace(/ /g, ''), near = (l: CorLetter) => (n && [l.no, l.theirNo].some((x) => { const t = norm(x).replace(/ /g, ''); return t === n || t.endsWith(`/${n}`) || t.replace(/^.*[/-]0*/, '') === n }) ? 0 : 1)
  return search(list, q).sort((a, b) => near(a) - near(b) || (b.letterDate ?? '').localeCompare(a.letterDate ?? '') || (b.issuedAt ?? '').localeCompare(a.issuedAt ?? '')).slice(0, max)
}
export const party = (l: CorLetter): string => (l.dir === 'in' ? [l.fromOrg, l.fromName] : [l.toOrg, l.toName || l.toTitle]).filter(Boolean).join(' · ') || '—'

export function missing(l: LetterDraft): string[] {
  const m = l.dir === 'out'
    ? [!l.toName.trim() && !l.toTitle.trim() && !l.toOrg.trim() && 'گیرنده', !l.subject.trim() && 'موضوع', !l.body.trim() && 'متن', !l.signerId && 'امضاکننده']
    : [!l.fromOrg.trim() && !l.fromName.trim() && 'فرستنده', !l.subject.trim() && 'موضوع', !l.filePath && 'فایل نامه']
  return m.filter(Boolean) as string[]
}

const norm = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').toLowerCase().trim()
export type Folder = 'all' | 'unread' | 'out' | 'in' | 'transmittal' | 'draft' | 'mine' | 'waiting'
export const answered = (all: CorLetter[]) => new Set(all.filter((l) => l.status === 'registered' && l.replyTo).map((l) => l.replyTo!))
export const waitsReply = (l: CorLetter, done: Set<string>) => l.status === 'issued' && !!l.replyBy && !done.has(l.id)
/** what is particular to the signed-in person about the letters: waiting for him, not opened by him yet; and the letters already answered */
export interface Marks { mine: Set<string>; unread: Set<string>; done: Set<string> }
export function inFolder(l: CorLetter, f: Folder, x: Marks): boolean {
  if (f === 'mine') return x.mine.has(l.id)
  if (f === 'unread') return x.unread.has(l.id)
  if (f === 'transmittal') return isTransmittal(l.sourceModule)
  if (f === 'draft') return l.status === 'draft' || l.status === 'to_sign'
  if (f === 'waiting') return waitsReply(l, x.done)
  // a transmittal has its own box; «received» is for letters
  return l.status !== 'draft' && l.status !== 'to_sign' && (f === 'all' || (l.dir === f && !isTransmittal(l.sourceModule)))
}
/** every word has to be somewhere in the letter's number, subject or parties */
export function search(list: CorLetter[], q: string): CorLetter[] {
  const words = norm(q).split(' ').filter(Boolean)
  if (!words.length) return list
  return list.filter((l) => { const t = norm([l.no, l.theirNo, l.coverNo, l.subject, l.toHonor, l.toName, l.toTitle, l.toOrg, l.fromName, l.fromOrg].join(' ')); return words.every((w) => t.includes(w)) })
}
/** The whole exchange a letter belongs to, oldest first: what it answers or follows, and what answers or follows it. */
export function thread(all: CorLetter[], id: string): CorLetter[] {
  const by = new Map(all.map((l) => [l.id, l])), next = new Map<string, string[]>()
  for (const l of all) for (const t of [l.replyTo, l.follows]) if (t) { next.set(l.id, [...(next.get(l.id) ?? []), t]); next.set(t, [...(next.get(t) ?? []), l.id]) }
  const seen = new Set([id]), todo = [id]
  while (todo.length) for (const n of next.get(todo.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); todo.push(n) }
  return [...seen].map((x) => by.get(x)).filter((l): l is CorLetter => !!l).sort((a, b) => (a.issuedAt ?? a.createdAt).localeCompare(b.issuedAt ?? b.createdAt))
}
/** the names a new letter can start from: whoever was written to before, latest first */
export function contacts(all: CorLetter[]): Pick<CorLetter, 'toHonor' | 'toName' | 'toTitle' | 'toOrg'>[] {
  const out = new Map<string, Pick<CorLetter, 'toHonor' | 'toName' | 'toTitle' | 'toOrg'>>()
  for (const l of all) if (l.dir === 'out' && (l.toName || l.toTitle || l.toOrg)) { const k = recipientLines(l).join('|'); if (!out.has(k)) out.set(k, { toHonor: l.toHonor, toName: l.toName, toTitle: l.toTitle, toOrg: l.toOrg }) }
  return [...out.values()]
}
export const signersOf = (people: CorPerson[], projectId: string) => people.filter((p) => p.canSign && (p.projectId === null || p.projectId === projectId))
/** the number as it will look */
export const sampleNo = (s: CorSettings, dir: 'out' | 'in', year = 1405, n = 123) => s.pattern.replace('{year}', String(year)).replace('{dir}', dir === 'out' ? s.outMark : s.inMark).replace('{seq}', String(n).padStart(s.digits, '0'))
/** a draft that carries another module's number is not a letter yet */
export const isShown = (l: CorLetter) => !(l.sourceModule && l.status === 'draft')

/** when the letter came into the register: the order of the list and its day heads */
export const stampOf = (l: CorLetter): string => l.issuedAt ?? l.createdAt
/** letters this person has not opened: what is issued or registered, by somebody else. `reads` is null on a server that does not keep it */
export const unreadOf = (all: CorLetter[], reads: Set<string> | null, me: string | undefined): Set<string> =>
  new Set(!reads ? [] : all.filter((l) => (l.status === 'issued' || l.status === 'registered') && !reads.has(l.id) && l.createdBy !== me && l.signerId !== me).map((l) => l.id))
export interface FolderSum { id: string; total: number; unread: number; mine: number; last: CorLetter | null }
/** one folder for each project: unread first, then the one with the latest letter, the empty ones at the end by the order given */
export function foldersOf(all: CorLetter[], ids: string[], x: Marks): FolderSum[] {
  const by = new Map(ids.map((id) => [id, { id, total: 0, unread: 0, mine: 0, last: null } as FolderSum]))
  for (const l of all) {
    const f = by.get(l.projectId) ?? { id: l.projectId, total: 0, unread: 0, mine: 0, last: null }
    by.set(l.projectId, f); f.total++; if (x.unread.has(l.id)) f.unread++; if (x.mine.has(l.id)) f.mine++
    if (!f.last || stampOf(l) > stampOf(f.last)) f.last = l
  }
  const rank = (f: FolderSum) => (f.unread || f.mine ? 0 : f.total ? 1 : 2)
  return [...by.values()].sort((a, b) => rank(a) - rank(b) || (b.last ? stampOf(b.last) : '').localeCompare(a.last ? stampOf(a.last) : ''))
}
/** the head of a day in the list; `day` and `today` are Tehran dates */
export function dayHead(day: string, today: string): 'امروز' | 'دیروز' | 'هفت روز گذشته' | 'سی روز گذشته' | 'قدیمی‌تر' {
  const n = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000)
  return n <= 0 ? 'امروز' : n === 1 ? 'دیروز' : n <= 7 ? 'هفت روز گذشته' : n <= 30 ? 'سی روز گذشته' : 'قدیمی‌تر'
}
