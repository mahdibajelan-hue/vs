/**
 * From a question to a plan: which read-only tool answers it, about which projects, over which time. These rules know the ordinary ways managers
 * ask; only when they are not sure does the server's model propose a plan, and that one passes `checkPlan` here as well. A plan holds no figure
 * and no permission: every tool reads with the person's own rights. Pure.
 */
import { normalise } from '../../reporting/lib/assistantCore'
import { shareIn, workOf } from './claim'
import { METRICS } from './metrics'

export const TOOLS = {
  portfolio: 'مرور یا رتبه‌بندی همهٔ پروژه‌ها', project: 'وضعیت یک پروژه', deviations: 'انحراف‌های یک پروژه از برنامه', causes: 'علت عقب‌ماندگی', figure: 'مقدار یک شاخص',
  issues: 'مسائل و موانع مهم باز', overdue: 'تصمیم‌ها، اقدام‌ها و مسائل از مهلت گذشته', inbox: 'کارتابل خود شخص', risks: 'مهم‌ترین ریسک‌ها', finance: 'وضعیت مالی و قرارداد', compare: 'مقایسهٔ چند پروژه',
  change: 'تغییر نسبت به چند روز پیش', quality: 'به‌روز و کامل بودن داده', meeting: 'جلسه‌های پیش رو و آماده‌سازی برای یک جلسه', visit: 'آماده‌سازی برای بازدید و مأموریت', claim: 'سنجش درصدی که کسی دربارهٔ یک کار ادعا کرده است',
  contract: 'جست‌وجوی موضوعی در متن قرارداد', resolutions: 'مصوبه‌های جلسات', find: 'پیدا کردن یک سابقه با نام یا شماره', help: 'راهنمای توانایی دستیار', cannot: 'خارج از کار دستیار', unknown: 'نامفهوم',
} as const
export type Tool = keyof typeof TOOLS
export interface Named { id: string; name: string; short?: string | null }
export interface Plan {
  tool: Tool
  projects: string[]
  /** asked about all projects */
  all: boolean
  /** the name fits several projects: they are offered, nothing is guessed */
  choices?: string[]
  metric?: string
  /** only this kind of overdue work was asked for */
  only?: 'decision' | 'action'
  days?: number
  order?: 'worst' | 'best'
  n?: number
  words?: string
  why?: 'write' | 'closed'
  /** a claim: the share that was said (0..100) and the work it was said about */
  claimed?: number
  work?: string
  /** meetings of which days, and whether a file for one of them is wanted */
  when?: 'today' | 'tomorrow' | 'week' | 'next'
  prep?: boolean
  /** only what is past its date */
  late?: boolean
  /** the rules are certain; otherwise the model may be asked */
  sure: boolean
}
export interface Context { projects: string[]; tool: Tool | null; metric?: string }

const COMMON = new Set('پروژه پروژه‌های پروژه‌ی پروژهٔ احداث خط لوله اینچ انتقال گاز و از تا طرح فاز شماره واحد حدفاصل کیلومتر ایستگاه کار های ها ی به بر روی با کارهای تکمیلی فرضی آزمایشی داده تاسیسات تاسیس ساخت اجرای سامانه'.split(' ').map(normalise))
const words = (s: string) => normalise(s).replace(/[-–—/\\+_]/g, ' ').split(' ').filter((w) => w && !COMMON.has(w))
/** «پروژهٔ مارون» → the projects whose distinctive words are said; the best ones when several share them */
export function matchProjects(question: string, list: Named[]): string[] {
  const n = ` ${normalise(question).replace(/[-–—/\\+_]/g, ' ')} `, said = new Set(n.trim().split(' '))
  const size = new Set([...n.matchAll(/ (\d+) ?(?:اینچی?|کیلومتری?) /g)].map((m) => m[1]))
  const own = list.map((p) => ({ id: p.id, w: new Set([...words(p.name), ...words(p.short ?? '')]) }))
  const many = (w: string) => own.filter((o) => o.w.has(w)).length
  const hits = own.map((o) => ({ id: o.id, s: [...o.w].reduce((t, w) => {
    if (/^\d+$/.test(w)) return t + (size.has(w) ? 1 / many(w) : 0)
    const hit = w.length > 2 && (said.has(w) || (w.length > 3 && [...said].some((x) => x.length > w.length && x.startsWith(w) && /^(ی|م|ه|ها)$/.test(x.slice(w.length)))))
    return t + (hit ? 1 + 1 / many(w) : 0)
  }, 0) })).filter((h) => h.s > 0)
  const best = Math.max(0, ...hits.map((h) => h.s))
  return hits.filter((h) => h.s >= best - 1e-9).map((h) => h.id)
}
/** two or more projects named in one question: each part between the joining words is matched by itself */
function matchEach(question: string, list: Named[]): string[] {
  const parts = normalise(question).split(/ (?:و|با|یا|نسبت به|در برابر) /)
  return [...new Set(parts.map((p) => matchProjects(p, list)).filter((x) => x.length === 1).flat())]
}

const NUM: Record<string, number> = { یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10, پانزده: 15, بیست: 20 }
const numeral = (s: string) => NUM[s] ?? (/^\d+$/.test(s) ? Number(s) : null)
export function daysOf(n: string): number | undefined {
  const m = /(\d+|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|پانزده|بیست) (روز|هفته|ماه)/.exec(n)
  const unit = (u: string) => (u === 'روز' ? 1 : u === 'هفته' ? 7 : 30)
  if (m) return Math.min(365, (numeral(m[1]) ?? 1) * unit(m[2]))
  if (/دیروز/.test(n)) return 1
  if (/پریروز/.test(n)) return 2
  if (/هفته/.test(n)) return 7
  if (/ ماه|ماه (پیش|قبل|گذشته)|ماهانه/.test(` ${n}`)) return 30
  return undefined
}
const LABELS = Object.values(METRICS).flatMap((m) => [m.label, m.id.length > 2 && /^[a-z]+$/.test(m.id) ? m.id : '', ...m.words].filter(Boolean).map((w) => ({ id: m.id, w: normalise(w.replace(/\(.*?\)/g, '')) }))).sort((a, b) => b.w.length - a.w.length)
export const metricIn = (n: string): string | undefined => LABELS.find((l) => ` ${n} `.includes(` ${l.w} `) || (l.w.length > 5 && n.includes(l.w)))?.id

const WRITE = /(ثبت|ارسال|تایید|حذف|پاک|ایجاد|امضا|ابلاغ|ویرایش|رد|اصلاح|تعریف) (کن|کنید|بکن|بزن)( |$)|بفرست|فرستاده شود|(نامه|پیام|دستور) (بنویس|بده|بزن)|تغییر بده|ببند(ش)?( |$)|زنگ بزن|یادآوری (کن|بفرست)|جلسه (بذار|بگذار|تنظیم)|جلسه.* (بذار|بگذار|تنظیم کن|لغو کن)/
const CLOSED = /شایستگی|شخصیت|روانشناس|رمز( |$)|پسورد|حقوق و دستمزد|فیش حقوق|چهره|لاگ (ورود|امنیت)|(چه کسی|کی) (وارد|ورود)/
const ALL = /همه ?ی? پروژه|کل پروژه|تمام پروژه|(کدام|کدوم|چه) (یک از )?پروژه|پروژه ?ها(ی|یی|یمان|مون|یم|مان)?( |$)|سبد|پورتفو|شرکت( |$)|(کدام|کدوم) (بدتر|بهتر)/
const SAME = /(همین|همان|این|آن|اون) ?(پروژه|یکی|ها|دو|طرح)|آنها|اونها|اینها|(^| )(آن|اون|این)( |$)|همونجا|(^| )(و |خب )?(چرا|علتش|دلیلش)( |$)/

const SAYS = /می ?گوی|می ?گه|میگ|می ?گن|گفت|ادعا|مدعی|اعلام|راست|درست( است| میگ| می ?گ|ه)|واقعا|حقیقت/
const DONE = /(تمام|انجام|اجرا|تکمیل|پیش|کامل)( \S+)? ?(شده|رفته|است|کرده|شد( |$))|پیشرفت (داشته|کرده|دارد|داره)/
/** a subject of the contract's text, and the ways of asking for it */
const CLAUSE = /(چه|چی) (می ?گوید|می ?گه|میگه|نوشته|گفته|امده|اومده)|متن|(^| )بند|(^| )ماده|طبق|شرط|شرایط|جریمه|تضمین|ضمانت|پیش ?پرداخت|فورس|قاهره|قهری|خسارت|تمدید|فسخ|تعلیق|خاتمه|اختلاف|داوری|بیمه|مالیات|کسور|حسن انجام|تعدیل|تحویل|مدت (پیمان|قرارداد)|کار اضافی|واگذاری/
const LAW = /جریمه تاخیر|خسارت تاخیر|(^| )فسخ|فورس ?ماژور|قوه قاهره|حوادث قهری|حسن انجام کار|ضمانت ?نامه|پیش ?پرداخت|وجه التزام|حل اختلاف|شرایط (عمومی|خصوصی)|دوره تضمین/
const FILLER = new Set('خط در از به با تا را رو و یا که برای درباره درمورد مورد این آن اون همین ما من شما چه چی چیه چیست چقدر چند کدام کدوم آیا است هست هستند شده شد می گوید میگوید میگه گفته نوشته آمده اومده بگو بده نشان کن کنید بگرد پیدا متن قرارداد قراردادها پیمان طبق مطابق بند بندهای مصوبه مصوبات ها های هایی باز پروژه پروژه‌ها طرح جلسه جلسات برام برایم لطفا یک یه دارد داره داریم کجا کجای هنوز همه تمام ی پیمانکار کارفرما ناظر'.split(' ').map(normalise))
/** what is left of a question when the project's name and the words of asking are taken away */
function topic(question: string, list: Named[], ids: string[]): string {
  const own = new Set(ids.flatMap((id) => { const p = list.find((x) => x.id === id); return p ? [...words(p.name), ...words(p.short ?? '')] : [] }))
  return normalise(question).replace(/[-–—/\\+_٪%]/g, ' ').split(' ').filter((w) => w && !FILLER.has(w) && !own.has(w) && !/^(اینچ|اینچی|درصد)$/.test(w)).join(' ').trim()
}
const whenOf = (n: string): Plan['when'] => (/امروز|امشب|الان/.test(n) ? 'today' : /فردا/.test(n) && !/پس ?فردا/.test(n) ? 'tomorrow' : /هفته|پس ?فردا|روزهای اینده/.test(n) ? 'week' : 'next')

/** words that may stand in a general question about the state of the projects */
const PLAIN = /^(وضع\S*|اوضاع|احوال|حال\S*|چطور\S*|چگونه|چه|چی|خبر\S*|خلاصه\S*|گزارش\S*|در|از|به|با|تا|را|رو|و|یا|که|برای|درباره|کجا\S*|کار\S*|بگو\S*|بده\S*|بدهید|بفرما\S*|سلام\S*|درود|مرور\S*|نمای?|کلی|کل|جور\S*|طور\S*|پروژه\S*|طرح\S*|خط\S*|ایستگاه\S*|سبد|شرکت|فرین|من|ما|مان|شما|برام|برایم|برایمان|برامون|یک|یه|این|آن|اون|همین|همان|اش|امروز|الان|اکنون|فعلا|فعلی|جاری|است|هست\S*|هستند|باشد|شده|شد|می|دارد|دارند|دارد|داریم|دارم|پیش|رود|ره|میره|کن|کنید|لطفا|کوتاه|سریع|کامل|آخرین|جدید|تازه|مهم|چقدر|چند|روند|اجرا|رفته|پیشرفت|مدیریت\S*|نشان|نشون|بدان\S*|بدون\S*|اینجا|خوب|بد|ها|های|هم)$/
export function planOf(question: string, list: Named[], ctx: Context | null = null): Plan {
  const n = normalise(question), metric = metricIn(n), days = daysOf(n)
  const has = (r: RegExp) => r.test(n)
  const worst = /بدترین|بیشترین (انحراف|تاخیر|عقب|ریسک|مشکل|مسئله|توقف|مغایرت|بدهی)|عقب ?تر|بحرانی|ضعیف|وخیم|نگران|پایین ?ترین|کمترین (پیشرفت|سلامت)|خطر|بدتر/, best = /بهترین|جلوتر|موفق|بالاترین (پیشرفت|سلامت)|بیشترین (پیشرفت|سلامت)|بهتر/
  const rank = /(\d+|یک|دو|سه|چهار|پنج|شش|هفت|ده) (پروژه|مورد|تا|ریسک|مسئله|مشکل|مانع)/.exec(n)
  const plan: Plan = { tool: 'unknown', projects: [], all: false, sure: false }
  if (metric) plan.metric = metric
  if (rank) plan.n = Math.min(20, numeral(rank[1]) ?? 5)
  if (has(best) && !has(worst)) plan.order = 'best'; else if (has(worst)) plan.order = 'worst'

  // about whom
  const wide = has(ALL) && !has(/(همین|همان|این|آن) ?پروژه/), named = matchProjects(question, list), each = matchEach(question, list)
  if (each.length > 1) plan.projects = each
  else if (named.length === 1) plan.projects = named
  else if (named.length > 1 && !wide) plan.choices = named
  else if (wide) plan.all = true
  else if (ctx?.projects.length && (has(SAME) || !has(/پروژه/) || has(/پروژه (چطور|چه|چقدر|چند|الان|کی)/))) plan.projects = ctx.projects
  const one = plan.projects.length > 0 || !!plan.choices
  const to = (tool: Tool, extra: Partial<Plan> = {}): Plan => {
    const p = { ...plan, tool, sure: true, ...extra }
    if (!p.projects.length && !p.choices && !['inbox', 'help', 'cannot', 'find', 'meeting', 'visit'].includes(tool)) p.all = true
    if (tool !== 'figure' && tool !== 'portfolio' && tool !== 'change' && tool !== 'compare') delete p.metric
    return p
  }

  if (!n) return plan
  if (has(CLOSED)) return to('cannot', { why: 'closed' })
  if (has(WRITE)) return to('cannot', { why: 'write' })
  if (has(/^(سلام|درود)?( )?(راهنما|کمک)$|چه (کار|سوال|پرسش)(ی|ها|هایی|هایی را|هایی رو)? (می ?توانی|می ?تونی|بلدی|ازت|بپرسم)|چی (بلدی|بپرسم|می ?تونی)|چکار می ?(توانی|تونی|کنی)|تو (کی|چی) هستی/) && !has(/بازدید|ماموریت|سایت|کارگاه|جلسه/)) return to('help')
  const mine = has(/(تایید|امضا|اقدام) (کنم|بکنم|من)|منتظر (من|تایید من|امضای من)|کارتابل/), share = shareIn(question), work = workOf(question)
  // «هفتاد درصد لوله‌گذاری تمام شده»: something said in a meeting, to be put beside what is approved
  if (!mine && !has(/قرارداد|چند درصد|چرا|علت/) && ((share != null && (has(SAYS) || has(DONE))) || (has(SAYS) && has(/(تمام|تکمیل|کامل) شد/) && work))) return to('claim', { claimed: share ?? 100, work, ...(work ? {} : { words: topic(question, list, plan.projects).replace(new RegExp(`(${SAYS.source}|تمام|انجام|تکمیل|\\d+)\\S*`, 'g'), '').replace(/\s+/g, ' ').trim() }) })
  if (!mine && has(/مصوب/)) { const late = has(/معوق|عقب|گذشت|دیر|بدقول|رد شد/), w = has(/درباره|در مورد|راجع|موضوع/) ? topic(question.replace(/^.*?(درباره|دربارهٔ|در مورد|راجع به|موضوع)/, ''), list, plan.projects) : ''; return to('resolutions', { ...(late ? { late } : {}), ...(w ? { words: w } : {}) }) }
  if (!mine && has(/بازدید|ماموریت|سرکشی|می ?ر(وم|م) (سایت|کارگاه|سر پروژه)|(سایت|کارگاه|سر پروژه) می ?ر(وم|م)( |$)/) && !has(/چند (بازدید|ماموریت)|هزینه|مسئله|مشکل/)) return to('visit', { prep: true })
  if (!mine && (has(LAW) || (has(/قرارداد|(^| )پیمان( |$)/) && has(CLAUSE))) && !has(/درخواست تغییر|ریسک|پرداخت معوق/)) { const w = topic(question, list, plan.projects); if (w) return to('contract', { words: w }) }
  if (!mine && has(/جلسه|جلسات|ملاقات|دیدار|تقویم|برنامه (امروز|فردا|هفته|فردای|امروز) ?(من|م|ام)?( |$)/) && !has(/صورت ?جلسه|خلاصه (وضع|پروژه)/)) {
    const prep = has(/اماده|خلاصه|پرونده|بپرسم|بدانم|لازم است|چه بگویم|مرور کن/), who = /(?:جلسه|ملاقات|دیدار)(?: (?:امروز|فردا|این هفته|بعدی?|پیش رو))? (?:با|درباره|در مورد|راجع به) (.+?)(?: (?:اماده|چه|چی|کی|ساعت|هست|است|دارم|داریم|فردا|امروز|را|رو|مرا|منو|من|اماده)( |$)|$)/.exec(n)?.[1]
    return to('meeting', { when: whenOf(n), ...(prep ? { prep } : {}), ...(who ? { words: who.replace(/^(اقای|خانم|مهندس|دکتر) /, '') } : {}) })
  }
  if (has(/کارتابل|(منتظر|معطل)( \S+)? من( |$)|(امضا|تایید|اقدام|کار)( \S+)? من( |$)|(باید|چیزی|چی).*(امضا|تایید|انجام) (کنم|بدهم|بدم)|کارهای (من|خودم|امروزم)|روی میز (من|م)|(دست|پیش) من( |$)|برای (امضا|تایید) دارم/)) return to('inbox')
  const m = /دنبال (.+) (?:بگرد|می ?گردم|هستم)/.exec(n) ?? /(?:پیدا کن|بگرد|جستجو کن|سرچ کن|دنبال)(?: دنبال)?(.*)/.exec(n), before = /^(.*?) ?(?:را|رو)? (?:پیدا کن|برایم پیدا|برام پیدا|کجاست|کجا ثبت)/.exec(n)
  if (m || before) return to('find', { words: (m?.[1].trim() || before?.[1] || '').replace(/^(برام|برایم|را|رو|یک|به) /, '').replace(/ (را|رو|برام|برایم|برام رو)$/, '').trim(), choices: undefined })
  if (has(/مقایسه|قیاس/) || (plan.projects.length > 1 && has(/ یا | نسبت به | در برابر |بهتر|بدتر|جلوتر|عقب ?تر/))) return to('compare')
  if (has(/(تغییر|فرق|عوض|پیشرفت|جلو|حرکت|اتفاق)\S*.*(هفته|ماه|دیروز|روز (گذشته|پیش|قبل|اخیر))|(هفته|ماه|روز) (گذشته|پیش|قبل|اخیر|جاری).*(تغییر|فرق|چه شد|چی شد|جلو|عوض|پیشرفت|اتفاق|بهتر|بدتر)|نسبت به (هفته|ماه|دیروز|\S+ (روز|هفته|ماه))|(بهتر|بدتر|کم|زیاد|بیشتر|کمتر) شده|(از|توی|در) (هفته|ماه) (گذشته|پیش|قبل).*|روند|از دیروز|چه خبر( جدید| تازه)/) && !has(/درخواست تغییر|تغییرات قرارداد|چرا|علت/)) return to('change', { days: days ?? 7 })
  if (has(/به ?روز( |ه|ند|$)|بروز( |ه|$)|کهنه|قابل اعتماد|قابل استناد|(داده|اطلاعات|آمار|عدد)\S* .*(ناقص|کامل|درست|معتبر|قدیمی|اعتماد)|آخرین (ثبت|گزارش|اطلاعات|بار)|گزارش.*(نداده|نمی ?ده|ثبت نشده|ثبت نکرده)|کی ثبت شده/)) return to('quality')
  if (has(/چرا|علت|علل|دلیل|دلایل|ریشه|مقصر|به خاطر چی|باعث|عامل (اصلی)?|عوامل|از کجا آب/)) return to('causes')
  if (has(/(تصمیم|اقدام|تعهد|قول|مصوبه|وعده|کار)\S*.*(عقب|معوق|گذشت|مانده|مونده|دیر|نشده|در انتظار|منتظر|باز)|معوق|(مهلت|موعد|سررسید|ددلاین)\S*.*(گذشت|رد شد|تمام)|تصمیم|بدقول/) && !has(/مدارک|نقشه|مدرک|پرداخت معوق|تعهدات پرداخت|شاخص/) ) return to('overdue', has(/تصمیم/) && !has(/اقدام|تعهد|کار|مسئله|مسائل/) ? { only: 'decision' } : has(/اقدام/) && !has(/تصمیم|تعهد|مسئله|مسائل/) ? { only: 'action' } : {})
  if (has(/ریسک|تهدید|خطر/) && !has(/توان پاسخ به ریسک|شدت ریسک/)) return to('risks')
  if (has(/مشکل|مشکلات|مسئله|مسائل|مساله|موانع|مانع|گیر|گرفتاری|گره|معضل|چالش/) && !has(/عمر مسائل|شدت مسائل/)) return to('issues')
  if (has(/وضع(یت)? (مالی|قرارداد|پول)|مالی|قرارداد|صورت ?وضعیت|درخواست تغییر|تغییرات|الحاقیه|پول|بودجه|هزینه|نقدینگی|پرداخت|بدهی|طلب|مطالبات/) && !(metric && METRICS[metric].domain === 'finance' && has(/چند|چقدر|چیه|چیست|مقدار|مبلغ|عدد|cpi/))) return wide && plan.metric && plan.order ? to('portfolio') : to('finance')
  if (metric && !one && (plan.order || has(/کدام|کدوم/))) return to('portfolio', { order: plan.order ?? 'worst' })
  if (has(/انحراف|عقب|تاخیر|از برنامه|جلو (هست|است|هستیم)/) && (one || !wide) && !has(/چند|چقدر|چه قدر/)) return one ? to('deviations') : to('portfolio', { metric: 'gap', order: 'worst' })
  if (metric && one && !(metric === 'health' && has(/حال|چطور|چگونه/))) return to('figure')
  if (metric && metric !== 'health') return to('figure')
  if (has(/عقب|انحراف|تاخیر/)) return to('portfolio', { metric: 'gap', order: 'worst' })
  if (plan.order || wide) return to('portfolio', { order: plan.order ?? 'worst', ...(plan.metric ? {} : { metric: 'health' }) })
  // «چطور» alone does not make a question about projects: with two or more words that belong to no project and no work here, nothing is guessed
  if (!plan.choices && !named.length && !each.length && n.split(' ').filter((w) => w.length > 1 && !PLAIN.test(w)).length >= 2) return plan
  if (has(/وضع|حال|چطور|چگونه|چه خبر|خلاصه|گزارش|در چه|کجای کار|بگو|سلامت|مرور|نمای کلی|چه جور|چه طور/)) return one ? to('project') : to('portfolio', { metric: 'health' })
  if (one && n.split(' ').length <= 6) return ctx?.tool && !['help', 'cannot', 'find', 'inbox', 'unknown'].includes(ctx.tool) && named.length ? to(ctx.tool, ctx.metric ? { metric: ctx.metric } : {}) : to('project')
  return plan
}

/** a plan proposed by a model: only known tools, allowed projects and known figures pass; anything else falls away */
export function checkPlan(raw: unknown, list: Named[]): Plan | null {
  const r = (raw ?? {}) as Record<string, unknown>, tool = String(r.tool ?? '')
  if (!Object.hasOwn(TOOLS, tool)) return null
  const allowed = new Set(list.map((p) => p.id)), ids = [...new Set((Array.isArray(r.projects) ? r.projects : []).map(String))].filter((x) => allowed.has(x))
  const p: Plan = { tool: tool as Tool, projects: ids, all: !ids.length, sure: true }
  if (typeof r.metric === 'string' && Object.hasOwn(METRICS, r.metric)) p.metric = r.metric
  if (Number.isFinite(Number(r.days)) && Number(r.days) > 0) p.days = Math.min(365, Math.round(Number(r.days)))
  if (r.order === 'worst' || r.order === 'best') p.order = r.order
  if (Number.isFinite(Number(r.n)) && Number(r.n) > 0) p.n = Math.min(20, Math.round(Number(r.n)))
  if (typeof r.words === 'string') p.words = r.words.slice(0, 80)
  if (tool === 'figure' && !p.metric) return null
  if (tool === 'find' && !p.words) return null
  if (tool === 'cannot') p.why = r.why === 'closed' ? 'closed' : 'write'
  if (tool === 'change') p.days ??= 7
  if (tool === 'meeting') { p.when = r.when === 'today' || r.when === 'tomorrow' || r.when === 'week' ? r.when : 'next'; if (r.prep === true) p.prep = true }
  if (tool === 'visit') p.prep = true
  if (tool === 'resolutions' && r.late === true) p.late = true
  if (tool === 'claim') { const c = Number(r.claimed); if (r.claimed == null || !Number.isFinite(c) || c < 0 || c > 100 || !p.words) return null; p.claimed = c; p.work = workOf(p.words) }
  if (tool === 'contract' && !p.words) return null
  if ((tool === 'meeting' || tool === 'visit') && !ids.length) p.all = false
  return p
}
