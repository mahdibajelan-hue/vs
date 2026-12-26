import assert from 'node:assert/strict'
import { clampCam, closeCam, homeCam, zoomAt, Z_MAX } from './camera.ts'

const frame = (vw, vh, bar = 56) => { const w = Math.max(vw, vh * 16 / 9); return { vw, vh, w, h: w * 9 / 16, bar } }
for (const [vw, vh] of [[1380, 722], [1860, 762], [1860, 902], [1060, 620], [1100, 760], [2500, 1200]]) {
  const f = frame(vw, vh), covers = (c) => { assert.ok(c.x <= 1e-6 && c.x + f.w * c.z >= vw - 1e-6 && c.y <= 1e-6 && c.y + f.h * c.z >= vh - f.bar - 1e-6, `${vw}x${vh} ${JSON.stringify(c)}`) }
  const h = homeCam(f, .97)
  covers(h); assert.ok(h.y + .97 * f.h <= vh - f.bar + .01, `the first kilometres clear the bar at ${vw}x${vh}`)
  // the point under the mouse does not move while nothing holds it back
  const c = clampCam({ x: -f.w / 2, y: -f.h / 2, z: 2 }, f), n = zoomAt(c, f, 1.2, vw / 2, vh / 2), at = (k) => [(vw / 2 - k.x) / (f.w * k.z), (vh / 2 - k.y) / (f.h * k.z)]
  at(c).forEach((v, i) => assert.ok(Math.abs(v - at(n)[i]) < 1e-9)); covers(n)
  assert.equal(zoomAt(c, f, 99, 0, 0).z, Z_MAX); assert.equal(zoomAt(c, f, .01, 0, 0).z, 1); covers(zoomAt(c, f, .01, vw, vh))
  // close to the first kilometres: over the bar
  const p = [.75, .95], k = closeCam(h, f, p); covers(k); assert.ok(k.y + p[1] * f.h * k.z < vh - f.bar)
}
// work only at the far end: the end of the line is under the heading, not behind it
const f = frame(1860, 762), h = homeCam(f, .6); assert.ok(h.y + .29 * f.h >= 95)
console.log('camera ok')
