import assert from 'node:assert/strict'
import { makeNet, pack, random, runner, trainNet, unpack } from './net.ts'
// learns to tell a standing line from a lying one, in noise, and keeps it after packing
const r = random(3), make = (y) => { const x = new Float32Array(256).map(() => r() * 0.5), a = 3 + Math.floor(r() * 10); for (let i = 2; i < 14; i++) x[y ? a * 16 + i : i * 16 + a] += 0.9; return { x, y, extra: [r()] } }
const data = Array.from({ length: 160 }, (_, i) => make(i % 2)), test = Array.from({ length: 100 }, (_, i) => make(i % 2)), net = makeNet({ side: 16, c1: 4, c2: 6, hidden: 12, out: 2, extra: 1 }, 5)
const share = (n) => { const f = runner(n); return test.filter((e) => (f(e.x, e.extra)[1] > 0.5 ? 1 : 0) === e.y).length / test.length }
trainNet(net, data, { epochs: 12, rate: 0.004 })
assert.ok(share(net) > 0.93, `right on unseen: ${share(net)}`); assert.ok(Math.abs(share(unpack(JSON.parse(JSON.stringify(pack(net))))) - share(net)) < 0.03)
console.log('net: ok')
