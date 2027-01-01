import assert from 'node:assert/strict'
import { sheetBox, smooth, sourceOf } from './beam.ts'

// at every usual window the sheet stands clear of him, of the header and of the dock
for (const [w, h, f] of [[1920, 1000, 375], [1366, 768, 288], [1300, 1000, 309], [2560, 1300, 400], [1100, 700, 261]]) {
  const fig = { x: 14, y: h - 166 - f * .83, w: f, h: f * .83 }, s = sheetBox({ w, h }, fig, 92, h - 160)
  assert.equal(s.side, 'right'); assert.ok(s.x >= fig.x + fig.w + 40, `${w}: over him`); assert.ok(s.x + s.w <= w - 39); assert.ok(s.y >= 92 && s.y + s.h <= Math.max(h - 160, 392)); assert.ok(s.w >= 520)
  const p = sourceOf(fig); assert.ok(p.x < s.x)
}
// put on the right of the page, the sheet goes to the left
assert.equal(sheetBox({ w: 1920, h: 1000 }, { x: 1500, y: 500, w: 375, h: 310 }, 92, 840).side, 'left')
// a flat stretch stays flat, and the path begins and ends on its points
const d = smooth([{ x: 0, y: 100 }, { x: 10, y: 100 }, { x: 20, y: 40 }, { x: 30, y: 40 }]); assert.ok(d.startsWith('M0,100C3.33,100 6.67,100 10,100') && d.endsWith('30,40'), d)
assert.equal(smooth([]), ''); assert.equal(smooth([{ x: 1, y: 2 }]), 'M1,2')
console.log('beam ok')
