import assert from 'node:assert/strict'
import { ANY_CITY, cityRate, claimAmounts, hasClaim, jalaliMonth, jalaliYear, rial } from './claim.ts'

const year = {
  year: 1405, breakfast: 400000, lunch: 900000, dinner: 800000, note: '',
  cities: [
    { city: 'تهران', hotel: 0, guesthouse: 0, caravan: 0, dormitory: 0, company_facility: 0, transfer: 2500000, transfer_site: 1900000 },
    { city: 'اهواز', hotel: 9000000, guesthouse: 4000000, caravan: 2500000, dormitory: 1500000, company_facility: 0, transfer: 1200000, transfer_site: 1500000 },
    { city: ANY_CITY, hotel: 7000000, guesthouse: 3000000, caravan: 2000000, dormitory: 1000000, company_facility: 0, transfer: 800000, transfer_site: 900000 },
  ],
}
// 2026-12-10 is 19 Azar 1405
assert.equal(jalaliYear('2026-12-10'), 1405); assert.equal(jalaliMonth('2026-12-10'), 9)
assert.equal(jalaliYear('2026-03-21'), 1405); assert.equal(jalaliYear('2026-03-20'), 1404)
// a city's own row, by containment, with Arabic letters, else the fallback
assert.equal(cityRate(year, 'اهواز').rate.hotel, 9000000)
assert.equal(cityRate(year, 'شهر اهواز').own, true)
assert.equal(cityRate(year, 'تهران - فرودگاه مهرآباد').rate.city, 'تهران')
assert.equal(cityRate(year, 'كرمانشاه').rate.city, ANY_CITY)
assert.equal(cityRate(year, 'كرمانشاه').own, false)

const leg = (direction, transport, origin, destination, extra = {}) => ({ id: direction, missionId: 'm', direction, origin, destination, transport, proposedDate: '2026-12-10', proposedTime: '08:00', note: '', vehicle: { supplier: '', vehicleType: '', plate: '', driver: '' }, ...extra })
const legs = [leg('out', 'air', 'تهران', 'اهواز'), leg('back', 'rail', 'اهواز', 'تهران')]
const tickets = [{ participantId: 'p1', price: 42000000 }, { participantId: 'p1', price: 18000000 }, { participantId: 'p2', price: 42000000 }]
const counts = { days: 3, breakfast: 2, lunch: 3, dinner: 2, lodging: 2 }
const a = claimAmounts({ counts, lodgingType: 'guesthouse', legs, tickets, participantId: 'p1', startDate: '2026-12-10', years: [year] })
assert.equal(a.breakfast, 800000); assert.equal(a.lunch, 2700000); assert.equal(a.dinner, 1600000)
assert.equal(a.lodging, 8000000, '2 nights × the Ahvaz guesthouse rate')
// home city (Tehran): home ↔ airport/station; mission city (Ahvaz): airport/station ↔ workplace, each at its own rate
assert.equal(a.transfer, 2500000 * 2 + 1500000 * 2, 'out: Tehran home + Ahvaz site; back: Ahvaz site + Tehran home')
assert.equal(a.tickets, 60000000)
assert.deepEqual(a.transfers.map((x) => [x.direction, x.city, x.kind, x.amount]), [['out', 'تهران', 'home', 2500000], ['out', 'اهواز', 'site', 1500000], ['back', 'اهواز', 'site', 1500000], ['back', 'تهران', 'home', 2500000]])
assert.ok(a.transfers[0].label.startsWith('منزل ← فرودگاه')); assert.ok(a.transfers[1].label.startsWith('فرودگاه ← محل مأموریت'))
assert.ok(a.transfers[2].label.startsWith('محل مأموریت ← ایستگاه قطار')); assert.ok(a.transfers[3].label.startsWith('ایستگاه قطار ← منزل'))
assert.equal(a.total, 800000 + 2700000 + 1600000 + 8000000 + 8000000 + 60000000)
assert.deepEqual(a.missing, [])
// a car trip has no intra-city transfers; no lodging type chosen counts as a personal hotel at the mission city's rate
const car = claimAmounts({ counts, lodgingType: null, legs: [leg('out', 'company_car', 'تهران', 'اهواز'), leg('back', 'company_car', 'اهواز', 'تهران')], tickets: [], participantId: 'p1', startDate: '2026-12-10', years: [year] })
assert.equal(car.transfer, 0); assert.equal(car.lodging, 2 * 9000000); assert.deepEqual(car.missing, [])
// only the items paid personally are paid: the company gave both lunches and one night → those are not counted
const personal = claimAmounts({ counts: { days: 3, breakfast: 2, lunch: 0, dinner: 2, lodging: 1 }, lodgingType: 'hotel', legs, tickets: [], participantId: 'p1', startDate: '2026-12-10', years: [year] })
assert.equal(personal.lunch, 0); assert.equal(personal.lodging, 9000000)
// a lodging type whose rate is empty is reported
assert.ok(claimAmounts({ counts, lodgingType: 'company_facility', legs, tickets: [], participantId: 'p1', startDate: '2026-12-10', years: [year] }).missing.some((m) => m.includes('تسهیلات شرکتی')))
// claims are for company staff only
assert.equal(hasClaim({ userId: 'u1' }), true); assert.equal(hasClaim({ userId: null }), false)
// no rates for the year: only the tickets count, and it says so
const none = claimAmounts({ counts, lodgingType: 'hotel', legs, tickets, participantId: 'p1', startDate: '2026-12-10', years: [] })
assert.equal(none.total, 60000000); assert.ok(none.missing[0].includes('1405'))
// an open return has no transfer yet
const open = claimAmounts({ counts, lodgingType: 'hotel', legs: [legs[0], leg('back', null, 'اهواز', 'تهران', { deferred: true })], tickets: [], participantId: 'p1', startDate: '2026-12-10', years: [year] })
assert.equal(open.transfer, 2500000 + 1500000)
assert.equal(rial(1250000), '۱٬۲۵۰٬۰۰۰'); assert.equal(rial(null), '—')
console.log('missions claim amounts: all assertions passed')
