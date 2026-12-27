// From the pipe to the flame: each system is a gate over the line with a lamp for every stage it has passed; gas stands in the glass pipe as far as systems are under gas, and the flare burns when all are.
import { stage, T, C, noise, fbm, sm, R, Q } from './kit.js'
export function gas(mode, G, D) {
  const K = stage(mode, G, { eye: [6, 34, 142], at: [-2, 21, 0], fov: 26, night: '#20233f', fog: [150, 470] }), { std, box, cyl, lamp, night } = K
  K.ground(520, 300, 820, 460, -80, (x, z, c) => { const f = fbm(x * .05, z * .05, 4), far = sm(-30, -170, z), near = sm(9, 20, Math.abs(z)); c.set('#8c7650').lerp(C('#6f6f40'), sm(-.1, .4, f) * near).lerp(C(night ? '#565578' : '#8c8074'), far * .8).multiplyScalar(1 + fbm(x * .6, z * .6, 2) * .14); if (Math.abs(z) < 10) c.lerp(C('#a88f66'), .7); return near * f * 1.6 + far * (6 + 52 * Math.max(0, fbm(x * .011 + 7, z * .014, 5) + .32)) })
  const n = Math.max(1, D.systems.length), w = Math.min(44, 112 / n), g = Math.min(1, w / 27), X = (i) => 63 - w * (i + .5), Y = 7, marks = []
  // the line: steel ends, a glass run with the gas in it
  cyl(3, 3, 60, 93, Y, 0, '#f0b42c', 0, Q, { roughness: .4 })
  const glass = new T.MeshPhysicalMaterial({ color: '#cfe3ff', transparent: true, opacity: .3, roughness: .08, metalness: 0, depthWrite: false })
  D.systems.forEach((s, i) => {
    const x = X(i), live = s.stage >= 8, a = x + w / 2, on = live ? '#58b8f5' : null
    const t = K.add(new T.CylinderGeometry(3, 3, w - 1.6, 40, 1, true), glass, x, Y, 0, 0, 0, Q); t.castShadow = false
    if (on) { cyl(2.3, 2.3, w - 1.8, x, Y, 0, on, 0, Q, { ...K.glow('#1c8fe8', .85), roughness: .3 }); lamp(x - w * .25, Y + 2, 9, '#49b9ff', 260, 40); lamp(x + w * .25, Y + 2, 9, '#49b9ff', 260, 40) } else for (let k = 0; k < Math.floor(w / 6); k++) cyl(.09, .09, 5.4, a - 3 - k * 6, Y, 0, '#8894a8', 0, 0)
    for (const e of [a - .4, x - w / 2 + .4]) cyl(3.9, 3.9, .9, e, Y, 0, '#e6ebf1', 0, Q, { metalness: .5, roughness: .35 })
    // the gate and its eight lamps
    const c = live ? '#dfe7ee' : '#c4ccd6'; for (const d of [-1, 1]) { box(1.5, 23, 1.5, x + d * 9 * g, 0, -5, c); box(3.4 * g, 1.4, 3.4, x + d * 9 * g, 0, -5, '#a9a496') } box(21.4 * g, 2.2, 2.2, x, 22, -5, c); box(19.6 * g, 3.6, .7, x, 18.6, -4.6, '#1b2236')
    for (let k = 0; k < 8; k++) { const lit = k < s.stage, col = k < s.stage - 1 || live ? '#3ddc84' : '#ffb02e'; cyl(.82 * g, .82 * g, .5, x + (8 - k * 2.28) * g, 20.4, -4, lit ? col : '#3a435c', Q, 0, lit ? K.glow(col, 1.1) : {}) } lamp(x, 19, 3, live ? '#5fe39a' : '#ffbe6a', 260, 32)
    // a closed valve stands before the first system that is not under gas
    if (!live) { K.add(new T.SphereGeometry(4.1, 32, 22), std('#c9402f', { roughness: .4, ...K.glow('#c9402f', .12) }), a - 4.6, Y, 0); cyl(.7, .7, 5, a - 4.6, Y + 5.4, 0, '#aeb8c2'); K.add(new T.TorusGeometry(2.9, .34, 12, 36), std('#e2574a', K.glow('#e2574a', .2)), a - 4.6, Y + 8, 0, Q) }
    for (const d of [-.28, .28]) box(2.4, Y - 3, 3.4, x + d * w, 0, 0, '#b9b4a6')
    marks.push({ code: s.code, at: K.at(x, 25, -5), foot: K.at(x, 1.5, 4), a: K.at(a, Y, 0)[0], b: K.at(x - w / 2, Y, 0)[0] })
  })
  // the station of the consumer and its flare
  const fx = 63 - w * n - 14; cyl(3, 3, 14, fx + 11, Y, 0, '#f0b42c', 0, Q, { roughness: .4 }); K.tube([[fx + 5, Y, 0], [fx + 1, Y, 0], [fx, Y + 3, 0], [fx, 40, 0]], 1.5, '#d7dde4'); cyl(2.2, 1.6, 3, fx, 41, 0, '#8f99a5'); for (const y of [14, 24, 34]) cyl(1.75, 1.75, 2.4, fx, y, 0, '#d2452f'); for (const [dx, dz] of [[9, 5], [-9, 5], [0, -10]]) { const g = new T.BufferGeometry().setFromPoints([new T.Vector3(fx, 34, 0), new T.Vector3(fx + dx * 1.6, 0, dz * 1.6)]); K.S.add(new T.Line(g, new T.LineBasicMaterial({ color: '#aeb8c6', transparent: true, opacity: .6 }))) }
  if (D.systems.length && D.systems.every((s) => s.stage >= 8)) { for (const [r2, h, c, k] of [[2.6, 15, '#ff7a1a', 3], [1.8, 11, '#ffc04a', 5], [1, 7, '#fff3c4', 7]]) K.add(new T.ConeGeometry(r2, h, 24), std(c, { ...K.glow(c, k), transparent: true, opacity: .8 }), fx, 42 + h / 2, 0); lamp(fx, 50, 6, '#ff9a3d', 3000, 120) } else { const f = K.ghosted(K.add(new T.ConeGeometry(2.6, 14, 14), std('#fff'), fx, 50, 0)); f.scale.x = .9 }
  marks.flare = K.at(fx, 58, 0)
  box(20, 9, 12, fx - 2, 0, -24, '#cfc7b7'); box(21, 1, 13, fx - 2, 9, -24, '#66504f'); for (let i = 0; i < 5; i++) box(2.2, 2, .3, fx - 9 + i * 3.6, 4.6, -17.9, '#ffd790', K.glow('#ffb347', 1.1)); lamp(fx, 7, -12, '#ffb45a', 420, 34)
  const spots = []; for (let i = 0; i < 2400; i++) { const x = (R() - .5) * 340, z = 34 - R() * 170; if (Math.abs(z) < 13 || (z > 13 && R() < .75)) continue; const f = fbm(x * .05, z * .05, 4); if (f < .1) continue; const far = sm(-30, -170, z); spots.push([x, sm(9, 20, Math.abs(z)) * f * 1.6 + far * (6 + 52 * Math.max(0, fbm(x * .011 + 7, z * .014, 5) + .32)), z, .7 + R() * 1.3]) } K.trees(spots)
  K.sun([-80, 60, 90], .9, 130); K.shoot(); return { marks: [...marks], flare: marks.flare }
}
