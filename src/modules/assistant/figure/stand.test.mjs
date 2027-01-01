import assert from 'node:assert/strict'
import { homeSpot, opensTo, RADIN_H, RADIN_W, within } from './stand.ts'

const W = 1440, H = 900, s = homeSpot(W, H)
assert.ok(s.x < 20 && s.y + RADIN_H > H - 20)
assert.deepEqual(within(9999, -50, W, H), { x: W - RADIN_W - 4, y: 4 })
// wherever he is put, the answer opens into the window and has room to be read
for (const [x, y, side, way] of [[s.x, s.y, 'right', 'up'], [1300, 800, 'left', 'up'], [1300, 20, 'left', 'down'], [20, 20, 'right', 'down']]) { const o = opensTo(x, y, W, H); assert.equal(o.side, side); assert.equal(o.way, way); assert.ok(o.room > 300) }
