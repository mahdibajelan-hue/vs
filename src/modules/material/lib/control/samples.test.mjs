import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { findHeaderRow, guessColumns, matchDesign, planContract, readMto } from './mto.ts'
import { readSource, readTestNeed } from './employer.ts'
import { missingPlace } from './places.ts'

// the two sample files people try the import with give exactly the result that docs/material-control/samples/README.md promises
const XLSX = createRequire(import.meta.url)('xlsx')
const read = (name, employer = false) => {
  const wb = XLSX.readFile(new URL(`../../../../../docs/material-control/samples/${name}`, import.meta.url).pathname)
  const g = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', blankrows: true })
  const h = findHeaderRow(g, employer), cols = guessColumns(g[h], employer), r = readMto(g, h, cols)
  assert.ok(!cols.includes(null), `${name}: every column is known (${g[h].filter((_, i) => !cols[i])})`); assert.deepEqual(r.errors, [], name)
  return r.rows
}
const contract = planContract([], read('sample-mto-contract.xlsx'))
assert.deepEqual(contract.errors, [])
const text = (r) => ({ materialCode: '', description: '', size: '', rating: '', spec: '', unit: '', facility: '', usageLocation: '', pipelineNo: '', tagNumber: '', ...r })
const bank = contract.create.map((r) => ({ ...text(r), id: r.lineNo, contractQty: r.qty }))
const design = read('sample-mto-design.xlsx').map((r, i) => ({ ...text(r), id: `d${i}` }))
const m = matchDesign(design, bank)
const sum = new Map(), open = new Map()
for (const d of design) { const x = m.get(d.id); if (x.links.length) for (const l of x.links) sum.set(l.materialId, (sum.get(l.materialId) ?? 0) + l.qty * l.factor); else open.set(d.materialCode, x.candidates[0]?.materialId ?? null) }
const diffs = bank.filter((b) => sum.has(b.id) && sum.get(b.id) !== b.contractQty).map((b) => [b.id, b.contractQty, sum.get(b.id)])
assert.equal(bank.length, 25); assert.equal(design.length, 68)
assert.deepEqual(diffs, [['1', 12000, 12320], ['3', 540, 472], ['6', 10, 8], ['7', 30, 35], ['12', 26, 24], ['13', 72, 84], ['18', 12, 10], ['20', 8, 9], ['22', 110, 126], ['24', 1050, 1020]])
assert.deepEqual(Object.fromEntries(open), { 'PP-02-B80': '4', 'VP-04-300': null, 'E9-06': '17', 'WO-24-02': null }, 'only these wait for a person')
assert.deepEqual(bank.filter((b) => !sum.has(b.id)).map((b) => b.id), ['4', '10', '17', '25'], '4 and 17 are among the open ones; 10 and 25 are missing from the design')
// every row says where the goods go, so nothing waits for a place before it can be made final
assert.deepEqual(missingPlace(design.map((d) => ({ isometricNo: '', pidNumber: '', ...d }))), [])
assert.deepEqual(design.filter((d) => d.materialCode === 'WO-24-02').map((d) => [d.facility, d.pipelineNo, d.pidNumber, d.qty]), [['ایستگاه ورودی', '24"-PG-101', 'PID-100-01', 6], ['ایستگاه تقلیل فشار', '24"-PG-201', 'PID-200-01', 6]])
// the goods of the employer: two rows are goods of the contract list, one makes a new item; with them three differences go away
const given = read('sample-employer-goods.xlsx', true).map((r, i) => ({ ...text(r), id: `e${i}` }))
const own = matchDesign(given, bank)
assert.deepEqual(given.map((r) => [own.get(r.id).links[0]?.materialId ?? 'new', r.qty, readSource(r.supplySource, r.supplyPlace), readTestNeed(r.needsTest)]), [['7', 5, { source: 'store', place: 'انبار مرکزی' }, 'required'], ['new', 6, { source: 'purchase', place: 'تحویل در کارخانه' }, 'none'], ['1', 320, { source: 'store', place: 'انبار لوله' }, 'none']])
assert.deepEqual(own.get('e1').candidates, [])
const three = matchDesign(design, [...bank, { ...given[1], id: 'E', contractQty: null }])
assert.equal(design.filter((d) => d.materialCode === 'VP-04-300').every((d) => three.get(d.id).links[0]?.materialId === 'E'), true, 'the plug valve is no longer outside the lists')
console.log('material samples ok')
