// One station of the route from the air: every discipline has its own pieces, as many of them solid as its share of the work; the rest is glass.
import { stage, T, C, noise, fbm, sm, R, Q } from './kit.js'
export function station(mode, G, D) {
  const K = stage(mode, G, { eye: [44, 58, 104], at: [-3, 8.5, -4], fov: 25, night: '#262a46', fog: [170, 420] }), { std, box, cyl, tube, lamp, night } = K
  K.ground(420, 330, 740, 580, -70, (x, z, c) => { const f = fbm(x * .06, z * .06, 4), pad = Math.max(Math.abs(x) - 45, Math.abs(z + 4) - 27), d = sm(-2, 3, pad + noise(x * .3, z * .3) * 1.4); c.set('#b79a6c').lerp(C(f > 0 ? '#7c7a42' : '#97834f'), d).multiplyScalar(1 + fbm(x * .7, z * .7, 2) * .12); return d * (f * 2.2 + sm(40, 150, Math.hypot(x, z)) * 12 * Math.max(0, fbm(x * .015, z * .015, 4) + .5)) })
  const parts = {}, put = (key, make) => { const n = K.S.children.length; make(); (parts[key] ??= []).push(K.S.children.slice(n)) }
  const conc = '#c8c4b8', steel = '#8793a3', yel = D.paint > .5 ? '#f0b42c' : '#d9b36a', V = '#2f7fb8', Y = 5
  // civil: slabs, plinths, road, control building, fence
  put('civil', () => box(84, .5, 46, 0, 0, -4, '#a9a496')); put('civil', () => box(64, .5, 9, -4, .5, -6, conc)); put('civil', () => { for (let i = 0; i < 9; i++) box(2.6, 1.6, 3, -32 + i * 7.4, .9, -6, conc) }); put('civil', () => { for (let i = 0; i < 7; i++) box(2.4, 1.6, 2.6, -24 + i * 8, .5, 9, conc) })
  put('civil', () => { box(17, 7.2, 10.5, 30, .5, -19, '#ded6c4'); box(18, .8, 11.5, 30, 7.7, -19, night ? '#66504f' : '#8f5f50'); box(2.4, 4.4, .3, 25, .5, -13.7, '#39505f'); for (const x of [29.5, 33.4, 37]) box(2.3, 1.9, .3, x, 3.2, -13.7, '#ffd790', K.glow('#ffb347', 1.1)) })
  put('civil', () => { for (let i = 0; i <= 28; i++) for (const z of [-26.4, 18.4]) box(.22, 3.4, .22, -41.5 + i * 2.97, .5, z, '#c9d0d8'); for (let i = 1; i < 15; i++) for (const x of [-41.5, 41.6]) box(.22, 3.4, .22, x, .5, -26.4 + i * 3, '#c9d0d8'); for (const y of [2, 3.6]) { for (const z of [-26.4, 18.4]) box(83, .1, .1, 0, y, z, '#c9d0d8'); for (const x of [-41.5, 41.6]) box(.1, .1, 44.8, x, y, -4, '#c9d0d8') } })
  // structure: supports and the platform
  for (let i = 0; i < 9; i++) put('structure', () => { const x = -32 + i * 7.4; box(.5, 2.4, .5, x, 2.4, -7.3, steel); box(.5, 2.4, .5, x, 2.4, -4.7, steel); box(1, .4, 3.6, x, 4, -6, steel) })
  put('structure', () => { box(15, .3, 4.4, -2, 7.2, -12.6, '#9aa5b3'); for (const x of [-9, -2, 5]) for (const z of [-14.4, -10.8]) box(.4, 6.7, .4, x, .5, z, steel); for (const y of [8.3, 9.2]) box(15, .12, .12, -2, y, -14.7, '#f3c64a'); for (let i = 0; i < 8; i++) box(.4, .2, 2.4, 6.2 + i * .75, 6.7 - i * .85, -12.6, '#9aa5b3') })
  // mechanical: valves with their actuators, the pig trap
  const valve = (x, z, s, col = V) => { K.add(new T.SphereGeometry(2.5 * s, 32, 22), std(col, { roughness: .4 }), x, Y, z); for (const d of [-1, 1]) cyl(2.35 * s, 2.35 * s, .55, x + d * 2.6 * s, Y, z, '#dfe5ea', 0, Q); cyl(.75 * s, .75 * s, 3 * s, x, Y + 3.4 * s, z, '#aeb8c2'); cyl(1.25 * s, 1.25 * s, 4.6 * s, x, Y + 5.6 * s, z, col, 0, Q); cyl(.7 * s, .7 * s, 2.4 * s, x + 3.2 * s, Y + 5.6 * s, z, '#e9edf0', 0, Q) }
  put('mechanical', () => valve(-2, -6, 1.15)); put('mechanical', () => valve(-19, -6, 1.05)); put('mechanical', () => valve(14, -6, 1.05)); for (const x of [-12, 9]) put('mechanical', () => valve(x, 9, .62, '#3a9188'))
  if (D.kind === 'trap') put('mechanical', () => { cyl(2.7, 2.7, 13, 31, Y, -6, yel, 0, Q, { roughness: .4 }); cyl(3.3, 3.3, .9, 37.6, Y, -6, '#dfe5ea', 0, Q); cyl(2.9, 2.9, .7, 38.6, Y, -6, '#c94b3c', 0, Q) })
  if (D.kind === 'pressure') for (const x of [28, 35]) put('mechanical', () => { cyl(2.6, 2.6, 9.5, x, 7, 2, '#dfe5ea', 0, 0, { roughness: .4 }); K.add(new T.SphereGeometry(2.6, 28, 18), std('#dfe5ea', { roughness: .4 }), x, 11.7, 2); cyl(.5, .5, 5, x - 2.6, 9, 2, yel, 0, Q) })
  // piping: the main run, the bypass, the blow-down
  const run = (a, b, rad = 1.75, z = -6) => cyl(rad, rad, Math.abs(b - a), (a + b) / 2, Y, z, yel, 0, Q, { roughness: .42 })
  for (const [a, b] of [[-62, -40], [-40, -22], [-16, -5], [1, 11], [17, 25]]) put('piping', () => run(a, b))
  put('piping', () => tube([[-26, Y, -4.6], [-26, Y, 4], [-24.6, Y, 8.6], [-20, Y, 9], [-14, Y, 9]], .85, yel, { roughness: .42 })); put('piping', () => run(-10, 7, .85, 9)); put('piping', () => tube([[11, Y, 9], [17, Y, 9], [21, Y, 8.6], [22, Y, 4], [22, Y, -4.6]], .85, yel, { roughness: .42 })); put('piping', () => { tube([[-1.5, Y, 9], [-1.5, Y + 3, 9], [-1.5, 17, 9]], .6, yel); cyl(1, .6, 1.4, -1.5, 17.4, 9, '#dfe5ea') })
  // welds: a ring at each joint, green once radiography has accepted it
  const J = [[-51, -6, 1.75], [-40, -6, 1.75], [-31, -6, 1.75], [-22.6, -6, 1.75], [-15.6, -6, 1.75], [-10, -6, 1.75], [-5.4, -6, 1.75], [1.4, -6, 1.75], [6, -6, 1.75], [10.6, -6, 1.75], [17.6, -6, 1.75], [22, -6, 1.75], [-14.4, 9, .85], [-9.4, 9, .85], [-4, 9, .85], [2, 9, .85], [6.4, 9, .85], [11.8, 9, .85], [16, 9, .85]]
  J.forEach(([x, z, rad], i) => put('welding', () => cyl(rad * 1.07, rad * 1.07, .62, x, Y, z, i < J.length * (D.share.ndt ?? 0) ? '#3ddc84' : '#ff9b3d', 0, Q, K.glow(i < J.length * (D.share.ndt ?? 0) ? '#1fae5c' : '#ff7a1a', .7))))
  // electrical and instruments
  for (const [x, z] of [[-38, -22], [38, 12], [-38, 14], [10, -22]]) put('electrical', () => { cyl(.22, .3, 13, x, 7, z, '#b8c1cb'); box(2.6, .4, 1.1, x, 13.4, z, '#fff0c8', K.glow('#ffd98a', 4)); }); put('electrical', () => box(50, .35, 1.3, -6, 1.2, -16.5, '#7e8a99'))
  for (let i = 0; i < 6; i++) put('instrument', () => { const x = -29 + i * 9.6; cyl(.12, .12, 2, x, Y + 2.6, -6, '#cfd6dd'); cyl(.62, .62, .5, x, Y + 3.9, -6, '#7be3d2', Q, 0, K.glow('#2dd4bf', .7)) }); put('instrument', () => { for (let i = 0; i < 3; i++) box(2.2, 4, 1.4, 14 + i * 2.5, .5, -19, '#e6eaee') })
  // the test pump
  put('testing', () => { box(6, 2.4, 3, -31, .5, 13.4, '#2f7fb8'); box(2, 1.6, 2.2, -29.6, 2.9, 13.4, '#e8edf0'); tube([[-29, 2, 11.8], [-28, 2.4, 9], [-27, 4, 5]], .22, '#d14b3d') })
  const labels = {}
  // a discipline with no work in this station is left out; a station with no scope yet is glass from end to end
  const bare = Object.keys(parts).every((k) => D.share[k] == null)
  for (const k in parts) { if (D.share[k] == null && !bare && k !== 'civil') { parts[k].flat().forEach((o) => K.S.remove(o)); continue } const n = Math.round(parts[k].length * (D.share[k] ?? 0)); parts[k].forEach((g, i) => { if (i >= n) for (const m of g) if (m.isMesh) K.ghosted(m) }) }
  for (const [x, z] of [[-38, -22], [38, 12], [-38, 14], [10, -22]].slice(0, Math.round(5 * (D.share.electrical ?? 0)))) lamp(x, 12, z, '#ffcf8a', 620, 44); lamp(30, 6, -10, '#ffb45a', 300, 26); lamp(-2, 12, 6, '#ffe0b0', 420, 40)
  Object.assign(labels, { civil: K.at(30, 8.5, -19), mechanical: K.at(-2, 13, -6), piping: K.at(-34, 7, -6), welding: K.at(6, 7, -6), electrical: K.at(-38, 14, 14), instrument: K.at(-19.4, 9.6, -6), testing: K.at(-31, 3, 14), structure: K.at(4, 9, -12) })
  const spots = []; for (let i = 0; i < 2600; i++) { const x = (R() - .5) * 330, z = 60 - R() * 220; if (Math.abs(x) < 50 && Math.abs(z + 4) < 33) continue; if (Math.abs(z + 6) < 5 && x < 0) continue; const f = fbm(x * .06, z * .06, 4); if (f < .08) continue; spots.push([x, f * 2.2 + sm(40, 150, Math.hypot(x, z)) * 12 * Math.max(0, fbm(x * .015, z * .015, 4) + .5), z, .8 + R() * 1.4]) } K.trees(spots)
  K.sun([-70, 75, 60], 1.05, 110); K.shoot(); return { labels }
}
