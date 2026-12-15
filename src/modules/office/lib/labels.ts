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
