import { jalaliMonthLength, toGregorian, toJalali } from '../../../lib/jalali'

/**
 * Time rules of the executive's office, pure and tested (schedule.test.mjs):
 * conflicts with the buffer between meetings, missions as absence, the working-hours template, free-slot suggestions
 * and recurring meetings. All times are epoch milliseconds or ISO strings; days and hours are the browser's local time.
 */

export interface OfficeHours {
  day_start: string        // 'HH:MM' or 'HH:MM:SS'
  day_end: string
  work_days: number[]      // Date#getDay(): 0=Sunday … 6=Saturday
  buffer_min: number
}

export interface TimedLite {
  id: string
  title: string
  starts_at: string
  ends_at: string
  status: string
  all_day?: boolean
  free_in_mission?: boolean
}

export interface MissionLite {
  id: string
  code: string
  destination: string | null
  start_date: string       // yyyy-mm-dd
  end_date: string
}

export type ConflictKind = 'overlap' | 'buffer' | 'mission' | 'off_hours'
export interface Conflict { kind: ConflictKind; id?: string; title: string }

const MIN = 60_000
const ACTIVE = new Set(['pending', 'confirmed'])

export const ms = (iso: string) => new Date(iso).getTime()

/** local yyyy-mm-dd of a moment */
export function dayKey(t: number | Date): string {
  const d = typeof t === 'number' ? new Date(t) : t
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** minutes after local midnight of 'HH:MM[:SS]' */
export function hm(s: string): number {
  const [h, m] = s.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** a local moment from a day key and minutes after midnight */
export function at(day: string, minutes: number): number {
  const [y, mo, d] = day.split('-').map(Number)
  return new Date(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60).getTime()
}

/** true when two spans overlap, or come closer than the buffer */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number, bufferMin = 0): boolean {
  const b = bufferMin * MIN
  return aStart < bEnd + b && bStart < aEnd + b
}

/** the days (yyyy-mm-dd) a mission keeps the executive away */
export function missionOn(missions: MissionLite[], day: string): MissionLite | null {
  return missions.find((m) => m.start_date <= day && day <= m.end_date) ?? null
}

/** why a span is outside the working template (null when it is inside) */
export function offHours(start: number, end: number, hours: OfficeHours): string | null {
  const s = new Date(start), e = new Date(end)
  if (!hours.work_days.includes(s.getDay())) return 'روز تعطیل یا خارج از روزهای کاری'
  if (dayKey(s) !== dayKey(e)) return 'جلسه از یک روز به روز دیگر کشیده می‌شود'
  const sm = s.getHours() * 60 + s.getMinutes(), em = e.getHours() * 60 + e.getMinutes()
  if (sm < hm(hours.day_start) || em > hm(hours.day_end)) return `خارج از ساعت کاری (${hours.day_start.slice(0, 5)} تا ${hours.day_end.slice(0, 5)})`
  return null
}

/**
 * Everything that clashes with a proposed time: other active meetings (a real overlap, or only inside the buffer),
 * the executive's missions (unless the meeting is marked as possible during the mission) and the working template.
 */
export function findConflicts(
  cand: { id?: string; starts_at: string; ends_at: string; all_day?: boolean; free_in_mission?: boolean },
  meetings: TimedLite[], missions: MissionLite[], hours: OfficeHours,
): Conflict[] {
  const s = ms(cand.starts_at), e = ms(cand.ends_at)
  if (!(e > s)) return []
  const out: Conflict[] = []
  for (const m of meetings) {
    if (m.id === cand.id || !ACTIVE.has(m.status) || m.all_day || cand.all_day) continue
    const ms_ = ms(m.starts_at), me = ms(m.ends_at)
    if (overlaps(s, e, ms_, me, 0)) out.push({ kind: 'overlap', id: m.id, title: m.title })
    else if (overlaps(s, e, ms_, me, hours.buffer_min)) out.push({ kind: 'buffer', id: m.id, title: m.title })
  }
  if (!cand.free_in_mission) {
    for (let d = new Date(new Date(s).setHours(0, 0, 0, 0)); d.getTime() < e; d.setDate(d.getDate() + 1)) {
      const mi = missionOn(missions, dayKey(d))
      if (mi && !out.some((c) => c.kind === 'mission' && c.id === mi.id)) out.push({ kind: 'mission', id: mi.id, title: `مأموریت ${mi.code}${mi.destination ? '، ' + mi.destination : ''}` })
    }
  }
  if (!cand.all_day) {
    const why = offHours(s, e, hours)
    if (why) out.push({ kind: 'off_hours', title: why })
  }
  return out
}

/** every pair of active meetings that overlap or break the buffer, earliest first */
export function conflictPairs(meetings: TimedLite[], bufferMin: number): { a: TimedLite; b: TimedLite; hard: boolean }[] {
  const act = meetings.filter((m) => ACTIVE.has(m.status) && !m.all_day).sort((x, y) => ms(x.starts_at) - ms(y.starts_at))
  const out: { a: TimedLite; b: TimedLite; hard: boolean }[] = []
  for (let i = 0; i < act.length; i++) {
    for (let j = i + 1; j < act.length; j++) {
      const a = act[i], b = act[j]
      if (ms(b.starts_at) >= ms(a.ends_at) + bufferMin * MIN) break
      if (overlaps(ms(a.starts_at), ms(a.ends_at), ms(b.starts_at), ms(b.ends_at), bufferMin)) {
        out.push({ a, b, hard: overlaps(ms(a.starts_at), ms(a.ends_at), ms(b.starts_at), ms(b.ends_at), 0) })
      }
    }
  }
  return out
}

/**
 * Free times of `durationMin` from `fromMs` on, inside working hours, clear of meetings (with the buffer) and missions;
 * on a 15-minute grid, at most `count` of them and never more than one per hour of a day, looking `days` ahead.
 */
export function suggestSlots(fromMs: number, durationMin: number, meetings: TimedLite[], missions: MissionLite[], hours: OfficeHours,
  count = 3, days = 14, excludeId?: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = []
  const step = 15
  const busy = meetings.filter((m) => m.id !== excludeId && ACTIVE.has(m.status) && !m.all_day).map((m) => [ms(m.starts_at), ms(m.ends_at)] as const)
  const first = new Date(fromMs); first.setHours(0, 0, 0, 0)
  for (let i = 0; i < days && out.length < count; i++) {
    const d = new Date(first); d.setDate(first.getDate() + i)
    const key = dayKey(d)
    if (!hours.work_days.includes(d.getDay()) || missionOn(missions, key)) continue
    let lastHour = -1
    for (let m = hm(hours.day_start); m + durationMin <= hm(hours.day_end) && out.length < count; m += step) {
      const s = at(key, m), e = s + durationMin * MIN
      if (s < fromMs) continue
      if (busy.some(([bs, be]) => overlaps(s, e, bs, be, hours.buffer_min))) continue
      const h = Math.floor(m / 60)
      if (h === lastHour) continue
      lastHour = h
      out.push({ start: s, end: e })
      m += 45 // the next suggestion of the same day is at least an hour later
    }
  }
  return out
}

export type RecurFreq = 'daily' | 'weekly' | 'monthly'
export interface Recurrence { freq: RecurFreq; interval: number; count?: number; until?: string }

/**
 * The occurrences of a recurring meeting, the first one included. Monthly repeats keep the Jalali day of month
 * (clamped to the month's length); daily repeats skip nothing (the screen warns about holidays). At most 60.
 */
export function expandRecurrence(startsAt: string, endsAt: string, rule: Recurrence): { starts_at: string; ends_at: string }[] {
  const s0 = new Date(startsAt), dur = ms(endsAt) - ms(startsAt)
  const interval = Math.max(1, Math.floor(rule.interval || 1))
  const max = Math.min(60, rule.count ? Math.max(1, Math.floor(rule.count)) : 60)
  const until = rule.until ? at(rule.until, 24 * 60 - 1) : Infinity
  if (!rule.count && !rule.until) return [{ starts_at: s0.toISOString(), ends_at: new Date(ms(startsAt) + dur).toISOString() }]
  const out: { starts_at: string; ends_at: string }[] = []
  const j0 = toJalali(s0.getFullYear(), s0.getMonth() + 1, s0.getDate())
  for (let k = 0; out.length < max; k++) {
    let d: Date
    if (rule.freq === 'monthly') {
      const idx = j0.jm - 1 + k * interval
      const jy = j0.jy + Math.floor(idx / 12), jm = (idx % 12) + 1
      const jd = Math.min(j0.jd, jalaliMonthLength(jy, jm))
      const g = toGregorian(jy, jm, jd)
      d = new Date(g.gy, g.gm - 1, g.gd, s0.getHours(), s0.getMinutes())
    } else {
      d = new Date(s0)
      d.setDate(s0.getDate() + k * interval * (rule.freq === 'weekly' ? 7 : 1))
    }
    if (d.getTime() > until) break
    out.push({ starts_at: d.toISOString(), ends_at: new Date(d.getTime() + dur).toISOString() })
  }
  return out
}

/** the Saturday that starts the Persian week of a moment */
export function weekStart(t: number): Date {
  const d = new Date(t); d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7))
  return d
}

/** minutes between two moments, rounded */
export const minutesBetween = (a: number, b: number) => Math.round((b - a) / MIN)

// ── the base daily plan of the office directive (bands such as focused work, internal visits, project reviews)
export interface DayBlock { from: string; to: string; kind: string; label: string }

/** the band a local moment falls in (null outside the plan) */
export function blockAt(t: number, blocks: DayBlock[]): DayBlock | null {
  const d = new Date(t), m = d.getHours() * 60 + d.getMinutes()
  return blocks.find((b) => hm(b.from) <= m && m < hm(b.to)) ?? null
}

/** minutes of [s, e) inside the bands of a kind, on the span's own day */
function minutesIn(s: number, e: number, blocks: DayBlock[], kinds: string[]): number {
  const day = dayKey(s)
  let n = 0
  for (const b of blocks) {
    if (!kinds.includes(b.kind)) continue
    const bs = at(day, hm(b.from)), be = at(day, hm(b.to))
    n += Math.max(0, Math.min(e, be) - Math.max(s, bs))
  }
  return Math.round(n / MIN)
}

/**
 * How a proposed time sits in the base plan: a warning when it eats into focused work or the lunch break, and a note
 * when the requester's band (internal visits, contractors …) is elsewhere. Commitments of higher priority (crisis,
 * the CEO, missions, committees) may sit anywhere: they get no band note.
 */
export function blockAdvice(start: number, end: number, blocks: DayBlock[], want: string | null): { warn: string | null; note: string | null } {
  if (!blocks.length || !(end > start)) return { warn: null, note: null }
  const focus = minutesIn(start, end, blocks, ['focus']), rest = minutesIn(start, end, blocks, ['break'])
  const warn = focus > 0 ? `${focus} دقیقه از بازهٔ کار متمرکز مدیریتی را می‌گیرد` : rest > 0 ? 'با وقت استراحت و ناهار هم‌پوشانی دارد' : null
  let note: string | null = null
  if (want) {
    const inside = minutesIn(start, end, blocks, [want])
    const band = blocks.filter((b) => b.kind === want)
    if (band.length && inside < Math.round((end - start) / MIN)) note = `طبق برنامهٔ پایه، این نوع ملاقات در بازهٔ ${band.map((b) => `${b.from}–${b.to}`).join(' یا ')} است`
  }
  return { warn, note }
}

/** free times, those inside the wanted band first (then others that keep clear of focused work and the break) */
export function suggestInPlan(fromMs: number, durationMin: number, meetings: TimedLite[], missions: MissionLite[], hours: OfficeHours,
  blocks: DayBlock[], want: string | null, count = 4, excludeId?: string): { start: number; end: number; fit: boolean }[] {
  const pool = suggestSlots(fromMs, durationMin, meetings, missions, hours, 60, 21, excludeId)
  const fit = (x: { start: number; end: number }) => !!want && minutesIn(x.start, x.end, blocks, [want]) >= durationMin
  const calm = (x: { start: number; end: number }) => minutesIn(x.start, x.end, blocks, ['focus', 'break']) === 0
  const first = pool.filter(fit), then = pool.filter((x) => !fit(x) && calm(x))
  return [...first.map((x) => ({ ...x, fit: true })), ...then.map((x) => ({ ...x, fit: false }))].slice(0, count)
}

/** a working day's plan adherence: focused-work minutes kept free, and meeting minutes that sat in their own band */
export function dayAdherence(day: string, meetings: (TimedLite & { priority_class?: string | null })[], blocks: DayBlock[]): { focusPlanned: number; focusKept: number } {
  const act = meetings.filter((m) => ACTIVE.has(m.status) || m.status === 'done').filter((m) => !m.all_day && dayKey(ms(m.starts_at)) === day)
  let planned = 0, lost = 0
  for (const b of blocks.filter((x) => x.kind === 'focus')) {
    const bs = at(day, hm(b.from)), be = at(day, hm(b.to))
    planned += (be - bs) / MIN
    // the overlap of all meetings with the band, merged so two meetings at once count once
    const spans = act.map((m) => [Math.max(bs, ms(m.starts_at)), Math.min(be, ms(m.ends_at))] as const).filter(([a, z]) => z > a).sort((x, y) => x[0] - y[0])
    let cur = bs
    for (const [a, z] of spans) { const from = Math.max(a, cur); if (z > from) { lost += (z - from) / MIN; cur = z } }
  }
  return { focusPlanned: Math.round(planned), focusKept: Math.round(planned - lost) }
}

/**
 * Which bands of the base daily plan a time overlaps, and by how many minutes each: every band except the one the
 * meeting belongs in (`want`). The office is asked to confirm before a meeting takes time the plan keeps for something else.
 */
export function planOverlaps(start: number, end: number, blocks: DayBlock[], want: string | null): { kind: string; label: string; from: string; to: string; minutes: number }[] {
  if (!blocks.length || !(end > start)) return []
  const day = dayKey(start)
  return blocks.filter((b) => b.kind !== want).map((b) => {
    const bs = at(day, hm(b.from)), be = at(day, hm(b.to))
    return { kind: b.kind, label: b.label, from: b.from, to: b.to, minutes: Math.round(Math.max(0, Math.min(end, be) - Math.max(start, bs)) / MIN) }
  }).filter((x) => x.minutes > 0)
}

/**
 * What is still free of a working day, in order: the parts of the working hours clear of active meetings and of the
 * buffer around them, nothing before `nowMs`, and only parts of at least `minMin` minutes. A day off or a mission day has none.
 */
export function freeGaps(day: string, meetings: TimedLite[], missions: MissionLite[], hours: OfficeHours, minMin = 15, nowMs = 0, excludeId?: string): { start: number; end: number }[] {
  if (!hours.work_days.includes(new Date(at(day, 0)).getDay()) || missionOn(missions, day)) return []
  const Q = 5 * MIN, b = hours.buffer_min * MIN, close = at(day, hm(hours.day_end))
  const out: { start: number; end: number }[] = []
  let cur = Math.max(at(day, hm(hours.day_start)), Math.ceil(nowMs / Q) * Q)
  const push = (end: number) => { if (end - cur >= minMin * MIN) out.push({ start: cur, end }) }
  for (const [s, e] of meetings.filter((m) => m.id !== excludeId && ACTIVE.has(m.status) && !m.all_day).map((m) => [ms(m.starts_at) - b, ms(m.ends_at) + b] as const).filter(([s, e]) => e > cur && s < close).sort((x, y) => x[0] - y[0])) {
    push(Math.min(s, close)); cur = Math.max(cur, e)
  }
  push(close)
  return out
}
