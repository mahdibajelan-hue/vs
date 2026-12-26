import assert from 'node:assert/strict'
import { analyse } from './engine.ts'
import { findBead, turn } from './bead.ts'
import { scaleCheck } from './ruler.ts'
// a made strip film, 10 points a millimetre: grain, a bead that wanders, number plates every 100 mm, and four known flaws
const w = 6400, h = 700, d = new Uint8Array(w * h); let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
const top = (x) => 250 + 40 * Math.sin(x / 1500), plates = [300, 1300, 2300, 3300, 4300, 5300]
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const t = (y - top(x)) / 200, in_ = t > 0 && t < 1, ed = in_ ? Math.min(1, Math.min(t, 1 - t) * 12) : 0; let v = 45 + 60 * ed + 6 * Math.sin(x / 37 + y / 50) * ed + (rnd() + rnd() + rnd() - 1.5) * 9; if (plates.some((p) => Math.abs(x - p) < 60) && y > 540 && y < 640) v = 210; d[y * w + x] = Math.max(0, Math.min(255, v)) }
const dark = (cx, cy, L, W, a, k = 0.28) => { const c = Math.cos(a), n = Math.sin(a); for (let y = Math.floor(cy - L); y < cy + L; y++) for (let x = Math.floor(cx - L); x < cx + L; x++) { const u = (x - cx) * c + (y - cy) * n, v = -(x - cx) * n + (y - cy) * c; if (L === W ? Math.hypot(u, v) < L / 2 : Math.abs(u) < L / 2 && Math.abs(v) < W / 2) d[y * w + x] *= 1 - k } }
dark(900, top(900) + 60, 24, 24, 0); dark(1900, top(1900) + 100, 160, 9, 0); dark(3000, top(3000) + 100, 90, 5, Math.PI / 2.1); dark(4800, top(4800) + 150, 120, 12, 0.02)
const g = { w, h, d }, r = analyse(g), near = (x) => r.items.find((i) => Math.abs(i.x + i.w / 2 - x) < 60)
assert.ok(Math.abs(r.pxPerMm - 10) < 0.15 && r.scaleFrom === 'ruler', `scale ${r.pxPerMm}`)
assert.equal(near(900)?.code, 'P'); assert.equal(near(1900)?.code, 'IP'); assert.equal(near(3000)?.code, 'C'); assert.ok(['ESI', 'IF'].includes(near(4800)?.code))
assert.ok(Math.abs(near(1900).m.lenMm - 16) < 3.5, `length ${near(1900).m.lenMm}`); assert.ok(near(3000).m.angle > 70)
assert.ok(r.items.length <= 9, `false alarms ${r.items.length - 4}`)
// a film scanned upright is read the same way, in its own coordinates
const up = analyse(turn(g)); assert.ok(up.bead.turned && up.items.some((i) => i.code === 'C' && Math.abs(i.y + i.h / 2 - 3000) < 60))
assert.equal(findBead({ w: 300, h: 200, d: new Uint8Array(60000).fill(80) }), null)
assert.deepEqual([scaleCheck(100, r.ruler), scaleCheck(10, r.ruler), scaleCheck(7, r.ruler), scaleCheck(null, r.ruler)], ['ten', 'ok', 'off', 'none'])
console.log('inner engine: ok')
