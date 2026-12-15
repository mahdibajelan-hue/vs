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

// ── the 1405 directive (scheme 2): meals, hotel by city group with / without invoice, company lodging difference,
// fares per terminal, suburbs, Imam Khomeini airport, Kish, and the rules for cities not in the table
{
  const { blankCityRate, blankRateYear } = await import('./claim.ts')
  const row = (city, p) => ({ ...blankCityRate(city), ...p })
  const d = {
    ...blankRateYear(1405, 2), breakfast: 1042400, lunch: 2075600, dinner: 2075600,
    lodging_g1_plain: 11539500, lodging_g1_invoice: 23045200, lodging_g2_plain: 7963900, lodging_g2_invoice: 15894100,
    diff_guesthouse: 3994400, diff_caravan: 5970700, diff_tent: 7963900, other_center: 838842, other_air: 838842, other_ground: 563244, per_km: 83824,
    cities: [
      row('تهران', { air: 5752100, air2: 11235000, rail: 5752100, bus: 5752100, group1: true }),
      row('اصفهان', { air: 4800400, rail: 3361000, bus: 3361000 }),
      row('شاهین شهر', { via: 'اصفهان', air: 3820800, rail: 3094200, bus: 1540700 }),
      row('کرج', { via: 'تهران', air: 7415000, air2: 9306200, rail: 2638400, rail2: 8200800, bus: 2472600 }),
      row('اهواز', { air: 2400600, rail: 1737400, bus: 2024000 }),
      row('کیش', { air: 1667800, island: true }),
    ],
  }
  const at = '2026-12-10'
  const one = { days: 2, breakfast: 1, lunch: 1, dinner: 1, lodging: 2 }
  // Tehran → Ahvaz by air and back: Ahvaz is group two
  const legsA = [leg('out', 'air', 'تهران', 'اهواز'), leg('back', 'air', 'اهواز', 'تهران')]
  const plain = claimAmounts({ counts: one, lodgingType: 'hotel', legs: legsA, tickets: [], participantId: 'p1', startDate: at, years: [d] })
  assert.equal(plain.breakfast + plain.lunch + plain.dinner, 5193600, 'one day of meals: 1,042,400 + 2,075,600 × 2 (the table prints 5,193,500)')
  assert.equal(plain.lodging, 2 * 7963900, 'group two, without invoice')
  assert.equal(plain.transfer, 5752100 * 2 + 2400600 * 2, 'Mehrabad both ways + Ahvaz airport both ways')
  assert.deepEqual(plain.missing, [])
  const inv = claimAmounts({ counts: one, lodgingType: 'hotel', legs: legsA, tickets: [], participantId: 'p1', startDate: at, years: [d], invoice: true })
  assert.equal(inv.lodging, 2 * 15894100, 'group two, with invoice')
  // a group-one mission city
  const toTeh = claimAmounts({ counts: one, lodgingType: 'hotel', legs: [leg('out', 'rail', 'اصفهان', 'تهران'), leg('back', 'rail', 'تهران', 'اصفهان')], tickets: [], participantId: 'p1', startDate: at, years: [d], invoice: true })
  assert.equal(toTeh.lodging, 2 * 23045200)
  // company lodging pays the difference of its kind
  assert.equal(claimAmounts({ counts: one, lodgingType: 'tent', legs: legsA, tickets: [], participantId: 'p1', startDate: at, years: [d] }).lodging, 2 * 7963900)
  assert.equal(claimAmounts({ counts: one, lodgingType: 'guesthouse', legs: legsA, tickets: [], participantId: 'p1', startDate: at, years: [d] }).lodging, 2 * 3994400)
  // Imam Khomeini airport
  const ika = claimAmounts({ counts: one, lodgingType: 'tent', legs: [leg('out', 'air', 'تهران - فرودگاه امام', 'اهواز')], tickets: [], participantId: 'p1', startDate: at, years: [d] })
  assert.equal(ika.transfers[0].amount, 11235000); assert.match(ika.transfers[0].label, /فرودگاه امام/)
  // a suburb: Shahin Shahr resident flying from Isfahan gets the suburb fare; a Karaj resident on the train from Tehran gets «راه‌آهن تهران»
  const sub = claimAmounts({ counts: one, lodgingType: 'tent', legs: [leg('out', 'air', 'اصفهان', 'اهواز')], tickets: [], participantId: 'p1', startDate: at, years: [d], homeTown: 'شاهین شهر' })
  assert.equal(sub.transfers[0].amount, 3820800); assert.match(sub.transfers[0].label, /شاهین شهر/)
  const kj = claimAmounts({ counts: one, lodgingType: 'tent', legs: [leg('out', 'rail', 'تهران', 'اهواز')], tickets: [], participantId: 'p1', startDate: at, years: [d], homeTown: 'کرج' })
  assert.equal(kj.transfers[0].amount, 8200800)
  // rule ج: a town outside the table, 20 km from Isfahan
  const km = claimAmounts({ counts: one, lodgingType: 'tent', legs: [leg('out', 'air', 'اصفهان', 'اهواز')], tickets: [], participantId: 'p1', startDate: at, years: [d], homeTown: 'فولادشهر', homeKm: 20 })
  assert.equal(km.transfers[0].amount, 4800400 + 20 * 83824); assert.match(km.transfers[0].label, /بند ج/)
  // rules الف and ب: Bushehr (a provincial centre) and Kashan (another city) are not in the table
  const ab = claimAmounts({ counts: one, lodgingType: 'tent', legs: [leg('out', 'air', 'بوشهر', 'کاشان'), leg('back', 'bus', 'کاشان', 'بوشهر')], tickets: [], participantId: 'p1', startDate: at, years: [d] })
  assert.deepEqual(ab.transfers.map((x) => x.amount), [838842, 838842, 563244, 838842])
  // Kish: meals + 50 %, a hotel night = group one + 100 % of it
  const kish = claimAmounts({ counts: one, lodgingType: 'hotel', legs: [leg('out', 'air', 'تهران', 'کیش')], tickets: [], participantId: 'p1', startDate: at, years: [d] })
  assert.equal(kish.breakfast, Math.round(1042400 * 1.5)); assert.equal(kish.lodging, 2 * 11539500 * 2)
  assert.equal(kish.transfers[1].amount, 1667800)
}
console.log('claim (directive 1405): ok')
