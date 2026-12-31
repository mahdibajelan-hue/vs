import assert from 'node:assert/strict'
import { barsOf, baseOf, lengthOf, roomFor } from './bars.ts'

const rec = (id, at, ms) => ({ id, created_at: at, ms }), seg = (ord, ms, speaker_id, text, part_id = 'p') => ({ ord, from_ms: ord, to_ms: ord + ms, speaker_id, text, part_id })
const records = [rec('b', '2026-01-02', 10_000), rec('a', '2026-01-01', 10_000)]
assert.equal(baseOf(records, 'b'), 10_000)
const s = [seg(0, 5000, 'x', 'سلام '.repeat(20)), seg(5000, 5000, 'y', ''), seg(12_000, 0, 'y', 'نوشتهٔ دستی', null)]
assert.equal(lengthOf(s, records), 20_000)
const b = barsOf(s, records, 20_000, 20)
assert.deepEqual([b[0].speaker, b[4].speaker, b[5].speaker, b[12].speaker], ['x', 'x', 'y', null])
assert.ok(b[0].h > b[5].h && b[5].heard && !b[12].heard)
// a real loudness wins over the pace of speech, at the place of its own recording; a hole in it is silence
const loud = barsOf(s, records, 20_000, 20, new Map([['b', [1, , 0]]]))
assert.equal(loud[10].h, 100); assert.equal(loud[11].h, 8); assert.equal(loud[0].h, b[0].h)
assert.ok(barsOf([seg(0, 90_000, 'x', 'الف')], [], 90_000, 150).every((x) => x.heard && x.h <= 100))
assert.ok(roomFor(1000) === 120_000 && roomFor(119_000) > 120_000 && roomFor(9e8) > 9e8)
