import assert from 'node:assert/strict'
import { CALCS, flareCalc, pipeWeightCalc, pumpCalc, compressorCalc, wallCalc, lineSizeCalc, escalationCalc, heaterCalc } from './calculators.ts'
import { flareSize } from './detail.ts'

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`)

// flare: the calculator with the guide's defaults equals the size used in the unit detail
{
  const r = flareCalc({ mmscfd: 50, vel: 320, lhv: 1000, fRad: 0.23, tau: 0.7, kAllow: 500 })
  const d = flareSize(50)
  near(r.dIn, d.dIn, 1e-9); near(r.dist, d.lFt, 1e-9)
}
// pipe weight: 42" STD 9.53 mm → about 248.5 kg/m; ×1.5 $/kg → 372.8 k$/km (the detail test's figure)
{
  const r = pipeWeightCalc({ odMm: 1066.8, tMm: 9.53, usdPerKg: 1.5, km: 1 })
  near(r.kgM, 248.5, 0.5); near(r.usdKm, 372_795, 1200)
}
// pump: 60 kbpd at 60 bar → about 662 kW hydraulic
near(pumpCalc({ kbpd: 60, headBar: 60, effP: 0.75, effD: 0.85, api: 1.1, temp: 1.075 }).hydKw, 662.4, 1)
// compressor at 15 °C and Z = 1 is the engine's isothermal approximation; ratio and stage count
{
  const r = compressorCalc({ mmscmd: 30, p1Bar: 45, p2Bar: 75, t1C: 15, z: 1, k: 1.3, eff: 0.7 })
  near(r.ratio, 75 / 45, 1e-9); assert.equal(r.stages, 1); near(r.shaftMw, 27.25, 0.3)
}
// B31.8: 100 bar, 1066.8 mm, X65, F 0.72 → 16.5 mm
near(wallCalc({ mode: 1, pBar: 100, dMm: 1066.8, sMpa: 448, e: 1, fDesign: 0.72, tFactor: 1, caMm: 0 }).t, 16.54, 0.02)
// line size: 1 m3/s at 2 m/s → 798 mm
near(lineSizeCalc({ fluid: 1, flow: 86_400 / 0.158987, pBar: 1, tC: 15, z: 1, vel: 2 }).dMm, 797.9, 0.5)
near(escalationCalc({ cost: 100, fromYear: 2018, toYear: 2025, pct: 3 }).cost, 122.987, 0.01)
// heater cost at 35 000 bpd is the table's 986 k$
near(heaterCalc({ bpd: 35000, api: 35, cp: 2.15, dT: 40, fu: 1.2, eff: 0.8 }).costUsd, 986_000, 1)
// every calculator runs on its defaults and gives finite outputs
for (const c of CALCS) {
  const v = Object.fromEntries(c.inputs.map((i) => [i.key, i.def]))
  const r = c.run(v)
  assert.ok(r.out.length > 0, c.key)
  for (const o of r.out) assert.ok(Number.isFinite(o.value), `${c.key}: ${o.label}`)
}
console.log('calculators: ok')
