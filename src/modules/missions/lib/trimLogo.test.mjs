import assert from 'node:assert/strict'
import { contentBox, padBox } from './trimLogo.ts'

// a 10×6 white image with a 3×2 red block at (4,2)
const w = 10, h = 6, px = new Uint8ClampedArray(w * h * 4).fill(255)
for (let y = 2; y < 4; y++) for (let x = 4; x < 7; x++) { const i = (y * w + x) * 4; px[i] = 200; px[i + 1] = 0; px[i + 2] = 0 }
assert.deepEqual(contentBox(px, w, h), { x: 4, y: 2, w: 3, h: 2 })
// transparent margins count as blank too
const t = new Uint8ClampedArray(w * h * 4) // all transparent
assert.equal(contentBox(t, w, h), null)
t[(1 * w + 1) * 4 + 3] = 255 // one opaque black pixel
assert.deepEqual(contentBox(t, w, h), { x: 1, y: 1, w: 1, h: 1 })
// padding stays inside the image
assert.deepEqual(padBox({ x: 0, y: 0, w: 100, h: 50 }, 100, 50), { x: 0, y: 0, w: 100, h: 50 })
assert.deepEqual(padBox({ x: 10, y: 10, w: 50, h: 20 }, 100, 50), { x: 8, y: 8, w: 54, h: 24 })
console.log('trim logo ok')
