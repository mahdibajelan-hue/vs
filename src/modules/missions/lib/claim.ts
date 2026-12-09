/**
 * The money of «کلیم هزینه‌های مأموریت اداری» — pure, no I/O.
 *
 *   meals    = breakfasts × rate + lunches × rate + dinners × rate          (one rate for the whole country, per year)
 *   lodging  = lodging count × the destination city's rate for the lodging type (hotel, guesthouse, caravan …)
 *   transfer = for every leg by air, rail or bus: one intra-city transfer in the city of departure (home → terminal)
 *              and one in the city of arrival (terminal → workplace), at each city's transfer rate
 *   tickets  = the prices support recorded on the traveller's tickets
 *   total    = the sum
 * Rates are chosen by the Jalali year of the mission's start; a city with no row of its own uses «سایر شهرها».
 * Whatever is missing (no rates for the year, no row for a city, no lodging type) is listed, never guessed.
 */
import type { Counts, Leg, LodgingType, Ticket } from './travel'

export interface CityRate { city: string; hotel: number; guesthouse: number; caravan: number; dormitory: number; company_facility: number; transfer: number }
export interface RateYear { year: number; breakfast: number; lunch: number; dinner: number; note: string; cities: CityRate[] }
/** one intra-city transfer: on the way out home → terminal and terminal → workplace; on the way back workplace → terminal and terminal → home */
export interface Transfer { direction: 'out' | 'back'; label: string; city: string; amount: number }
export interface Amounts { breakfast: number; lunch: number; dinner: number; lodging: number; transfer: number; tickets: number; total: number; year: number | null; lodgingCity: string; missing: string[]; transfers?: Transfer[] }

/** the row every city without its own rates falls back to */
export const ANY_CITY = 'سایر شهرها'
export const ZERO_AMOUNTS: Amounts = { breakfast: 0, lunch: 0, dinner: 0, lodging: 0, transfer: 0, tickets: 0, total: 0, year: null, lodgingCity: '', missing: [] }

const norm = (s: string) => s.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‏\s]+/g, ' ').replace(/^(شهر|استان)\s+/, '').trim().toLowerCase()

/** the rates of a city: its own row (exact, then by containment — «تهران - مهرآباد» → «تهران»), else «سایر شهرها» */
export function cityRate(year: RateYear | null | undefined, city: string): { rate: CityRate | null; own: boolean } {
  if (!year) return { rate: null, own: false }
  const c = norm(city)
  const rows = year.cities.filter((r) => norm(r.city) !== norm(ANY_CITY))
  const own = c ? rows.find((r) => norm(r.city) === c) ?? rows.find((r) => c.includes(norm(r.city)) || norm(r.city).includes(c)) : undefined
  if (own) return { rate: own, own: true }
  return { rate: year.cities.find((r) => norm(r.city) === norm(ANY_CITY)) ?? null, own: false }
}

/** the Jalali year of an ISO date (Intl's Persian calendar; Latin digits) */
export function jalaliYear(iso: string | null | undefined): number | null {
  if (!iso) return null
  try {
    const y = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`))
    const n = parseInt(y, 10)
    return Number.isFinite(n) ? n : null
  } catch { return null }
}
/** the Jalali month (1–12) of an ISO date */
export function jalaliMonth(iso: string | null | undefined): number | null {
  if (!iso) return null
  try {
    const m = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { month: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`))
    const n = parseInt(m, 10)
    return n >= 1 && n <= 12 ? n : null
  } catch { return null }
}

const TICKETED = new Set(['air', 'rail', 'bus'])

/** the amounts of one traveller's claim */
export function claimAmounts(p: {
  counts: Counts; lodgingType: LodgingType | null; legs: Leg[]; tickets: Ticket[]; participantId: string; startDate: string; years: RateYear[]
}): Amounts {
  const missing: string[] = []
  const yearNo = jalaliYear(p.startDate)
  const year = p.years.find((y) => y.year === yearNo) ?? null
  if (!year) missing.push(`نرخ‌های سال ${yearNo ?? '—'} در «تنظیمات» ثبت نشده است.`)
  const out = p.legs.find((l) => l.direction === 'out')
  const lodgingCity = out?.destination?.trim() ?? ''

  const breakfast = p.counts.breakfast * (year?.breakfast ?? 0)
  const lunch = p.counts.lunch * (year?.lunch ?? 0)
  const dinner = p.counts.dinner * (year?.dinner ?? 0)

  let lodging = 0
  if (p.counts.lodging > 0 && year) {
    if (!p.lodgingType) missing.push('نوع اسکان انتخاب نشده است.')
    const { rate } = cityRate(year, lodgingCity)
    if (!rate) missing.push(`نرخ اسکان شهر «${lodgingCity || '—'}» (و «${ANY_CITY}») ثبت نشده است.`)
    else if (p.lodgingType) lodging = p.counts.lodging * (rate[p.lodgingType] ?? 0)
  }

  // two transfers per leg by air, rail or bus, each at its own city's rate
  const transfers: Transfer[] = []
  if (year) {
    for (const l of p.legs) {
      if (!l.transport || !TICKETED.has(l.transport) || (l.direction === 'back' && l.deferred)) continue
      const terminal = l.transport === 'air' ? 'فرودگاه' : l.transport === 'rail' ? 'ایستگاه قطار' : 'پایانه'
      const pair: [string, string][] = l.direction === 'out'
        ? [[`منزل ← ${terminal} (${l.origin || '—'})`, l.origin], [`${terminal} ← محل کار (${l.destination || '—'})`, l.destination]]
        : [[`محل کار ← ${terminal} (${l.origin || '—'})`, l.origin], [`${terminal} ← منزل (${l.destination || '—'})`, l.destination]]
      for (const [label, city] of pair) {
        const { rate } = cityRate(year, city)
        if (!rate) missing.push(`نرخ ایاب‌وذهاب درون‌شهری «${city || '—'}» ثبت نشده است.`)
        transfers.push({ direction: l.direction, label, city: city?.trim() ?? '', amount: rate?.transfer ?? 0 })
      }
    }
  }
  const transfer = transfers.reduce((s, x) => s + x.amount, 0)

  const tickets = p.tickets.filter((t) => t.participantId === p.participantId).reduce((s, t) => s + (t.price ?? 0), 0)
  const total = breakfast + lunch + dinner + lodging + transfer + tickets
  return { breakfast, lunch, dinner, lodging, transfer, tickets, total, year: yearNo, lodgingCity, missing: [...new Set(missing)], transfers }
}

/** «۱٬۲۵۰٬۰۰۰» */
export function rial(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return Math.round(n).toLocaleString('en-US').replace(/,/g, '٬').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
}
