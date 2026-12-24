import assert from 'node:assert/strict'
import { artOf, isStyle, scaleOf, SIZE, STYLES } from '../../../../supabase/functions/esign/stampArt.ts'
const face = (o = {}) => ({ k: 'afd', mark: 'AFC', title: 'تأییدشده برای اجرا', en: 'Approved for construction', doc: 'EL-LAY-0023 Rev 1', who: 'x', on: '۱۴۰۵/۱۰/۰۳', ref: 'T-1', url: 'https://h/?verify=ST-ABCDEFGH23', seed: [0.1, 0.9, 0.3, 0.7, 0.2, 0.6, 0.4, 0.8], ...o })
for (const s of STYLES) for (const seed of [face().seed, Array(8).fill(0), Array(8).fill(1)]) {
  const { w, h } = SIZE[s], ops = artOf(s, face({ seed })), words = ops.flatMap((o) => ('s' in o ? [o.s] : [])).join('|')
  // everything stays inside the stamp, whatever the key makes of the document
  for (const o of ops) { const [x1, y1, x2, y2] = o.t === 'line' ? [Math.min(...o.pts.map((p) => p[0])), Math.min(...o.pts.map((p) => p[1])), Math.max(...o.pts.map((p) => p[0])), Math.max(...o.pts.map((p) => p[1]))] : o.t === 'circle' || o.t === 'arc' ? [o.x - o.r, o.y - o.r, o.x + o.r, o.y + o.r] : o.t === 'text' ? [o.x, o.y - o.size, o.x + o.w, o.y] : o.t === 'qr' ? [o.x - 2, o.y - 2, o.x + o.size + 2, o.y + o.size + 2] : [o.x, o.y, o.x + o.w, o.y + o.h]; assert.ok(x1 >= -0.1 && y1 >= -0.1 && x2 <= w + 0.1 && y2 <= h + 0.1, `${s} ${o.t} ${[x1, y1, x2, y2]}`) }
  for (const t of ['AFC', 'تأییدشده برای اجرا', 'EL-LAY-0023 Rev 1', '۱۴۰۵/۱۰/۰۳', 'ST-ABCDEFGH23']) assert.ok(words.includes(t), `${s} says ${t}`)
  assert.ok(!artOf(s, face({ url: '' })).some((o) => o.t === 'qr'))
  assert.notDeepEqual(artOf(s, face()), artOf(s, face({ seed: face().seed.map((v) => 1 - v) }))) // another document, another rosette
}
// A4, A0 and a narrow strip
for (const s of STYLES) { assert.ok(scaleOf(s, 595, 842) <= 1.3); assert.ok(scaleOf(s, 3370, 2384) > 1.5); assert.ok(scaleOf(s, 200, 2000) * SIZE[s].w <= 124.1) }
assert.ok(isStyle('band') && !isStyle('x') && !isStyle(undefined))
console.log('stamp designs: all assertions passed')
