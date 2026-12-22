import assert from 'node:assert/strict'
import { applyOverrides, numericPaths, SEED, GUIDE_ROOTS, changedCount } from './guideTables.ts'
import { CH1 } from './guide.ts'
import { calculate, newComponent, DEFAULT_INPUTS } from './engine.ts'

// every group has editable numbers and none of the paths is a reference or a label
for (const [k, root] of Object.entries(GUIDE_ROOTS)) {
  const ps = numericPaths(root)
  assert.ok(ps.length > 0, k)
  assert.ok(ps.every((p) => !/\.ref\.|\.page$|\.chapter$/.test(p)), k)
}
const pipe = () => { const c = newComponent('pipelineOnshore'); c.p.sizeIn = '42'; c.p.lengthKm = 10; return c }
const inp = { ...DEFAULT_INPUTS, usdEscPct: 0 }
const before = calculate([pipe()], inp).direct
// an override changes the engine's result, unknown paths are ignored
applyOverrides({ CH1: { 'onshoreStdKusdPerKm.18.4': 1000, 'nope.1': 5 } })
assert.equal(CH1.onshoreStdKusdPerKm[18][4], 1000)
assert.ok(calculate([pipe()], inp).direct > before)
assert.equal(changedCount({ CH1: { 'onshoreStdKusdPerKm.18.4': 1000 } }, 'CH1'), 1)
// clearing goes back to the seed
applyOverrides({})
assert.equal(CH1.onshoreStdKusdPerKm[18][4], SEED.CH1.onshoreStdKusdPerKm[18][4])
assert.equal(calculate([pipe()], inp).direct, before)
console.log('guide tables: ok')
