import { formatJalaliFa } from '../../../lib/jalali'
import { dayKey } from './schedule'

/** Persian labels and status colors of the office module (one place, used by tables, forms, exports and print) */

export const REQUEST_STATUS: Record<string, { fa: string; c: string }> = {
  new: { fa: 'تازه', c: '#0ea5e9' },
  awaiting_decision: { fa: 'منتظر تصمیم مجری', c: '#f59e0b' },
  approved: { fa: 'پذیرفته', c: '#16a34a' },
  rejected: { fa: 'رد شده', c: '#ef4444' },
  referred: { fa: 'ارجاع شده', c: '#8b5cf6' },
  closed: { fa: 'بسته', c: '#64748b' },
}
export const MEETING_STATUS: Record<string, { fa: string; c: string }> = {
  pending: { fa: 'منتظر تأیید', c: '#f59e0b' },
  confirmed: { fa: 'تأییدشده', c: '#16a34a' },
  cancelled: { fa: 'لغو شده', c: '#ef4444' },
  done: { fa: 'برگزار شد', c: '#64748b' },
}
export const ITEM_STATUS: Record<string, { fa: string; c: string }> = {
  open: { fa: 'باز', c: '#0ea5e9' },
  in_progress: { fa: 'در جریان', c: '#6366f1' },
  waiting: { fa: 'منتظر دیگران', c: '#f59e0b' },
  done: { fa: 'انجام شد', c: '#16a34a' },
  cancelled: { fa: 'منتفی', c: '#64748b' },
}
export const PRIORITY: Record<string, { fa: string; c: string }> = {
  low: { fa: 'کم', c: '#64748b' },
  normal: { fa: 'عادی', c: '#0ea5e9' },
  high: { fa: 'زیاد', c: '#f59e0b' },
  critical: { fa: 'بحرانی', c: '#ef4444' },
}
export const URGENCY: Record<string, { fa: string; c: string }> = {
  normal: { fa: 'عادی', c: '#64748b' },
  high: { fa: 'مهم', c: '#f59e0b' },
  urgent: { fa: 'فوری', c: '#ef4444' },
}
export const CHANNEL: Record<string, string> = { phone: 'تلفن', in_person: 'حضوری', bale: 'بله', letter: 'نامه', email: 'ایمیل', other: 'سایر' }
export const REQ_KIND: Record<string, string> = { meeting: 'درخواست ملاقات', session: 'درخواست جلسه', call_back: 'تماس برگشتی', message: 'پیام' }
/** a request that ends in a meeting (a visit with the executive, or a meeting of several people) */
export const isMeetingKind = (k: string) => k === 'meeting' || k === 'session'
export const MODE: Record<string, string> = { in_person: 'حضوری', online: 'برخط', phone: 'تلفنی' }
export const MEETING_KIND: Record<string, string> = {
  internal: 'جلسهٔ داخلی', external: 'ملاقات با مراجعان', site_visit: 'بازدید', online: 'جلسهٔ برخط', commitment: 'تعهد / رویداد', personal: 'وقت شخصی',
}
/** one hue per kind of meeting: the calendar, the day strip and the reports colour by kind; status shows as style (dashed = waiting, faded = held) */
export const MEETING_KIND_COLOR: Record<string, string> = {
  external: '#4a4ad1', internal: '#0e8f84', site_visit: '#c9770e', online: '#9a4fcf', commitment: '#64748b', personal: '#d13b5c',
}
export const kindColor = (k: string) => MEETING_KIND_COLOR[k] ?? '#64748b'
export const ITEM_CATEGORY: Record<string, string> = { followup: 'پیگیری', letter: 'نامه', decision: 'تصمیم', commitment: 'تعهد', report: 'گزارش', other: 'سایر' }

const fa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])

/** 'HH:MM' in Persian digits, local time */
export function timeFa(iso: string | number): string {
  const d = new Date(iso)
  return fa(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
}
/** Jalali date of a moment (local day) in Persian digits */
export function dateFa(iso: string | number | null | undefined): string {
  if (iso == null || iso === '') return ''
  return formatJalaliFa(typeof iso === 'number' ? dayKey(iso) : iso.length <= 10 ? iso : dayKey(new Date(iso)))
}
export function dateTimeFa(iso: string | null | undefined): string {
  return iso ? `${dateFa(iso)}، ساعت ${timeFa(iso)}` : ''
}
export function spanFa(a: string, b: string, allDay?: boolean): string {
  if (allDay) return `${dateFa(a)} (تمام روز)`
  return dayKey(new Date(a)) === dayKey(new Date(b)) ? `${dateFa(a)} ${timeFa(a)} تا ${timeFa(b)}` : `${dateTimeFa(a)} تا ${dateTimeFa(b)}`
}
export const numFa = (n: number | string) => fa(String(n))

/** days from today (local) to a yyyy-mm-dd; negative = past */
export function daysFromToday(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(); t.setHours(0, 0, 0, 0)
  return Math.round((new Date(y, m - 1, d).getTime() - t.getTime()) / 86400000)
}

/** `datetime-local`-style value (YYYY-MM-DDTHH:MM, local) ↔ ISO */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  return `${dayKey(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
export function fromLocalInput(v: string): string {
  if (!v) return ''
  const [day, time = '00:00'] = v.split('T')
  const [y, m, d] = day.split('-').map(Number), [h, mi] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h || 0, mi || 0).toISOString()
}

// ── the office directive («دستورالعمل جامع مدیریت دفتر …»): categories, durations, priorities, the base plan
/** who is asking (section 3); `cls` is the meeting class it becomes, `block` the base-plan band it belongs in */
export const REQUESTER_TYPE: Record<string, { fa: string; cls: string; block: string | null }> = {
  staff: { fa: 'کارکنان و کارشناسان داخلی', cls: 'staff', block: 'internal' },
  contractor: { fa: 'پیمانکار', cls: 'contractor', block: 'external' },
  consultant: { fa: 'مشاور', cls: 'contractor', block: 'external' },
  vendor: { fa: 'فروشنده / نمایندهٔ شرکت', cls: 'contractor', block: 'external' },
  senior: { fa: 'مدیران ارشد و نهادهای بیرونی', cls: 'ceo_ministry', block: null },
  other: { fa: 'سایر', cls: 'routine', block: null },
}
/** the kind of topic and its suggested duration (section 5) */
export const TOPIC_KIND: Record<string, { fa: string; min: number; max: number }> = {
  quick: { fa: 'امضا، تصمیم کوتاه و هماهنگی سریع', min: 10, max: 15 },
  brief: { fa: 'ملاقات کارشناسی یا گزارش کوتاه', min: 10, max: 15 },
  exec: { fa: 'بررسی موضوع اجرایی یا قراردادی', min: 20, max: 30 },
  negotiation: { fa: 'مذاکره یا بررسی مسئلهٔ چندبخشی', min: 30, max: 60 },
  review: { fa: 'جلسهٔ تخصصی و پایش پروژه', min: 90, max: 120 },
}
/** what makes a request really urgent (section 10) */
export const URGENT_REASON: Record<string, string> = {
  financial: 'خسارت مالی قابل توجه', safety: 'خطر ایمنی یا زیست‌محیطی', stoppage: 'توقف کارگاه یا عملیات پروژه',
  legal: 'مشکل حقوقی یا قراردادی با مهلت محدود', opportunity: 'از دست رفتن فرصت مهم اجرایی', senior: 'درخواست مستقیم مقام ارشد یا مجری طرح',
}
/** the priority order of the executive's commitments (section 7); rank 1 is the highest */
export const PRIORITY_CLASS: Record<string, { fa: string; rank: number; c: string }> = {
  crisis: { fa: 'حوادث و مسائل بحرانی', rank: 1, c: '#dc2626' },
  ceo_ministry: { fa: 'جلسات مدیرعامل و وزارتخانه', rank: 2, c: '#b45309' },
  mission: { fa: 'مأموریت تأییدشده', rank: 3, c: '#7c3aed' },
  committee: { fa: 'کارگروه / کمیتهٔ رسمی', rank: 4, c: '#0e7490' },
  project_review: { fa: 'پایش پروژه', rank: 5, c: '#15803d' },
  staff: { fa: 'ملاقات کارکنان', rank: 6, c: '#2563eb' },
  contractor: { fa: 'ملاقات پیمانکار و مشاور', rank: 7, c: '#9333ea' },
  routine: { fa: 'امور عادی و اداری', rank: 8, c: '#64748b' },
}
export const ATTENDANCE_NEED: Record<string, string> = { required: 'حضور مجری الزامی', recommended: 'حضور مجری توصیه‌شده', optional: 'حضور اختیاری', delegate: 'اعزام نماینده' }
export const COMMITTEE_FREQ: Record<string, string> = { weekly: 'هفتگی', biweekly: 'دو هفته یک‌بار', monthly: 'ماهانه', quarterly: 'فصلی', irregular: 'نامنظم' }
export const WEEKDAY_FA: Record<number, string> = { 6: 'شنبه', 0: 'یکشنبه', 1: 'دوشنبه', 2: 'سه‌شنبه', 3: 'چهارشنبه', 4: 'پنجشنبه', 5: 'جمعه' }
/** bands of the base daily plan (section 4) */
export const BLOCK_KIND: Record<string, { fa: string; c: string }> = {
  review: { fa: 'مرور برنامه', c: '#64748b' }, focus: { fa: 'کار متمرکز', c: '#0f766e' }, prep: { fa: 'آماده‌سازی', c: '#94a3b8' },
  internal: { fa: 'ملاقات داخلی', c: '#2563eb' }, external: { fa: 'پیمانکار و مشاور', c: '#9333ea' }, followup: { fa: 'پیگیری', c: '#ca8a04' },
  break: { fa: 'استراحت', c: '#cbd5e1' }, projects: { fa: 'پایش پروژه‌ها', c: '#15803d' }, admin: { fa: 'امور اداری', c: '#78716c' }, wrapup: { fa: 'جمع‌بندی', c: '#475569' },
}
/** the standard agenda of a project review meeting (section 9) */
export const REVIEW_AGENDA = ['مرور مصوبات قبلی', 'پیشرفت فیزیکی و برنامهٔ زمان‌بندی', 'وضعیت مهندسی', 'وضعیت تأمین کالا و تجهیزات', 'عملیات اجرایی',
  'مسائل مالی و قراردادی', 'HSE و کیفیت', 'ریسک‌ها و گلوگاه‌ها', 'تصمیمات موردنیاز مجری طرح']
/** the ten questions before a visit is finalised (section 16); `auto` ones are answered by the system */
export const CHECKLIST: { k: string; fa: string; auto?: boolean }[] = [
  { k: 'needs_exec', fa: 'موضوع واقعاً نیازمند حضور و تصمیم مجری طرح است' },
  { k: 'not_lower', fa: 'امکان حل در سطح مدیر پروژه یا واحد تخصصی وجود ندارد' },
  { k: 'details', fa: 'مشخصات مراجعه‌کننده و هدف ملاقات ثبت شده است', auto: true },
  { k: 'no_mission', fa: 'با مأموریت‌ها و تعهدات بیرونی تداخل ندارد', auto: true },
  { k: 'no_focus', fa: 'با ساعات کار متمرکز مدیریتی تداخل ندارد', auto: true },
  { k: 'duration', fa: 'مدت تعیین‌شده با ماهیت موضوع متناسب است', auto: true },
  { k: 'buffer', fa: 'فاصلهٔ تنفسی با برنامهٔ قبل و بعد رعایت شده است', auto: true },
  { k: 'brief', fa: 'خلاصهٔ موضوع و مستندات پیش از جلسه دریافت شده است' },
  { k: 'people', fa: 'افراد مرتبط (مدیر پروژه، کارشناس) برای حضور هماهنگ شده‌اند' },
  { k: 'calendar', fa: 'ثبت در سامانه و تقویم گوگل و اطلاع‌رسانی انجام می‌شود', auto: true },
]
