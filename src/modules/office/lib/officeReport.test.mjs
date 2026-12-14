import assert from 'node:assert/strict'
import * as r from './officeReport.ts'

const T = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).toISOString()
const hours = { day_start: '08:00', day_end: '17:00', work_days: [6, 0, 1, 2, 3], buffer_min: 15 }
// the week of Sat 2026-12-12 … Fri 2026-12-18
const now = new Date(2026, 11, 19, 10).getTime()
const t = new Date(2026, 11, 15, 10).getTime()
const M = (id, a, b, extra = {}) => ({ id, title: id, kind: 'external', starts_at: a, ends_at: b, all_day: false, status: 'confirmed', original_starts_at: null, change_reason: null, created_at: a, request_id: null, series_id: null, confidential: false, ...extra })

// periods: Saturday–Friday weeks, Jalali months
let p = r.periodOf('week', t)
assert.deepEqual([p.from, p.to], ['2026-12-12', '2026-12-18'])
assert.match(p.label, /آذر/)
assert.deepEqual([r.periodOf('week', t, -1).from, r.periodOf('week', t, 1).to], ['2026-12-05', '2026-12-25'])
p = r.periodOf('month', t) // آذر ۱۴۰۵ = 2026-11-22 … 2026-12-21
assert.deepEqual([p.from, p.to], ['2026-11-22', '2026-12-21'])
assert.equal(r.daysOf(p).length, 30)
assert.equal(r.periodOf('month', t, -9).label, 'اسفند ۱۴۰۴')

const meetings = [
  M('a', T(2026, 12, 12, 9), T(2026, 12, 12, 11)),                                  // Sat 2h
  M('b', T(2026, 12, 13, 16), T(2026, 12, 13, 18), { kind: 'internal' }),           // Sun 2h, 1h inside work hours
  M('c', T(2026, 12, 14, 10), T(2026, 12, 14, 11), { status: 'done' }),             // Mon (mission day) 1h
  M('d', T(2026, 12, 15, 10), T(2026, 12, 15, 11), { status: 'cancelled', change_reason: 'سفر' }),
  M('e', T(2026, 12, 16, 9), T(2026, 12, 16, 10), { original_starts_at: T(2026, 12, 16, 8), change_reason: 'سفر' }),
  M('f', T(2026, 12, 16, 0), T(2026, 12, 16, 23, 59), { all_day: true }),
  M('old', T(2026, 12, 7, 9), T(2026, 12, 7, 10)),                                  // previous week
]
const missions = [{ id: 'm1', code: 'MS-1', destination: 'اهواز', start_date: '2026-12-14', end_date: '2026-12-14' }]
const requests = [
  { id: 'r1', received_at: T(2026, 12, 12, 9), channel: 'bale', status: 'approved', requester_name: 'الف', requester_org: 'شرکت ب', urgency: 'urgent', meeting_id: 'e', closed_at: null },
  { id: 'r2', received_at: T(2026, 12, 13, 9), channel: 'phone', status: 'rejected', requester_name: 'ج', requester_org: null, urgency: 'normal', meeting_id: null, closed_at: T(2026, 12, 16, 9) },
  { id: 'r3', received_at: T(2026, 12, 14, 9), channel: 'phone', status: 'new', requester_name: 'د', requester_org: 'شرکت ب', urgency: 'normal', meeting_id: null, closed_at: null },
]
meetings.find((m) => m.id === 'e').created_at = T(2026, 12, 13, 9) // decided one day after receipt
const items = [
  { id: 'i1', title: 'x', category: 'letter', priority: 'high', status: 'done', due_date: '2026-12-15', closed_at: T(2026, 12, 14, 9), created_at: T(2026, 12, 12, 9), owner_name: 'رضا' },
  { id: 'i2', title: 'y', category: 'letter', priority: 'normal', status: 'done', due_date: '2026-12-13', closed_at: T(2026, 12, 15, 9), created_at: T(2026, 12, 12, 9), owner_name: 'رضا' },
  { id: 'i3', title: 'z', category: 'followup', priority: 'normal', status: 'open', due_date: '2026-12-10', closed_at: null, created_at: T(2026, 12, 1, 9), owner_name: null },
]

const rep = r.buildReport('week', t, meetings, requests, items, missions, hours, now)
const k = Object.fromEntries(rep.kpis.map((x) => [x.key, x]))
assert.equal(k.held.value, 4)                 // a, b, c, e (past and confirmed/done); d cancelled, f all-day not counted
assert.equal(k.held.prev, 1)
assert.equal(k.hours.value, 6)                // 2 + 2 + 1 + 1 (all-day excluded)
// capacity: Sat, Sun, Tue, Wed = 4 work days × 9h (Mon is a mission day, Thu/Fri off) = 36h
// inside work hours, not on the mission day: a 2h + b 1h + e 1h = 4h → 11%
assert.equal(k.util.value, 11)
assert.equal(k.received.value, 3)
assert.equal(k.approval.value, 50)            // 1 of 2 decided
assert.equal(k.response.value, 2)             // median of 1 day and 3 days
assert.equal(k.itemsClosed.value, 2)
assert.equal(k.onTime.value, 50)
assert.equal(rep.daily.find((d) => d.day === '2026-12-14').mission, true)
assert.equal(rep.daily.find((d) => d.day === '2026-12-14').capacity, 0)
assert.equal(rep.daily.find((d) => d.day === '2026-12-17').off, true)
assert.deepEqual(rep.byKind.map((x) => x.key), ['external', 'internal'])
assert.equal(rep.heat.find((x) => x.weekday === 0 && x.hour === 9).minutes, 60)   // Saturday 9–10
assert.ok(rep.heatHours.includes(17))                                               // b runs to 18:00
assert.deepEqual([rep.requests.open, rep.requests.urgent, rep.requests.byChannel[0].key], [1, 1, 'phone'])
assert.deepEqual(rep.topRequesters[0], { name: 'شرکت ب', count: 2 })
assert.deepEqual([rep.changes.moved, rep.changes.cancelled], [1, 1])
assert.deepEqual(rep.changes.reasons[0], { text: 'سفر', count: 2 })
assert.deepEqual([rep.items.closed, rep.items.onTime, rep.items.late, rep.items.overdueNow], [2, 1, 1, 1])
assert.equal(rep.items.owners[0].name, 'رضا')
const text = rep.insights.map((i) => i.text).join('\n')
assert.match(text, /۱۱٪ از وقت کاری/)
assert.match(text, /۱ درخواست از این دوره هنوز بی‌پاسخ/)
assert.match(text, /۱ روز در مأموریت/)
assert.ok(!/[—–]/.test(text))

// an empty period does not break
const empty = r.buildReport('month', t, [], [], [], [], hours, now)
assert.equal(empty.kpis.find((x) => x.key === 'util').value, 0)
assert.equal(empty.requests.medianResponseDays, null)
assert.ok(empty.insights.length >= 1)

console.log('office report tests passed')
