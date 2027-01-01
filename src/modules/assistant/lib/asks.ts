/** Questions about the modules' own records, and the few things a person may ask the assistant to keep for him: what is asked, read from the words. Pure. */
import { jalaliToIso, JALALI_MONTHS, isoToJalali, jalaliMonthLength } from '../../../lib/jalali'
import { normalise } from '../../reporting/lib/assistantCore'
import type { MemberDomain } from './metrics'

export type TopicId = 'land' | 'letters' | 'daily' | 'orders' | 'docs' | 'people' | 'firms' | 'statements' | 'guarantees' | 'tests' | 'locals' | 'milestones' | 'ncr'
/** label, the member's domain that opens it, the kinds of the library that hold its records, how it is asked, and its own words (not a subject to look for) */
export const TOPICS: Record<TopicId, { label: string; domain: MemberDomain; kinds: string[]; ask: RegExp; own: RegExp }> = {
  people: { label: 'افراد پروژه', domain: 'project', kinds: [], ask: /(مدیر|رییس|رئیس|سرپرست|ناظر|مسئول|کارشناس|نماینده)( \S+){0,8} (کیست|کیه|کی (هست|است|هستند)|چه کسی (است|هست)|چه کسانی|کیا|شماره|تلفن|اسم)|(شماره|تلفن|موبایل|اسم|نام) ?ی? ?(\S+ )?(مدیر|رییس|رئیس|سرپرست|ناظر|مسئول|کارشناس|نماینده|اقای|خانم|مهندس)|(تیم|نفرات|اعضای|افراد) پروژه|(چه کسی|کی) (مدیر|رییس|رئیس|سرپرست|ناظر|مسئول)/, own: /^(کیست|کیه|کی|کیا|کسی|کسانی|شماره|تلفن|موبایل|اسم|نام|تیم|افراد|اعضای|نفرات|اقای|خانم|مهندس)$/ },
  firms: { label: 'شرکت‌های طرف قرارداد', domain: 'finance', kinds: [], ask: /(پیمانکار|مشاور|شرکت|طرف قرارداد|بازرس|ناظر)( \S+){0,7} (کیست|کیه|کی (هست|است)|چه شرکتی|کدام شرکت|چیست|کدام است)|(چه|کدام|کدوم) شرکتی?( \S+){0,4} (پیمانکار|مشاور|مجری)|(چه|کدام) (پیمانکار|مشاور)/, own: /^(پیمانکار|مشاور|شرکت|شرکتی|طرف|کیست|کیه|کی|مجری|بازرس|ناظر)$/ },
  guarantees: { label: 'ضمانت‌نامه‌ها', domain: 'finance', kinds: [], ask: /(ضمانت ?نامه|سفته|تضمین)\S*( \S+){0,8} (منقضی|تمام|انقضا|تمدید|اعتبار|سررسید|معتبر|کدام|کدوم|چند|فعال|باز|چیست|بگو|نشان|دارد|داریم|دارن)|(کدام|کدوم|چند|چه|لیست|فهرست|انقضای|اعتبار|سررسید) ?ی? ?(تا )?(ضمانت ?نامه|سفته)/, own: /^(ضمانت|نامه|سفته|تضمین|منقضی|انقضا\S*|تمدید|اعتبار|سررسید|معتبر|فعال|لیست|فهرست|تمام|شود|میشه|شد)$/ },
  letters: { label: 'نامه‌ها', domain: 'office', kinds: ['letter', 'file_letter'], ask: /(^| )(نامه|مکاتب|مراسل|ابلاغیه)/, own: /^(نامه\S*|مکاتب\S*|مراسل\S*|ابلاغیه|رسیده|وارده|صادره|ارسالی|دریافتی|فرستاده|امده|اومده|زده|زدیم|جواب|پاسخ|بی|بدون|اخرین|ماند\S*|مانده|نداده|نشده|داده)$/ },
  statements: { label: 'صورت‌وضعیت‌ها', domain: 'finance', kinds: [], ask: /(اخرین|شماره|مبلغ|کدام|چند|لیست|فهرست|چندمین)( \S+){0,3} صورت ?وضعیت|صورت ?وضعیت\S*( \S+){0,7} (تایید|رسیدگی|پرداخت|چندم|شماره|در چه مرحله|کجاست|چند|کدام|مبلغ|منتظر)/, own: /^(صورت|وضعیت\S*|اخرین|مبلغ|شماره|تایید|رسیدگی|پرداخت|لیست|فهرست|چندم|چندمین|مرحله|منتظر)$/ },
  land: { label: 'زمین و تقاطع‌ها', domain: 'project', kinds: ['parcel', 'crossing'], ask: /(^| )(زمین|تملک|اراضی|مالک|معارض|ازاد ?سازی|تحصیل|قطعات|قطعه|حریم|تقاطع|کراسینگ)|مجوز\S* (عبور|تقاطع|راه|راه ?اهن|محیط|منابع)/, own: /^(زمین\S*|تملک\S*|اراضی|مالک\S*|معارض\S*|ازاد\S*|سازی|تحصیل|قطع\S*|حریم|تقاطع\S*|کراسینگ\S*|مجوز\S*|عبور|راه|پرداخت|مسیر|صادر|گرفته|مانده)$/ },
  daily: { label: 'کارگاه و گزارش روزانه', domain: 'project', kinds: ['report'], ask: /گزارش\S* (روزانه|کارگاه|دیروز|امروز)|(چند|تعداد) (نفر|نیرو|کارگر|اکیپ|ماشین|دستگاه)|نیروی? (انسانی|کار|کارگاه|فعال)|(^| )نیرو(ها)?( |$)|نفرات|ماشین ?الات|(توقف|تعطیل)\S*.*(کدام|چه|علت|چرا|دیروز|امروز|اخیر)|(کارگاه|سایت)( \S+){0,4} (دیروز|امروز|چه خبر|تعطیل)|(دیروز|امروز)( \S+){0,5} (کارگاه|سایت)/, own: /^(گزارش\S*|روزانه|کارگاه|سایت|نیرو\S*|انسانی|نفر\S*|کارگر|اکیپ|ماشین|الات|دستگاه|تعداد|فعال|توقف\S*|تعطیل|دیروز|بود|علت|اخیر|اخرین|کار|بیکار)$/ },
  orders: { label: 'سفارش‌ها و محموله‌ها', domain: 'project', kinds: ['order', 'shipment'], ask: /سفارش|محموله|(^| )(حمل|بارنامه|بار)( |$)|سازنده|تامین ?کننده|فروشنده|در راه (است|هست|داریم)/, own: /^(سفارش\S*|محموله\S*|حمل|بارنامه|بار|سازنده\S*|تامین|کننده\S*|فروشنده\S*|خرید|راه|رسیده|میرسد|می|رسد|رسد|کالا\S*|اقلام)$/ },
  docs: { label: 'مدارک و نقشه‌ها', domain: 'documents', kinds: ['doc', 'file_doc'], ask: /نقشه|(^| )(مدرک|مدارک)|دیتا ?شیت|(^| )(afc|ifc|ifa|afd)( |$)|اسناد مهندسی/, own: /^(نقشه|مدرک|مدارک|دیتا|شیت|afc|ifc|ifa|afd|اسناد|مهندسی|معوق|تایید|صادر|مانده|عقب|افتاده|نشده|وضعیت)$/ },
  tests: { label: 'آزمون فشار', domain: 'project', kinds: [], ask: /هیدرو ?(تست|استاتیک)|تست فشار|ازمون فشار|ازمایش فشار|(پک|سکشن|مقطع)\S* (تست|ازمایش)/, own: /^(هیدرو\S*|تست\S*|فشار|ازمون|ازمایش\S*|پک\S*|سکشن\S*|مقطع\S*|قبول|رد|مرحله|انجام)$/ },
  locals: { label: 'ذی‌نفعان و اهالی', domain: 'project', kinds: ['concern', 'talk'], ask: /ذی ?نفع|اهالی|(^| )(شورا|دهیار|فرماندار|بخشدار|استاندار)\S*|نگرانی|(نارضایتی|اعتراض) (مردم|محلی|اهالی)/, own: /^(ذی|نفع\S*|ذینفع\S*|اهالی|نگرانی\S*|نارضایتی|مردم|محلی)$/ },
  milestones: { label: 'نقاط عطف', domain: 'project', kinds: [], ask: /مایلستون|نقاط عطف|نقطه عطف|نقطه ?های عطف|رویداد\S* کلیدی|(تاریخ|موعد|زمان) (پایان|اتمام|خاتمه|بهره ?برداری|راه ?اندازی)|کی (تمام|به پایان|به بهره ?برداری|راه ?اندازی)/, own: /^(مایلستون\S*|نقاط|نقطه|عطف|رویداد\S*|کلیدی|تاریخ|موعد|زمان|پایان|اتمام|خاتمه|بهره|برداری|راه|اندازی|کی|تمام|بعدی|میشه|میشود)$/ },
  ncr: { label: 'عدم انطباق و اقدام اصلاحی', domain: 'project', kinds: ['ncr', 'capa'], ask: /(^| )(ncr|capa)( |$)|عدم انطباق|اقدام\S* اصلاحی/, own: /^(ncr|capa|عدم|انطباق\S*|اقدام\S*|اصلاحی)$/ },
}
const PAPER = /(ضمانت|موافقت|توافق|بیمه|مناقصه|گواهی|اساس|بخش|تفاهم|صلح|برنامه|مبایعه|قطع|دعوت|تایید|وکالت|شناس|فرم|بار) ?نامه/g
export function topicIn(n: string): TopicId | null {
  const bare = n.replace(PAPER, (m) => m.replace(' ', '').replace('نامه', 'ـن'))
  for (const [id, t] of Object.entries(TOPICS) as [TopicId, (typeof TOPICS)[TopicId]][]) if (t.ask.test(id === 'letters' ? bare : n)) return id
  return null
}

// ── what the assistant may keep or prepare, each only after the person says yes
const NUM: Record<string, number> = { یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10, پانزده: 15, بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60, هفتاد: 70, هشتاد: 80, نود: 90 }
const value = (n: string): number | null => { const m = /(\d+(?:[.٫]\d+)?)/.exec(n); if (m) return Number(m[1].replace('٫', '.')); const w = n.split(' '), i = w.findIndex((x) => x in NUM); return i < 0 ? null : NUM[w[i]] + (w[i + 1] === 'و' && (NUM[w[i + 2]] ?? 99) < 10 && NUM[w[i]] >= 20 ? NUM[w[i + 2]] : 0) }
/** the bound of a watch: the number said with its comparison or its unit. «۴۸» in «خط ۴۸ اینچ» is the project's name, never the bound */
const bound = (n: string): number | null => {
  const t = n.replace(new RegExp(`(\\d+|${Object.keys(NUM).join('|')})( و (${Object.keys(NUM).join('|')}))? ?اینچ\\S*`, 'g'), ' '), near = /(?:زیر|بالای|کمتر از|بیشتر از|پایین ?تر از|بالاتر از|بیش از|کم ?تر از)( .+)/.exec(t.replace(/زیر نظر/g, ''))?.[1]
  const unit = new RegExp(`(?:^| )((?:\\d+(?:[.٫]\\d+)?|(?:${Object.keys(NUM).join('|')})(?: و (?:${Object.keys(NUM).join('|')}))?)) ?(?:درصد|روز|٪|واحد|مورد|امتیاز)`).exec(t)?.[1]
  return (near ? value(near.trim()) : null) ?? (unit ? value(unit) : null) ?? value(t.trim())
}
export interface Watch { op: 'below' | 'above' | 'silent'; value: number }
export const WATCH = /دیده ?بان|زیر نظر (بگیر|داشته|باشد|باشه)|حواست (باشد|باشه|به)|(خبرم|خبردارم|اگاهم|مطلعم) کن|(هشدار|خبر) بده/
/** «اگر پیشرفت کویر از ۴۰ درصد کمتر شد»; «اگر ۵ روز گزارشی نیامد» */
export function watchIn(n: string, metric: string | undefined): Watch | null {
  const v = bound(n); if (v == null) return null
  if (/روز/.test(n) && /(گزارش|ثبت|خبر|داده)\S* ?(\S+ )?(نیامد|نیاد|نیاید|نداد|ندهد|نرسید|نرسد|نشد|نشود|نبود)|بی ?خبر/.test(n)) return { op: 'silent', value: v }
  if (!metric) return null
  if (/زیر|کمتر|پایین|کم ?تر|افت/.test(n.replace(/زیر نظر/g, ''))) return { op: 'below', value: v }
  return /بالا|بیشتر|بیش|فراتر|گذشت|رد شد|رسید|برسد|برسه/.test(n) ? { op: 'above', value: v } : null
}
export type Level = 'critical' | 'high' | 'medium' | 'low'
export interface Draft { kind: 'issue' | 'action' | 'risk'; title: string; due: string | null; /** the name as it was said; the form looks for it among its own people */ owner?: string; level?: Level }
export const DRAFT = /(^| )(مسئله|مساله|مشکل|مانع|اقدام|کار|پیگیری|وظیفه|ریسک)(ی|ای)?( \S+)*? (ثبت|ایجاد|تعریف|یادداشت|اضافه) (کن|کنید|بکن|شود|بشه)|(^| )(ثبت|ایجاد|تعریف) (یک |یه )?(مسئله|مساله|مشکل|مانع|اقدام|پیگیری|وظیفه|ریسک)( |$)/
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10)
/** «تا فردا»، «تا ده روز دیگر»، «تا آخر ماه»، «تا ۱۵ بهمن» */
export function dueIn(n: string, today: string): string | null {
  if (/پس ?فردا/.test(n)) return plus(today, 2)
  if (/تا فردا|برای فردا/.test(n)) return plus(today, 1)
  const m = /(\d+|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|پانزده|بیست) (روز|هفته|ماه) (دیگر|دیگه|اینده|بعد)/.exec(n)
  if (m) return plus(today, (Number(m[1]) || NUM[m[1]]) * (m[2] === 'روز' ? 1 : m[2] === 'هفته' ? 7 : 30))
  if (/(اخر|پایان) (این )?هفته/.test(n)) { const d = new Date(`${today}T00:00:00Z`).getUTCDay(); return plus(today, (4 - d + 7) % 7) }
  const j = isoToJalali(today); if (!j) return null
  if (/(اخر|پایان) (این )?ماه/.test(n)) return jalaliToIso(j.jy, j.jm, jalaliMonthLength(j.jy, j.jm))
  const d = new RegExp(`(\\d{1,2}|${Object.keys(NUM).join('|')}) ?(?:ام |م )?(${JALALI_MONTHS.map(normalise).join('|')})`).exec(n)
  if (!d) return null
  const jm = JALALI_MONTHS.map(normalise).indexOf(d[2]) + 1, jd = Number(d[1]) || NUM[d[1]], jy = jm < j.jm || (jm === j.jm && jd < j.jd) ? j.jy + 1 : j.jy
  return jd >= 1 && jd <= jalaliMonthLength(jy, jm) ? jalaliToIso(jy, jm, jd) : null
}
const PERSON = '((?:آقای |خانم |مهندس |دکتر )?[^\\s،,.؛:]+(?: [^\\s،,.؛:]+){0,2}?)(?: (?:باشد|باشه|است|بشه|شود))?(?=\\s*[،,.؛]| و | (?:با )?(?:مهلت|موعد|سررسید|شدت|سطح)| تا |$)'
/** «مسئولش رضا احمدی»، «با مسئولیت خانم کاظمی» */
const OWNER = new RegExp(`(?:^|[\\s،,.؛])(?:و )?(?:(?:مسئول|مسوول|مالک|پیگیر|متولی)(?: ?(?:ش|اش|آن|ان)| (?:انجام|پیگیری)(?: ?ش| ?اش| آن)?) (?:هم )?|با مسئولیت )${PERSON}`)
const OWNER_AFTER = new RegExp(`[،,.؛]\\s*(?:و )?(?:مسئول|مسوول|مالک|پیگیر|متولی) ${PERSON}`)
const DUE = /[،,]?\s*(?:و )?(?:(?:با )?(?:مهلت|موعد|سررسید)(?: ?ش| ?اش| آن)? (?:هم )?)?(?:تا|برای) (?:پس ?فردا|فردا|(?:آخر|پایان)(?: این)? (?:هفته|ماه)|\S+ (?:روز|هفته|ماه) (?:دیگر|دیگه|آینده|بعد)|[۰-۹\d]{1,2}(?: ?ام)? (?:فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند))(?=[\s،,.؛]|$)/
const LEVEL_IN = /(?:سطح|شدت|اهمیت)(?: ?ش| ?اش| آن)? (?:هم )?(بحرانی|خیلی زیاد|زیاد|بالا|متوسط|کم|پایین)/
/** «…، بحرانی»: said alone at the end */
const LEVEL_LAST = /(?<=[،,]\s*)(بحرانی|خیلی زیاد|متوسط)\s*[.،]?\s*$/
const levelOf = (w: string): Level => (/بحرانی/.test(w) ? 'critical' : /متوسط/.test(w) ? 'medium' : /کم|پایین/.test(w) ? 'low' : 'high')
/** the words the person wants written, as he said them: what follows «:» or «که»، without the asking, the person in charge, the date and the level */
export function draftIn(question: string, today: string): Draft {
  const flat = question.replace(/[\u200c\s]+/g, (m) => (m === '\u200c' ? m : ' ')).trim()
  // the same letters with spaces for half spaces, so that every place found in it is the place in what was said
  const spaced = flat.replace(/\u200c/g, ' '), n = normalise(question), head = n.split(/ که | تا /)[0]
  const kind: Draft['kind'] = /ریسک/.test(head.split(/ (?:ثبت|ایجاد|تعریف|یادداشت|اضافه) /)[0]) || /(?:ثبت|ایجاد|تعریف) (?:یک |یه )?ریسک/.test(head) ? 'risk' : /مسئله|مساله|مشکل|مانع/.test(head) ? 'issue' : 'action'
  const cuts: [number, number][] = [], who = OWNER.exec(spaced) ?? OWNER_AFTER.exec(spaced), lv = LEVEL_IN.exec(spaced) ?? LEVEL_LAST.exec(spaced), adj = /(?:ریسک|مسئله|مشکل|مانع)(?: ?ی| ?ای)? (بحرانی|مهم)(?= )/.exec(spaced.split(/ (?:ثبت|ایجاد|تعریف|اضافه) /)[0]), when = DUE.exec(spaced)
  for (const m of [who, lv, when]) if (m) cuts.push([m.index, m.index + m[0].length])
  let q = flat; for (const [a, b] of cuts.sort((x, y) => y[0] - x[0])) q = `${q.slice(0, a)}، ${q.slice(b)}`
  q = q.replace(/،(\s*،)+/g, '،').replace(/\s+/g, ' ').trim()
  const after = /[:：]\s*(.+)$/.exec(q)?.[1] ?? /(?:ثبت|ایجاد|تعریف|یادداشت|اضافه) (?:کن|کنید|بکن|شود|بشه)\s*(?:که|،)?\s+(.{4,})$/.exec(q)?.[1] ?? /(?:^| )(?:که|با عنوان|با موضوع|برای اینکه) (.{4,}?)(?: (?:را|رو))? ?(?:ثبت|ایجاد|تعریف|یادداشت|اضافه) /.exec(q)?.[1] ?? ''
  const title = after.replace(/\s*،\s*/g, '، ').replace(/\s+/g, ' ').replace(/^(?:[،\s]|(?:با )?(?:عنوان|موضوع)(?: ?ش| ?اش)? )+|[.،؟!\s]+$/g, '').slice(0, 200)
  const owner = who?.[1].replace(/^(آقای|خانم|مهندس|دکتر) /, '').trim(), level = lv ? levelOf(lv[1]) : adj ? levelOf(adj[1]) : undefined
  return { kind, title, due: dueIn(n, today), ...(owner ? { owner } : {}), ...(level ? { level } : {}) }
}
