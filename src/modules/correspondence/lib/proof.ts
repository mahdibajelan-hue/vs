/** Checking the words of a letter without any service: spacing, spelling, office style, and what a letter should have before it goes out. */

const Z = '\u200c', FA = 'آ-یءئؤأإۀةۂ'
const digits = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

/** a word of the company: how it is written, how it should not be, and its English */
export interface Term { id: string; term: string; wrong: string[]; en: string }
export type ChangeKind = 'term' | 'spell' | 'grammar' | 'style' | 'clarity'
export const KIND_FA: Record<ChangeKind, string> = { term: 'واژه‌نامه', spell: 'املا', grammar: 'دستور زبان', style: 'لحن اداری', clarity: 'روانی جمله' }
/** one proposal: `from` stands in the text word for word. `word`: a whole word, changed wherever it comes */
export interface Change { from: string; to: string; why: string; kind: ChangeKind; word?: boolean; /** the right form, when it holds the wrong one inside it: it is left as it is */ keep?: string }

/** Only spaces, half-spaces, letter shapes and doubled small words: nothing that can alter the meaning, so it is done without asking. */
export function tidy(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[٠-٩]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n')
    .replace(new RegExp(` ?${Z}+ ?`, 'g'), (m) => (m.includes(' ') ? ' ' : Z))
    .replace(/ +(?=[،؛؟])/g, '').replace(new RegExp(`([${FA})»]) +([.:!])(?=\\s|$)`, 'g'), '$1$2')
    .replace(new RegExp(`([،؛؟])(?=[${FA}A-Za-z(«])`, 'g'), '$1 ')
    .replace(new RegExp(`([${FA}]{2}[.])(?=[${FA}]{2})`, 'g'), '$1 ')
    // a date run into the next word: «1405/10/12به»
    .replace(new RegExp(`([0-9۰-۹]{2,4}/[0-9۰-۹]{1,2}/[0-9۰-۹]{1,4})(?=[${FA}])`, 'g'), '$1 ')
    .replace(/([(«]) +/g, '$1').replace(/ +([)»])/g, '$1')
    .replace(new RegExp(`(^|[^${FA}${Z}])(ن?می) (?=[${FA}]{2})`, 'g'), `$1$2${Z}`)
    .replace(new RegExp(`(?<=[${FA}]) (ها|های|هایی|هایشان|ترین)(?![${FA}${Z}])`, 'g'), `${Z}$1`)
    .replace(new RegExp(`(^|[^${FA}${Z}])(از|به|در|با|که|را|و|این|برای|است)(?: \\2)+(?![${FA}${Z}])`, 'g'), '$1$2')
    .trim()
}
/** how many places two texts differ in, counted by word: for «n مورد اصلاح شد» */
export function touched(a: string, b: string): number {
  const x = a.split(/\s+/).filter(Boolean), y = new Map<string, number>()
  for (const w of b.split(/\s+/)) y.set(w, (y.get(w) ?? 0) + 1)
  const n = x.filter((w) => { const c = y.get(w) ?? 0; if (c) y.set(w, c - 1); return !c }).length
  return n || (a === b ? 0 : 1)
}

const S = 'املای درست', C = 'واژهٔ گفتاری است؛ نامهٔ اداری شکل نوشتاری می‌خواهد', T = '«ات» و تنوین برای واژهٔ فارسی درست نیست', L = 'ساده‌تر و درست‌تر است'
const WORDS: [string, string, string, ChangeKind][] = [
  ['گذارش', 'گزارش', S, 'spell'], ['گذارشات', 'گزارش‌ها', S, 'spell'], ['درخاست', 'درخواست', S, 'spell'], ['خاهشمند', 'خواهشمند', S, 'spell'], ['خواهشمنداست', 'خواهشمند است', S, 'spell'], ['لطفا', 'لطفاً', S, 'spell'], ['لطفآ', 'لطفاً', S, 'spell'],
  ['حتما', 'حتماً', S, 'spell'], ['قبلا', 'قبلاً', S, 'spell'], ['مجددا', 'مجدداً', S, 'spell'], ['ضمنا', 'ضمناً', S, 'spell'], ['متعاقبا', 'متعاقباً', S, 'spell'], ['راجب', 'راجع به', S, 'spell'], ['بلاخره', 'بالاخره', S, 'spell'], ['توجیح', 'توجیه', S, 'spell'], ['حظور', 'حضور', S, 'spell'],
  ['باتوجه', 'با توجه', S, 'spell'], ['انشالله', 'ان‌شاءالله', S, 'spell'], ['بدین وسیله', 'بدین‌وسیله', S, 'spell'], ['علیرغم', 'با وجود', L, 'style'], ['علی رغم', 'با وجود', L, 'style'],
  ['گزارشات', 'گزارش‌ها', T, 'grammar'], ['پیشنهادات', 'پیشنهادها', T, 'grammar'], ['سفارشات', 'سفارش‌ها', T, 'grammar'], ['فرمایشات', 'فرموده‌ها', T, 'grammar'], ['گاها', 'گاهی', T, 'grammar'], ['گاهاً', 'گاهی', T, 'grammar'], ['ناچارا', 'به‌ناچار', T, 'grammar'], ['ناچاراً', 'به‌ناچار', T, 'grammar'], ['دوما', 'دوم', T, 'grammar'], ['دوماً', 'دوم', T, 'grammar'], ['سوما', 'سوم', T, 'grammar'], ['سوماً', 'سوم', T, 'grammar'],
  ['اگه', 'اگر', C, 'style'], ['دیگه', 'دیگر', C, 'style'], ['هستش', 'است', C, 'style'], ['میشه', 'می‌شود', C, 'style'], ['نمیشه', 'نمی‌شود', C, 'style'], ['می‌شه', 'می‌شود', C, 'style'], ['نمی‌شه', 'نمی‌شود', C, 'style'], ['میخوایم', 'می‌خواهیم', C, 'style'], ['می‌خوایم', 'می‌خواهیم', C, 'style'], ['میخوام', 'می‌خواهم', C, 'style'], ['می‌خوام', 'می‌خواهم', C, 'style'], ['بدین', 'بدهید', C, 'style'], ['بفرستین', 'بفرستید', C, 'style'],
  ['می‌باشد', 'است', L, 'style'], ['میباشد', 'است', L, 'style'], ['نمی‌باشد', 'نیست', L, 'style'], ['نمیباشد', 'نیست', L, 'style'], ['می‌باشند', 'هستند', L, 'style'], ['میباشند', 'هستند', L, 'style'], ['لازم به ذکر است', 'گفتنی است', L, 'style'], ['در رابطه با', 'دربارهٔ', L, 'style'],
]
const word = (w: string) => new RegExp(`(?<![${FA}${Z}\\u064b-\\u0652A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![${FA}${Z}\\u064b-\\u0652A-Za-z0-9])`, 'g')
/** what the writers' own corrections have taught (supabase/correspondence/010) */
export interface Lessons { learned: { wrong: string; good: string; n: number }[]; quiet: string[]; phrases: { text: string; n: number }[] }
export const NO_LESSONS: Lessons = { learned: [], quiet: [], phrases: [] }
export function rules(text: string, terms: Term[] = [], known: Lessons = NO_LESSONS): Change[] {
  // the words of the company come first; one that stands inside the right form already («ایستگاه تقویت» in «ایستگاه تقویت فشار») is not a mistake
  const own = terms.flatMap((t) => t.wrong.filter((w) => word(w).test(t.term.includes(w) ? text.split(t.term).join('\n') : text)).map((w): Change => ({ from: w, to: t.term, why: 'واژه‌نامهٔ شرکت', kind: 'term', word: true, keep: t.term.includes(w) ? t.term : undefined })))
  // «بدین» is colloquial only at the end of a sentence; «بدین ترتیب» is right
  const taught = known.learned.filter((x) => !own.some((c) => c.from === x.wrong) && !known.quiet.includes(x.wrong) && !terms.some((t) => t.term === x.wrong) && word(x.wrong).test(x.good.includes(x.wrong) ? text.split(x.good).join('\n') : text)).map((x): Change => ({ from: x.wrong, to: x.good, why: 'اصلاح پرکاربرد نویسندگان نامه‌ها', kind: 'style', word: true, keep: x.good.includes(x.wrong) ? x.good : undefined }))
  return [...own, ...taught, ...WORDS.filter(([w]) => !own.some((c) => c.from === w) && !taught.some((c) => c.from === w) && !known.quiet.includes(w)).filter(([w]) => (w === 'بدین' ? /(?<![آ-ی])بدین(?=\s*[.!؟\n]|\s*$)/.test(text) : word(w).test(text))).map(([from, to, why, kind]) => ({ from, to, why, kind, word: true as const }))]
}
export const holds = (text: string, c: Change): boolean => (c.word ? word(c.from).test(c.keep ? text.split(c.keep).join('\n') : text) : text.includes(c.from))
export const apply = (text: string, c: Change): string => (c.keep ? text.split(c.keep).map((x) => x.replace(word(c.from), () => c.to)).join(c.keep) : c.word ? text.replace(c.from === 'بدین' ? /(?<![آ-ی])بدین(?=\s*[.!؟\n]|\s*$)/g : word(c.from), () => c.to) : text.replace(c.from, () => c.to))

/** the figures, dates and document numbers of a text: what no rewording may lose, add or alter */
export function facts(text: string): string[] {
  return (digits(text).match(/[A-Za-z0-9]+(?:[-/._][A-Za-z0-9]+)*/g) ?? []).map((x) => x.toUpperCase()).filter((x) => /\d/.test(x) || x.length > 1).sort()
}
/** the marks of a numbered list are not figures of the letter */
export const noMarks = (t: string): string => t.replace(/^\s*[0-9۰-۹]{1,2}[.)-]\s+/gm, '')
/** a failure or a breach that the text speaks of and the writer did not: in a notice that is a statement of fact, so he has to see it */
export function claims(given: string, text: string): string[] {
  const said = /تاکنون|تأخیر|تاخیر|انجام نش|انجام نداد|نفرستاد|نرسید|ارسال نش|تخلف|قصور|نقض|کوتاهی|عقب|دیر/.test(given)
  if (said) return []
  return [...text.matchAll(/(?:تاکنون[^.\n]{0,60}?(?:ن[آ-ی\u200c]+)|انجام نپذیرفته|انجام نشده|تحویل نگردیده|ارسال نشده|نقض (?:تعهد|قرارداد)[آ-ی\u200c]*|تخلف|قصور|کوتاهی آن شرکت|نقصان)/g)].map((m) => m[0].trim()).slice(0, 3)
}
export function factGap(a: string, b: string): { lost: string[]; added: string[] } {
  const left = facts(b), lost: string[] = []
  for (const f of facts(a)) { const i = left.indexOf(f); if (i < 0) lost.push(f); else left.splice(i, 1) }
  return { lost, added: left }
}
/** figures only, for a text in another language */
export function figureGap(a: string, b: string): { lost: string[]; added: string[] } {
  // «42-inch» and «۴۲ اینچ», «125,000» and «۱۲۵٬۰۰۰» are the same figure
  const only = (t: string): string[] => digits(t).replace(/(?<=\d)[٬,](?=\d{3})/g, '').replace(/(?<=\d)٫(?=\d)/g, '.').match(/\d+(?:\.\d+)?/g) ?? []
  const x = only(a), left = only(b), lost: string[] = []
  for (const f of x) { const i = left.indexOf(f); if (i < 0) lost.push(f); else left.splice(i, 1) }
  return { lost, added: left }
}
/** what the service may propose: words that really stand in the text, with every figure and document number as it was */
export function safeChanges(text: string, list: unknown): Change[] {
  const seen = new Set<string>()
  return (Array.isArray(list) ? list as Record<string, unknown>[] : []).flatMap((x) => {
    const from = String(x?.from ?? '').trim(), to = String(x?.to ?? '').trim()
    if (from.length < 2 || !to || from === to || seen.has(from) || !text.includes(from) || to.length > from.length * 3 + 80) return []
    const g = factGap(from, to); if (g.lost.length || g.added.length) return []
    seen.add(from)
    return [{ from, to, why: String(x.why ?? '').slice(0, 240), kind: Object.hasOwn(KIND_FA, String(x.kind)) ? x.kind as ChangeKind : 'clarity' as const }]
  }).slice(0, 40)
}

/** what the letter around the text says */
export interface Around { opening: string; closing: string; attached: boolean; refers: boolean; replyBy: boolean }
/** what a careful reader would ask before signing */
export function advice(text: string, a: Around): string[] {
  const t = tidy(text), out: string[] = [], lines = t.split('\n').filter(Boolean)
  if (!t) return out
  const long = t.split(/[.!؟\n]+/).map((s) => s.trim().split(/\s+/)).filter((w) => w.length > 45)
  if (long.length) out.push(`جملهٔ «${long[0].slice(0, 6).join(' ')}…» ${long[0].length.toLocaleString('fa-IR')} واژه دارد؛ آن را به دو یا سه جمله تقسیم کنید.`)
  if (a.opening && /^(با )?سلام/.test(lines[0])) out.push('سلام آغاز نامه خودکار چاپ می‌شود؛ آن را از متن بردارید تا دو بار نیاید.')
  if (a.closing && lines.length > 1 && /^با (تشکر|سپاس|احترام)[^.]{0,20}[.،]?$/.test(lines[lines.length - 1])) out.push('جملهٔ پایانی احترام خودکار چاپ می‌شود؛ سطر آخر را بردارید.')
  if (/پیوست/.test(t) && !a.attached) out.push('در متن از پیوست نام برده‌اید، ولی فایلی به نامه پیوست نشده است.')
  if (/(پیرو|بازگشت به|عطف به|در پاسخ به) (نامه|شماره|مکاتبه)/.test(t) && !a.refers && !/[0-9۰-۹]/.test(t)) out.push('به نامهٔ دیگری اشاره کرده‌اید؛ آن را در «در پاسخ به» یا «پیرو» انتخاب کنید تا شماره‌اش درج شود.')
  if (!/خواهشمند|خواهش|لطفا|تقاضا|درخواست|دستور|مقتضی|استحضار|اطلاع|آگاهی|ابلاغ|اعلام|دعوت|ارسال|تقدیم|تشکر|سپاس|تبریک|تسلیت/.test(t)) out.push('خواستهٔ نامه روشن نیست؛ بنویسید از گیرنده چه می‌خواهید یا نامه برای اطلاع است.')
  if (/(حداکثر|تا تاریخ|تا پایان|ظرف|مهلت)/.test(t) && !a.replyBy) out.push('در متن مهلت آمده است؛ «مهلت پاسخ» را هم پر کنید تا سامانه آن را پیگیری کند.')
  if (/\.{4,}|\[[^\]]*\]|_{3,}|(^|\s)…(\s|$)/m.test(t)) out.push('جای خالی یا نشانهٔ الگو («…» یا «[ ]») هنوز در متن مانده است.')
  for (const [o, c] of ['()', '«»']) if (t.split(o).length !== t.split(c).length) out.push(`${o}${c} در متن جفت نیست.`)
  if (lines.length === 1 && t.split(/\s+/).length > 110) out.push('متن یک پاراگراف بلند است؛ برای خوانایی آن را به چند پاراگراف تقسیم کنید.')
  return out
}

/** Spoken marks become signs. A word that has another meaning here («نقطه», «خط جدید») counts only when it is said by itself or ends the sentence. */
export function spoken(chunk: string): string {
  let t = ` ${chunk.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim()} `
  if (/^ (نقطه|دو ?نقطه|خط (جدید|بعدی?)|سطر بعدی?) $/.test(t)) return /دو/.test(t) ? ':' : /نقطه/.test(t) ? '.' : '\n'
  t = t.replace(/ نقطه[ ،]*(سر خط|سر سطر) /g, ' .\n ').replace(/ (پاراگراف (جدید|بعدی?)|سطر جدید|سر سطر) /g, ' \n ')
    .replace(/ نقطه ویرگول /g, ' ؛ ').replace(/ (ویرگول|کاما) /g, ' ، ').replace(/ علامت س[ؤوئ]ال /g, ' ؟ ').replace(/ علامت تعجب /g, ' ! ')
    .replace(/ پرانتز باز /g, ' ( ').replace(/ پرانتز بسته /g, ' ) ').replace(/ گیومه باز /g, ' « ').replace(/ گیومه بسته /g, ' » ')
    .replace(/(?<! (?:این|آن|هر|یک|دو|سه|چند|همان|همین|چه|در|از|به|تا|اولین|آخرین)) نقطه $/, ' . ')
  // only the chunk itself is set right; its first and last new line are kept
  return t.replace(/ *\n */g, '\n').split('\n').map((x) => tidy(x).replace(/ +([.!:])/g, '$1')).join('\n')
}
/** puts said words into the text at a place; gives the new text and where the next words go */
export function insert(text: string, at: number, chunk: string): { text: string; at: number } {
  const add = spoken(chunk); if (!add) return { text, at }
  const before = text.slice(0, at), after = text.slice(at)
  const lead = !before || /[\s(«\u200c]$/.test(before) || /^[\s.،؛:؟!)»]/.test(add) ? '' : ' '
  const head = /^[\n.،؛:؟!)»]/.test(add) ? before.replace(/ +$/, '') : before
  const tail = after && !/^[\s.،؛:؟!)»]/.test(after) && !/[\n(«]$/.test(add) ? ' ' : ''
  return { text: head + lead + add + tail + after, at: (head + lead + add).length }
}
