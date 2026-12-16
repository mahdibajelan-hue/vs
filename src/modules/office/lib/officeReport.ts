import { jalaliMonthLength, jalaliToIso, toJalali, JALALI_MONTHS } from '../../../lib/jalali'
import { at, dayKey, hm, missionOn, weekStart, type MissionLite, type OfficeHours } from './schedule'

/**
 * The office's weekly and monthly analysis, pure and tested (officeReport.test.mjs). Everything is computed from the
 * three tables the office already keeps: meetings (time use, moves, cancellations), requests (intake, decisions,
 * response time) and items (closing on time). Days are local (the browser's), weeks run Saturday to Friday,
 * months are Jalali months.
 */

export type PeriodKind = 'week' | 'month'
export interface Period { kind: PeriodKind; from: string; to: string; label: string } // from/to: yyyy-mm-dd, inclusive

export interface RMeeting { id: string; title: string; kind: string; starts_at: string; ends_at: string; all_day: boolean; status: string; original_starts_at: string | null; change_reason: string | null; created_at: string; request_id: string | null; series_id: string | null; confidential: boolean }
export interface RRequest { id: string; received_at: string; channel: string; status: string; requester_name: string; requester_org: string | null; urgency: string; meeting_id: string | null; closed_at: string | null }
export interface RItem { id: string; title: string; category: string; priority: string; status: string; due_date: string | null; closed_at: string | null; created_at: string; owner_name: string | null }

const DAY = 86_400_000
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const fa = (s: string | number) => String(s).replace(/\d/g, (d) => FA_DIGITS[+d])
const addDays = (day: string, n: number) => { const d = new Date(at(day, 12 * 60)); d.setDate(d.getDate() + n); return dayKey(d) }

/** the week (Saturday–Friday) or Jalali month around a moment, moved `shift` periods back or forward */
export function periodOf(kind: PeriodKind, t: number, shift = 0): Period {
  if (kind === 'week') {
    const s = weekStart(t); s.setDate(s.getDate() + 7 * shift)
    const from = dayKey(s), to = addDays(from, 6)
    const jf = toJalali(s.getFullYear(), s.getMonth() + 1, s.getDate())
    const e = new Date(at(to, 12 * 60)), je = toJalali(e.getFullYear(), e.getMonth() + 1, e.getDate())
    const label = jf.jm === je.jm ? `${fa(jf.jd)} تا ${fa(je.jd)} ${JALALI_MONTHS[je.jm - 1]} ${fa(je.jy)}` : `${fa(jf.jd)} ${JALALI_MONTHS[jf.jm - 1]} تا ${fa(je.jd)} ${JALALI_MONTHS[je.jm - 1]} ${fa(je.jy)}`
    return { kind, from, to, label }
  }
  const d = new Date(t), j = toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate())
  const idx = j.jm - 1 + shift, jy = j.jy + Math.floor(idx / 12), jm = ((idx % 12) + 12) % 12 + 1
  return { kind, from: jalaliToIso(jy, jm, 1), to: jalaliToIso(jy, jm, jalaliMonthLength(jy, jm)), label: `${JALALI_MONTHS[jm - 1]} ${fa(jy)}` }
}

export function daysOf(p: Period): string[] {
  const out: string[] = []
  for (let d = p.from; d <= p.to && out.length < 40; d = addDays(d, 1)) out.push(d)
  return out
}

const inPeriod = (iso: string, p: Period) => { const k = dayKey(new Date(iso)); return k >= p.from && k <= p.to }
const mins = (a: number, b: number) => Math.max(0, Math.round((b - a) / 60000))

/** minutes of a meeting that fall inside the working hours of its day */
function workMinutes(m: RMeeting, h: OfficeHours): number {
  if (m.all_day) return 0
  const s = new Date(m.starts_at).getTime(), e = new Date(m.ends_at).getTime(), day = dayKey(s)
  return mins(Math.max(s, at(day, hm(h.day_start))), Math.min(e, at(day, hm(h.day_end))))
}

export interface Kpi { key: string; label: string; value: number; prev: number | null; unit: '' | '%' | 'h' | 'd'; better: 'up' | 'down' | 'none' }
export interface Insight { tone: 'good' | 'warn' | 'info'; text: string }

export interface OfficeReport {
  period: Period
  kpis: Kpi[]
  /** per day: meeting hours, capacity hours (0 on days off and mission days), count */
  daily: { day: string; hours: number; capacity: number; count: number; mission: boolean; off: boolean; kinds: { key: string; hours: number }[] }[]
  /** weekday (0 = Saturday) × hour of day → meeting minutes */
  heat: { weekday: number; hour: number; minutes: number }[]
  heatHours: number[]
  byKind: { key: string; hours: number; count: number }[]
  requests: { received: number; approved: number; rejected: number; referred: number; closed: number; open: number; byChannel: { key: string; count: number }[]; urgent: number; medianResponseDays: number | null }
  changes: { moved: number; cancelled: number; fromGoogle: number; reasons: { text: string; count: number }[] }
  items: { opened: number; closed: number; onTime: number; late: number; overdueNow: number; byCategory: { key: string; count: number }[]; owners: { name: string; closed: number; onTime: number; open: number }[] }
  topRequesters: { name: string; count: number }[]
  insights: Insight[]
}

interface Core {
  meetingsHeld: number; meetingHours: number; capacityHours: number; utilization: number; received: number; approvalRate: number
  responseDays: number | null; itemsClosed: number; onTimeRate: number; moved: number; cancelled: number
}

function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function core(p: Period, meetings: RMeeting[], requests: RRequest[], items: RItem[], missions: MissionLite[], h: OfficeHours, now: number): Core & { daily: OfficeReport['daily']; held: RMeeting[] } {
  const days = daysOf(p)
  const held = meetings.filter((m) => inPeriod(m.starts_at, p) && !m.all_day && (m.status === 'done' || (m.status === 'confirmed' && new Date(m.ends_at).getTime() <= now)))
  const booked = meetings.filter((m) => inPeriod(m.starts_at, p) && (m.status === 'done' || m.status === 'confirmed'))
  const dayLen = (hm(h.day_end) - hm(h.day_start)) / 60
  const daily = days.map((day) => {
    const d = new Date(at(day, 12 * 60))
    const off = !h.work_days.includes(d.getDay()), mission = !!missionOn(missions, day)
    const list = booked.filter((m) => dayKey(new Date(m.starts_at)) === day && !m.all_day)
    const minutes = list.reduce((n, m) => n + mins(new Date(m.starts_at).getTime(), new Date(m.ends_at).getTime()), 0)
    // the same hours by kind of meeting (the stacked column), largest first
    const byK = new Map<string, number>()
    for (const m of list) byK.set(m.kind, (byK.get(m.kind) ?? 0) + mins(new Date(m.starts_at).getTime(), new Date(m.ends_at).getTime()))
    const kinds = [...byK].map(([key, v]) => ({ key, hours: +(v / 60).toFixed(2) })).sort((a, b) => b.hours - a.hours)
    return { day, hours: +(minutes / 60).toFixed(2), capacity: off || mission ? 0 : dayLen, count: list.length, mission, off, kinds }
  })
  const capacityHours = daily.reduce((n, d) => n + d.capacity, 0)
  const workMin = booked.filter((m) => !missionOn(missions, dayKey(new Date(m.starts_at)))).reduce((n, m) => n + workMinutes(m, h), 0)
  const meetingHours = +(booked.reduce((n, m) => n + (m.all_day ? 0 : mins(new Date(m.starts_at).getTime(), new Date(m.ends_at).getTime())), 0) / 60).toFixed(1)
  const reqs = requests.filter((r) => inPeriod(r.received_at, p))
  const decided = reqs.filter((r) => ['approved', 'rejected', 'referred', 'closed'].includes(r.status))
  const meetingById = new Map(meetings.map((m) => [m.id, m]))
  const responses = decided.map((r) => {
    const at_ = r.status === 'approved' && r.meeting_id ? meetingById.get(r.meeting_id)?.created_at : r.closed_at
    return at_ ? (new Date(at_).getTime() - new Date(r.received_at).getTime()) / DAY : null
  }).filter((x): x is number => x !== null && x >= 0)
  const closed = items.filter((i) => i.status === 'done' && i.closed_at && inPeriod(i.closed_at, p))
  const onTime = closed.filter((i) => !i.due_date || dayKey(new Date(i.closed_at!)) <= i.due_date).length
  const touched = meetings.filter((m) => inPeriod(m.starts_at, p))
  return {
    daily, held,
    meetingsHeld: held.length, meetingHours, capacityHours,
    utilization: capacityHours ? Math.round((workMin / 60 / capacityHours) * 100) : 0,
    received: reqs.length,
    approvalRate: decided.length ? Math.round((decided.filter((r) => r.status === 'approved').length / decided.length) * 100) : 0,
    responseDays: responses.length ? +median(responses)!.toFixed(1) : null,
    itemsClosed: closed.length, onTimeRate: closed.length ? Math.round((onTime / closed.length) * 100) : 0,
    moved: touched.filter((m) => m.original_starts_at && m.status !== 'cancelled').length,
    cancelled: touched.filter((m) => m.status === 'cancelled').length,
  }
}

const WEEKDAY_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const KIND_FA: Record<string, string> = { internal: 'جلسات داخلی', external: 'ملاقات با مراجعان', site_visit: 'بازدید', online: 'جلسات برخط', commitment: 'تعهدات', personal: 'وقت شخصی' }

export function buildReport(kind: PeriodKind, t: number, meetings: RMeeting[], requests: RRequest[], items: RItem[], missions: MissionLite[], h: OfficeHours, now = Date.now()): OfficeReport {
  const p = periodOf(kind, t), prevP = periodOf(kind, t, -1)
  const c = core(p, meetings, requests, items, missions, h, now)
  const prev = core(prevP, meetings, requests, items, missions, h, now)
  const kpis: Kpi[] = [
    { key: 'held', label: 'جلسات برگزارشده', value: c.meetingsHeld, prev: prev.meetingsHeld, unit: '', better: 'none' },
    { key: 'hours', label: 'ساعت جلسه', value: c.meetingHours, prev: prev.meetingHours, unit: 'h', better: 'none' },
    { key: 'util', label: 'سهم جلسه از وقت کاری', value: c.utilization, prev: prev.utilization, unit: '%', better: 'none' },
    { key: 'received', label: 'درخواست دریافتی', value: c.received, prev: prev.received, unit: '', better: 'none' },
    { key: 'approval', label: 'نرخ پذیرش درخواست', value: c.approvalRate, prev: prev.approvalRate, unit: '%', better: 'none' },
    { key: 'response', label: 'میانهٔ زمان پاسخ', value: c.responseDays ?? 0, prev: prev.responseDays, unit: 'd', better: 'down' },
    { key: 'itemsClosed', label: 'امور بسته‌شده', value: c.itemsClosed, prev: prev.itemsClosed, unit: '', better: 'up' },
    { key: 'onTime', label: 'بسته‌شده در مهلت', value: c.onTimeRate, prev: prev.onTimeRate, unit: '%', better: 'up' },
  ]

  // weekday × hour
  const booked = meetings.filter((m) => inPeriod(m.starts_at, p) && (m.status === 'done' || m.status === 'confirmed') && !m.all_day)
  const heatMap = new Map<string, number>()
  let hMin = hm(h.day_start) / 60, hMax = hm(h.day_end) / 60
  for (const m of booked) {
    let s = new Date(m.starts_at).getTime(); const e = new Date(m.ends_at).getTime()
    while (s < e) {
      const d = new Date(s), hour = d.getHours(), next = Math.min(e, new Date(d).setMinutes(60, 0, 0))
      const wd = (d.getDay() + 1) % 7, k = `${wd}-${hour}`
      heatMap.set(k, (heatMap.get(k) ?? 0) + mins(s, next))
      hMin = Math.min(hMin, hour); hMax = Math.max(hMax, hour + 1)
      s = next
    }
  }
  const heatHours = Array.from({ length: Math.ceil(hMax) - Math.floor(hMin) }, (_, i) => Math.floor(hMin) + i)
  const heat = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => heatHours.map((hour) => ({ weekday, hour, minutes: heatMap.get(`${weekday}-${hour}`) ?? 0 })))

  const kindMap = new Map<string, { hours: number; count: number }>()
  for (const m of booked) { const x = kindMap.get(m.kind) ?? { hours: 0, count: 0 }; x.hours += mins(new Date(m.starts_at).getTime(), new Date(m.ends_at).getTime()) / 60; x.count++; kindMap.set(m.kind, x) }
  const byKind = [...kindMap.entries()].map(([key, v]) => ({ key, hours: +v.hours.toFixed(1), count: v.count })).sort((a, b) => b.hours - a.hours)

  const reqs = requests.filter((r) => inPeriod(r.received_at, p))
  const count = (s: string) => reqs.filter((r) => r.status === s).length
  const chMap = new Map<string, number>(); for (const r of reqs) chMap.set(r.channel, (chMap.get(r.channel) ?? 0) + 1)
  const whoMap = new Map<string, number>(); for (const r of reqs) { const k = r.requester_org?.trim() || r.requester_name.trim(); whoMap.set(k, (whoMap.get(k) ?? 0) + 1) }

  const touched = meetings.filter((m) => inPeriod(m.starts_at, p))
  const reasonMap = new Map<string, number>()
  for (const m of touched) if ((m.original_starts_at || m.status === 'cancelled') && m.change_reason) reasonMap.set(m.change_reason.trim(), (reasonMap.get(m.change_reason.trim()) ?? 0) + 1)

  const opened = items.filter((i) => inPeriod(i.created_at, p))
  const closed = items.filter((i) => i.status === 'done' && i.closed_at && inPeriod(i.closed_at, p))
  const isOnTime = (i: RItem) => !i.due_date || dayKey(new Date(i.closed_at!)) <= i.due_date
  const today = dayKey(now)
  const openNow = items.filter((i) => ['open', 'in_progress', 'waiting'].includes(i.status))
  const catMap = new Map<string, number>(); for (const i of opened) catMap.set(i.category, (catMap.get(i.category) ?? 0) + 1)
  const ownerMap = new Map<string, { closed: number; onTime: number; open: number }>()
  for (const i of [...closed, ...openNow]) {
    const name = i.owner_name?.trim() || 'بدون مسئول', o = ownerMap.get(name) ?? { closed: 0, onTime: 0, open: 0 }
    if (i.status === 'done') { o.closed++; if (isOnTime(i)) o.onTime++ } else o.open++
    ownerMap.set(name, o)
  }

  const report: OfficeReport = {
    period: p, kpis, daily: c.daily, heat, heatHours, byKind,
    requests: {
      received: reqs.length, approved: count('approved'), rejected: count('rejected'), referred: count('referred'), closed: count('closed'),
      open: reqs.filter((r) => r.status === 'new' || r.status === 'awaiting_decision').length,
      byChannel: [...chMap.entries()].map(([key, n]) => ({ key, count: n })).sort((a, b) => b.count - a.count),
      urgent: reqs.filter((r) => r.urgency === 'urgent').length, medianResponseDays: c.responseDays,
    },
    changes: {
      moved: c.moved, cancelled: c.cancelled,
      fromGoogle: touched.filter((m) => m.change_reason?.includes('گوگل')).length,
      reasons: [...reasonMap.entries()].map(([text, n]) => ({ text, count: n })).sort((a, b) => b.count - a.count).slice(0, 6),
    },
    items: {
      opened: opened.length, closed: closed.length, onTime: closed.filter(isOnTime).length, late: closed.filter((i) => !isOnTime(i)).length,
      overdueNow: openNow.filter((i) => i.due_date && i.due_date < today).length,
      byCategory: [...catMap.entries()].map(([key, n]) => ({ key, count: n })).sort((a, b) => b.count - a.count),
      owners: [...ownerMap.entries()].map(([name, o]) => ({ name, ...o })).sort((a, b) => b.closed + b.open - (a.closed + a.open)).slice(0, 6),
    },
    topRequesters: [...whoMap.entries()].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count).slice(0, 5),
    insights: [],
  }
  report.insights = insights(report, c, prev)
  return report
}

const word = (kind: PeriodKind) => (kind === 'week' ? 'هفتهٔ' : 'ماه')

/** plain-language findings, only those the numbers clearly support */
export function insights(r: OfficeReport, c: Core, prev: Core): Insight[] {
  const out: Insight[] = []
  const w = word(r.period.kind)
  if (c.capacityHours > 0) {
    const tone = c.utilization >= 70 ? 'warn' : 'info'
    const cmp = prev.capacityHours > 0 && Math.abs(c.utilization - prev.utilization) >= 5 ? `، ${c.utilization > prev.utilization ? 'بیشتر' : 'کمتر'} از ${w} قبل (${fa(prev.utilization)}٪)` : ''
    out.push({ tone, text: `${fa(c.utilization)}٪ از وقت کاری مجری طرح به جلسه گذشت${cmp}.${c.utilization >= 70 ? ' وقت آزاد برای کارهای فکری و پیگیری کم است.' : ''}` })
  }
  const busiest = [...r.daily].sort((a, b) => b.hours - a.hours)[0]
  if (busiest && busiest.hours >= 2) {
    const d = new Date(at(busiest.day, 12 * 60))
    out.push({ tone: busiest.capacity && busiest.hours > busiest.capacity * 0.75 ? 'warn' : 'info', text: `شلوغ‌ترین روز ${WEEKDAY_FA[(d.getDay() + 1) % 7]} بود با ${fa(busiest.hours.toFixed(1).replace(/\.0$/, '').replace('.', '٫'))} ساعت جلسه.` })
  }
  const topKind = r.byKind[0]
  const total = r.byKind.reduce((n, k) => n + k.hours, 0)
  if (topKind && total > 0) out.push({ tone: 'info', text: `بیشترین وقت صرف «${KIND_FA[topKind.key] ?? topKind.key}» شد (${fa(Math.round((topKind.hours / total) * 100))}٪ از ساعت جلسات).` })
  if (c.responseDays !== null) out.push({ tone: c.responseDays > 3 ? 'warn' : 'good', text: `به درخواست‌های ملاقات به‌طور میانه ${c.responseDays < 1 ? 'در کمتر از یک روز' : `در ${fa(c.responseDays.toString().replace('.', '٫'))} روز`} پاسخ داده شد.${c.responseDays > 3 ? ' بهتر است بررسی درخواست‌ها زودتر انجام شود.' : ''}` })
  if (r.requests.open > 0) out.push({ tone: 'warn', text: `${fa(r.requests.open)} درخواست از این دوره هنوز بی‌پاسخ مانده است.` })
  if (c.moved + c.cancelled > 0 && c.meetingsHeld + c.moved + c.cancelled > 0) {
    const rate = Math.round(((c.moved + c.cancelled) / Math.max(1, c.meetingsHeld + c.cancelled)) * 100)
    out.push({ tone: rate >= 30 ? 'warn' : 'info', text: `${fa(c.moved)} جلسه جابه‌جا و ${fa(c.cancelled)} جلسه لغو شد${rate >= 30 ? '؛ ثبات برنامه پایین است' : ''}.` })
  }
  if (r.items.closed > 0) out.push({ tone: c.onTimeRate >= 80 ? 'good' : 'warn', text: `${fa(r.items.closed)} مورد مهم بسته شد که ${fa(c.onTimeRate)}٪ آن در مهلت بود.` })
  if (r.items.overdueNow > 0) out.push({ tone: 'warn', text: `هم‌اکنون ${fa(r.items.overdueNow)} مورد مهم از مهلت گذشته و باز است.` })
  const missionDays = r.daily.filter((d) => d.mission).length
  if (missionDays) out.push({ tone: 'info', text: `مجری طرح ${fa(missionDays)} روز در مأموریت بود؛ این روزها از وقت کاری کم شده است.` })
  return out
}

// ── the office directive (sections 14 and 17): time by priority class, the base plan kept, the office's indicators
export interface DMeeting extends RMeeting { priority_class?: string | null; location?: string | null; online_link?: string | null; agenda?: string | null; brief_needed?: boolean; brief_received?: boolean }
export interface DRequest extends RRequest { requester_type?: string | null; urgent_reasons?: string[] | null; kind?: string }
export interface DirectiveReport {
  byClass: { key: string; hours: number; count: number }[]
  focus: { planned: number; kept: number; pct: number | null }
  /** share of visit minutes (staff, contractors, project reviews) inside their own band of the base plan */
  inBand: { pct: number | null; minutes: number }
  /** section 17 indicators, each a share (0–100) or null when there is nothing to measure */
  indicators: { key: string; label: string; pct: number | null; n: number }[]
  externalHours: number
}

const BAND: Record<string, string> = { staff: 'internal', contractor: 'external', project_review: 'projects' }

export function directiveReport(p: Period, meetings: DMeeting[], requests: DRequest[], missions: MissionLite[], h: OfficeHours,
  blocks: { from: string; to: string; kind: string }[]): DirectiveReport {
  const booked = meetings.filter((m) => inPeriod(m.starts_at, p) && (m.status === 'done' || m.status === 'confirmed') && !m.all_day)
  const len = (m: RMeeting) => mins(new Date(m.starts_at).getTime(), new Date(m.ends_at).getTime())
  const byC = new Map<string, { hours: number; count: number }>()
  for (const m of booked) {
    const k = m.priority_class || 'none', x = byC.get(k) ?? { hours: 0, count: 0 }
    x.hours += len(m) / 60; x.count++; byC.set(k, x)
  }
  const byClass = [...byC].map(([key, v]) => ({ key, hours: +v.hours.toFixed(1), count: v.count })).sort((a, b) => b.hours - a.hours)
  // focused work kept free on working days that are not mission days
  let planned = 0, kept = 0
  const focusBlocks = blocks.filter((b) => b.kind === 'focus')
  for (const day of daysOf(p)) {
    const d = new Date(at(day, 12 * 60))
    if (!h.work_days.includes(d.getDay()) || missionOn(missions, day)) continue
    for (const b of focusBlocks) {
      const bs = at(day, hm(b.from)), be = at(day, hm(b.to))
      planned += (be - bs) / 60000
      const spans = booked.map((m) => [Math.max(bs, new Date(m.starts_at).getTime()), Math.min(be, new Date(m.ends_at).getTime())] as const).filter(([a, z]) => z > a).sort((x, y) => x[0] - y[0])
      let cur = bs, lost = 0
      for (const [a, z] of spans) { const from = Math.max(a, cur); if (z > from) { lost += (z - from) / 60000; cur = z } }
      kept += (be - bs) / 60000 - lost
    }
  }
  // visits in their own band
  let all = 0, inside = 0
  for (const m of booked) {
    const want = m.priority_class ? BAND[m.priority_class] : undefined
    if (!want) continue
    const s = new Date(m.starts_at).getTime(), e = new Date(m.ends_at).getTime(), day = dayKey(s)
    all += (e - s) / 60000
    for (const b of blocks.filter((x) => x.kind === want)) inside += Math.max(0, Math.min(e, at(day, hm(b.to))) - Math.max(s, at(day, hm(b.from)))) / 60000
  }
  const share = (num: number, den: number) => (den ? Math.round((num / den) * 100) : null)
  const inP = meetings.filter((m) => inPeriod(m.starts_at, p) && m.status !== 'cancelled' && !m.all_day)
  const reqs = requests.filter((r) => inPeriod(r.received_at, p))
  const meetReqs = reqs.filter((r) => !r.kind || r.kind === 'meeting' || r.kind === 'session')
  const briefed = inP.filter((m) => m.brief_needed)
  const urgent = reqs.filter((r) => r.urgency === 'urgent')
  const indicators = [
    { key: 'complete', label: 'جلسات با زمان، مکان و موضوع مشخص', pct: share(inP.filter((m) => (m.location || m.online_link) && (m.agenda || m.title)).length, inP.length), n: inP.length },
    { key: 'decided', label: 'درخواست‌های ملاقات تعیین‌تکلیف‌شده', pct: share(meetReqs.filter((r) => !['new', 'awaiting_decision'].includes(r.status) || !!r.meeting_id).length, meetReqs.length), n: meetReqs.length },
    { key: 'typed', label: 'درخواست‌های دارای گروه مراجعه‌کننده', pct: share(reqs.filter((r) => r.requester_type).length, reqs.length), n: reqs.length },
    { key: 'urgentWhy', label: 'درخواست‌های فوری با دلیل فوریت', pct: share(urgent.filter((r) => r.urgent_reasons?.length).length, urgent.length), n: urgent.length },
    { key: 'brief', label: 'جلسات با مستندات دریافت‌شده پیش از جلسه', pct: share(briefed.filter((m) => m.brief_received).length, briefed.length), n: briefed.length },
    { key: 'classed', label: 'جلسات با اولویت مشخص', pct: share(inP.filter((m) => m.priority_class).length, inP.length), n: inP.length },
  ]
  const externalHours = +(booked.filter((m) => m.priority_class === 'ceo_ministry' || m.priority_class === 'committee').reduce((n, m) => n + len(m), 0) / 60).toFixed(1)
  return { byClass, focus: { planned: Math.round(planned), kept: Math.round(kept), pct: share(kept, planned) }, inBand: { pct: share(inside, all), minutes: Math.round(all) }, indicators, externalHours }
}
