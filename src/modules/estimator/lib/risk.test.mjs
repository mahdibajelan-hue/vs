import assert from 'node:assert/strict'
import { buildDefaultInputs, computeEstimate, computeSensitivity } from './calc.ts'
import { simulateRisk, triInv } from './risk.ts'
import { phasedEscalation, windowFactor } from './escalation.ts'
import { historicalMethod, iqrOutliers, libraryTrend, weightedQuantile, scaleResults } from './methods.ts'

const project = { name: 'T', hasOnshore: true, hasOffshore: false, hasCompressorStation: false, tieInCount: 1, hasTelecomScada: true }

// triangular inverse CDF hits its ends and its mode
assert.equal(triInv(0, 0.9, 1, 1.2), 0.9)
assert.ok(Math.abs(triInv(1, 0.9, 1, 1.2) - 1.2) < 1e-9)
assert.ok(Math.abs(triInv(1 / 3, 0.9, 1, 1.2) - 1) < 1e-9)

// new estimates start in risk + phased mode; old saved ones (no mode) keep flat percentages
const inputs = buildDefaultInputs(null, project)
assert.equal(inputs.overhead.contingencyMode, 'risk')
assert.equal(inputs.overhead.escalationMode, 'phased')
const r = computeEstimate(project, inputs)
assert.ok(r.risk && r.escalationDetail)
assert.ok(r.risk.p10 < r.risk.p50 && r.risk.p50 < r.risk.p80 && r.risk.p80 < r.risk.p90, 'percentiles ordered')
assert.ok(Math.abs(r.contingency - (r.risk.p80 - r.base)) < 1, 'contingency = P80 − base')
assert.ok(r.contingency > 0)
assert.ok(Math.abs(r.grand - (r.base + r.contingency + r.escalation)) < 1)
// deterministic: same inputs, same number
assert.equal(computeEstimate(project, inputs).contingency, r.contingency)
// higher confidence → bigger contingency
const r90 = computeEstimate(project, { ...inputs, overhead: { ...inputs.overhead, confidence: 90 } })
assert.ok(r90.contingency > r.contingency)
// more severe risks → bigger contingency
const severe = computeEstimate(project, { ...inputs, risks: inputs.risks.map((x) => ({ ...x, likelihood: 5, impact: 5 })) })
assert.ok(severe.contingency > r.contingency)
// earlier maturity widens the spread
const basic = computeEstimate(project, { ...inputs, maturity: 'basic' })
assert.ok(basic.contingency < r.contingency, 'concept wider than basic design')

const legacy = { ...inputs, overhead: { ...inputs.overhead, contingencyMode: undefined, escalationMode: undefined } }
const rl = computeEstimate(project, legacy)
assert.ok(!rl.risk && !rl.escalationDetail)
assert.ok(Math.abs(rl.contingency - rl.base * inputs.overhead.contingency) < 1e-6)

// empty project: no NaN
const empty = simulateRisk({ sections: [], indirectShare: 0, risks: [], maturity: 'concept' })
assert.equal(empty.contingency, 0)

// escalation: zero rate → zero; later spend → more escalation; labour rate only moves labour line
assert.equal(windowFactor(0, 24, [0.5, 0.5]), 0)
assert.ok(windowFactor(0.05, 36, [1]) > windowFactor(0.05, 12, [1]))
const esc = r.escalationDetail
assert.ok(Math.abs(esc.total - esc.lines.reduce((a, l) => a + l.escUsd, 0)) < 1e-6)
const longer = computeEstimate(project, { ...inputs, lifecycle: { ...inputs.lifecycle, epcContractorSelectionMonths: inputs.lifecycle.epcContractorSelectionMonths + 12 } })
assert.ok(longer.escalation > r.escalation, 'a later start costs more escalation')
const e2 = phasedEscalation({ sections: r.sections, eng: r.eng, pm: r.pm, ins: r.ins, contingency: 0, lifecycle: inputs.lifecycle, rates: { labor: 0.2 } })
const e1 = phasedEscalation({ sections: r.sections, eng: r.eng, pm: r.pm, ins: r.ins, contingency: 0, lifecycle: inputs.lifecycle })
assert.equal(e2.lines.find((l) => l.key === 'material').escUsd, e1.lines.find((l) => l.key === 'material').escUsd)
assert.ok(e2.lines.find((l) => l.key === 'labor').escUsd > e1.lines.find((l) => l.key === 'labor').escUsd)

// sensitivity includes both reserve drivers in their modes
const sens = computeSensitivity(project, inputs)
assert.ok(sens.some((s) => s.key === 'contingency' && s.swingUsd > 0))
assert.ok(sens.some((s) => s.key === 'escalation' && s.swingUsd > 0))

// scaling keeps the risk summary in step with the total
const sc = scaleResults(r, 2)
assert.ok(Math.abs(sc.risk.p80 - r.risk.p80 * 2) < 1e-6)
assert.ok(Math.abs(sc.escalationDetail.total - r.escalationDetail.total * 2) < 1e-6)

// historical helpers
assert.deepEqual(iqrOutliers([10, 11, 12, 13, 60]), [false, false, false, false, true])
assert.deepEqual(iqrOutliers([10, 60, 12]), [false, false, false], 'too few rows to call outliers')
assert.equal(weightedQuantile([{ v: 1, w: 1 }, { v: 2, w: 1 }, { v: 3, w: 10 }], 0.5), 3)
const B = (id, year, eur, kind = 'actual') => ({ id, name: id, location: '', kind, setting: 'onshore', terrain: 'flat', lengthKm: 100, diameterIn: 40, hasCompressor: false, costYear: year, amount: eur, currency: 'EUR', fxRialPerEur: null, fxEurPerUsd: null, costEur: eur, notes: '', useInEstimates: true })
const t = libraryTrend([B('a', 1398, 100e6), B('b', 1400, 110.25e6), B('c', 1402, 121.55e6)])
assert.ok(t && Math.abs(t.pct - 0.05) < 0.002, 'trend ~5%/yr')
const lib = [B('a', 1400, 100e6), B('b', 1401, 104e6), B('c', 1402, 108e6), B('d', 1402, 110e6), B('x', 1402, 400e6)]
const h = historicalMethod({ project: { ...project, tieInCount: 0, hasTelecomScada: false }, inputs, benchmarks: lib, nowYear: 1403 })
assert.ok(h.available)
assert.deepEqual(h.excluded, ['x'])
assert.equal(h.confidence, 'medium')
assert.ok(h.low <= h.eur && h.eur <= h.high)
console.log('estimator risk/escalation/historical ok')
