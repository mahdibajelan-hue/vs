// The quality desk as a row of inspection gates: every stream of quality is a scanner a pipe is passing through. The ring is lit as far as its work is accepted, red for what waits on a repair or is late, glass for what has not been checked yet.
import { stage, T, C, fbm, sm, R, Q } from './kit.js'
export function gates(mode, G, D) {
  const K = stage(mode, G, { eye: [0, 25, 196], at: [0, 23, 0], fov: 25, night: '#1f2a33', day: '#dbe4e6', fog: [190, 520] }), { std, box, cyl, lamp, night, add } = K, n = D.gates.length, X = (i) => 85 - i * (170 / (n - 1)), Y = 17
  // a yard at the edge of the hills
  K.backdrop(night ? [[0, '#101a2c'], [.45, '#24405a'], [.74, '#6d8294'], [.88, '#e8a877'], [1, '#ffd39a']] : [[0, '#86aabf'], [.5, '#b9d2dc'], [.86, '#eee6d2'], [1, '#f8ecd2']])
  const land = (z, x) => sm(-46, -190, z) * (5 + 40 * Math.max(0, fbm(x * .012 + 6, z * .014 + 3, 5) + .32))
  K.ground(520, 520, 800, 700, -40, (x, z, c) => { const f = fbm(x * .05, z * .05, 4), y = z > -34 && z < 130; c.set(y ? '#8d9294' : '#7d8250').lerp(C(y ? '#6f7578' : '#b19a62'), sm(-.2, .4, f)).lerp(C(night ? '#59607a' : '#8b8478'), sm(12, 40, land(z, x)) * .8).multiplyScalar(1 + fbm(x * .7, z * .7, 2) * .1); return land(z, x) + (y ? 0 : f * 1.1 * sm(34, 46, -z)) })
  for (const z of [-26, 26]) box(300, .16, .5, 0, .02, z, '#e9c04a'); for (let i = 0; i < n - 1; i++) box(.4, .12, 40, (X(i) + X(i + 1)) / 2, .02, 2, '#e9c04a')
  const steel = { metalness: .75, roughness: .34 }, OK = '#35e08c', BAD = '#ff4f45', RAD = 10.4
  const arc = (x, from, share, c, z, k) => { if (share <= 0) return; const g = new T.TorusGeometry(RAD, .95, 20, Math.max(6, Math.round(110 * share)), share * Math.PI * 2 - .05), m = add(g, new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: night ? k : k * .45, roughness: .3 }), x, Y, z, 0, 0, Q - (from + share) * Math.PI * 2 + .025); m.castShadow = false }
  const ring = (x, r, w, z, mat) => add(new T.TorusGeometry(r, w, 18, 90), mat, x, Y, z)
  const pipe = (x, r, z0, z1, c, x2) => { add(new T.CylinderGeometry(r, r, z1 - z0, 64, 1, true), std(c, { side: T.DoubleSide, ...x2 }), x, Y, (z0 + z1) / 2, Q); add(new T.RingGeometry(r * .9, r, 64), std('#cfd6da', steel), x, Y, z1 + .02); add(new T.CylinderGeometry(r * .9, r * .9, z1 - z0, 64, 1, true), std('#4b5258', { side: T.BackSide, metalness: .5, roughness: .5 }), x, Y, (z0 + z1) / 2, Q) }
  const PIPE = {
    weld: (x) => { pipe(x, 5.9, -60, 13, '#8f989e', steel); for (const z of [9.6, 1, -12]) { const m = ring(x, 6.05, .42, z, std('#ffb861', K.glow('#ff7a1f', 2.6))); m.castShadow = false } lamp(x, Y + 8, 14, '#ff8b3d', 700, 30); for (let i = 0; i < 26; i++) { const a = .5 + R() * 2.2, l = 8 + R() * 6; add(new T.SphereGeometry(.12, 6, 4), new T.MeshBasicMaterial({ color: '#ffd48a' }), x + Math.cos(a) * l, Y + Math.sin(a) * l, 10 + R() * 5).castShadow = false } },
    coating: (x) => { pipe(x, 5.9, -60, 13, '#e7ad2b', { roughness: .4 }); const m = add(new T.CylinderGeometry(6.25, 6.25, 9, 64, 1, true), std('#23272c', { roughness: .42 }), x, Y, 6.4, Q); m.castShadow = true; for (const z of [2, 10.8]) ring(x, 6.27, .2, z, std('#3a4047')) },
    linecoat: (x) => { pipe(x, 5.9, -60, 13, '#f0b42c', { roughness: .35 }); const m = ring(x, 7, .22, 8, std('#dff3ff', K.glow('#7fd0ff', 3))); m.castShadow = false; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; cyl(.07, .07, 1.2, x + Math.cos(a) * 6.6, Y + Math.sin(a) * 6.6, 8, '#cfe9ff', 0, a + Q) } lamp(x, Y, 16, '#8fd4ff', 380, 26) },
    pretest: (x) => { pipe(x, 5.9, -60, 11, '#97a1a7', steel); const cap = add(new T.SphereGeometry(5.9, 48, 24, 0, Math.PI * 2, 0, Q), std('#97a1a7', steel), x, Y, 11, Q); cap.scale.set(1, .55, 1); cyl(.7, .7, 5, x, Y, 17, '#c9d0d4', Q, 0, steel); cyl(1.9, 1.9, .5, x, Y, 19.4, '#c9d0d4', Q, 0, steel); cyl(2, 2, .7, x, Y + 4.4, 17.4, '#f3f6f8', Q); add(new T.CircleGeometry(1.7, 30), std('#fff', K.glow('#bfe6ff', .9)), x, Y + 4.4, 17.8) },
    ncr: (x, g) => { pipe(x, 5.9, -60, 13, '#8d8f90', steel); if (g.bad) for (const s of [1, -1]) { const m = box(18, 1.2, .4, x, Y - .75, 15, '#ff5a4d', K.glow('#ff2f22', .9)); m.rotation.z = s * .72 } },
    station: (x) => { pipe(x, 5.9, -60, 8, '#8f989e', steel); cyl(8.4, 8.4, 2, x, Y, 9, '#c9d0d4', Q, 0, steel); for (let k = 0; k < 12; k++) cyl(.55, .55, 3.4, x + Math.cos(k / 12 * 6.283) * 7.3, Y + Math.sin(k / 12 * 6.283) * 7.3, 9.4, '#6b7680', Q, 0, steel); cyl(5.4, 5.4, .8, x, Y, 10.2, '#e2662f', Q) },
    capa: (x) => { pipe(x, 5.9, -60, 13, '#8f989e', steel); for (const s of [0, Math.PI]) { const m = add(new T.CylinderGeometry(6.7, 6.7, 8, 40, 1, true, s + .06, Math.PI - .12), std('#d9793a', { side: T.DoubleSide, roughness: .4, metalness: .4 }), x, Y, 6, Q); m.castShadow = true } for (const s of [-1, 1]) for (const z of [3.4, 6, 8.6]) cyl(.42, .42, 3.6, x + s * 7.3, Y, z, '#dfe5e8', 0, 0, steel) },
    forms: (x) => { const L = [[0, 0]]; for (let r = 1; r < 3; r++) for (let k = 0; k < r * 6; k++) L.push([Math.cos(k / (r * 6) * 6.283) * r * 2.7, Math.sin(k / (r * 6) * 6.283) * r * 2.7]); for (const [a, b] of L) { add(new T.CylinderGeometry(1.28, 1.28, 26, 26, 1, true), std('#f1ead9', { side: T.DoubleSide }), x + a, Y + b, 0, Q); ring(x + a, 1.2, .14, 13, std('#d9cfb8')).position.y = Y + b } },
  }
  const marks = D.gates.map((g, i) => {
    const x = X(i), shell = std(night ? '#eef2f5' : '#f6f8f9', { roughness: .32, metalness: .1 })
    // the scanner: a thick ring on two feet, with a dark throat
    ring(x, 10.4, 2.2, -4, shell); add(new T.CylinderGeometry(8.6, 8.6, 6, 64, 1, true), std('#30373d', { side: T.BackSide }), x, Y, -4, Q)
    for (const s of [-1, 1]) { box(5, 9, 9, x + s * 7.4, 0, -5, shell); box(6.2, 1.2, 11, x + s * 7.4, 0, -5, '#59636b') } box(6, 3.4, 8, x, 0, -4, '#3a434a')
    { const m = ring(x, RAD, .8, -2.2, K.ghost); m.castShadow = false }
    arc(x, 0, g.ok, OK, -1.3, 1.5); arc(x, g.ok, g.bad, BAD, -1.2, 1.9)
    PIPE[g.key](x, g); for (const z of [9]) { box(1, Y - 6.6, 1, x - 4, 0, z + 1, '#4d565d'); box(1, Y - 6.6, 1, x + 4, 0, z + 1, '#4d565d'); box(11, 1, 2, x, Y - 7.4, z + 1, '#4d565d') }
    lamp(x, Y + 2, 20, g.bad > .02 ? '#ffb09a' : '#cfeede', 260, 34)
    // a beacon for what is late
    if (g.late) { cyl(.5, .5, 5, x, Y + 14.6, -4, '#59636b'); add(new T.SphereGeometry(1.7, 24, 16), std('#ff6a5e', K.glow('#ff2f22', 3)), x, Y + 17.4, -4); lamp(x, Y + 22, 2, '#ff4b3e', 500, 24) }
    // people, for the size of it
    for (let k = 0; k < 2; k++) { const px = x + 8.6 + k * 2.2 - (i % 2) * 19, pz = 16 + k * 2; cyl(.55, .7, 2.6, px, 1.7, pz, k ? '#2f6fb0' : '#f08a24'); add(new T.SphereGeometry(.62, 14, 10), std('#ffe36b'), px, 3.5, pz) }
    return { key: g.key, at: K.at(x, 1, 24), top: K.at(x, Y + 18, 0) }
  })
  const spots = []; for (let i = 0; i < 1500; i++) { const x = (R() - .5) * 360, z = -46 - R() * 150; if (fbm(x * .05 + 5, z * .05, 3) < .02) continue; spots.push([x, land(z, x), z, .8 + R() * 1.5]) } K.trees(spots)
  K.sun([-110, 110, 130]); K.shoot(); return { marks }
}
