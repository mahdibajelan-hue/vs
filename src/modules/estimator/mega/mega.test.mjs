import assert from 'node:assert/strict'
import { calculate, newComponent, DEFAULT_INPUTS, priceAll, lerp } from './engine.ts'
import { feasibility, DEFAULT_FIN, tornado, irrOf, npvOf } from './feasibility.ts'
import { CH1, CH3, CH5_CPF, CH8, band, CH7, tankUsd } from './guide.ts'
import { ch5Detail, flareSize, tankDetail } from './detail.ts'
import { CH2 } from './guide.ts'

const mk = (k, p = {}, count = 1) => { const c = newComponent(k); Object.assign(c.p, p); c.count = count; return c }
const at = (inp) => ({ ...DEFAULT_INPUTS, usdEscPct: 0, rialEscPct: 0, ...inp })
const one = (c, inp = {}) => priceAll([c], at(inp))[0]

// ── each chapter's method reproduces its own table (no escalation)
// ch3 table 3-3: 160 days onshore = 12,235,294 USD
assert.equal(Math.round(one(mk('well', { wellKind: 'onshoreDev', days: 160 })).usd), 12_235_294)
// ch3 table 3-11: 100 days offshore oil = 18,627,451
assert.equal(Math.round(one(mk('well', { wellKind: 'offshoreOilDev', days: 100 })).usd), 18_627_451)
// ch1 table 1-6: 42 in STD onshore 746 k$/km
assert.equal(one(mk('pipelineOnshore', { sizeIn: '42', wall: 'STD', lengthKm: 10 })).usd, 7_460_000)
// ch1 table 1-14: 32 in XS offshore 850.6 k$/km (60 km: no short-line surcharge)
assert.equal(Math.round(one(mk('pipelineOffshore', { sizeIn: '32', wall: 'XS', lengthKm: 60 })).usd), Math.round(850.6 * 1000 * 60))
// short offshore lines: +30 % under 10 km
assert.equal(Math.round(one(mk('pipelineOffshore', { sizeIn: '32', wall: 'XS', lengthKm: 5 })).usd), Math.round(850.6 * 1000 * 5 * 1.3))
// ch7: 1500 t jacket @9 $/kg + 1200 t topside @10 $/kg + 20 kbpd wellhead equipment 14 M$
assert.equal(one(mk('platform', { company: 'icofc', platformKind: 'wellhead', jacketTon: 1500, topsideTon: 1200, bpd: 20000 })).usd, 1500 * 9000 + 1200 * 10000 + 14e6)
// ch5 CPF table 5-23: 50 kbpd, 180 psi, GOR 4000, head 50 = 37,624 k$
assert.equal(Math.round(one(mk('cpf', { bpd: 50000, psi: '180', gor: 4000, head: '50', api: '0' })).usd), 37_624_000)
// ch2 table 2-7: floating A537 500 kbbl = 6,225,162
assert.equal(Math.round(tankUsd('floatingA537', 500)), 6_225_162)
// ch8 table 8-1: 10 km × 2 lanes × 3.65 m plain road at 12,550,000 Rial/m² (fx 1,000,000)
assert.equal(Math.round(one(mk('road', { terrain: 'plain', lengthKm: 10, lanes: 2 })).usd), Math.round(10_000 * 2 * 3.65 * 12_550_000 / 1_000_000))
// ch4: a pump station costs its rotary equipment ÷ 25.5 %, a compressor station ÷ 40 %
assert.ok(one(mk('pumpStation', { kbpd: 150, headBar: 60, pumps: '3' })).usd > 10e6)
const comp = one(mk('compressorStation', { mmscmd: 30, p1Bar: 45, p2Bar: 75, units: 3 }))
assert.ok(comp.usd > 50e6 && comp.usd < 400e6, `compressor station ${comp.usd}`)
assert.match(comp.method, /توربین گازی/)
// band edges and interpolation
assert.equal(band(CH7.jacketUsdPerKg.icofc, 999), 11); assert.equal(band(CH7.jacketUsdPerKg.icofc, 1000), 9); assert.equal(band(CH8.tunnelRialPerM2, 20), 480_000_000)
assert.equal(lerp([0, 10], [0, 100], 5), 50); assert.equal(lerp([0, 10], [0, 100], 20), 100)
// land: the user's price; empty gives a warning and zero
const land = one(mk('land'))
assert.equal(land.usd, 0); assert.ok(land.warnings.length)
assert.equal(one(mk('land', { m2: 1000, rialPerM2: 2_000_000 })).usd, 2000)
// gas processing is empty until filled
assert.equal(one(mk('gasProcessing')).usd, 0)

// ── escalation: a 2019 USD table at 3 %/yr is worth more in 1404 (2025); Rial tables escalate by the Rial rate
const pump0 = one(mk('pumpStation'), {}), pump3 = priceAll([mk('pumpStation')], { ...DEFAULT_INPUTS, usdEscPct: 3 })[0]
assert.ok(Math.abs(pump3.usd / pump0.usd - Math.pow(1.03, 6)) < 1e-9)
const road1405 = priceAll([mk('road')], { ...DEFAULT_INPUTS, baseYear: 1405, rialEscPct: 30 })[0], road1404 = priceAll([mk('road')], { ...DEFAULT_INPUTS, rialEscPct: 30 })[0]
assert.ok(Math.abs(road1405.usd / road1404.usd - 1.3) < 1e-9)
// count multiplies
assert.equal(one(mk('well', { wellKind: 'onshoreDev', days: 160 }, 3)).usd, 3 * one(mk('well', { wellKind: 'onshoreDev', days: 160 })).usd)

// ── the plan
const plan = [mk('platform'), mk('well', { wellKind: 'offshoreOilDev', days: 100 }, 8), mk('cpf'), mk('pipelineOnshore'), mk('telecom', { lengthKm: 100 }), mk('road')]
const r = calculate(plan, DEFAULT_INPUTS)
assert.ok(r.total > r.direct && r.contingency > 0 && r.owner > 0)
assert.equal(Math.round(r.items.reduce((a, x) => a + x.usd, 0)), Math.round(r.direct))
assert.ok(Math.abs(Object.values(r.byGroup).reduce((a, b) => a + b, 0) - r.direct) < 1)
assert.ok(Math.abs(r.spend.reduce((a, b) => a + b, 0) - 1) < 1e-9)

// ── feasibility
assert.ok(Math.abs(npvOf([-100, 110], 0.1) - (-100 / Math.pow(1.1, 0.5) + 110 / Math.pow(1.1, 1.5))) < 1e-9)
const irr = irrOf([-100, 60, 60]); assert.ok(irr > 0.12 && irr < 0.14)
assert.equal(irrOf([1, 2, 3]), null)
const f = feasibility(r.total, r.spend, { ...DEFAULT_FIN, oilBpd: 50000 })
assert.ok(f.hasRevenue && f.npv > 0 && f.irr > 0.1, `npv ${f.npv} irr ${f.irr}`)
assert.ok(f.paybackYears > r.spend.length)
const none = feasibility(r.total, r.spend, DEFAULT_FIN)
assert.equal(none.hasRevenue, false); assert.ok(none.npv < 0)
const t = tornado(r.total, r.spend, { ...DEFAULT_FIN, oilBpd: 50000 })
assert.equal(t.length, 5); assert.ok(t[0].high > t[0].low)
// ── chapter 5 detail model rebuilds the guide's own totals from its sub-tables (separators, flare, pumps, desalters, heaters)
const rebuilt = (kind, a) => ch5Detail(kind, a, 1).find((d) => d.label === 'جمع بازسازی‌شده از اجزا').usd / 1000
const near = (got, want, tol = 0.003) => assert.ok(Math.abs(got - want) / want < tol, `got ${got.toFixed(0)} want ${want}`)
near(rebuilt('processing', { bpd: 25000, psi: 700, gor: 2000, head: 50, api: 0 }), 18193)   // table 5-8
near(rebuilt('processing', { bpd: 25000, psi: 180, gor: 8000, head: 50, api: 0 }), 20734)
near(rebuilt('processing', { bpd: 25000, psi: 75, gor: 4000, head: 100, api: 0 }), 17123)
near(rebuilt('desalting', { bpd: 35000, psi: 0, gor: 0, head: 0, api: 0 }), 20020)         // table 5-13
near(rebuilt('desalting', { bpd: 55000, psi: 0, gor: 0, head: 0, api: 3 }), 33796)
near(rebuilt('cpf', { bpd: 25000, psi: 700, gor: 2000, head: 50, api: 0 }), 23624)          // table 5-15
near(rebuilt('cpf', { bpd: 25000, psi: 75, gor: 8000, head: 100, api: 0 }), 25604)          // table 5-16
// the engine's processing unit carries those details, summing to the table figure
const pu = one(mk('processing', { bpd: 25000, psi: '700', gor: 2000, head: '50' }))
assert.ok(pu.details && pu.details.some((d) => d.label.startsWith('فلر')), 'processing has detail lines')
// flare sizing (pp 8–9): 50 MMSCFD → about 18 in tip
const fs = flareSize(50); assert.ok(fs.dIn > 17 && fs.dIn < 19.5, `flare ${fs.dIn}`)
// pump station details add up to the unit
const ps = one(mk('pumpStation', { kbpd: 150, headBar: 60, pumps: '3' }))
const psSum = ps.details.filter((d) => d.tone === 'sum').at(-1).usd
near(psSum, ps.unitCost, 1e-9)
// ── chapter 1: pipe line of a 42 in STD onshore line = table 1-4 (372,795 $/km); parts add up to the line
const pl = one(mk('pipelineOnshore', { sizeIn: '42', wall: 'STD', lengthKm: 10 }))
near(pl.details.find((d) => d.label === 'لوله').usd / 10, 372795, 0.002)
const goodsSum = pl.details.filter((d) => d.tone !== 'sum' && d.tone !== 'info' && d.label !== 'اجرا' && !d.label.startsWith('مهندسی') && !d.label.startsWith('تست')).reduce((a, d) => a + d.usd, 0)
near(goodsSum, pl.details.find((d) => d.label === 'جمع کالا').usd, 1e-9)
// ── chapter 2: tanks rebuilt from plate weights = table 2-7
const tk = (kb, roof, steel) => tankDetail(CH2, kb, roof, steel, 1).find((d) => d.label === 'جمع بازسازی‌شده از اجزا').usd
near(tk(140, 'floating', 'A537'), 2290748); near(tk(1365, 'fixed', 'A537'), 12322987); near(tk(500, 'floating', 'A516'), 5319044)
// ── every unit's last subtotal is the unit's own figure
const kinds = [['platform', {}], ['pipelineOnshore', { rocky: true, nace: true }], ['pipelineOffshore', { lengthKm: 8 }], ['tanks', { nace: true }], ['pumpStation', {}], ['compressorStation', { sour: true }],
  ['road', { freeway: true }], ['bridge', {}], ['tunnel', {}], ['building', {}], ['shed', {}], ['wellPad', {}], ['telecom', { lengthKm: 100 }], ['well', {}]]
for (const [k, prm] of kinds) {
  const x = one(mk(k, prm), { regionFactor: 1.2 })
  assert.ok(x.details?.length, `${k} has details`)
  const last = x.details.filter((d) => d.tone === 'sum').at(-1)
  near(last.usd, x.unitCost, 1e-6)
}
console.log('mega estimator: ok')

// ── the plan cash flow adds up to the engine's escalation and total
{
  const { planCashFlow, defaultLifecycle } = await import('./schedule.ts')
  const inp = { ...DEFAULT_INPUTS, buildYears: 4, usdEscPct: 4 }
  const res = calculate([newComponent('cpf'), newComponent('road')], inp)
  const cash = planCashFlow(res, inp, defaultLifecycle(4))
  assert.equal(cash.length, 4)
  assert.ok(Math.abs(cash.reduce((a, c) => a + c.esc, 0) - res.buildEscalation) < 1)
  assert.ok(Math.abs(cash[cash.length - 1].cum - res.total) < 1)
  assert.equal(cash[0].year, 1404 + 1) // 20 months of pre-execution → execution starts in the second calendar year
}
