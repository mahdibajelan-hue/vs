import test from 'node:test'
import assert from 'node:assert/strict'
import { Glow, Simorgh, swoop } from './simorgh.ts'

test('a swoop begins and ends where it should, with the speeds it should have', () => {
  const a = { x: 10, y: 20 }, b = { x: 400, y: -30 }, va = { x: 300, y: -200 }, vb = { x: 50, y: 90 }, at = (k) => swoop(a, va, b, vb, k, .8)
  assert.deepEqual(at(0), a); assert.ok(Math.abs(at(1).x - b.x) < 1e-9 && Math.abs(at(1).y - b.y) < 1e-9); assert.deepEqual(at(3), at(1))
  const e = 1e-5; assert.ok(Math.abs((at(e).x - a.x) / (e * .8) - va.x) < 1); assert.ok(Math.abs((at(1).y - at(1 - e).y) / (e * .8) - vb.y) < 1)
})
test('the light is scattered while the bird flies and is gone soon after', () => {
  const g = new Glow(); let most = 0
  for (let i = 0; i < 300; i++) { g.move({ x: i * 4, y: 0 }, 1 / 60, 150); most = Math.max(most, g.pools.length + g.sparks.length) }
  assert.ok(g.pools.length > 5 && most < 160); for (let i = 0; i < 150; i++) g.move(null, 1 / 60, 150); assert.equal(g.pools.length + g.sparks.length, 0)
})
test('the plumes never tear or fly off, even after a jump across the page', () => {
  const b = new Simorgh({ x: 0, y: 0 }); for (let i = 0; i < 300; i++) b.move({ x: i < 150 ? i * 6 : 1400 - i * 3, y: Math.sin(i / 9) * 60 }, 1 / 60, 150)
  for (const p of b.plumes) for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); assert.ok(Number.isFinite(d) && d < 16) }
  const x = b.x; b.move({ x: 9, y: 9 }, 0, 150); assert.equal(b.x, x)
})
