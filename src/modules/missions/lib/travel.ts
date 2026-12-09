/**
 * Travel, tickets and mission allowances (اقلام مشمول هزینهٔ مأموریت) — pure rules, no I/O.
 *
 * Times are wall-clock times in Iran (Asia/Tehran has no daylight saving since 2022), written as a date «YYYY-MM-DD»
 * and a 24-hour time «HH:MM». They are compared as plain minutes, so nothing depends on the browser's time zone.
 *
 * THE CALCULATION (every number is reproducible from the rules below, and the explanation lists why):
 *   start  = departure of the outbound trip (the ticket's actual time; the proposed time while there is no ticket)
 *   end    = departure of the return trip (or its arrival, when the rules say so and the ticket has it)
 *   days   = the calendar days of the mission, the first and the last included (company rule; the rules may also
 *            count by 24 hours, rounded up or in half days)
 *   a meal = counted once for every calendar day whose meal window overlaps [start, end]
 *            e.g. dinner 18:00–24:00: an outbound departure at 19:30 is inside → one dinner      (rule 1 of the brief)
 *   lodging = counted once for every «night check» time (default 01:00) inside [start, end]
 *            e.g. a return departure at 01:30 has passed 01:00 → one lodging                     (rule 2 of the brief)
 * The windows, the check time, the rounding and the end basis are settings (ms_allowance_rules), not code.
 */

export type Transport = 'air' | 'rail' | 'bus' | 'company_car' | 'contractor_car' | 'personal_car'
export const TRANSPORT_LABEL: Record<Transport, string> = {
  air: 'هواپیما', rail: 'قطار', bus: 'اتوبوس', company_car: 'سواری شرکتی', contractor_car: 'وسیلهٔ نقلیهٔ پیمانکار', personal_car: 'خودروی شخصی',
}
/** transport that is booked with a ticket (the others are a car with a driver) */
export const TICKETED: ReadonlySet<Transport> = new Set(['air', 'rail', 'bus'])
export const isTicketed = (t: Transport | null | undefined) => !!t && TICKETED.has(t)
/** transport that Administrative Affairs request and support provide (a ticket, or a car with a driver) */
export const needsService = (t: Transport | null | undefined) => !!t && t !== 'personal_car'

export type Direction = 'out' | 'back'
export const DIRECTION_LABEL: Record<Direction, string> = { out: 'رفت', back: 'برگشت' }

export type LodgingType = 'hotel' | 'company_facility' | 'dormitory' | 'caravan' | 'guesthouse'
export const LODGING_LABEL: Record<LodgingType, string> = { hotel: 'هتل (شخصی)', company_facility: 'تسهیلات شرکتی', dormitory: 'خوابگاه', caravan: 'کاروان', guesthouse: 'مهمانسرا' }
/** the lodging options in two groups, as the company records them */
export const LODGING_GROUPS: { label: string; types: LodgingType[] }[] = [
  { label: 'شخصی', types: ['hotel'] },
  { label: 'تسهیلات شرکتی', types: ['guesthouse', 'dormitory', 'caravan'] },
]

export interface Vehicle { supplier: string; vehicleType: string; plate: string; driver: string }
export interface Leg {
  id: string
  missionId: string
  direction: Direction
  origin: string
  destination: string
  transport: Transport | null
  /** the applicant's proposed date and time — never overwritten by the ticket */
  proposedDate: string | null
  proposedTime: string | null
  note: string
  vehicle: Vehicle
  /** the return is left open (one-way ticket): its date is an estimate, its ticket is asked for later */
  deferred?: boolean
}

export interface Participant {
  id: string
  missionId: string
  role: 'requester' | 'companion'
  /** set when the person has a Farin account: the identity is then read from the user centre, never typed here */
  userId: string | null
  fullName: string
  personnelCode: string
  nationalId: string
  birthDate: string | null
  phone: string
  position: string
  orgUnit: string
  sort: number
}

export interface Ticket {
  id: string
  missionId: string
  legId: string
  participantId: string
  carrier: string
  ticketNo: string
  /** flight number (air only), apart from the ticket number */
  flightNo: string
  seat: string
  departDate: string | null
  departTime: string | null
  arriveDate: string | null
  arriveTime: string | null
  price: number | null
  filePath: string | null
  note: string
}

export interface MealWindow { from: string; to: string }
export interface AllowanceRules {
  breakfast: MealWindow
  lunch: MealWindow
  dinner: MealWindow
  /** a lodging is counted for every time this clock time falls inside the mission */
  lodgingCheck: string
  /** 'calendar': every calendar day from the first to the last (default); 'ceil': every started 24 hours;
   *  'half': by 24 hours with a remainder of up to 12 hours as half a day */
  dayMode: 'calendar' | 'ceil' | 'half'
  /** end of the mission: the return departure (default) or the return arrival when the ticket has it */
  endBasis: 'departure' | 'arrival'
}
export const DEFAULT_RULES: AllowanceRules = {
  breakfast: { from: '06:00', to: '09:00' },
  lunch: { from: '12:00', to: '15:00' },
  dinner: { from: '18:00', to: '24:00' },
  lodgingCheck: '01:00',
  dayMode: 'calendar',
  endBasis: 'departure',
}

export interface Counts { days: number; breakfast: number; lunch: number; dinner: number; lodging: number }
export const ZERO: Counts = { days: 0, breakfast: 0, lunch: 0, dinner: 0, lodging: 0 }
export const COUNT_LABEL: Record<keyof Counts, string> = { days: 'روز مأموریت', breakfast: 'صبحانه', lunch: 'ناهار', dinner: 'شام', lodging: 'عامل اسکان' }

// ------------------------------------------------------------------------------------------------ time

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-4]):([0-5]\d)$/
export const isDate = (s: string | null | undefined): s is string => !!s && DATE_RE.test(s)
export const isTime = (s: string | null | undefined): s is string => !!s && TIME_RE.test(s) && (s < '24:00' || s === '24:00')

/** minutes since 1970-01-01 00:00 of a wall-clock date and time */
export function toMinutes(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  return Date.UTC(y, m - 1, d) / 60000 + h * 60 + mi
}
const minutesOfDay = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
const dayStart = (date: string) => toMinutes(date, '00:00')
export const isoOfMinutes = (min: number) => new Date(min * 60000).toISOString().slice(0, 10)
export const timeOfMinutes = (min: number) => new Date(min * 60000).toISOString().slice(11, 16)

/** «HH:MM» from what people type: 7, 730, 7:30, ۱۹:۳۰ … ('' when it cannot be a time) */
export function normalizeTime(raw: string): string {
  const s = toLatinDigits(raw).trim().replace(/[.٫]/g, ':')
  let h: number, m: number
  if (/^\d{1,2}$/.test(s)) { h = +s; m = 0 }
  else if (/^\d{3,4}$/.test(s)) { h = +s.slice(0, -2); m = +s.slice(-2) }
  else if (/^\d{1,2}:\d{1,2}$/.test(s)) { [h, m] = s.split(':').map(Number) }
  else return ''
  if (h > 24 || m > 59 || (h === 24 && m > 0)) return ''
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
export const toLatinDigits = (s: string) => s.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))

// ------------------------------------------------------------------------------------------------ the calculation

export interface Moment { date: string; time: string; source: 'ticket' | 'proposed' }
export interface Explained { counts: Counts; hours: number; start: Moment; end: Moment; lines: string[] }

/** the start and end of one person's mission: their own tickets first, the proposed times of the legs otherwise */
export function missionSpan(legs: Leg[], tickets: Ticket[], participantId: string, rules: AllowanceRules = DEFAULT_RULES): { start: Moment | null; end: Moment | null } {
  const out = legs.find((l) => l.direction === 'out'), back = legs.find((l) => l.direction === 'back')
  const tk = (leg: Leg | undefined) => (leg ? tickets.find((t) => t.legId === leg.id && t.participantId === participantId) : undefined)
  const pick = (leg: Leg | undefined, useArrival: boolean): Moment | null => {
    if (!leg) return null
    const t = tk(leg)
    if (t && useArrival && isDate(t.arriveDate) && isTime(t.arriveTime)) return { date: t.arriveDate, time: t.arriveTime, source: 'ticket' }
    if (t && isDate(t.departDate) && isTime(t.departTime)) return { date: t.departDate, time: t.departTime, source: 'ticket' }
    if (isDate(leg.proposedDate) && isTime(leg.proposedTime)) return { date: leg.proposedDate, time: leg.proposedTime, source: 'proposed' }
    return null
  }
  return { start: pick(out, false), end: pick(back, rules.endBasis === 'arrival') }
}

/** windows a [from, to) interval of one calendar day; «24:00» is the end of that day */
function overlaps(a0: number, a1: number, b0: number, b1: number) { return Math.min(a1, b1) - Math.max(a0, b0) > 0 }

export function calculate(start: Moment, end: Moment, rules: AllowanceRules = DEFAULT_RULES): Explained {
  const s = toMinutes(start.date, start.time), e = toMinutes(end.date, end.time)
  if (!(e > s)) throw new Error('زمان پایان مأموریت باید بعد از زمان شروع آن باشد.')
  const hours = (e - s) / 60
  const days = rules.dayMode === 'calendar'
    ? (dayStart(end.date) - dayStart(start.date)) / 1440 + 1
    : rules.dayMode === 'half'
      ? Math.floor(hours / 24) + ((hours % 24) === 0 ? 0 : (hours % 24) <= 12 ? 0.5 : 1)
      : Math.ceil(hours / 24 - 1e-9)
  const counts: Counts = { days: Math.max(rules.dayMode === 'half' ? 0.5 : 1, days), breakfast: 0, lunch: 0, dinner: 0, lodging: 0 }
  const lines: string[] = []
  const meals: ('breakfast' | 'lunch' | 'dinner')[] = ['breakfast', 'lunch', 'dinner']
  for (let d = dayStart(start.date); d <= dayStart(end.date); d += 1440) {
    const date = isoOfMinutes(d)
    for (const k of meals) {
      const w = rules[k]
      const w0 = d + minutesOfDay(w.from), w1 = d + minutesOfDay(w.to)
      if (overlaps(s, e, w0, w1)) { counts[k]++; lines.push(`${date}: ${COUNT_LABEL[k]} (${w.from}–${w.to})`) }
    }
    const check = d + minutesOfDay(rules.lodgingCheck)
    // a check exactly at the start does not count (the trip had not begun); one exactly at the end does
    if (check > s && check <= e) { counts.lodging++; lines.push(`${date}: عامل اسکان (ساعت ${rules.lodgingCheck} در مأموریت)`) }
  }
  return { counts, hours: Math.round(hours * 100) / 100, start, end, lines }
}

/** the calculation for one person, or why it cannot be done yet */
export function calculateFor(legs: Leg[], tickets: Ticket[], participantId: string, rules: AllowanceRules = DEFAULT_RULES): Explained | { error: string } {
  const { start, end } = missionSpan(legs, tickets, participantId, rules)
  if (!start) return { error: 'تاریخ و ساعت حرکت رفت ثبت نشده است.' }
  if (!end) return { error: legs.find((l) => l.direction === 'back')?.deferred ? 'برگشت هنوز باز است؛ پس از درخواست بلیت برگشت محاسبه می‌شود.' : 'تاریخ و ساعت حرکت برگشت ثبت نشده است.' }
  try { return calculate(start, end, rules) } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
}

/** the final numbers differ from the calculated ones → a reason is required */
export const isOverridden = (computed: Counts, final: Counts) => (Object.keys(ZERO) as (keyof Counts)[]).some((k) => computed[k] !== final[k])

// ------------------------------------------------------------------------------------------------ checks

/** Iranian national code (کد ملی): ten digits with a check digit */
export function validNationalId(raw: string): boolean {
  const s = toLatinDigits(raw).replace(/\D/g, '')
  if (!/^\d{10}$/.test(s) || /^(\d)\1{9}$/.test(s)) return false
  const sum = [...s.slice(0, 9)].reduce((a, c, i) => a + Number(c) * (10 - i), 0) % 11
  const check = Number(s[9])
  return sum < 2 ? check === sum : check === 11 - sum
}
/** a mobile (09xxxxxxxxx) or a landline with its area code (0xx xxxxxxxx) */
export function validPhone(raw: string): boolean {
  const s = toLatinDigits(raw).replace(/[\s\-()+]/g, '').replace(/^0098|^98/, '0')
  return /^09\d{9}$/.test(s) || /^0[1-8]\d{9}$/.test(s)
}
export const cleanDigits = (raw: string) => toLatinDigits(raw).replace(/\D/g, '')

export interface ParticipantProblem { field: 'fullName' | 'nationalId' | 'phone' | 'birthDate'; text: string }
/** what is wrong with a companion typed by hand (people with an account are checked in the user centre) */
export function checkParticipant(p: Pick<Participant, 'userId' | 'fullName' | 'nationalId' | 'phone' | 'birthDate'>, today: string): ParticipantProblem[] {
  if (p.userId) return []
  const out: ParticipantProblem[] = []
  if (p.fullName.trim().split(/\s+/).length < 2) out.push({ field: 'fullName', text: 'نام و نام خانوادگی کامل لازم است.' })
  if (!validNationalId(p.nationalId)) out.push({ field: 'nationalId', text: 'کد ملی معتبر نیست (۱۰ رقم با رقم کنترل).' })
  if (!validPhone(p.phone)) out.push({ field: 'phone', text: 'شمارهٔ تماس معتبر نیست (مثلاً ۰۹۱۲۱۲۳۴۵۶۷).' })
  if (!isDate(p.birthDate) || p.birthDate >= today || p.birthDate < '1900-01-01') out.push({ field: 'birthDate', text: 'تاریخ تولد معتبر نیست.' })
  return out
}

export interface LegProblem { legId: string; text: string }
/** what the request still needs before it can be sent */
export function checkLegs(legs: Leg[]): LegProblem[] {
  const out: LegProblem[] = []
  for (const dir of ['out', 'back'] as Direction[]) {
    const l = legs.find((x) => x.direction === dir)
    if (!l) { out.push({ legId: '', text: `مسیر ${DIRECTION_LABEL[dir]} تعریف نشده است.` }); continue }
    const name = `مسیر ${DIRECTION_LABEL[dir]}`
    // an open return needs only its route and an estimated date; the time and transport come with the return request
    const open = dir === 'back' && !!l.deferred
    if (!l.origin.trim() || !l.destination.trim()) out.push({ legId: l.id, text: `${name}: مبدأ و مقصد لازم است.` })
    if (open) { if (!isDate(l.proposedDate)) out.push({ legId: l.id, text: `${name}: تاریخ تقریبی برگشت لازم است.` }); continue }
    if (!isDate(l.proposedDate) || !isTime(l.proposedTime)) out.push({ legId: l.id, text: `${name}: تاریخ و ساعت پیشنهادی حرکت لازم است.` })
    if (!l.transport) out.push({ legId: l.id, text: `${name}: وسیلهٔ نقلیه انتخاب نشده است.` })
  }
  const o = legs.find((x) => x.direction === 'out'), b = legs.find((x) => x.direction === 'back')
  if (o && b && isDate(o.proposedDate) && isDate(b.proposedDate)) {
    const early = b.deferred || !isTime(o.proposedTime) || !isTime(b.proposedTime)
      ? b.proposedDate < o.proposedDate
      : toMinutes(b.proposedDate, b.proposedTime!) <= toMinutes(o.proposedDate, o.proposedTime!)
    if (early) out.push({ legId: b.id, text: 'حرکت برگشت باید بعد از حرکت رفت باشد.' })
  }
  return out
}

/** ticketed legs that still miss a ticket for someone */
export function missingTickets(legs: Leg[], participants: Participant[], tickets: Ticket[]): { leg: Leg; people: Participant[] }[] {
  return legs.filter((l) => isTicketed(l.transport)).map((leg) => ({
    leg,
    people: participants.filter((p) => !tickets.some((t) => t.legId === leg.id && t.participantId === p.id && isDate(t.departDate) && isTime(t.departTime))),
  })).filter((x) => x.people.length > 0)
}

/** the ticket moved away from the proposed time (both are kept and shown) */
export function ticketShift(leg: Leg, t: Ticket | undefined): number | null {
  if (!t || !isDate(t.departDate) || !isTime(t.departTime) || !isDate(leg.proposedDate) || !isTime(leg.proposedTime)) return null
  return toMinutes(t.departDate, t.departTime) - toMinutes(leg.proposedDate, leg.proposedTime)
}

/** the rules from the database, with every missing or broken field taken from the defaults */
export function readRules(raw: unknown): AllowanceRules {
  const r = (raw ?? {}) as Partial<AllowanceRules>
  const win = (w: unknown, d: MealWindow): MealWindow => {
    const x = (w ?? {}) as Partial<MealWindow>
    return isTime(x.from) && isTime(x.to) && x.from < x.to ? { from: x.from, to: x.to } : d
  }
  return {
    breakfast: win(r.breakfast, DEFAULT_RULES.breakfast),
    lunch: win(r.lunch, DEFAULT_RULES.lunch),
    dinner: win(r.dinner, DEFAULT_RULES.dinner),
    lodgingCheck: isTime(r.lodgingCheck) && r.lodgingCheck !== '24:00' ? r.lodgingCheck : DEFAULT_RULES.lodgingCheck,
    dayMode: r.dayMode === 'half' ? 'half' : r.dayMode === 'ceil' ? 'ceil' : 'calendar',
    endBasis: r.endBasis === 'arrival' ? 'arrival' : 'departure',
  }
}
