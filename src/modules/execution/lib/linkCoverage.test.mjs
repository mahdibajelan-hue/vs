import assert from 'node:assert/strict'
import { linkCoverage, unitGap, MAIN_COUNTERS } from './linkCoverage.ts'
import { FORM_BY_KEY } from './formCatalog.ts'
for (const [f, ks] of Object.entries(MAIN_COUNTERS)) for (const k of ks) assert.ok(FORM_BY_KEY[f]?.metrics.some((m) => m.key === k), `${f}.${k}`)
const R = (id, formKey, status = 'approved') => ({ id, formKey, status, reportDate: '2026-05-01', front: '' }), L = (r, status, detail) => ({ reportId: r, status, detail })
const act = { id: 'a', active: true, approval: 'approved', unit: 'متر مکعب' }, M = (metricKey, groupValue = '', activityId = 'a', formKey = 'string', factor = 1) => ({ id: metricKey + groupValue, formKey, metricKey, groupValue, activityId, factor })
const base = { reports: [R('s', 'string'), R('d', 'string', 'draft'), R('q', 'rt_request')], lines: [L('s', 'approved', { lengthM: 12, thkIn: 0.75 }), L('s', 'pending', { lengthM: 10, thkIn: 0.562 }), L('d', 'pending', { lengthM: 99, thkIn: 1 }), L('q', 'approved', {})], activities: [act] }
let c = linkCoverage({ ...base, maps: [] })
assert.deepEqual(c.unlinked.map((x) => [x.form.key, x.what]), [['string', '۲۲ متر']]) // a request is not work; a draft is not counted
c = linkCoverage({ ...base, maps: [M('length', '0.75')] }); assert.equal(c.unlinked[0].what, '۱۰ متر') // the other thickness feeds nothing
c = linkCoverage({ ...base, maps: [M('length')] }); assert.equal(c.unlinked.length, 0)
c = linkCoverage({ ...base, maps: [M('joints')] }); assert.equal(c.unlinked.length, 0) // paid by the joint: a choice
c = linkCoverage({ ...base, maps: [M('welds', '', 'a', 'welding'), M('length', '', 'gone')] }); assert.equal(c.dead.length, 2)
const mt = FORM_BY_KEY.sand.metrics[0]; assert.equal(unitGap(mt, act, M('length')), true); assert.equal(unitGap(mt, act, M('length', '', 'a', 'sand', 2.4)), false); assert.equal(unitGap(mt, { unit: 'متر' }, M('length')), false)
console.log('coverage of the links: ok')
