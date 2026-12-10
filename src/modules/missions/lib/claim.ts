/**
 * The money of «کلیم هزینه‌های مأموریت اداری» — pure, no I/O.
 *
 *   meals    = breakfasts × rate + lunches × rate + dinners × rate          (one rate for the whole country, per year)
 *   lodging  = lodging count × the destination city's rate for the lodging type (hotel, guesthouse, caravan …);
 *              no type chosen counts as a personal hotel
 *   transfer = for every leg by air, rail or bus, two intra-city transfers, each at its own city's rate for that kind:
 *              home ↔ airport / station (`transfer`) in the home city, airport / station ↔ workplace (`transfer_site`) in
 *              the mission city
 * The counts are the items the traveller paid personally (Administrative Affairs enter them); what the company provided
 * is not paid. Only travellers with an account (company staff) have a claim — people entered by hand do not.
 *   tickets  = the prices support recorded on the traveller's tickets
 *   total    = the sum
 * Rates are chosen by the Jalali year of the mission's start; a city with no row of its own uses «سایر شهرها».
 * Whatever is missing (no rates for the year, no row for a city, no lodging type) is listed, never guessed.
 */
import type { Counts, Leg, LodgingType, Ticket } from './travel'

const LODGING_NAME: Record<LodgingType, string> = { hotel: 'هتل (شخصی)', guesthouse: 'مهمانسرا', dormitory: 'خوابگاه', caravan: 'کاروان', company_facility: 'تسهیلات شرکتی' }

export interface CityRate {
  city: string; hotel: number; guesthouse: number; caravan: number; dormitory: number; company_facility: number
  /** home ↔ airport / station / terminal */
  transfer: number
  /** airport / station / terminal ↔ the mission's workplace */
  transfer_site: number
}
export interface RateYear { year: number; breakfast: number; lunch: number; dinner: number; note: string; cities: CityRate[] }
/** one intra-city transfer: on the way out home → terminal and terminal → workplace; on the way back workplace → terminal and terminal → home */
export interface Transfer { direction: 'out' | 'back'; label: string; city: string; amount: number; kind: 'home' | 'site' }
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

/** a claim is paid to company staff only: travellers with an account, not people entered by hand */
export const hasClaim = (p: { userId: string | null }) => !!p.userId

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
    const { rate } = cityRate(year, lodgingCity)
    if (!rate) missing.push(`نرخ اسکان شهر «${lodgingCity || '—'}» (و «${ANY_CITY}») ثبت نشده است.`)
    else {
      const type = p.lodgingType ?? 'hotel'
      lodging = p.counts.lodging * (rate[type] ?? 0)
      if (!rate[type]) missing.push(`نرخ «${LODGING_NAME[type]}» برای «${rate.city}» در سال ${yearNo} صفر یا خالی است.`)
    }
  }

  // two transfers per leg by air, rail or bus, each at its own city's rate
  const transfers: Transfer[] = []
  if (year) {
    for (const l of p.legs) {
      if (!l.transport || !TICKETED.has(l.transport) || (l.direction === 'back' && l.deferred)) continue
      const terminal = l.transport === 'air' ? 'فرودگاه' : l.transport === 'rail' ? 'ایستگاه قطار' : 'پایانه'
      const pair: [string, string, 'home' | 'site'][] = l.direction === 'out'
        ? [[`منزل ← ${terminal} (${l.origin || '—'})`, l.origin, 'home'], [`${terminal} ← محل مأموریت (${l.destination || '—'})`, l.destination, 'site']]
        : [[`محل مأموریت ← ${terminal} (${l.origin || '—'})`, l.origin, 'site'], [`${terminal} ← منزل (${l.destination || '—'})`, l.destination, 'home']]
      for (const [label, city, kind] of pair) {
        const { rate } = cityRate(year, city)
        if (!rate) missing.push(`نرخ ایاب‌وذهاب درون‌شهری «${city || '—'}» ثبت نشده است.`)
        const amount = rate ? (kind === 'home' ? rate.transfer : rate.transfer_site ?? rate.transfer) : 0
        transfers.push({ direction: l.direction, label, city: city?.trim() ?? '', amount, kind })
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
