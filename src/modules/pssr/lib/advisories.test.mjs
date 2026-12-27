import assert from 'node:assert/strict'
import { advisoriesOf, systemAt } from './advisories.ts'
const systems = [{ id: 'line', kmFrom: 60, kmTo: 100 }, { id: 'st', kmFrom: 80, kmTo: null }, { id: 'none', kmFrom: null, kmTo: null }]
// a station's package goes to the station, not to the stretch that passes it
assert.equal(systemAt(systems, 80.2), 'st'); assert.equal(systemAt(systems, 90), 'line'); assert.equal(systemAt(systems, 200), ''); assert.equal(systemAt(systems, null), '')
const a = advisoriesOf({ ncr: [], docs: [{ code: 'D', text: 'As-Built route', category: null }], moc: [], ht: [], ht_packs: [{ code: 'TP-1', station: 'ST-01', stage: 'leak', failed: true, km: 80 }], packs: [], equipment: [{ system_id: 'st', code: 'E1', text: 'P', steps: { set: '1', level: '1', grout: '1', align: '1', piping: '1' } }, { system_id: 'st', code: 'E2', text: 'P', steps: {} }] }, systems)
assert.deepEqual(a.packs, [{ systemId: 'st', code: 'TP-1', text: 'ST-01، مردود' }])
assert.equal(a.docs[0].asBuilt, true); assert.deepEqual(a.equipment.map((x) => x.code), ['E2'])
console.log('pssr advisories: ok')
