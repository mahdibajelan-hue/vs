import assert from 'node:assert/strict'
import { findHeaderRow, guessColumns, readMto, readNumber, readDate, planContract, matchDesign, buildMemory, splitAcross, compareRevisions, signature } from './mto.ts'

// ── numbers and dates as people write them
for (const [x, y] of [['۱۲٫۵', 12.5], ['۱٬۲۰۰', 1200], ['1,200.5', 1200.5], ['۱۲/۵', 12.5], [7, 7]]) assert.equal(readNumber(x), y, String(x))
for (const x of ['', 'abc', '1,2', '1/2', '10-12']) assert.ok(Number.isNaN(readNumber(x)), x)
assert.equal(readDate('1405/01/01'), '2026-03-21'); assert.equal(readDate('۱۴۰۵/۰۱/۰۱'), '2026-03-21'); assert.equal(readDate('2026-05-06'), '2026-05-06'); assert.equal(readDate(46023), '2026-01-01'); assert.equal(readDate('به‌زودی'), null)

// ── the sheet: titles above the header, Arabic letters, split specification, section titles and totals
const grid = [['پروژه نمونه'], [], ['رديف', 'كد كالا', 'شرح کالا', 'سایز', 'SCH', 'واحد', 'مقدار کل', 'قیمت کل', 'ملاحظات'], ['', '', 'لوله ها'], [1, 'P1', 'لوله', '6"', 40, 'متر', '۱۲٫۵', 99, ''], [2, 'P2', 'لوله', '8"', 80, 'متر', 'زیاد', 1, ''], [3, 'P3', 'لوله', '8"', 80, 'متر', '', 1, ''], ['', '', 'جمع کل', '', '', '', 100]]
const h = findHeaderRow(grid), cols = guessColumns(grid[h])
assert.equal(h, 2); assert.deepEqual(cols, ['lineNo', 'materialCode', 'description', 'size', 'spec', 'unit', 'qty', null, null], 'a total is not the unit price')
const rd = readMto(grid, h, cols)
assert.equal(rd.rows.length, 1); assert.equal(rd.rows[0].qty, 12.5); assert.equal(rd.rows[0].spec, 'sch 40'); assert.equal(rd.rows[0].rowNo, 5); assert.deepEqual(rd.errors.map((e) => e.row), [6, 7]); assert.equal(rd.skipped, 2)

// ── contract
const mat = (id, o = {}) => ({ id, materialCode: '', description: 'Gate Valve 6" 600# RF', size: '', rating: '', spec: '', unit: 'EA', facility: '', usageLocation: '', pipelineNo: '', tagNumber: '', lineNo: '', contractQty: 30, unitPrice: 5, ...o })
const c1 = planContract([mat('a', { materialCode: 'V-1' }), mat('b', { materialCode: 'X' })], [{ materialCode: 'v-1', qty: 40, unitPrice: 9 }, { materialCode: 'N', qty: 3 }])
assert.deepEqual(c1.changes.map((c) => [c.field, c.from, c.to]), [['contract_qty', 30, 40], ['unit_price', 5, 9]]); assert.equal(c1.create.length, 1); assert.equal(c1.missing, 1)
assert.equal(planContract([mat('a')], [{ materialCode: '', description: 'gate valve 6" 600# RF', qty: 30 }]).unchanged, 1, 'no code: the words identify it')
const twins = [mat('a', { materialCode: 'V', lineNo: '1' }), mat('b', { materialCode: 'V', lineNo: '2' })]
assert.equal(planContract(twins, [{ materialCode: 'V', lineNo: '2', qty: 31 }]).changes[0].material.id, 'b')
assert.equal(planContract(twins, [{ materialCode: 'V', qty: 31 }]).errors.length, 1, 'ambiguous is asked, not guessed')
assert.equal(planContract([], [{ materialCode: 'D', qty: 1 }, { materialCode: 'D', qty: 2 }]).errors.length, 1)
assert.equal(planContract([], [{ materialCode: 'D', lineNo: '1', qty: 1 }, { materialCode: 'D', lineNo: '2', qty: 2 }]).create.length, 2)

// ── design: the same goods in three places add up on the contract item
const row = (id, qty, o = {}) => ({ id, materialCode: '', description: 'شیر کشویی ۶ اینچ کلاس ۶۰۰ RF', size: '', rating: '', spec: '', unit: 'عدد', qty, facility: '', usageLocation: '', pipelineNo: '', tagNumber: '', ...o })
const bank = [mat('k6'), mat('k8', { description: 'Gate Valve 8" 600# RF' }), mat('p', { description: 'Pipe 6" SCH40 A106 B', unit: 'm', contractQty: 100 })]
const m1 = matchDesign([row('1', 10, { usageLocation: 'L-1' }), row('2', 12, { usageLocation: 'L-2' }), row('3', 13, { usageLocation: 'L-3', materialCode: 'other-code' })], bank)
assert.equal([...m1.values()].flatMap((x) => x.links).filter((l) => l.materialId === 'k6').reduce((a, l) => a + l.qty * l.factor, 0), 35)
// nothing close / close / unit
const m2 = matchDesign([row('o', 6, { description: 'سه راه ۴ اینچ SCH40' }), row('n', 5, { description: 'Gate Valve 6" RF' }), row('u', 9, { description: 'Pipe 6" SCH40 A106 B', unit: 'شاخه' }), row('t', 2, { description: 'Pipe 6" SCH40 A106 B', unit: 'km' })], bank)
assert.equal(m2.get('o').candidates.length, 0); assert.equal(m2.get('n').links.length, 0); assert.equal(m2.get('n').candidates[0].materialId, 'k6'); assert.ok(!m2.get('n').candidates.some((c) => c.materialId === 'p'))
assert.equal(m2.get('u').links.length, 0); assert.equal(m2.get('u').candidates[0].factor, null); assert.equal(m2.get('t').links[0].factor, 1000)
// several contract lines of the same goods: the place decides, otherwise a person
const split = [mat('s1', { facility: 'ST1' }), mat('s2', { facility: 'ST2' })]
const m3 = matchDesign([row('1', 5, { facility: 'st2' }), row('2', 5), row('3', 5, { facility: 'ST9' })], split)
assert.equal(m3.get('1').links[0].materialId, 's2'); assert.equal(m3.get('2').links.length, 0); assert.equal(m3.get('3').links.length, 0); assert.equal(m3.get('2').candidates.length, 2)
// the memory of earlier decisions
const near = row('1', 9, { description: 'Gate Valve 6" RF' }), sig = signature(near)
const mem = buildMemory([{ sig, links: [{ materialId: 'k6', qty: 1, factor: 1 }] }, { sig: 'z', links: [{ materialId: 'a', qty: 1, factor: 1 }] }, { sig: 'z', links: [{ materialId: 'b', qty: 1, factor: 1 }] }])
assert.equal(mem.size, 1, 'contradicting decisions are not remembered'); assert.equal(matchDesign([near], bank, mem).get('1').how, 'memory'); assert.equal(matchDesign([near], [], mem).get('1').how, null, 'the item is gone')
// one design list over two contract lines
const sp = splitAcross([{ id: 'a', qty: 25 }, { id: 'b', qty: 20 }], [{ id: 'x', contractQty: 30, factor: 1 }, { id: 'y', contractQty: 10, factor: 1 }])
assert.deepEqual([...sp.values()].flat().map((l) => [l.materialId, l.qty]), [['x', 25], ['x', 5], ['y', 15]])
assert.deepEqual(compareRevisions([{ sig: 'q', description: 'A', qty: 3 }, { sig: 'w', description: 'B', qty: 1 }], [{ sig: 'q', description: 'A', qty: 5 }, { sig: 'w', description: 'B', qty: 1 }]).map((d) => [d.from, d.to]), [[3, 5]])
// size of a real list
const t0 = performance.now(), many = Array.from({ length: 5000 }, (_, i) => row(`r${i}`, 1, { description: `Pipe ${i % 40 + 1}" SCH${[40, 80, 160][i % 3]} item ${i % 700}` })), big = Array.from({ length: 1500 }, (_, i) => mat(`m${i}`, { description: `Pipe ${i % 40 + 1}" SCH${[40, 80, 160][i % 3]} item ${i}` }))
matchDesign(many, big); assert.ok(performance.now() - t0 < 15000, 'a few thousand rows in seconds'); console.log(`5000 × 1500 rows: ${Math.round(performance.now() - t0)} ms`)
console.log('material mto: ok')
