// The valley of the ten gates: a road winding up a valley to a snowy pass, worn by simulated rain, in daylight and at dusk.
// Prints where the road and the gates stand in the picture (parts of its width and height), for the page to draw on.
import * as T from 'three'
let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647
const G = Array.from({ length: 256 }, () => { const a = R() * 6.2832; return [Math.cos(a), Math.sin(a)] }), P = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [P[i], P[j]] = [P[j], P[i]] }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, d = (a, b) => { const g = G[P[(P[(i + a) & 255] + j + b) & 255]]; return g[0] * (u - a) + g[1] * (v - b) }, p = fade(u), q = fade(v); return ((d(0, 0) * (1 - p) + d(1, 0) * p) * (1 - q) + (d(0, 1) * (1 - p) + d(1, 1) * p) * q) * 1.5 }
// every octave is turned, so no straight edges of the noise grid show in the hills
const turn = (x, y) => [x * 1.62 - y * 1.21 + 5.3, x * 1.21 + y * 1.62 + 1.7]
const fbm = (x, y, o) => { let s = 0, a = 1; while (o--) { s += noise(x, y) * a; a *= .47; [x, y] = turn(x, y) } return s }
const ridge = (x, y) => { let s = 0, a = 1, w = 1; for (let o = 0; o < 7; o++) { let r = 1 - Math.abs(noise(x, y)) * 1.35; r = Math.max(0, r) ** 2 * w; w = Math.min(1, r * 1.5); s += r * a; a *= .44; [x, y] = turn(x, y) } return s }
const NX = 1300, NZ = 1100, SX = 520, SZ = 440, Z0 = -120, wx = (i) => (i / (NX - 1) - .5) * SX, wz = (j) => (j / (NZ - 1) - .5) * SZ + Z0
const H = new Float32Array(NX * NZ)
const at = (x, y) => { const i = Math.min(NX - 2, Math.max(0, x | 0)), j = Math.min(NZ - 2, Math.max(0, y | 0)), u = x - i, v = y - j, k = j * NX + i, a = H[k], b = H[k + 1], c = H[k + NX], d = H[k + NX + 1]; return { h: (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v, gx: (b - a) * (1 - v) + (d - c) * v, gy: (c - a) * (1 - u) + (d - b) * u } }
const put = (x, y, q) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * NX + i; H[k] += q * (1 - u) * (1 - v); H[k + 1] += q * u * (1 - v); H[k + NX] += q * (1 - u) * v; H[k + NX + 1] += q * u * v }
function rain(n) {
  const B = []; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const w = 3.4 - Math.hypot(a, b); if (w > 0) B.push([a, b, w]) } const bs = B.reduce((s, b) => s + b[2], 0)
  while (n--) {
    let x = 4 + R() * (NX - 9), y = 4 + R() * (NZ - 9), dx = 0, dy = 0, v = 1, w = 1, s = 0
    for (let t = 0; t < 70; t++) {
      const p = at(x, y); dx = dx * .08 - p.gx * .92; dy = dy * .08 - p.gy * .92; const l = Math.hypot(dx, dy); if (l < 1e-6) break; dx /= l; dy /= l
      const nx = x + dx, ny = y + dy; if (nx < 4 || ny < 4 || nx > NX - 5 || ny > NZ - 5) break
      const dh = at(nx, ny).h - p.h, cap = Math.max(-dh, .004) * v * w * 5
      if (s > cap || dh > 0) { const q = dh > 0 ? Math.min(dh, s) : (s - cap) * .3; s -= q; put(x, y, q) } else { const q = Math.min((cap - s) * .28, -dh); s += q; const i = x | 0, j = y | 0; for (const [a, b, c] of B) H[(j + b) * NX + i + a] -= q * c / bs }
      v = Math.sqrt(Math.max(.01, v * v - dh * 3)); w *= .985; x = nx; y = ny; 
    }
  }
}

const way = new T.CatmullRomCurve3([[168, 62], [118, 50], [56, 42], [-6, 48], [-66, 44], [-112, 22], [-110, -12], [-64, -28], [-8, -24], [44, -36], [62, -64], [26, -88], [-34, -90], [-84, -104], [-92, -134], [-50, -154], [-14, -176], [-22, -206]].map(([x, z]) => new T.Vector3(x, 0, z)), false, 'centripetal')
const RD = way.getSpacedPoints(900), rise = (t) => 3 + 46 * Math.pow(t, 1.35)
RD.forEach((p, i) => { p.y = rise(i / 900) })
const near = new Float32Array(NX * NZ).fill(1e9), lift = new Float32Array(NX * NZ)
RD.forEach((p) => { const ci = Math.round((p.x / SX + .5) * (NX - 1)), cj = Math.round(((p.z - Z0) / SZ + .5) * (NZ - 1)), r = 110; for (let j = Math.max(0, cj - r); j <= Math.min(NZ - 1, cj + r); j += 1) for (let i = Math.max(0, ci - r); i <= Math.min(NX - 1, ci + r); i++) { const d = (wx(i) - p.x) ** 2 + (wz(j) - p.z) ** 2, k = j * NX + i; if (d < near[k]) { near[k] = d; lift[k] = p.y } } })
const shape = (x, z, d, y) => { const back = sm(20, -300, z), side = sm(70, 230, Math.abs(x + 8)), base = 3 + 40 * back; return base + 9 * fbm(x * .013, z * .013, 5) + (12 + 40 * back * back + 44 * side) * sm(-336, -262, z) * sm(258, 205, Math.abs(x)) * ridge(x * .0085 + 4.3, z * .0085 + 1.2) * (.25 + .75 * Math.max(side, sm(-120, -270, z))) }
window.make = (mode, W, HH, drops) => {
  const night = mode === 'night'
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] = shape(wx(i), wz(j))
  rain(drops)
  for (let k = 0; k < NX * NZ; k++) { const d = Math.sqrt(near[k]); if (d < 40) H[k] = lift[k] + (H[k] - lift[k]) * sm(3.4, 34, d) }
  const hgt = (x, z) => at((x / SX + .5) * (NX - 1), ((z - Z0) / SZ + .5) * (NZ - 1)).h
  const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, HH); document.body.replaceChildren(r.domElement); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = night ? 1.12 : .98
  const S = new T.Scene(), sky = document.createElement('canvas'); sky.width = 4; sky.height = 512; const q = sky.getContext('2d'), gr = q.createLinearGradient(0, 0, 0, 512); (night ? ['#0a1428', '#1b2f55', '#6a5a78', '#d98a62'] : ['#6fb0dd', '#a5d0ea', '#dcebf0', '#f6ecd9']).forEach((c, i) => gr.addColorStop([0, .1, .19, .27][i], c)); q.fillStyle = gr; q.fillRect(0, 0, 4, 512); const st = new T.CanvasTexture(sky); st.colorSpace = T.SRGBColorSpace; S.background = st
  S.fog = new T.Fog(night ? '#4b4a6b' : '#c3d9e4', 190, night ? 560 : 640)
  const cam = new T.PerspectiveCamera(39, W / HH, 1, 1500); cam.position.set(2, 128, 214); cam.lookAt(2, 30, -62); cam.updateMatrixWorld()
  const g = new T.PlaneGeometry(SX, SZ, NX - 1, NZ - 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, Z0); const A = g.attributes.position; for (let k = 0; k < A.count; k++) A.setY(k, H[k]); g.computeVertexNormals()
  const N = g.attributes.normal, C = new Float32Array(A.count * 3), o = new T.Color(), c = (h) => new T.Color(h), meadow = c('#7f9150'), grass = c('#5f7d43'), wood = c('#38553a'), dry = c('#a89468'), rock = c('#7d7168'), dark = c('#57504e'), snow = c('#f3f6fb'), road = c('#d9cbab'), verge = c('#a89a72')
  const wild = new Float32Array(A.count)
  for (let k = 0; k < A.count; k++) { const x = A.getX(k), z = A.getZ(k), h = H[k], n = fbm(x * .03, z * .03, 4), f = fbm(x * .4, z * .4, 3), steep = 1 - N.getY(k), d = Math.sqrt(near[k]); o.copy(meadow).lerp(grass, sm(-.3, .4, n)).lerp(dry, sm(.15, .7, fbm(x * .02 + 9, z * .02, 3)) * .6).lerp(wood, sm(.0, .45, n) * .35); o.lerp(c('#8a8268').lerp(rock, .5 + f * .4), sm(46, 74, h + n * 12) * .8); o.lerp(rock.clone().lerp(dark, sm(-.5, .5, fbm(x * .12, z * .12 + h * .05, 3))), sm(.14, .36, steep) * .92); o.lerp(snow, sm(66, 76, h + n * 14 - steep * 26)); o.multiplyScalar(1 + f * .13); o.lerp(verge, sm(4.4, 2.4, d) * .8).lerp(road, sm(2.5, 1.9, d)); wild[k] = d > 6.5 && steep < .2 && h < 66 + n * 14 ? sm(-.12, .5, n + f * .18) : 0; C.set([o.r, o.g, o.b], k * 3) }
  g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); const land = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); land.castShadow = land.receiveShadow = true; S.add(land)
  // a wood of real trees, thick in the hollows and thin on the meadows
  const pts = []; for (let t = 0; t < 420000 && pts.length < 30000; t++) { const i = (R() * NX) | 0, j = (R() * NZ) | 0, k = j * NX + i; if (wz(j) > 100 || R() > wild[k] * .55 + .002) continue; if (wild[k] === 0) continue; pts.push([wx(i), H[k], wz(j)]) }
  const cone = new T.ConeGeometry(.8, 3.2, 7); cone.translate(0, 1.7, 0); const crown = new T.IcosahedronGeometry(1.05, 1); { const q = crown.attributes.position; for (let i = 0; i < q.count; i++) q.setXYZ(i, q.getX(i) * (.9 + .25 * noise(q.getY(i) * 3, i)), q.getY(i) * .95 + 1.25, q.getZ(i) * (.9 + .25 * noise(i, q.getX(i) * 3))); crown.computeVertexNormals() }
  const wood2 = [], fir = []; pts.forEach((p) => (noise(p[0] * .025 + 40, p[2] * .025) + R() * .5 - (p[1] - 20) * .012 > .28 ? wood2 : fir).push(p))
  const M = new T.Object3D(), plant = (geo, list, tones) => { const trees = new T.InstancedMesh(geo, new T.MeshStandardMaterial({ roughness: 1 }), list.length); list.forEach(([x, y, z], i) => { const s = .75 + R() * .85; M.position.set(x, y - .2, z); M.scale.set(s * (.8 + R() * .4), s * (.85 + R() * .5), s * (.8 + R() * .4)); M.rotation.set((R() - .5) * .1, R() * 6, (R() - .5) * .1); M.updateMatrix(); trees.setMatrixAt(i, M.matrix); trees.setColorAt(i, c(tones[(R() * tones.length) | 0]).multiplyScalar(.85 + R() * .35)) }); trees.castShadow = trees.receiveShadow = true; S.add(trees) }
  plant(cone, fir, ['#3d6340', '#4a7145', '#577c48', '#43694c']); plant(crown, wood2, ['#6d8f45', '#7f9c4c', '#8fa552', '#5f8443', '#a3a653'])
  // the low sun has a real width: several lamps side by side
  S.add(new T.HemisphereLight(night ? '#7d92cc' : '#bcd8f2', night ? '#3a3450' : '#78735a', night ? 1.7 : 1.55)); const K = 5; for (let i = 0; i < K; i++) { const a = (i / (K - 1) - .5) * .2, L = new T.DirectionalLight(night ? '#ff9d5e' : '#fff0d4', (night ? 3.1 : 3.4) / K); L.position.set(-300 * Math.cos(a) - 40 * Math.sin(a), night ? 118 : 215, -90 * Math.cos(a) + 300 * Math.sin(a)); L.castShadow = true; L.shadow.mapSize.set(3072, 3072); Object.assign(L.shadow.camera, { left: -290, right: 290, top: 260, bottom: -260, near: 1, far: 900 }); L.shadow.bias = -.0005; L.shadow.normalBias = .5; L.shadow.radius = 2.4; S.add(L) }
  if (night) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), d = x.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, 'rgba(255,226,170,1)'); d.addColorStop(.14, 'rgba(255,190,100,.7)'); d.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = d; x.fillRect(0, 0, 64, 64); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; for (let i = 14; i < 890; i += 17) { const p = RD[i], u = way.getTangentAt(i / 900), s = i % 2 ? 1 : -1, w = new T.Sprite(new T.SpriteMaterial({ map: t, blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: .8 })); w.position.set(p.x - u.z * 3 * s, p.y + 2.2, p.z + u.x * 3 * s); w.scale.setScalar(3.4); S.add(w) } }
  // ten stone gates over the road, turned a little to the viewer so that each one is read as a gate; their lights are drawn by the page
  const first = .075, last = .965, UP = 10.5, HALF = 4.6, stone = new T.MeshStandardMaterial({ color: night ? '#c9bfb6' : '#efe9dd', roughness: .85 }), sites = Array.from({ length: 10 }, (_, i) => { const t = first + (last - first) * (i + 1) / 10, p = RD[Math.round(t * 900)], u = way.getTangentAt(t); let n = new T.Vector2(-u.z, u.x); if (n.x < 0) n.negate(); n.multiplyScalar(.62).add(new T.Vector2(.78, 0)).normalize(); return { p, n } })
  sites.forEach(({ p, n }) => { const G2 = new T.Group(); G2.position.copy(p); G2.rotation.y = -Math.atan2(n.y, n.x); const box = (w, h, d, x, y) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), stone); b.position.set(x, y, 0); b.castShadow = b.receiveShadow = true; G2.add(b) }; for (const q2 of [-1, 1]) { box(1.5, UP + 6, 1.7, q2 * HALF, UP / 2 - 3); box(2.1, .8, 2.3, q2 * HALF, .4); box(2, .55, 2.2, q2 * HALF, UP + .2) } box(HALF * 2 + 3.2, 1.35, 1.9, 0, UP - 1); S.add(G2) })
  r.render(S, cam)
  const v = new T.Vector3(), on = (x, y, z) => { v.set(x, y, z).project(cam); return [+((v.x + 1) / 2).toFixed(4), +((1 - v.y) / 2).toFixed(4)] }
  const gates = sites.map(({ p, n }) => { const q2 = (k, y) => on(p.x + n.x * HALF * k, p.y + y, p.z + n.y * HALF * k); return { at: on(p.x, p.y, p.z), a: q2(-.83, .2), b: q2(.83, .2), ta: q2(-.83, UP - 1.7), tb: q2(.83, UP - 1.7), top: q2(0, UP + .5) } })
  const road2 = Array.from({ length: 181 }, (_, i) => { const p = RD[Math.round((first + (last - first) * i / 180) * 900)]; return on(p.x, p.y + .3, p.z) })
  return JSON.stringify({ gates, road: road2 })
}
