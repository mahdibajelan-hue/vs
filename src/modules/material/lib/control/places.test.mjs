import assert from 'node:assert/strict'
import { keepDrawings, missingPlace, perStation, sameLineWithoutDrawing, stationsOf, usesByMaterial, withPlaces } from './places.ts'

const at = (o) => ({ facility: '', area: '', front: '', pipelineNo: '', isometricNo: '', pidNumber: '', tagNumber: '', usageLocation: '', ...o })
const line = (id, qty, o, links = [{ materialId: 'w', qty, factor: 1 }]) => ({ id, qty, links, ...at(o) })
const lines = [line('1', 6, { facility: 'ورودی', pipelineNo: '24-101' }), line('2', 6, { facility: 'تقلیل', pipelineNo: '24-201', pidNumber: 'P-2' }), line('3', 2, { facility: 'ورودی', pipelineNo: '24-101' }, [{ materialId: 'p', qty: 2, factor: 6 }])]
const uses = usesByMaterial(lines)
assert.deepEqual(perStation(uses.get('w')), [{ station: 'ورودی', qty: 6 }, { station: 'تقلیل', qty: 6 }])
assert.deepEqual(perStation(uses.get('p')), [{ station: 'ورودی', qty: 12 }], 'in the unit of the item')

const bank = [{ id: 'w', ...at({ facility: 'تقلیل', usageLocation: 'دستی' }) }, { id: 'p', ...at({}) }, { id: 'x', ...at({ facility: 'سوم' }) }]
const [w, p, x] = withPlaces(bank, uses)
assert.deepEqual([w.facility, w.stations, w.pipelineNo, w.usageLocation], ['ورودی، تقلیل', ['ورودی', 'تقلیل'], '24-101، 24-201', 'دستی'], 'the design replaces one hand-picked station; what it leaves empty stays')
assert.deepEqual([p.facility, stationsOf(p), stationsOf(w), stationsOf(x), stationsOf(at({}))], ['ورودی', ['ورودی'], ['ورودی', 'تقلیل'], ['سوم'], []])
assert.equal(x, bank[2]); assert.equal(bank[0].facility, 'تقلیل', 'the stored item is not touched'); assert.equal(withPlaces(bank, new Map()), bank)

assert.deepEqual(missingPlace([lines[0], lines[1]]), ['نقشه']); assert.deepEqual(missingPlace([at({ facility: 'a', isometricNo: 'ISO-1' })]), [], 'an isometric is a drawing'); assert.deepEqual(missingPlace([at({})]), ['ایستگاه', 'خط/ایزو/تگ', 'نقشه'])
assert.deepEqual(sameLineWithoutDrawing(lines, '1', lines[0]).map((l) => l.id), ['3']); assert.deepEqual(sameLineWithoutDrawing(lines, '1', at({ facility: 'ورودی' })), [], 'a station alone is not a line')

const old = [{ sig: 'a', ...at({ facility: 'ورودی', pipelineNo: 'L1', pidNumber: 'P-1' }) }]
const next = [{ sig: 'a', ...at({ facility: 'ورودی', pipelineNo: 'L1' }) }, { sig: 'b', ...at({ facility: 'ورودی', pipelineNo: 'L1' }) }, { sig: 'a', ...at({ facility: 'ورودی', pipelineNo: 'L1', isometricNo: 'NEW' }) }]
assert.equal(keepDrawings(next, old), 1); assert.deepEqual(next.map((r) => r.pidNumber), ['P-1', '', ''])
console.log('material places ok')
