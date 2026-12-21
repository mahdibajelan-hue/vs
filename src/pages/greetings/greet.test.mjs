import assert from 'node:assert/strict'
import { dayAt, fillText, firstName, isBirthday, jalaliOf, occasionOn, pickText, tehranHour, tehranIso, upcoming } from '../../../supabase/functions/bale-bot/greet.ts'

// calendars, in Tehran
assert.deepEqual(jalaliOf(dayAt('2026-12-21')), { y: 1405, m: 9, d: 30 })
assert.deepEqual(jalaliOf(dayAt('2027-03-21')), { y: 1406, m: 1, d: 1 })
assert.equal(tehranIso(new Date('2026-12-21T21:00:00Z')), '2026-12-22', 'after midnight in Tehran')
assert.equal(tehranHour(new Date('2026-12-21T13:30:00Z')), 17)

// occasions
const yalda = { key: 'yalda', title: 'شب یلدا', kind: 'jalali', month: 9, day: 30, send_hour: 17, enabled: true }
const father = { key: 'father', title: 'روز پدر', kind: 'hijri', month: 7, day: 13, send_hour: 9, enabled: true }
assert.ok(occasionOn(yalda, dayAt('2026-12-21')))
assert.ok(!occasionOn(yalda, dayAt('2026-12-22')))
const f0 = upcoming([father], dayAt('2026-12-15'), 20, 0).map((u) => u.iso)
const f1 = upcoming([father], dayAt('2026-12-15'), 20, 1).map((u) => u.iso)
assert.equal(f0.length, 1); assert.equal(f1.length, 1)
assert.equal(Date.parse(f1[0]) - Date.parse(f0[0]), 86_400_000, 'the lunar shift moves the day by one')
// a pinned official date wins over the computed one
assert.ok(occasionOn(father, dayAt('2026-12-24'), 0, { 1405: '2026-12-24' }))
assert.ok(!occasionOn(father, dayAt(f0[0]), 0, { 1405: '2026-12-24' }))

// birthdays by the Jalali day; 30 Esfand on 29 Esfand of a common year
assert.ok(isBirthday('1985-03-21', dayAt('2027-03-21')))
assert.ok(!isBirthday('1985-03-21', dayAt('2027-03-22')))
const esf30 = '1997-03-20' // 30 Esfand 1375 (a leap year)
assert.deepEqual(jalaliOf(dayAt(esf30)), { y: 1375, m: 12, d: 30 })
assert.ok(isBirthday(esf30, dayAt('2027-03-20')), '29 Esfand 1405, a common year')

// texts
assert.equal(firstName('سید علی رضایی'), 'سید علی')
assert.equal(firstName('مهدی باجلان'), 'مهدی')
const out = fillText('{خطاب} عزیز، {نام} — نوروز {سال}', { full: 'علی رضایی', call: 'مهندس رضایی' }, dayAt('2027-03-21'), 'مهدی باجلان')
assert.equal(out, 'مهندس رضایی عزیز، علی — نوروز ۱۴۰۶\n\nمهدی باجلان')
assert.ok(fillText('{خطاب}', { full: 'علی رضایی' }, dayAt('2027-03-21'), '').startsWith('علی رضایی'))
const texts = [{ id: 'a', occasion_key: 'x', body: 'A', active: true, sort: 1 }, { id: 'b', occasion_key: 'x', body: 'B', active: true, sort: 2 }, { id: 'c', occasion_key: 'x', body: 'C', active: false, sort: 3 }]
assert.equal(pickText(texts, 'u1:x:1405')?.id, pickText(texts, 'u1:x:1405')?.id, 'stable')
const seen = new Set(Array.from({ length: 20 }, (_, i) => pickText(texts, `u${i}:x:1405`)?.id))
assert.ok(seen.has('a') && seen.has('b') && !seen.has('c'), 'varied among the active texts only')
assert.equal(pickText([], 's'), null)
console.log('greet: ok')
