import assert from 'node:assert/strict'
import { partyHeadHtml, partyRow, partySlot } from './partyHead.ts'
const base = { employer: { name: 'شرکت مهندسی و توسعه گاز ایران' }, consultant: null, contractor: { name: 'پیمانکار الف' } }
const none = { employer: { name: '', logo: '' }, consultant: { name: '', logo: '' }, contractor: { name: '', logo: '' } }
assert.deepEqual(partyRow(base, none, 'GAS').map((p) => [p.role, p.logo]), [['کارفرما', 'GAS'], ['پیمانکار', '']], 'no consultant: left out; no logo: the name stays')
assert.equal(partyRow(base, { ...none, employer: { logo: 'UP' } }, 'GAS')[0].logo, 'UP', 'an uploaded logo wins')
assert.deepEqual(partyRow({ ...base, consultant: { name: 'مشاور ب' } }, none).map((p) => p.role), ['مشاور', 'کارفرما', 'پیمانکار'])
const h = partyHeadHtml({ parties: partyRow(base, none), project: '<x>', meta: [['شماره', '1']] })
assert.ok(h.includes('&lt;x&gt;') && !h.includes('<img')); assert.ok(!partyHeadHtml({ parties: [], project: 'p', meta: [] }).includes('class="pt"'))
assert.equal(partySlot(null), ''); assert.ok(partySlot('p1').includes('data-parties="p1"'))
console.log('party head: ok')
