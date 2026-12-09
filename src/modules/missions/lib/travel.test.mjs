import assert from 'node:assert/strict'
import {
  calculate, calculateFor, checkLegs, checkParticipant, DEFAULT_RULES, isOverridden, missingTickets, missionSpan, normalizeTime,
  needsService, readRules, ticketShift, validNationalId, validPhone,
} from './travel.ts'

const M = (date, time) => ({ date, time, source: 'ticket' })
const counts = (a, b, rules) => calculate(M(...a), M(...b), rules).counts
const vehicle = { supplier: '', vehicleType: '', plate: '', driver: '' }
const leg = (id, direction, transport, date, time, extra = {}) => ({ id, missionId: 'm', direction, origin: 'تهران', destination: 'اهواز', transport, proposedDate: date, proposedTime: time, note: '', vehicle, ...extra })
const ticket = (id, legId, participantId, date, time, extra = {}) => ({ id, missionId: 'm', legId, participantId, carrier: '', ticketNo: '', seat: '', departDate: date, departTime: time, arriveDate: null, arriveTime: null, price: null, filePath: null, note: '', ...extra })

// ۱. one-day mission, outbound before 18:00: 07:30 → 17:00 the same day
assert.deepEqual(counts(['2026-12-10', '07:30'], ['2026-12-10', '17:00']), { days: 1, breakfast: 1, lunch: 1, dinner: 0, lodging: 0 })
// a later start (10:00) misses breakfast
assert.deepEqual(counts(['2026-12-10', '10:00'], ['2026-12-10', '17:00']), { days: 1, breakfast: 0, lunch: 1, dinner: 0, lodging: 0 })

// ۲. outbound at 19:30 → one dinner on the first evening (rule 1), back the next day at 16:00
const r2 = calculate(M('2026-12-10', '19:30'), M('2026-12-11', '16:00'))
assert.equal(r2.counts.dinner, 1); assert.equal(r2.counts.breakfast, 1); assert.equal(r2.counts.lunch, 1)
assert.equal(r2.counts.lodging, 1, 'the night 10→11 is inside the mission'); assert.equal(r2.counts.days, 2, 'calendar days: 10 and 11')
assert.ok(r2.lines.some((l) => l.startsWith('2026-12-10') && l.includes('شام')))
// a departure at 17:00 that ends at 17:30 has no dinner; one that runs to 18:30 has
assert.equal(counts(['2026-12-10', '08:00'], ['2026-12-10', '17:30']).dinner, 0)
assert.equal(counts(['2026-12-10', '08:00'], ['2026-12-10', '18:30']).dinner, 1)

// ۳. return departure at 01:30 after midnight → one lodging (rule 2); at 00:45 → none
assert.equal(counts(['2026-12-10', '08:00'], ['2026-12-11', '01:30']).lodging, 1)
assert.equal(counts(['2026-12-10', '08:00'], ['2026-12-11', '00:45']).lodging, 0)
assert.equal(counts(['2026-12-10', '08:00'], ['2026-12-11', '01:00']).lodging, 1, 'exactly at the check time counts')
// a departure exactly at the check time does not count the night that is just ending
assert.equal(counts(['2026-12-10', '01:00'], ['2026-12-10', '09:00']).lodging, 0)

// ۴. multi-day: 3 days 06:30 → 3rd day 20:00 (61.5 h)
const r4 = calculate(M('2026-12-10', '06:30'), M('2026-12-12', '20:00'))
assert.deepEqual(r4.counts, { days: 3, breakfast: 3, lunch: 3, dinner: 3, lodging: 2 })
assert.equal(r4.hours, 61.5)
// half-day rounding as a setting: 61.5 h → 2.5 days
assert.equal(calculate(M('2026-12-10', '06:30'), M('2026-12-12', '20:00'), { ...DEFAULT_RULES, dayMode: 'half' }).counts.days, 3, '13.5 h remainder > 12 → a full day')
assert.equal(calculate(M('2026-12-10', '06:30'), M('2026-12-12', '16:30'), { ...DEFAULT_RULES, dayMode: 'half' }).counts.days, 2.5)
// days are calendar days by default: 22:00 → next day 08:00 touches two days
assert.equal(counts(['2026-12-10', '22:00'], ['2026-12-11', '08:00']).days, 2)
// the old hour-based rule is still a setting
assert.equal(calculate(M('2026-12-10', '22:00'), M('2026-12-11', '08:00'), { ...DEFAULT_RULES, dayMode: 'ceil' }).counts.days, 1)

// ۱۱. across midnight and a Persian month end (1405/09/30 = 2026-12-21 → 1405/10/01): one dinner, one lodging, one breakfast
assert.deepEqual(counts(['2026-12-21', '21:00'], ['2026-12-22', '08:00']), { days: 2, breakfast: 1, lunch: 0, dinner: 1, lodging: 1 })
// across a Gregorian year end too
assert.deepEqual(counts(['2026-12-31', '20:00'], ['2027-01-01', '13:00']), { days: 2, breakfast: 1, lunch: 1, dinner: 1, lodging: 1 })
assert.throws(() => calculate(M('2026-12-10', '10:00'), M('2026-12-10', '09:00')), /بعد از/)

// rules are settings: a later lodging check and a shorter dinner window change the numbers, not the code
const rules = readRules({ dinner: { from: '19:00', to: '22:00' }, lodgingCheck: '02:00' })
assert.equal(counts(['2026-12-10', '08:00'], ['2026-12-11', '01:30'], rules).lodging, 0)
assert.equal(counts(['2026-12-10', '22:30'], ['2026-12-11', '10:00'], rules).dinner, 0)
assert.deepEqual(readRules({ breakfast: { from: '09:00', to: '07:00' }, dayMode: 'x' }).breakfast, DEFAULT_RULES.breakfast, 'a broken window falls back')

// ۵ + ۶. outbound by air (ticket), return by company car (proposed time); the ticket moved by 2 h 15 m
const legs = [leg('o', 'out', 'air', '2026-12-10', '07:00'), leg('b', 'back', 'company_car', '2026-12-12', '15:00', { vehicle: { ...vehicle, supplier: 'ترابری شرکت' } })]
const people = [{ id: 'p1', role: 'requester', userId: 'u1' }, { id: 'p2', role: 'companion', userId: null }]
const tickets = [ticket('t1', 'o', 'p1', '2026-12-10', '09:15')]
const span = missionSpan(legs, tickets, 'p1')
assert.deepEqual(span.start, { date: '2026-12-10', time: '09:15', source: 'ticket' })
assert.deepEqual(span.end, { date: '2026-12-12', time: '15:00', source: 'proposed' })
assert.equal(ticketShift(legs[0], tickets[0]), 135)
assert.equal(calculateFor(legs, tickets, 'p1').counts.breakfast, 2, 'the 09:15 departure misses the first breakfast (06:00–09:00)')
// the companion has no ticket yet → the proposed 07:00 is used for them
assert.equal(calculateFor(legs, tickets, 'p2').counts.breakfast, 3)
// only the air leg needs tickets; the companion still misses theirs
const miss = missingTickets(legs, people, tickets)
assert.equal(miss.length, 1); assert.equal(miss[0].leg.id, 'o'); assert.deepEqual(miss[0].people.map((p) => p.id), ['p2'])
assert.equal(checkLegs(legs).length, 0)
// the car supplier is recorded by support, not asked of the applicant
assert.equal(checkLegs([legs[0], { ...legs[1], transport: 'company_car', vehicle }]).length, 0)
// an open return (one-way ticket) needs only its route and an estimated date
assert.equal(checkLegs([legs[0], { ...legs[1], deferred: true, proposedTime: null, transport: null }]).length, 0)
assert.ok(checkLegs([legs[0], { ...legs[1], deferred: true, proposedDate: '' }]).some((p) => p.text.includes('تاریخ تقریبی')))
assert.ok(checkLegs([legs[0], { ...legs[1], deferred: true, proposedDate: '2026-12-09' }]).some((p) => p.text.includes('بعد از حرکت رفت')))
// a personal car needs no service from administrative affairs or support
assert.equal(needsService('personal_car'), false); assert.equal(needsService('air'), true); assert.equal(needsService(null), false)
assert.equal(readRules({}).dayMode, 'calendar')
assert.ok(checkLegs([legs[0], { ...legs[1], proposedDate: '2026-12-09' }]).some((p) => p.text.includes('بعد از حرکت رفت')))
// the end basis «arrival» uses the return ticket's arrival when there is one
const legsAir = [legs[0], leg('b', 'back', 'air', '2026-12-12', '20:00')]
const tkArr = [...tickets, ticket('t2', 'b', 'p1', '2026-12-12', '23:30', { arriveDate: '2026-12-13', arriveTime: '01:10' })]
assert.equal(calculateFor(legsAir, tkArr, 'p1', { ...DEFAULT_RULES, endBasis: 'arrival' }).counts.lodging, 3, 'arrival 01:10 passes the third 01:00')
assert.equal(calculateFor(legsAir, tkArr, 'p1').counts.lodging, 2)
assert.ok('error' in calculateFor([legs[0]], [], 'p1'))

// ۱۲. contractor vehicle, no ticket at all: the proposed times decide, nothing is «missing»
const legsCar = [leg('o', 'out', 'contractor_car', '2026-12-10', '05:30', { vehicle: { ...vehicle, supplier: 'پیمانکار' } }), leg('b', 'back', 'contractor_car', '2026-12-11', '18:00', { vehicle: { ...vehicle, supplier: 'پیمانکار' } })]
assert.equal(missingTickets(legsCar, people, []).length, 0)
assert.deepEqual(calculateFor(legsCar, [], 'p1').counts, { days: 2, breakfast: 2, lunch: 2, dinner: 1, lodging: 1 }, 'leaving at 18:00 sharp: the second dinner window has not begun')

// ۱۰. a manual change is detected (and needs a reason in the screen)
assert.equal(isOverridden({ days: 1, breakfast: 1, lunch: 1, dinner: 0, lodging: 0 }, { days: 1, breakfast: 1, lunch: 1, dinner: 1, lodging: 0 }), true)
assert.equal(isOverridden({ days: 1, breakfast: 1, lunch: 1, dinner: 0, lodging: 0 }, { days: 1, breakfast: 1, lunch: 1, dinner: 0, lodging: 0 }), false)

// ۱۳. companions with and without an account
assert.equal(validNationalId('0499370899'), true); assert.equal(validNationalId('۰۴۹۹۳۷۰۸۹۹'), true)
assert.equal(validNationalId('0499370898'), false); assert.equal(validNationalId('1111111111'), false); assert.equal(validNationalId('123'), false)
assert.equal(validPhone('09121234567'), true); assert.equal(validPhone('+98 912 123 4567'), true); assert.equal(validPhone('02188776655'), true); assert.equal(validPhone('912123'), false)
assert.deepEqual(checkParticipant({ userId: 'u9', fullName: '', nationalId: '', phone: '', birthDate: null }, '2026-12-07'), [], 'a user-centre person is checked there')
assert.deepEqual(checkParticipant({ userId: null, fullName: 'علی رضایی', nationalId: '0499370899', phone: '09121234567', birthDate: '1990-03-21' }, '2026-12-07'), [])
assert.deepEqual(checkParticipant({ userId: null, fullName: 'علی', nationalId: '0499370898', phone: '12', birthDate: '2030-01-01' }, '2026-12-07').map((p) => p.field), ['fullName', 'nationalId', 'phone', 'birthDate'])

// typing times
assert.equal(normalizeTime('7'), '07:00'); assert.equal(normalizeTime('730'), '07:30'); assert.equal(normalizeTime('۱۹:۳۰'), '19:30'); assert.equal(normalizeTime('25:00'), ''); assert.equal(normalizeTime('1.5'), '01:05')

console.log('missions travel: all assertions passed')
