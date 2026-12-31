/**
 * «ادعاسنج»: what is said in a meeting («هفتاد درصد لوله‌گذاری تمام شده») beside what the supervision has approved. The amounts are those of the
 * execution module's own progress; activities of different units are never added together, only weighted as the project weights them. Pure.
 */
import { normalise } from '../../reporting/lib/assistantCore'

export interface Work { id: string; label: string; /** the figure of the sheets, for a whole discipline */ metric?: string; said: RegExp; title?: RegExp }
/** the most particular first: a title such as «تکمیل عایق‌کاری … و قراردادن آن در کانال» belongs to the first work it fits */
export const WORKS: Work[] = [
  { id: 'hydro', label: 'آزمایش هیدرواستاتیک', said: /هیدرو ?(تست|استاتیک)|(تست|آزمون|آزمایش) هیدرو/, title: /هیدرو ?(تست|استاتیک)|(تست|آزمون|آزمایش) هیدرو/ },
  { id: 'lower', label: 'لوله‌گذاری', said: /لوله ?گذاری|خواباندن|لوله خوابانده|لوله در کانال|لورینگ|lowering/, title: /قرار ?دادن .*در کانال|لوله ?گذاری|خواباندن لوله|lowering/ },
  { id: 'string', label: 'ریسه‌کردن لوله', said: /ریسه/, title: /ریسه (کردن )?لوله|ریسه ?کردن/ },
  { id: 'film', label: 'پرتونگاری جوش', said: /پرتونگاری|رادیوگرافی/, title: /پرتونگاری|رادیوگرافی/ },
  { id: 'cross', label: 'تقاطع‌ها', said: /تقاطع|کراسینگ|جکینگ|عبور از/, title: /جکینگ|عبور (خط )?(لوله |از )|زیر جاده|تقاطع/ },
  { id: 'cathodic', label: 'حفاظت کاتدی', said: /کاتدی|کاتدیک/, title: /کاتدی/ },
  { id: 'coat', label: 'عایق و پوشش لوله', said: /پوشش|عایق|سرجوش/, title: /عایق|پوشش (لوله|سرجوش)/ },
  { id: 'weld', label: 'جوشکاری لوله', said: /جوش/, title: /جوشکاری لوله|جوش (لوله|خط)|خم زدن و جوش/ },
  { id: 'backfill', label: 'خاکریزی کانال', said: /خاکریزی|پرکردن کانال|پر کردن کانال|بک ?فیل/, title: /پر ?کردن کانال|خاکریزی|داخل کانال و اطراف لوله/ },
  { id: 'trench', label: 'حفاری کانال', said: /حفاری|کانال ?کنی|ترانشه|حفر کانال|کندن کانال/, title: /حفاری کانال|کانال ?کنی|حفر (کانال|ترانشه)/ },
  { id: 'earth', label: 'خاکبرداری و مسیرسازی', said: /خاک ?برداری|مسیر ?سازی|تسطیح|عملیات خاکی/, title: /خاک ?برداری|کندن زمین|مسیر ?سازی|تسطیح/ },
  { id: 'concrete', label: 'بتن‌ریزی', said: /بتن|فونداسیون/, title: /بتن|فونداسیون/ },
  { id: 'rebar', label: 'میلگرد', said: /میلگرد|آرماتور/, title: /میلگرد|آرماتور/ },
  { id: 'cable', label: 'کابل‌کشی', said: /کابل/, title: /کابل/ },
  { id: 'eng', label: 'مهندسی', metric: 'eng', said: /مهندسی|طراحی|نقشه|مدارک/ },
  { id: 'proc', label: 'تأمین کالا', metric: 'proc', said: /تامین|خرید|تدارک|کالا|تجهیزات/ },
  { id: 'cons', label: 'اجرا', metric: 'cons', said: /عملیات اجرایی|پیشرفت اجرا|اجرای کار|بخش اجرا|ساختمان و نصب/ },
  { id: 'actual', label: 'کل پروژه', metric: 'actual', said: /پروژه|کل کار|پیشرفت|کار(ها)?( |$)|خط( |$)|ایستگاه/ },
]
export const workOf = (question: string): string | undefined => { const n = normalise(question); return WORKS.find((w) => w.said.test(n))?.id }

const ONES: Record<string, number> = { یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10, یازده: 11, دوازده: 12, سیزده: 13, چهارده: 14, پانزده: 15, شانزده: 16, هفده: 17, هجده: 18, نوزده: 19 }
const TENS: Record<string, number> = { بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60, هفتاد: 70, هشتاد: 80, نود: 90, صد: 100 }
/** «۷۰٪»، «هفتاد و پنج درصد»، «نصف»؛ a share between 0 and 100 */
export function shareIn(question: string): number | undefined {
  const q = question.replace(/(\d|[۰-۹])[٫./](?=\d|[۰-۹])/g, '$1_'), n = ` ${normalise(q)} `, d = /(\d+(?:_\d+)?) ?(?:درصد|٪|%)/.exec(n)
  if (d) { const v = Number(d[1].replace('_', '.')); return v <= 100 ? v : undefined }
  const w = /((?:\S+ و )?\S+) ?درصد/.exec(n)
  if (w) { const [a, b] = w[1].split(' و '), t = TENS[a.trim()] ?? ONES[a.trim()], u = b == null ? 0 : ONES[b.trim()]; if (t != null && u != null && t + u <= 100 && (!u || TENS[a.trim()])) return t + u; const only = b == null ? undefined : TENS[b.trim()] ?? ONES[b.trim()]; return only }
  return / (نصف|نیمی) /.test(n) ? 50 : undefined
}

export interface ClaimRow { title: string; unit: string; base: number; weight: number; /** approved so far */ done: number; /** registered, the ones waiting for approval included */ entered: number }
export interface Checked { label: string; rows: ClaimRow[]; approved: number | null; entered: number | null; /** one unit only: the amounts may be added */ sum: { unit: string; base: number; done: number; entered: number } | null }
const pct = (a: number, b: number) => (b > 0 ? Math.min(100, (a / b) * 100) : 0)
/** the activities of a work and its approved share, weighted like the project's own progress */
export function check(all: ClaimRow[], work: string | undefined, words = ''): Checked | null {
  const w = WORKS.find((x) => x.id === work), test = /^(آ|ا)زمایش/, list = all.filter((r) => { const t = normalise(r.title); return r.base > 0 && !/^اضافه ?بها/.test(t) && (!test.test(t) || !['lower', 'coat', 'string', 'backfill', 'trench', 'earth'].includes(work ?? '')) })
  const first = (t: string) => WORKS.find((x) => x.title?.test(t))?.id, n = (r: ClaimRow) => normalise(r.title)
  let rows = w?.title ? list.filter((r) => first(n(r)) === w.id) : []
  if (!rows.length && w?.title) rows = list.filter((r) => w.title!.test(n(r)))
  const said = normalise(words).split(' ').filter((x) => x.length > 2)
  if (!rows.length && !w && said.length) rows = list.filter((r) => said.every((x) => n(r).includes(x)))
  if (!rows.length) return null
  const units = new Set(rows.map((r) => r.unit)), weight = rows.reduce((s, r) => s + r.weight, 0)
  const total = (k: 'base' | 'done' | 'entered') => rows.reduce((s, r) => s + r[k], 0)
  const sum = units.size === 1 ? { unit: rows[0].unit, base: total('base'), done: total('done'), entered: total('entered') } : null
  const share = (k: 'done' | 'entered') => (sum ? pct(sum[k], sum.base) : weight > 0 ? rows.reduce((s, r) => s + r.weight * pct(r[k], r.base), 0) / weight : null)
  return { label: w?.label ?? words, rows: [...rows].sort((a, b) => b.weight - a.weight || b.base - a.base), approved: share('done'), entered: share('entered'), sum }
}
