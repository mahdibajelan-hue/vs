import assert from 'node:assert/strict'
import * as s from './schedule.ts'

// local times, so the test holds in any time zone
const T = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).toISOString()
// 2026-12-12 is a Saturday (a working day), 2026-12-17 Thursday, 2026-12-18 Friday
const hours = { day_start: '08:00', day_end: '17:00:00', work_days: [6, 0, 1, 2, 3], buffer_min: 15 }
const mt = (id, a, b, status = 'confirmed', extra = {}) => ({ id, title: id, starts_at: a, ends_at: b, status, ...extra })

// overlaps with and without buffer
assert.equal(s.overlaps(0, 10, 10, 20, 0), false)
assert.equal(s.overlaps(0, 10, 9, 20, 0), true)
assert.equal(s.overlaps(0, 10 * 60000, 20 * 60000, 30 * 60000, 15), true)
assert.equal(s.overlaps(0, 10 * 60000, 26 * 60000, 30 * 60000, 15), false)

// conflicts: hard overlap, buffer only, cancelled ignored, itself ignored
const meetings = [
  mt('A', T(2026, 12, 12, 9), T(2026, 12, 12, 10)),
  mt('B', T(2026, 12, 12, 10, 50), T(2026, 12, 12, 11, 30)),
  mt('C', T(2026, 12, 12, 9, 30), T(2026, 12, 12, 10, 30), 'cancelled'),
]
let c = s.findConflicts({ starts_at: T(2026, 12, 12, 9, 45), ends_at: T(2026, 12, 12, 10, 40) }, meetings, [], hours)
assert.deepEqual(c.map((x) => x.kind + x.id).sort(), ['bufferB', 'overlapA'])
c = s.findConflicts({ id: 'A', starts_at: T(2026, 12, 12, 9), ends_at: T(2026, 12, 12, 10) }, meetings, [], hours)
assert.deepEqual(c, [])

// off hours and holidays
c = s.findConflicts({ starts_at: T(2026, 12, 12, 16, 30), ends_at: T(2026, 12, 12, 17, 30) }, [], [], hours)
assert.equal(c[0].kind, 'off_hours')
c = s.findConflicts({ starts_at: T(2026, 12, 18, 9), ends_at: T(2026, 12, 18, 10) }, [], [], hours)
assert.equal(c[0].kind, 'off_hours')
c = s.findConflicts({ starts_at: T(2026, 12, 18, 9), ends_at: T(2026, 12, 18, 10), all_day: true }, [], [], hours)
assert.deepEqual(c, [])

// missions are absence, unless the meeting may happen during the mission
const missions = [{ id: 'M1', code: 'MS-1', destination: 'اهواز', start_date: '2026-12-13', end_date: '2026-12-14' }]
c = s.findConflicts({ starts_at: T(2026, 12, 14, 9), ends_at: T(2026, 12, 14, 10) }, [], missions, hours)
assert.deepEqual(c.map((x) => x.kind), ['mission'])
c = s.findConflicts({ starts_at: T(2026, 12, 14, 9), ends_at: T(2026, 12, 14, 10), free_in_mission: true }, [], missions, hours)
assert.deepEqual(c, [])
assert.equal(s.missionOn(missions, '2026-12-15'), null)

// conflict pairs
assert.equal(s.conflictPairs(meetings, 15).length, 0)
const pairs = s.conflictPairs([...meetings, mt('D', T(2026, 12, 12, 10, 5), T(2026, 12, 12, 10, 45)), mt('E', T(2026, 12, 12, 11), T(2026, 12, 12, 11, 20), 'pending')], 15)
assert.deepEqual(pairs.map((p) => p.a.id + p.b.id + (p.hard ? '!' : '~')), ['AD~', 'DB~', 'BE!'])

// suggestions: start after A, skip the buffer, skip the mission days, one per hour
const sug = s.suggestSlots(new Date(2026, 11, 12, 8).getTime(), 60, meetings, missions, hours, 4)
const fmt = (x) => { const d = new Date(x.start); return `${s.dayKey(d)} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }
assert.deepEqual(sug.map(fmt), ['2026-12-12 11:45', '2026-12-12 12:45', '2026-12-12 13:45', '2026-12-12 14:45'])
const sug2 = s.suggestSlots(new Date(2026, 11, 12, 16, 5).getTime(), 60, [], missions, hours, 1)
assert.deepEqual(sug2.map(fmt), ['2026-12-15 8:00'])
for (const x of s.suggestSlots(new Date(2026, 11, 12, 8).getTime(), 30, meetings, missions, hours, 10)) {
  assert.deepEqual(s.findConflicts({ starts_at: new Date(x.start).toISOString(), ends_at: new Date(x.end).toISOString() }, meetings, missions, hours), [])
}

// recurrence: weekly by count, daily until, monthly keeps the Jalali day (clamped)
let r = s.expandRecurrence(T(2026, 12, 12, 9), T(2026, 12, 12, 10), { freq: 'weekly', interval: 1, count: 3 })
assert.deepEqual(r.map((x) => s.dayKey(new Date(x.starts_at))), ['2026-12-12', '2026-12-19', '2026-12-26'])
assert.equal(new Date(r[2].ends_at).getHours(), 10)
r = s.expandRecurrence(T(2026, 12, 12, 9), T(2026, 12, 12, 10), { freq: 'daily', interval: 2, until: '2026-12-16' })
assert.deepEqual(r.map((x) => s.dayKey(new Date(x.starts_at))), ['2026-12-12', '2026-12-14', '2026-12-16'])
// 1405/06/31 (2026-09-22) monthly → 1405/07/30 (Mehr has 30 days) → 1405/08/30
r = s.expandRecurrence(T(2026, 9, 22, 9), T(2026, 9, 22, 10), { freq: 'monthly', interval: 1, count: 3 })
assert.deepEqual(r.map((x) => s.dayKey(new Date(x.starts_at))), ['2026-09-22', '2026-10-22', '2026-11-21'])
r = s.expandRecurrence(T(2026, 12, 12, 9), T(2026, 12, 12, 10), { freq: 'weekly', interval: 1 })
assert.equal(r.length, 1)
r = s.expandRecurrence(T(2026, 12, 12, 9), T(2026, 12, 12, 10), { freq: 'daily', interval: 1, count: 500 })
assert.equal(r.length, 60)

// the Persian week starts on Saturday
assert.equal(s.dayKey(s.weekStart(new Date(2026, 11, 17, 15).getTime())), '2026-12-12')
assert.equal(s.dayKey(s.weekStart(new Date(2026, 11, 12, 15).getTime())), '2026-12-12')
assert.equal(s.dayKey(s.weekStart(new Date(2026, 11, 18, 1).getTime())), '2026-12-12')

console.log('office schedule tests passed')

// ── the base daily plan of the office directive
{
  const blocks = [
    { from: '08:15', to: '09:45', kind: 'focus', label: 'f' }, { from: '10:00', to: '11:00', kind: 'internal', label: 'i' },
    { from: '11:00', to: '12:30', kind: 'external', label: 'e' }, { from: '13:00', to: '13:30', kind: 'break', label: 'b' },
  ]
  const ms_ = (iso) => new Date(iso).getTime()
  assert.equal(s.blockAt(ms_(T(2026, 12, 12, 10, 30)), blocks).kind, 'internal')
  assert.equal(s.blockAt(ms_(T(2026, 12, 12, 9, 50)), blocks), null)
  let a = s.blockAdvice(ms_(T(2026, 12, 12, 9, 0)), ms_(T(2026, 12, 12, 10, 0)), blocks, 'external')
  assert.match(a.warn, /۴۵|45/); assert.match(a.note, /11:00–12:30/)
  a = s.blockAdvice(ms_(T(2026, 12, 12, 11, 0)), ms_(T(2026, 12, 12, 11, 30)), blocks, 'external')
  assert.equal(a.warn, null); assert.equal(a.note, null)
  assert.match(s.blockAdvice(ms_(T(2026, 12, 12, 12, 45)), ms_(T(2026, 12, 12, 13, 15)), blocks, null).warn, /ناهار/)
  // suggestions: the contractor band first, never in focused work or the break
  const sug = s.suggestInPlan(ms_(T(2026, 12, 12, 7, 0)), 30, [mt('x', T(2026, 12, 12, 11, 0), T(2026, 12, 12, 11, 30))], [], hours, blocks, 'external', 4)
  assert.ok(sug[0].fit && new Date(sug[0].start).getHours() >= 11 && new Date(sug[0].start).getHours() < 12)
  assert.ok(!(new Date(sug[0].start).getHours() === 11 && new Date(sug[0].start).getMinutes() < 45))   // keeps the buffer after x
  for (const x of sug) { const h = new Date(x.start).getHours() + new Date(x.start).getMinutes() / 60; assert.ok(!(h >= 8.25 && h < 9.75)) }
  // adherence: two overlapping meetings in the focus band count once
  const ad = s.dayAdherence('2026-12-12', [mt('a', T(2026, 12, 12, 8, 30), T(2026, 12, 12, 9, 0)), mt('b', T(2026, 12, 12, 8, 45), T(2026, 12, 12, 9, 15)), mt('c', T(2026, 12, 12, 10, 0), T(2026, 12, 12, 10, 30), 'cancelled')], blocks)
  assert.deepEqual(ad, { focusPlanned: 90, focusKept: 45 })
}
console.log('office schedule base plan: all assertions passed')

// ── minutes prepared from an office meeting
{
  const { draftFromMeeting, matchUser, normName } = await import('../minutes/fromMeeting.ts')
  assert.equal(normName('مهندس  علي‌رضا كريمي'), 'علی رضا کریمی')
  const dir = [{ user_id: 'u1', name: 'مهدی باجلان', job: 'مجری طرح', org: 'IGEDC', phone: null }, { user_id: 'u2', name: 'حسین رادمهر', job: 'مشاور', org: null, phone: null }, { user_id: 'u3', name: 'علی عبدی', job: null, org: null, phone: null }]
  assert.equal(matchUser(dir, 'دکتر مهدی باجلان').user_id, 'u1')
  assert.equal(matchUser(dir, 'علی'), null)
  const blank = (mid, p) => ({ id: 'x' + Math.random(), minutes_id: mid, user_id: null, name: '', position: null, org: null, phone: null, role: 'member', attendance: 'present', absence_reason: null, must_sign: true, sign_state: 'none', sign_note: null, signed_at: null, signed_version: null, sort: 0, ...p })
  const mt = { id: 'm1', title: 'پایش پروژهٔ اهواز', starts_at: new Date(2026, 11, 20, 13, 30).toISOString(), ends_at: new Date(2026, 11, 20, 15, 0).toISOString(), all_day: false,
    location: 'اتاق جلسات', online_link: null, kind: 'internal', chair: 'مهندس مهدی باجلان', secretary: 'رادمهر', agenda: '۱. مرور مصوبات قبلی\n۲. پیشرفت فیزیکی\n\n', project_id: 'p1', priority_class: 'project_review' }
  const inv = [{ meeting_id: 'm1', name: 'علی عبدی', user_id: 'u3', phone: null, state: 'sent', reply: 'yes' }, { meeting_id: 'm1', name: 'کاوه صالحی', user_id: null, phone: '0912', state: 'no_bale', reply: null },
    { meeting_id: 'm1', name: 'حسین رادمهر', user_id: 'u2', phone: null, state: 'sent', reply: null }, { meeting_id: 'm2', name: 'دیگری', user_id: null, phone: null, state: 'sent', reply: null }]
  const d = draftFromMeeting(mt, inv, dir, [{ id: 'p1', name: 'اهواز', short_code: 'A' }], 'u3', blank)
  assert.deepEqual([d.m.chair_id, d.m.secretary_id, d.m.starts_at, d.m.ends_at, d.m.mtype, d.m.scope, d.m.office_meeting_id], ['u1', 'u2', '13:30', '15:00', 'supervisory', 'project', 'm1'])
  assert.deepEqual(d.people.map((p) => [p.name, p.role, p.must_sign]), [['مهدی باجلان', 'chair', true], ['حسین رادمهر', 'secretary', true], ['علی عبدی', 'member', true], ['کاوه صالحی', 'guest', false]])
  assert.deepEqual(d.topics.map((t) => t.title), ['مرور مصوبات قبلی', 'پیشرفت فیزیکی'])
  assert.deepEqual(d.projects, ['p1'])
}
console.log('minutes from meeting: all assertions passed')

// what is left of a day: the buffer around each meeting is not free, cancelled ones and days off do not count
{
  const day = '2026-12-13', list = [mt('a', T(2026, 12, 13, 9), T(2026, 12, 13, 10)), mt('b', T(2026, 12, 13, 9, 30), T(2026, 12, 13, 11)), mt('x', T(2026, 12, 13, 14), T(2026, 12, 13, 15), 'cancelled')]
  const clock = (g) => g.map((x) => [x.start, x.end].map((t) => { const d = new Date(t); return d.getHours() * 100 + d.getMinutes() }))
  assert.deepEqual(clock(s.freeGaps(day, list, [], hours)), [[800, 845], [1115, 1700]])
  assert.deepEqual(clock(s.freeGaps(day, list, [], hours, 60)), [[1115, 1700]], 'only parts long enough')
  assert.deepEqual(clock(s.freeGaps(day, list, [], hours, 15, new Date(2026, 11, 13, 12, 2).getTime())), [[1205, 1700]], 'nothing before now')
  assert.deepEqual(clock(s.freeGaps(day, list, [], hours, 15, 0, 'b')), [[800, 845], [1015, 1700]], 'a meeting being moved does not block itself')
  assert.deepEqual(s.freeGaps('2026-12-18', [], [], hours), [])
  assert.deepEqual(s.freeGaps(day, [], [{ id: 'm', code: 'M', destination: null, start_date: day, end_date: day }], hours), [])
}
