import assert from 'node:assert/strict'
import { aligned, cosine, decodeFaces, isFront, moved, planes, pose, verdict } from '../../../../supabase/functions/sv-face/faceCore.ts'

/** a head as five points: eyes 40 apart, nose and mouth moved by turning (yaw) and lifting (up) */
const face = (yaw = 0, up = 0, tilt = 0, x = 100, y = 100) => {
  const p = [[-20, 0], [20, 0], [yaw * 40, 24 - up * 40], [-14, 40], [14, 40]], c = Math.cos(tilt), s = Math.sin(tilt)
  return { score: 1, x: x - 40, y: y - 40, w: 80, h: 100, pts: p.map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]) }
}
assert.ok(isFront(face()))
assert.ok(!isFront(face(0.3)))
assert.ok(moved(face(), face(-0.3), 'right') && !moved(face(), face(-0.3), 'left') && !moved(face(), face(-0.05), 'right'))
assert.ok(moved(face(), face(0.3), 'left') && !moved(face(), face(0.13), 'left') && moved(face(), face(0.13), 'left', 0.03))
assert.ok(moved(face(), { ...face(), w: 110 }, 'near') && !moved(face(), face(), 'near', 0.03))
// a tilted phone changes nothing
assert.ok(Math.abs(pose(face(0.2, 0, 0.5)).yaw - pose(face(0.2)).yaw) < 1e-9)

assert.equal(verdict(0.6), 'match'); assert.equal(verdict(0.4), 'unsure'); assert.equal(verdict(0.2), 'mismatch')
assert.ok(Math.abs(cosine([1, 2, 3], [2, 4, 6]) - 1) < 1e-9)

// colour order and scale: a red picture is blue-first for the finder and red-first for the matcher
const red = { width: 300, height: 200, data: new Uint8ClampedArray(300 * 200 * 4).map((_, i) => (i % 4 === 0 ? 200 : i % 4 === 3 ? 255 : 0)) }
const pl = planes(red, 64)
assert.equal(pl.data[0], 0); assert.equal(pl.data[2 * 64 * 64], 200); assert.equal(pl.data[2 * 64 * 64 + 60 * 64], 0, 'below the picture the square is empty')
const al = aligned(red, face()); assert.ok(Math.abs(al[56 * 112 + 56] - 200) < 1e-6 && al[112 * 112 + 56 * 112 + 56] === 0)

// one strong cell of the 8-pixel grid, scaled back to the picture
const out = {}
for (const s of [8, 16, 32]) { const n = (64 / s) ** 2; out[`cls_${s}`] = { data: new Float32Array(n) }; out[`obj_${s}`] = { data: new Float32Array(n) }; out[`bbox_${s}`] = { data: new Float32Array(n * 4) }; out[`kps_${s}`] = { data: new Float32Array(n * 10) } }
out.cls_8.data[9] = out.obj_8.data[9] = 0.9
const [f, ...rest] = decodeFaces(out, 64, 0.5)
assert.equal(rest.length, 0); assert.deepEqual([f.x, f.y, f.w, f.h], [8, 8, 16, 16]); assert.deepEqual(f.pts[0], [16, 16])
console.log('supervision/faceCore: all assertions passed')
