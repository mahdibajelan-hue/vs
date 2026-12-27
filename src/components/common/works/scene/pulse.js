// The health centre: the project's heart in the middle, its six areas as blood samples filled to their score, and along the front the pulse of the index, one beat for every snapshot.
import { stage, T, C, sm, R, Q } from './kit.js'
export function pulse(mode, G, D) {
  const K = stage(mode, G, { eye: [0, 27, 196], at: [0, 24, 0], fov: 25, night: '#1d1624', day: '#efe6e4', fog: [210, 460] }), { std, box, cyl, lamp, night, add } = K
  const COL = (s) => (s >= 80 ? '#2fdc8b' : s >= 65 ? '#ffd24a' : s >= 45 ? '#ff9a3d' : '#ff4a55'), hue = COL(D.index)
  K.backdrop(night ? [[0, '#140f1b'], [.55, '#33203c'], [1, '#8a3d5c']] : [[0, '#e6d8d6'], [.6, '#f6ebe7'], [1, '#ffffff']], 62, 190, -170)
  // the floor is the paper of a heart trace
  { const c = new OffscreenCanvas(2048, 1024), g = c.getContext('2d'); g.fillStyle = night ? '#2a1f33' : '#fbeeea'; g.fillRect(0, 0, 2048, 1024); for (let i = 0; i <= 2048; i += 16) { g.fillStyle = night ? (i % 80 ? '#6d4870' : '#c27497') : (i % 80 ? '#f4d3cc' : '#e59c93'); const w = i % 80 ? 1.4 : 2.6; g.fillRect(i, 0, w, 1024); if (i <= 1024) g.fillRect(0, i, 2048, w) } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(2, 2); const m = add(new T.PlaneGeometry(560, 280), new T.MeshStandardMaterial({ map: t, roughness: .55, metalness: night ? .25 : 0 }), 0, 0, -60, -Q); m.castShadow = false }
  // the heart: a true heart surface, found along every direction from its middle
  const f = (x, y, z) => (x * x + 2.25 * y * y + z * z - 1) ** 3 - x * x * z ** 3 - .1125 * y * y * z ** 3, heart = new T.SphereGeometry(1, 180, 130), p = heart.attributes.position
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getY(i), y = p.getZ(i); let a = 0, b = 2; for (let k = 0; k < 26; k++) { const m = (a + b) / 2; if (f(x * m, y * m, z * m) < 0) a = m; else b = m } p.setXYZ(i, x * a, z * a, y * a) } heart.computeVertexNormals()
  const HY = 19.5, HS = 12
  { // glass, filled to the index like the samples, with the lines of a scan around it
    let lo = 9, hi = -9; for (let i = 0; i < p.count; i++) { lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)) }
    const cut = D.index
    const level = lo + (hi - lo) * cut / 100, liq = heart.clone(), q = liq.attributes.position; for (let i = 0; i < q.count; i++) { const y = q.getY(i) * .955, k = y > level ? 0 : .955; q.setXYZ(i, q.getX(i) * k, Math.min(level, y), q.getZ(i) * k) }; liq.computeVertexNormals()
    const L = add(liq, new T.MeshPhysicalMaterial({ color: hue, emissive: hue, emissiveIntensity: night ? .55 : .15, roughness: .2, clearcoat: 1, side: T.DoubleSide }), 0, HY, 0, 0, -.28); L.scale.setScalar(HS); L.castShadow = false
    const m = add(heart, new T.MeshPhysicalMaterial({ color: night ? '#ffd9e2' : '#ffffff', transparent: true, opacity: night ? .17 : .3, roughness: .05, clearcoat: 1, depthWrite: false }), 0, HY, 0, 0, -.28); m.scale.setScalar(HS); m.castShadow = false
    for (let k = 1; k < 26; k++) { const y = lo + (hi - lo) * k / 26, V = [], ix = heart.index, tri = [new T.Vector3(), new T.Vector3(), new T.Vector3()]; for (let i = 0; i < ix.count; i += 3) { tri.forEach((v, j) => v.fromBufferAttribute(p, ix.getX(i + j))); const c = []; for (let j = 0; j < 3; j++) { const a = tri[j], b = tri[(j + 1) % 3]; if ((a.y - y) * (b.y - y) < 0) c.push(a.clone().lerp(b, (y - a.y) / (b.y - a.y))) } if (c.length === 2) V.push(c[0].x, c[0].y, c[0].z, c[1].x, c[1].y, c[1].z) } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(V, 3)); m.add(new T.LineSegments(g, new T.LineBasicMaterial({ color: y <= level ? '#ffffff' : hue, transparent: true, opacity: y <= level ? .4 : night ? .8 : .6 }))) }
    const e = add(heart, new T.MeshBasicMaterial({ color: hue, transparent: true, opacity: night ? .07 : .04, side: T.BackSide, depthWrite: false }), 0, HY, 0, 0, -.32); e.scale.setScalar(HS * 1.14); e.castShadow = false; lamp(0, HY, 26, hue, 500, 60); lamp(0, 8, 14, hue, 500, 40) }
  cyl(11, 13, 2.2, 0, 1.1, 0, night ? '#4a3b55' : '#e7dcd8', 0, 0, { metalness: .4, roughness: .3 }); cyl(8.6, 8.6, .5, 0, 2.4, 0, hue, 0, 0, K.glow(hue, 1.2)); cyl(.8, .8, 11, 0, 7, -2, '#c9ced3', 0, 0, { metalness: .8, roughness: .25 })
  // six samples, three on each side; a vessel joins each to the heart
  const xs = [88, 60, 34, -34, -60, -88], H = 22, RAD = 6.2
  const glass = new T.MeshPhysicalMaterial({ color: night ? '#dfe6ff' : '#ffffff', transparent: true, opacity: night ? .16 : .26, roughness: .04, clearcoat: 1, depthWrite: false, side: T.DoubleSide })
  const marks = D.domains.map((d, i) => {
    const x = xs[i], c = COL(d.score), h = Math.max(.6, (H - 3) * d.score / 100), s = Math.sign(x)
    cyl(RAD + 2, RAD + 2.6, 1.6, x, .8, 0, night ? '#4a3b55' : '#e7dcd8', 0, 0, { metalness: .4, roughness: .3 })
    const g = add(new T.CylinderGeometry(RAD, RAD, H, 56, 1, true), glass, x, 1.6 + H / 2, 0); g.castShadow = false
    for (const y of [1.8, 1.6 + H]) { const m = add(new T.TorusGeometry(RAD, .28, 12, 70), std('#f3f6ff', { transparent: true, opacity: .8, roughness: .1 }), x, y, 0, Q); m.castShadow = false }
    cyl(RAD + .7, RAD + .7, 3.6, x, H + 3.6, 0, c, 0, 0, { roughness: .45, ...K.glow(c, .25) }); cyl(RAD + .74, RAD + .74, .5, x, H + 2.6, 0, '#ffffff')
    // the sample itself, up to the score, with a lit surface
    const liq = add(new T.CylinderGeometry(RAD - .5, RAD - .5, h, 56), new T.MeshPhysicalMaterial({ color: c, emissive: c, emissiveIntensity: night ? .5 : .12, roughness: .2, clearcoat: 1 }), x, 2 + h / 2, 0); liq.castShadow = false
    add(new T.CylinderGeometry(RAD - .5, RAD - .5, .3, 56), std('#fff', { emissive: c, emissiveIntensity: night ? 1.6 : .4, color: c }), x, 2 + h, 0).castShadow = false; lamp(x, 4 + h, 11, c, 420, 26)
    for (let k = 0; k < 12; k++) { const m = add(new T.SphereGeometry(.18 + R() * .3, 12, 8), std('#fff', { transparent: true, opacity: .55 }), x + (R() - .5) * 8, 2.5 + R() * h * .9, RAD - .9); m.castShadow = false }
    // the scale, every ten, and where the sample should reach
    for (let k = 1; k < 10; k++) { const m = add(new T.TorusGeometry(RAD + .05, k === 8 ? .24 : .09, 8, 40, k % 5 && k !== 8 ? .8 : 1.7), k === 8 ? std('#35e08c', K.glow('#35e08c', 1.6)) : std(night ? '#cdd3ea' : '#6d6470'), x, 2 + (H - 3) * k / 10, 0, Q, 0, -Math.PI / 2 - (k % 5 && k !== 8 ? .4 : .85) + Math.PI); m.castShadow = false }
    // the vessel
    { const y0 = H + 5.4, o = i < 3 ? i : 5 - i, P = [[x, y0, 0], [x, y0 + 3 + (2 - o), -2], [x - s * 6, y0 + 5 + (2 - o) * 1.6, -5], [s * 12, y0 + 2 + (2 - o) * 1.8, -7], [s * 5, HY + 9, -3], [s * 3, HY + 5, -1]]; K.tube(P, .78, C(c).lerp(C('#ffffff'), .12).getStyle(), { roughness: .3, ...K.glow(c, .3) }, 160) }
    return { key: d.key, at: K.at(x, 0, 9), top: K.at(x, H + 6, 0) }
  })
  // the pulse: one beat per snapshot, as high as its index; the last one is today
  { const n = Math.max(5, D.history.length), from = n - D.history.length, w = 208 / n, P = [[112, 1.2, 24]]; D.history.forEach((v, j) => { const i = j + from, x = 104 - w * i, a = 2.5 + v * .12; P.push([x, 1.2, 24], [x - w * .2, 1.2, 24], [x - w * .26, 2.6, 24], [x - w * .32, 1.2, 24], [x - w * .4, 1.2, 24], [x - w * .45, .5, 24], [x - w * .5, 1.2 + a, 24], [x - w * .55, .3, 24], [x - w * .6, 1.2, 24], [x - w * .72, 1.2, 24], [x - w * .78, 3.2, 24], [x - w * .84, 1.2, 24]) }); P.push([-112, 1.2, 24])
    const path = new T.CurvePath(); for (let i = 1; i < P.length; i++) path.add(new T.LineCurve3(new T.Vector3(...P[i - 1]), new T.Vector3(...P[i]))); for (let i = 1; i < P.length; i++) { const a = new T.Vector3(...P[i - 1]), b = new T.Vector3(...P[i]), l = a.distanceTo(b), m = add(new T.CylinderGeometry(.3, .3, l, 10), std('#fff', { color: night ? '#ff9db0' : '#d3263f', ...K.glow('#ff3b5c', 2.4) }), 0, 0, 0); m.position.copy(a).lerp(b, .5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()); add(new T.SphereGeometry(.3, 10, 8), m.material, b.x, b.y, b.z) } }
  K.sun([-90, 150, 120], .8); K.shoot(); return { marks, heart: K.at(0, 0, 14) }
}
