import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as vp from './visitPlan.ts'

const raw = JSON.parse(readFileSync(new URL('./planTemplates.json', import.meta.url), 'utf8'))
const T = raw.map((t) => ({ key: t.key, discipline: t.discipline, visitTypes: t.visit_types, title: t.title, description: t.description, stations: t.stations, active: true, sort: t.sort, ownerIds: [] }))
// every template is usable: stations with a title, minutes and a short checklist, ending with the closing meeting
for (const t of T) {
  assert.ok(t.stations.length >= 3, t.key)
  for (const s of t.stations) { assert.ok(s.title && s.minutes >= 5 && s.checklist.length <= 7, `${t.key}/${s.key}`) }
  assert.equal(t.stations.at(-1).key, 'closing', t.key)
}
// choosing: field + visit type, then field, then visit type, then general
assert.equal(vp.suggestTemplate(T, 'hse', 'hse_audit').key, 'hse')
assert.equal(vp.suggestTemplate(T, 'hse', 'progress_review').key, 'hse')
assert.equal(vp.suggestTemplate(T, 'general', 'coordination_meeting').key, 'meeting')
assert.equal(vp.suggestTemplate(T, 'general', 'progress_review').key, 'general')
// layout over a 2-day trip: 8:30 start, lunch kept free, a second day when the first is full, nothing outside the trip
const hse = T.find((t) => t.key === 'hse')
// HSE fits one day (about 6 hours); twice as many stations spill onto the second day
const items = vp.layoutStations([...hse.stations, ...hse.stations], 'hse', '2026-12-20', '2026-12-21')
assert.equal(items[0].startTime, '08:30'); assert.equal(items[0].day, '2026-12-20')
assert.ok(items.some((i) => i.day === '2026-12-21'))
assert.ok(items.every((i) => i.day >= '2026-12-20' && i.day <= '2026-12-21'))
assert.ok(!items.some((i) => { const m = vp.toMin(i.startTime); return m > 12 * 60 + 30 && m < 13 * 60 + 30 }), 'nothing starts in lunch')
assert.equal(items[0].checklist[0].result, undefined)
// a one-day trip keeps everything on that day
assert.ok(vp.layoutStations(hse.stations, 'hse', '2026-12-20', '2026-12-20').every((i) => i.day === '2026-12-20'))
// retime after a reorder: same day follows on
const re = vp.retime([{ ...items[1], startTime: '09:00' }, { ...items[0], startTime: '' }])
assert.equal(re[0].startTime, '09:00'); assert.equal(vp.toMin(re[1].startTime), 9 * 60 + items[1].minutes)
// a later time written by hand stays; an overlapping one moves on
const gap = vp.retime([{ ...items[0], startTime: '08:30', minutes: 30 }, { ...items[1], startTime: '10:00' }, { ...items[2], startTime: '08:00' }])
assert.deepEqual(gap.map((x) => x.startTime), ['08:30', '10:00', vp.retime([{ ...items[1], startTime: '10:00' }, { ...items[2], startTime: '' }])[1].startTime])
// checks
assert.deepEqual(vp.checkPlan([], '2026-12-20', '2026-12-21').errors, ['برنامهٔ بازدید دست‌کم یک ایستگاه لازم دارد.'])
assert.equal(vp.checkPlan([{ ...items[0], day: '2026-12-25' }], '2026-12-20', '2026-12-21').errors.length, 1)
assert.ok(vp.checkPlan([items[0]], '2026-12-20', '2026-12-21').warnings.some((w) => w.includes('جمع‌بندی')))
// progress
const pr = vp.planProgress([{ ...items[0], status: 'done', checklist: [{ text: 'a', result: 'issue' }] }, { ...items[1], status: 'partial' }, items[2], { ...items[3], status: 'skipped' }])
assert.deepEqual(pr, { total: 3, done: 1, partial: 1, notDone: 0, open: 1, issues: 1 })
console.log('visit plan ok')

// ---- trip calendar helpers
{
  const { hhmm, lanesOf, moveItem } = await import('./visitPlan.ts')
  assert.equal(hhmm(510), '08:30')
  const l = lanesOf([{ start: 480, end: 540 }, { start: 500, end: 560 }, { start: 600, end: 660 }])
  assert.deepEqual(l, [{ lane: 0, of: 2 }, { lane: 1, of: 2 }, { lane: 0, of: 1 }])
  const it = { day: '2026-10-09', startTime: '10:00', minutes: 60, title: 'x', stationKey: '', templateKey: '', guidance: '', checklist: [], evidence: [], status: 'planned', note: 'قبلی' }
  const mv = moveItem(it, '2026-10-10', '14:30', 60, 'جلسه با کارفرما جلو افتاد', (d) => d.slice(5))
  assert.equal(mv.startTime, '14:30'); assert.equal(mv.day, '2026-10-10')
  assert.ok(mv.note.startsWith('جابجایی از 10-09 10:00 به 10-10 14:30 — جلسه با کارفرما'), mv.note)
  assert.ok(mv.note.endsWith('قبلی'))
  console.log('plan calendar ok')
}
