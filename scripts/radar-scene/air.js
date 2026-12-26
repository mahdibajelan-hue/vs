// The country from the air at dusk: hills worn down by simulated rain, the sea, survey contour lines and town lights.
import * as T from 'three'
let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647
const G = Array.from({ length: 256 }, () => { const a = R() * 6.2832; return [Math.cos(a), Math.sin(a)] }), P = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [P[i], P[j]] = [P[j], P[i]] }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, d = (a, b) => { const g = G[P[(P[(i + a) & 255] + j + b) & 255]]; return g[0] * (u - a) + g[1] * (v - b) }, p = fade(u), q = fade(v); return ((d(0, 0) * (1 - p) + d(1, 0) * p) * (1 - q) + (d(0, 1) * (1 - p) + d(1, 1) * p) * q) * 1.5 }
// every octave is turned, so no straight edges of the noise grid show in the hills
const turn = (x, y) => [x * 1.62 - y * 1.21 + 5.3, x * 1.21 + y * 1.62 + 1.7]
const fbm = (x, y, o) => { let s = 0, a = 1; while (o--) { s += noise(x, y) * a; a *= .47; [x, y] = turn(x, y) } return s }
const ridge = (x, y) => { let s = 0, a = 1, w = 1; for (let o = 0; o < 7; o++) { let r = 1 - Math.abs(noise(x, y)) * 1.35; r = Math.max(0, r) ** 2 * w; w = Math.min(1, r * 1.5); s += r * a; a *= .44; [x, y] = turn(x, y) } return s }
const NX = 1400, NZ = 1000, SX = 940, SZ = 672, wx = (i) => (i / (NX - 1) - .5) * SX, wz = (j) => (j / (NZ - 1) - .5) * SZ
const H = new Float32Array(NX * NZ)
const shape = (x, z) => { const c = x + 92 + 58 * fbm(z * .0062 + 4, 2.3, 5) + 10 * fbm(z * .03, x * .03, 4), k = sm(-26, 74, c), inland = sm(10, 200, c), wide = .62 + .5 * fbm(x * .0042 + 1, z * .0042 + 8, 3); return -7 + k * (9.5 + 5 * fbm(x * .012, z * .012, 5) * inland + 40 * ridge(x * .0056 + z * .0018 + 7.3, z * .0066 - x * .0012 + 2.2) * inland * Math.max(.12, wide)) }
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
      v = Math.sqrt(Math.max(.01, v * v - dh * 3)); w *= .985; x = nx; y = ny; if (p.h < -.5) break
    }
  }
}
window.air = (W, HH, drops, day = false) => {
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] = shape(wx(i), wz(j))
  rain(drops)
  const hgt = (x, z) => at((x / SX + .5) * (NX - 1), (z / SZ + .5) * (NZ - 1)).h
  const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, HH); document.body.replaceChildren(r.domElement); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = day ? 1.05 : 1.02
  const S = new T.Scene(); S.background = new T.Color(day ? '#7fb2c9' : '#1d2d52'); S.fog = new T.Fog(day ? '#cfe0e6' : '#4a4f74', 380, day ? 1300 : 1000)
  const cam = new T.PerspectiveCamera(34, W / HH, 1, 3000); cam.position.set(0, 380, 250); cam.lookAt(0, 0, -20)
  const g = new T.PlaneGeometry(SX, SZ, NX - 1, NZ - 1); g.rotateX(-Math.PI / 2); const A = g.attributes.position, C = new Float32Array(A.count * 3), q = new T.Color(), c = (h) => new T.Color(h), low = c(day ? '#7d9457' : '#5a6a5c'), dry = c(day ? '#b3a172' : '#80707a'), top = c(day ? '#cdbfa4' : '#a58c8c'), rock = c(day ? '#8d7b68' : '#5c526a'), sand = c(day ? '#dccba0' : '#a08d84'), deep = c(day ? '#3d7f9b' : '#1b3560')
  for (let k = 0; k < A.count; k++) { A.setY(k, H[k]) } g.computeVertexNormals(); const N = g.attributes.normal
  for (let k = 0; k < A.count; k++) { const x = A.getX(k), z = A.getZ(k), h = H[k], m = fbm(x * .05, z * .05, 4) * .5; q.copy(low).lerp(dry, sm(5, 20, h + m * 14)).lerp(top, sm(26, 52, h + m * 10)).lerp(rock, sm(.16, .5, 1 - N.getY(k)) * .75).lerp(sand, 1 - sm(.4, 2.2, h)); if (h < 0) q.lerp(deep, sm(0, -5, h)); q.multiplyScalar(1 + m * .22); C.set([q.r, q.g, q.b], k * 3) }
  g.setAttribute('color', new T.Float32BufferAttribute(C, 3))
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat e=wp.y/4.;float fw=fwidth(e);float ln=1.-smoothstep(.4,1.4,abs(fract(e+.5)-.5)/max(fw,.0001));ln*=(1.-smoothstep(.14,.34,fw))*smoothstep(.6,2.,wp.y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.74,.9),ln*.2);') }
  const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; S.add(o)
  const sea = new T.Mesh(new T.PlaneGeometry(2400, 1800).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: day ? '#3f8fae' : '#1f3f6c', roughness: .42, transparent: true, opacity: .84 })); sea.receiveShadow = true; S.add(sea)
  S.add(new T.HemisphereLight(day ? '#cfe3f5' : '#8fa6dc', day ? '#8a8266' : '#4a4560', 1.7))
  // a low sun of real width: several lamps side by side, so shadows are sharp at the foot and soft at the end
  const K = 7; for (let i = 0; i < K; i++) { const a = (i / (K - 1) - .5) * .34, sun = new T.DirectionalLight(day ? '#fff1d8' : '#ffb07c', 3.3 / K); sun.position.set(-330 * Math.cos(a) - 60 * Math.sin(a), 176 + (i % 3 - 1) * 16, -80 * Math.cos(a) + 330 * Math.sin(a)); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -500, right: 500, top: 400, bottom: -400, near: 1, far: 1200 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .8; sun.shadow.radius = 3; S.add(sun) }
  const glow = (stops) => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), d = x.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([p, v]) => d.addColorStop(p, v)); x.fillStyle = d; x.fillRect(0, 0, 128, 128); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return t }
  const lamp = glow([[0, 'rgba(255,240,205,1)'], [.12, 'rgba(255,196,104,.85)'], [.35, 'rgba(255,140,40,.22)'], [1, 'rgba(255,110,20,0)']]), haze = glow([[0, 'rgba(255,150,60,.5)'], [.5, 'rgba(255,120,40,.14)'], [1, 'rgba(255,100,30,0)']])
  const spot = (map, x, z, w, op) => { const p = new T.Sprite(new T.SpriteMaterial({ map, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, fog: false, toneMapped: false, opacity: op })); p.position.set(x, Math.max(0, hgt(x, z)) + .8, z); p.scale.setScalar(w); S.add(p) }
  const towns = []; for (let t = 0; t < 4000 && towns.length < 11; t++) { const x = -120 + R() * 460, z = -230 + R() * 370, h = hgt(x, z); if (h < 2 || h > 13 || Math.abs(hgt(x + 6, z) - hgt(x - 6, z)) + Math.abs(hgt(x, z + 6) - hgt(x, z - 6)) > 5 || towns.some((o) => Math.hypot(o[0] - x, o[1] - z) < 62)) continue; towns.push([x, z]) }
  if (!day) for (const [x, z] of towns) { const big = .6 + R() * .9, a = R() * 3.14; spot(haze, x, z, 34 * big, .5); const lit = (u, v, w) => { const X = x + u * Math.cos(a) - v * Math.sin(a), Z = z + (u * Math.sin(a) + v * Math.cos(a)) * .9; if (hgt(X, Z) > 1) spot(lamp, X, Z, w, .55 + R() * .45) }
    for (let s = -3; s <= 3; s++) { const len = (10 - Math.abs(s) * 1.7) * big; for (let u = -len; u <= len; u += 1.7 + R() * 1.6) { if (R() < .8) lit(u, s * 2.5 * big + (R() - .5) * .5, 1 + R() * 1.1); if (R() < .4) lit(s * 3 * big, u * .7, 1 + R() * .9) } } }
  r.render(S, cam); return towns.length
}
