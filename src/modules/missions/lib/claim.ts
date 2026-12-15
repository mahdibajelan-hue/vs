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
 *
 * A year entered from the company's directive (scheme 2, from 1405) is computed by its tables instead:
 *   meals    = as above; in Kish and Qeshm (cities marked «جزیره») + island_meal_pct %
 *   lodging  = nights × a hotel night of the mission city's group (one / two), with or without invoice as the traveller
 *              declared (Kish, Qeshm: group one + island_lodging_pct %); a night in company lodging pays the
 *              difference of its kind (guesthouse, caravan, tent)
 *   transfer = for every leg by air, rail or bus, two fares to / from the terminal: in the traveller's home town (a
 *              suburb row such as «شاهین شهر» with the city of its terminal), and in the mission city; by the kind of
 *              terminal (airport, Imam Khomeini airport, station, a second station, bus terminal). A city not in the
 *              table: rule الف (provincial centres) or ب (other cities, airport / station-terminal); a home town not
 *              in the table: the terminal city's fare + the distance × the per-km rate (rule ج)
 */
import type { Counts, Leg, LodgingType, Ticket } from './travel'

const LODGING_NAME: Record<LodgingType, string> = { hotel: 'هتل (شخصی)', guesthouse: 'مهمانسرا', tent: 'چادر', caravan: 'کاروان', company_facility: 'تسهیلات شرکتی' }

export interface CityRate {
  city: string; hotel: number; guesthouse: number; caravan: number; dormitory: number; company_facility: number
  /** home ↔ airport / station / terminal */
  transfer: number
  /** airport / station / terminal ↔ the mission's workplace */
  transfer_site: number
  // ── the directive's columns (scheme 2)
  /** a suburb or town whose terminals are in another city: that city («شاهین شهر» → «اصفهان») */
  via: string
  /** a group-one city for hotel nights (set by the admin) */
  group1: boolean
  /** Kish and Qeshm: meals and lodging with the island extras */
  island: boolean
  /** fares to / from: the airport, the second airport (Imam Khomeini), the railway station, a second station (the via city's), the bus terminal */
  air: number; air2: number; rail: number; rail2: number; bus: number
  note: string
}
export interface RateYear {
  year: number; breakfast: number; lunch: number; dinner: number; note: string; cities: CityRate[]
  /** 1: per-city rates (before 1405); 2: the company's directive tables */
  scheme: 1 | 2
  lodging_g1_plain: number; lodging_g1_invoice: number; lodging_g2_plain: number; lodging_g2_invoice: number
  diff_guesthouse: number; diff_caravan: number; diff_tent: number
  /** الف: other provincial centres, any terminal · ب: other cities, airport / station-terminal · ج: per km from a town outside the city */
  other_center: number; other_air: number; other_ground: number; per_km: number
  island_meal_pct: number; island_lodging_pct: number
  /** the directive's scanned pages (storage paths) */
  docs: string[]
}
export const blankCityRate = (city = ''): CityRate => ({ city, hotel: 0, guesthouse: 0, caravan: 0, dormitory: 0, company_facility: 0, transfer: 0, transfer_site: 0, via: '', group1: false, island: false, air: 0, air2: 0, rail: 0, rail2: 0, bus: 0, note: '' })
export const blankRateYear = (year: number, scheme: 1 | 2 = 2): RateYear => ({
  year, breakfast: 0, lunch: 0, dinner: 0, note: '', cities: [], scheme, lodging_g1_plain: 0, lodging_g1_invoice: 0, lodging_g2_plain: 0, lodging_g2_invoice: 0,
  diff_guesthouse: 0, diff_caravan: 0, diff_tent: 0, other_center: 0, other_air: 0, other_ground: 0, per_km: 0, island_meal_pct: 50, island_lodging_pct: 100, docs: [],
})
/** the 31 provincial centres, for rule الف of the directive */
export const PROVINCIAL_CENTRES = ['تبریز', 'ارومیه', 'اردبیل', 'اصفهان', 'کرج', 'ایلام', 'بوشهر', 'تهران', 'شهرکرد', 'بیرجند', 'مشهد', 'بجنورد', 'اهواز', 'زنجان', 'سمنان', 'زاهدان', 'شیراز', 'قزوین', 'قم', 'سنندج', 'کرمان', 'کرمانشاه', 'یاسوج', 'گرگان', 'رشت', 'خرم آباد', 'ساری', 'اراک', 'بندرعباس', 'همدان', 'یزد']
/** one intra-city transfer: on the way out home → terminal and terminal → workplace; on the way back workplace → terminal and terminal → home */
export interface Transfer { direction: 'out' | 'back'; label: string; city: string; amount: number; kind: 'home' | 'site' }
export interface Amounts { breakfast: number; lunch: number; dinner: number; lodging: number; transfer: number; tickets: number; total: number; year: number | null; lodgingCity: string; missing: string[]; transfers?: Transfer[] }

/** the row every city without its own rates falls back to */
export const ANY_CITY = 'سایر شهرها'
export const ZERO_AMOUNTS: Amounts = { breakfast: 0, lunch: 0, dinner: 0, lodging: 0, transfer: 0, tickets: 0, total: 0, year: null, lodgingCity: '', missing: [] }

const norm = (s: string) => s.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‏\s]+/g, ' ').replace(/^(شهر|استان)\s+(?!ری$)/, '').trim().toLowerCase()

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

/** a row of the directive's fare table: the city itself (exact, then by containment) — no «سایر شهرها» fallback here */
function directiveRow(year: RateYear, city: string): CityRate | null {
  const c = norm(city)
  if (!c) return null
  return year.cities.find((r) => norm(r.city) === c) ?? year.cities.find((r) => c.includes(norm(r.city)) || norm(r.city).includes(c)) ?? null
}
const sameCity = (a: string, b: string) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)) }
const isImam = (s: string) => /امام|IKA/i.test(s)
const isCentre = (city: string) => PROVINCIAL_CENTRES.some((c) => sameCity(c, city))

/**
 * One fare of the directive: to or from the terminal in `city` (the leg's city as written, e.g. «تهران - فرودگاه امام»),
 * from `row` (the home town's row, or the city's own). Zero in the table falls back to rule الف / ب.
 */
function directiveFare(year: RateYear, row: CityRate | null, city: string, transport: string): { amount: number; how: string } {
  if (row) {
    const fromVia = !!row.via && sameCity(row.via, city) && !sameCity(row.city, city)
    const v = transport === 'air' ? (isImam(city) && row.air2 ? row.air2 : row.air)
      : transport === 'rail' ? (fromVia && row.rail2 ? row.rail2 : row.rail) : row.bus
    if (v) return { amount: v, how: transport === 'air' && isImam(city) && row.air2 ? 'فرودگاه امام' : '' }
  }
  if (isCentre(city)) return { amount: year.other_center, how: 'بند الف: سایر مراکز استان' }
  return transport === 'air' ? { amount: year.other_air, how: 'بند ب: سایر شهرها' } : { amount: year.other_ground, how: 'بند ب: سایر شهرها' }
}

/** a claim is paid to company staff only: travellers with an account, not people entered by hand */
export const hasClaim = (p: { userId: string | null }) => !!p.userId

/** the amounts of one traveller's claim */
export function claimAmounts(p: {
  counts: Counts; lodgingType: LodgingType | null; legs: Leg[]; tickets: Ticket[]; participantId: string; startDate: string; years: RateYear[]
  /** the traveller's part (directive years): a hotel invoice, the home town when it is not the terminal's city, and its distance */
  invoice?: boolean; homeTown?: string; homeKm?: number
}): Amounts {
  const y = p.years.find((x) => x.year === jalaliYear(p.startDate))
  if (y && y.scheme === 2) return directiveAmounts(p, y)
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
      const col = type === 'tent' ? 'dormitory' : type
      lodging = p.counts.lodging * (rate[col] ?? 0)
      if (!rate[col]) missing.push(`نرخ «${LODGING_NAME[type]}» برای «${rate.city}» در سال ${yearNo} صفر یا خالی است.`)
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

/** the claim of a directive year (scheme 2); see the head of this file */
function directiveAmounts(p: Parameters<typeof claimAmounts>[0], year: RateYear): Amounts {
  const missing: string[] = []
  const out = p.legs.find((l) => l.direction === 'out')
  const lodgingCity = out?.destination?.trim() ?? ''
  const cityRow = directiveRow(year, lodgingCity)
  const island = !!cityRow?.island
  const mealX = island ? 1 + year.island_meal_pct / 100 : 1
  const breakfast = Math.round(p.counts.breakfast * year.breakfast * mealX)
  const lunch = Math.round(p.counts.lunch * year.lunch * mealX)
  const dinner = Math.round(p.counts.dinner * year.dinner * mealX)
  if (!year.breakfast || !year.lunch || !year.dinner) missing.push(`نرخ وعده‌های غذای سال ${year.year} کامل نیست.`)

  let lodging = 0
  if (p.counts.lodging > 0) {
    const type = p.lodgingType ?? 'hotel'
    let night = 0
    if (type === 'hotel') {
      const g1 = p.invoice ? year.lodging_g1_invoice : year.lodging_g1_plain
      const g2 = p.invoice ? year.lodging_g2_invoice : year.lodging_g2_plain
      night = island ? Math.round(g1 * (1 + year.island_lodging_pct / 100)) : cityRow?.group1 ? g1 : g2
    } else night = type === 'caravan' ? year.diff_caravan : type === 'tent' ? year.diff_tent : year.diff_guesthouse
    if (!night) missing.push(`نرخ اسکان «${LODGING_NAME[type]}»${type === 'hotel' ? (p.invoice ? ' با صورتحساب' : ' بدون صورتحساب') : ''} در سال ${year.year} ثبت نشده است.`)
    lodging = p.counts.lodging * night
  }

  const transfers: Transfer[] = []
  const home = (p.homeTown ?? '').trim()
  const homeRow = home ? directiveRow(year, home) : null
  const km = Math.max(0, p.homeKm ?? 0)
  for (const l of p.legs) {
    if (!l.transport || !TICKETED.has(l.transport) || (l.direction === 'back' && l.deferred)) continue
    const terminal = l.transport === 'air' ? 'فرودگاه' : l.transport === 'rail' ? 'ایستگاه قطار' : 'پایانه'
    const homeCity = (l.direction === 'out' ? l.origin : l.destination)?.trim() ?? ''
    const siteCity = (l.direction === 'out' ? l.destination : l.origin)?.trim() ?? ''
    // home side: the home town's own row when it has one (a suburb with this terminal city), else the terminal city's, + km
    const ownTown = !!homeRow && !sameCity(homeRow.city, homeCity) && (!homeRow.via || sameCity(homeRow.via, homeCity))
    const hRow = ownTown ? homeRow : directiveRow(year, homeCity)
    const h = directiveFare(year, hRow, homeCity, l.transport)
    const extra = home && !ownTown && !sameCity(home, homeCity) && km > 0 ? Math.round(km * year.per_km) : 0
    const homeLabel = `${ownTown || extra ? home : 'منزل'} ${l.direction === 'out' ? '←' : '→'} ${terminal} (${homeCity || '—'})`
    const s = directiveFare(year, directiveRow(year, siteCity), siteCity, l.transport)
    const siteLabel = `${terminal} (${siteCity || '—'}) ${l.direction === 'out' ? '←' : '→'} محل مأموریت`
    const note = (how: string, more = '') => [how, more].filter(Boolean).join('، ')
    const homeT: Transfer = { direction: l.direction, label: `${homeLabel}${note(h.how, extra ? `${km} کیلومتر بند ج` : '') ? ` · ${note(h.how, extra ? `${km} کیلومتر بند ج` : '')}` : ''}`, city: homeCity, amount: h.amount + extra, kind: 'home' }
    const siteT: Transfer = { direction: l.direction, label: `${siteLabel}${s.how ? ` · ${s.how}` : ''}`, city: siteCity, amount: s.amount, kind: 'site' }
    if (!h.amount) missing.push(`کرایهٔ ${terminal} در «${homeCity || '—'}» در جدول سال ${year.year} نیست.`)
    if (!s.amount) missing.push(`کرایهٔ ${terminal} در «${siteCity || '—'}» در جدول سال ${year.year} نیست.`)
    transfers.push(...(l.direction === 'out' ? [homeT, siteT] : [siteT, homeT]))
  }
  const transfer = transfers.reduce((t, x) => t + x.amount, 0)
  const tickets = p.tickets.filter((t) => t.participantId === p.participantId).reduce((t, x) => t + (x.price ?? 0), 0)
  const total = breakfast + lunch + dinner + lodging + transfer + tickets
  return { breakfast, lunch, dinner, lodging, transfer, tickets, total, year: year.year, lodgingCity, missing: [...new Set(missing)], transfers }
}

/** «۱٬۲۵۰٬۰۰۰» */
export function rial(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return Math.round(n).toLocaleString('en-US').replace(/,/g, '٬').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
}
