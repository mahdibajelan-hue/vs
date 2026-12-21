// «ندا» greetings: which occasion falls on a day (Jalali, Hijri, or a person's birthday), which ready text a person gets,
// and the text filled with their name. Pure (Intl only), so the admin page imports it too to show the coming dates.
// Hijri dates use the Umm al-Qura calendar shifted by the admin's «hijri_shift» (days Iran's official calendar lags it),
// and an occasion can be pinned to its official date of a Jalali year (neda_occasion_dates).

export interface Occasion { key: string; title: string; kind: 'birthday' | 'jalali' | 'hijri'; month: number | null; day: number | null; send_hour: number; enabled: boolean }
export interface GreetText { id: string; occasion_key: string; body: string; active: boolean; sort: number }
export interface Ymd { y: number; m: number; d: number }

const DAY = 86_400_000
const parts = (cal: string, d: Date): Ymd => {
  const f = new Intl.DateTimeFormat(`en-u-ca-${cal}-nu-latn`, { timeZone: 'Asia/Tehran', year: 'numeric', month: 'numeric', day: 'numeric' })
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]))
  return { y: parseInt(String(p.year ?? p.relatedYear), 10), m: Number(p.month), d: Number(p.day) }
}
/** the Jalali date of an instant, in Tehran */
export const jalaliOf = (d: Date): Ymd => parts('persian', d)
/** Iran's Hijri (lunar) date of an instant: Umm al-Qura, «shift» days later when Iran's calendar lags it */
export const hijriOf = (d: Date, shift = 0): Ymd => parts('islamic-umalqura', new Date(d.getTime() - shift * DAY))
/** the Tehran calendar day of an instant, as yyyy-mm-dd (Gregorian) */
export const tehranIso = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(d)
/** the hour in Tehran */
export const tehranHour = (d: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', hourCycle: 'h23' }).format(d))
/** noon in Tehran of a yyyy-mm-dd day (safe for calendar maths) */
export const dayAt = (iso: string) => new Date(`${iso}T08:30:00Z`)

/** a birth date (yyyy-mm-dd) is celebrated on this day: same Jalali month and day; 30 Esfand on 29 Esfand of a common year */
export function isBirthday(birthIso: string, day: Date): boolean {
  const b = jalaliOf(dayAt(birthIso)), t = jalaliOf(day)
  if (b.m === t.m && b.d === t.d) return true
  return b.m === 12 && b.d === 30 && t.m === 12 && t.d === 29 && jalaliOf(new Date(day.getTime() + DAY)).m === 1
}

/** does a (non-birthday) occasion fall on this day? «pinned» = the official dates set for it, by Jalali year */
export function occasionOn(o: Occasion, day: Date, shift = 0, pinned: Record<number, string> = {}): boolean {
  if (o.kind === 'birthday' || !o.month || !o.day) return false
  const j = jalaliOf(day)
  const pin = pinned[j.y]
  if (pin) return pin === tehranIso(day)
  if (o.kind === 'jalali') return j.m === o.month && j.d === o.day
  const h = hijriOf(day, shift)
  return h.m === o.month && h.d === o.day
}

/** the next days on which each occasion falls (for the admin page), up to «days» ahead */
export function upcoming(list: Occasion[], from: Date, days: number, shift = 0, pins: Record<string, Record<number, string>> = {}): { key: string; iso: string }[] {
  const out: { key: string; iso: string }[] = []
  for (let i = 0; i < days; i++) {
    const day = new Date(from.getTime() + i * DAY)
    for (const o of list) if (occasionOn(o, day, shift, pins[o.key])) out.push({ key: o.key, iso: tehranIso(day) })
  }
  return out
}

/** a stable choice among the ready texts: colleagues get different ones, and a person a new one each year */
export function pickText(texts: GreetText[], seed: string): GreetText | null {
  const live = texts.filter((t) => t.active).sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id))
  if (!live.length) return null
  let h = 2166136261
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) }
  return live[(h >>> 0) % live.length]
}

const PREFIX = new Set(['سید', 'سیده', 'میر', 'حاج', 'حاجی', 'دکتر', 'مهندس'])
/** the first name of a full name (keeps «سید علی» together) */
export function firstName(full: string): string {
  const w = full.trim().split(/\s+/).filter(Boolean)
  if (!w.length) return ''
  return PREFIX.has(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0]
}

const toFa = (n: number) => String(n).replace(/\d/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[Number(c)])
/** the text for one person: {خطاب} form of address (or full name), {نام} first name, {سال} the Jalali year; signature under it */
export function fillText(body: string, p: { full: string; call?: string | null }, day: Date, signature: string): string {
  const full = p.full.trim() || 'همکار گرامی'
  const text = body
    .replaceAll('{خطاب}', (p.call ?? '').trim() || full)
    .replaceAll('{نام}', firstName(full) || full)
    .replaceAll('{سال}', toFa(jalaliOf(day).y))
    .trim()
  return signature.trim() ? `${text}\n\n${signature.trim()}` : text
}
