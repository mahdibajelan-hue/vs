import assert from 'node:assert/strict'
import { homeSpot, opensTo, RADIN_H, RADIN_W, readShift, shiftWithin, within } from './stand.ts'

const W = 1440, H = 900, s = homeSpot(W, H)
assert.ok(s.x < 20 && s.y + RADIN_H > H - 20)
assert.deepEqual(within(9999, -50, W, H), { x: W - RADIN_W - 4, y: 4 })
// wherever he is put, the answer opens into the window and has room to be read
for (const [x, y, side, way] of [[s.x, s.y, 'right', 'up'], [1300, 800, 'left', 'up'], [1300, 20, 'left', 'down'], [20, 20, 'right', 'down']]) { const o = opensTo(x, y, W, H); assert.equal(o.side, side); assert.equal(o.way, way); assert.ok(o.room > 300) }

// Avid's remembered place: nonsense is his own place, and a place from a larger window is brought inside
assert.deepEqual(readShift(null), { x: 0, y: 0 }); assert.deepEqual(readShift('{"x":"a"}'), { x: 0, y: 0 }); assert.deepEqual(readShift('{"x":5,"y":-9}'), { x: 5, y: -9 })
const own = { left: 14, top: 500, right: 344, bottom: 750 }, zero = { x: 0, y: 0 }
assert.deepEqual(shiftWithin(zero, zero, own, W, H), zero)
assert.deepEqual(shiftWithin({ x: 3000, y: -3000 }, zero, own, W, H), { x: W - 4 - 344, y: 4 - 500 })
assert.equal(shiftWithin({ x: 0, y: -3000 }, zero, own, W, H, 72).y, 76 - 500)
// the answer is the same wherever he stands at the moment of asking
assert.deepEqual(shiftWithin({ x: 3000, y: 0 }, { x: 100, y: 0 }, { ...own, left: 114, right: 444 }, W, H), { x: W - 4 - 344, y: 0 })
