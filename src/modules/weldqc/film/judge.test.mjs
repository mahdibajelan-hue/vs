import assert from 'node:assert/strict'
import { enough, judgeOf, patchOf, teach } from './judge.ts'
import { random } from './net.ts'
// dark short lines are flaws, light blobs of the same measures are not: only the picture tells them apart
const r = random(2), rows = [], feat = () => ({ cnr: 6 + r() * 4, area: 8, len: 8, wid: 1, elong: 6, angle: 5, pos: 0.5, fill: 0.5, voidLike: 1, lenRel: 0.4, widRel: 0.05, through: 1 })
const film = (real) => { const w = 120, d = new Uint8Array(w * w).map(() => 120 + r() * 14); for (let i = -20; i < 20; i++) for (let j = -3; j <= 3; j++) { const y = 60 + j, x = 60 + i; if (real ? Math.abs(j) < 2 : Math.hypot(i, j * 3) < 12) d[y * w + x] += real ? -34 : 30 } return { w, h: w, d } }
for (let f = 0; f < 10; f++) for (let i = 0; i < 6; i++) { const real = i % 2 === 0; rows.push({ film: `f${f}`, patch: patchOf(film(real), { axis: [40, 60, 80, 60], lengthPx: 40 }, 5), f: feat(), real, code: real ? 'IP' : null, shown: i < 5 }) }
assert.ok(enough(rows)); assert.ok(!enough(rows.slice(0, 20)))
const { weights, metrics: m } = teach(rows, undefined, 10)
assert.ok(m.auc > 0.95, `auc ${m.auc}`); assert.ok(m.net.alarms <= m.engine.alarms); assert.equal(m.films, 10); assert.ok(m.net.kept >= m.engine.kept)
const j = judgeOf(JSON.parse(JSON.stringify(weights))); assert.ok(j.p(patchOf(film(true), { axis: [40, 60, 80, 60], lengthPx: 40 }, 5), feat()) > j.p(patchOf(film(false), { axis: [40, 60, 80, 60], lengthPx: 40 }, 5), feat()))
console.log('film network: ok', JSON.stringify(m))
