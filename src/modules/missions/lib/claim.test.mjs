import assert from 'node:assert/strict'
import { ANY_CITY, cityRate, claimAmounts, jalaliMonth, jalaliYear, rial } from './claim.ts'

const year = {
  year: 1405, breakfast: 400000, lunch: 900000, dinner: 800000, note: '',
  cities: [
    { city: 'تهران', hotel: 0, guesthouse: 0, caravan: 0, dormitory: 0, company_facility: 0, transfer: 2500000 },
    { city: 'اهواز', hotel: 9000000, guesthouse: 4000000, caravan: 2500000, dormitory: 1500000, company_facility: 0, transfer: 1200000 },
    { city: ANY_CITY, hotel: 7000000, guesthouse: 3000000, caravan: 2000000, dormitory: 1000000, company_facility: 0, transfer: 800000 },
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
assert.equal(a.transfer, (2500000 + 1200000) * 2, 'out: Tehran + Ahvaz; back: Ahvaz + Tehran')
assert.equal(a.tickets, 60000000)
assert.deepEqual(a.transfers.map((x) => [x.direction, x.city, x.amount]), [['out', 'تهران', 2500000], ['out', 'اهواز', 1200000], ['back', 'اهواز', 1200000], ['back', 'تهران', 2500000]])
assert.ok(a.transfers[0].label.startsWith('منزل ← فرودگاه')); assert.ok(a.transfers[1].label.startsWith('فرودگاه ← محل کار'))
assert.ok(a.transfers[2].label.startsWith('محل کار ← ایستگاه قطار')); assert.ok(a.transfers[3].label.startsWith('ایستگاه قطار ← منزل'))
assert.equal(a.total, 800000 + 2700000 + 1600000 + 8000000 + 7400000 + 60000000)
assert.deepEqual(a.missing, [])
// a car trip has no intra-city transfers; a missing lodging type is reported, not guessed
const car = claimAmounts({ counts, lodgingType: null, legs: [leg('out', 'company_car', 'تهران', 'اهواز'), leg('back', 'company_car', 'اهواز', 'تهران')], tickets: [], participantId: 'p1', startDate: '2026-12-10', years: [year] })
assert.equal(car.transfer, 0); assert.equal(car.lodging, 0); assert.ok(car.missing.some((m) => m.includes('نوع اسکان')))
// no rates for the year: only the tickets count, and it says so
const none = claimAmounts({ counts, lodgingType: 'hotel', legs, tickets, participantId: 'p1', startDate: '2026-12-10', years: [] })
assert.equal(none.total, 60000000); assert.ok(none.missing[0].includes('1405'))
// an open return has no transfer yet
const open = claimAmounts({ counts, lodgingType: 'hotel', legs: [legs[0], leg('back', null, 'اهواز', 'تهران', { deferred: true })], tickets: [], participantId: 'p1', startDate: '2026-12-10', years: [year] })
assert.equal(open.transfer, 2500000 + 1200000)
assert.equal(rial(1250000), '۱٬۲۵۰٬۰۰۰'); assert.equal(rial(null), '—')
console.log('missions claim amounts: all assertions passed')
