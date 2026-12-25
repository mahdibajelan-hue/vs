import assert from 'node:assert/strict'
import { kindName, netGroups, plain, spotOf } from './networkCore.ts'

const prog = (phase, actual, planned, extra = {}) => ({ pct: 40, segments: [{ code: phase, pct: actual ?? 0, state: 'current' }], phaseCode: phase, phaseTitle: '', phaseActual: actual, phasePlanned: planned, mode: 'lifecycle', overall: null, ...extra })
// behind only past five points
assert.deepEqual(spotOf(prog('G7', 48, 64)), { stage: 7, done: .48, plan: .64, behind: 16, pct: 40, epcOnly: false })
assert.equal(spotOf(prog('G7', 60, 65)).behind, 0)
assert.equal(spotOf(prog('G10', 20, null)).stage, 10)
// a finished cycle stands at the end; a project gauged by its EPC modules stands in execution
assert.deepEqual(spotOf(prog('پایان', null, null, { pct: 100, segments: [{ code: 'G1', pct: 100, state: 'done' }] })), { stage: 10, done: 1, plan: null, behind: 0, pct: 100, epcOnly: false })
assert.equal(spotOf(prog('EPC', 30, 30, { mode: 'epc' })).stage, 7)
assert.equal(spotOf(null), null)
assert.equal(spotOf(prog('X', 1, 1)), null)
// the kind named first is what is being built
assert.equal(kindName('', 'احداث تاسیسات تقویت فشار گاز بر روی خط نهم سراسری گاز'), 'ایستگاه')
assert.equal(kindName('', 'احداث خط لوله انتقال گاز 30 اینچ تا ایستگاه لافت'), 'خط لوله')
assert.equal(kindName(null, 'احداث خط 36 اینچ تقویتی مارون'), 'خط لوله')
assert.equal(kindName('ایستگاه تقویت فشار', 'خط لوله'), 'ایستگاه')
assert.equal(kindName('', 'ساختمان اداری'), 'سایر تأسیسات')
assert.equal(plain('خطوط‌ لوله ۴۲ كي'), plain('خطوطلوله42کی'))

const p = (id, program, progress) => ({ id, name: id, code: '', program, portfolio: '', kind: 'ایستگاه', status: 'executing', progress, find: '' })
const g = netGroups([p('a', '', null), p('b', 'الف', prog('G7', 40, 60)), p('c', 'الف', prog('G7', 60, 60)), p('d', 'الف', prog('G5', 10, 10)), p('e', 'الف', null), p('f', '', null)], 'program')
assert.deepEqual(g.map((x) => [x.name, x.total, x.late, x.unplaced.length]), [['الف', 4, 1, 1], ['بدون طرح', 2, 0, 2]])
assert.deepEqual(g[0].placed.map((x) => x.p.id), ['c', 'b', 'd'])
assert.deepEqual(g[0].stops, [{ stage: 5, at: .5, count: 1, late: 0 }, { stage: 7, at: .5, count: 2, late: 1 }])
assert.equal(g[1].lead, null)
assert.equal(netGroups([p('a', '', null)], 'portfolio')[0].name, 'بدون سبد')
