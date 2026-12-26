// The right-of-way of a pipeline across dry hills, the same view four times: land not touched, pipe welded on its skids, pipe
// lowered in the open trench, trench filled and the land restored. The page shows, on every stretch of the line, the picture of
// what has really been built there. Prints the edges of the strip in the picture, for the page to cut the pictures by.
import * as T from 'three'
let seed = 11; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647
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

const way = new T.CatmullRomCurve3([[-176, 50], [-118, 60], [-56, 46], [6, 54], [66, 50], [106, 26], [98, -8], [48, -24], [-12, -16], [-72, -30], [-100, -62], [-68, -94], [-8, -98], [44, -114], [58, -146], [24, -178], [-6, -206]].map(([x, z]) => new T.Vector3(x, 0, z)), false, 'centripetal')
const N1 = 1100, RD = way.getSpacedPoints(N1), rise = (t) => 3 + 40 * Math.pow(t, 1.3)
RD.forEach((p, i) => { p.y = rise(i / N1) })
const side = RD.map((_, i) => { const t = way.getTangentAt(i / N1); return new T.Vector2(-t.z, t.x) }) // to the right of the flow
const near = new Float32Array(NX * NZ).fill(1e9), lift = new Float32Array(NX * NZ)
RD.forEach((p) => { const ci = Math.round((p.x / SX + .5) * (NX - 1)), cj = Math.round(((p.z - Z0) / SZ + .5) * (NZ - 1)), r = 110; for (let j = Math.max(0, cj - r); j <= Math.min(NZ - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(NX - 1, ci + r); i++) { const d = (wx(i) - p.x) ** 2 + (wz(j) - p.z) ** 2, k = j * NX + i; if (d < near[k]) { near[k] = d; lift[k] = p.y } } })
const shape = (x, z) => { const back = sm(20, -300, z), sd = sm(80, 240, Math.abs(x + 8)); return 3 + 34 * back + 10 * fbm(x * .012, z * .012, 5) + (10 + 32 * back * back + 30 * sd) * sm(-336, -262, z) * sm(258, 205, Math.abs(x)) * ridge(x * .0078 + 9.1, z * .0078 + 6.4) * (.22 + .78 * Math.max(sd, sm(-130, -275, z))) }
const c = (h) => new T.Color(h)
/** a band along the line: `rows` = [across, up, colour] from left to right */
function band(rows, from, to, bump) {
  const V = [], C = [], I = [], w = rows.length, o = new T.Color()
  for (let i = from; i <= to; i++) rows.forEach(([a, u, col], q) => { const n = noise(i * .21, q * 1.7), e = noise(i * .7 + 9, q * 3.1); V.push(RD[i].x + side[i].x * (a + n * .18), RD[i].y + (typeof u === 'function' ? u(side[i].y) : u) + (bump ? e * bump * (q && q < w - 1) : 0), RD[i].z + side[i].y * (a + n * .18)); o.set(col).multiplyScalar(1 + e * .14 + n * .08); C.push(o.r, o.g, o.b); if (i < to && q < w - 1) { const k = (i - from) * w + q; I.push(k, k + 1, k + w, k + 1, k + w + 1, k + w) } })
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(V, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide })); m.castShadow = m.receiveShadow = true; return m
}
function tube(off, up, r, col) { const pts = RD.filter((_, i) => i % 4 === 0).map((p, k) => new T.Vector3(p.x + side[k * 4].x * off, p.y + up, p.z + side[k * 4].y * off)), m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 1600, r, 12), new T.MeshStandardMaterial({ color: col, roughness: .42, metalness: .15 })); m.castShadow = m.receiveShadow = true; return m }
function many(geo, mat, list) { const M = new T.Object3D(), m = new T.InstancedMesh(geo, mat, list.length); list.forEach(([i, a, u, turn2 = 0], k) => { const t = way.getTangentAt(Math.min(1, i / N1)); M.position.set(RD[i].x + side[i].x * a, RD[i].y + u, RD[i].z + side[i].y * a); M.rotation.set(0, Math.atan2(t.x, t.z) + turn2, 0); M.updateMatrix(); m.setMatrixAt(k, M.matrix) }); m.castShadow = m.receiveShadow = true; return m }
const every = (n, a, u) => Array.from({ length: Math.floor((N1 - 10) / n) }, (_, i) => [5 + i * n, a, u]), std = (col, o = {}) => new T.MeshStandardMaterial({ color: col, roughness: .8, ...o })
window.make = (mode, W, HH, drops) => {
  const night = mode === 'night'
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] = shape(wx(i), wz(j))
  rain(drops)
  for (let k = 0; k < NX * NZ; k++) { const d = Math.sqrt(near[k]); if (d < 46) H[k] = lift[k] + (H[k] - lift[k]) * sm(6.6, 40, d) }
  const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, HH); document.body.replaceChildren(r.domElement); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = night ? 1.1 : .96
  const S = new T.Scene(), sky = document.createElement('canvas'); sky.width = 4; sky.height = 512; const q = sky.getContext('2d'), gr = q.createLinearGradient(0, 0, 0, 512); (night ? ['#0a1428', '#22305a', '#7a5a72', '#e39a62'] : ['#5fa6d8', '#9ccbe8', '#dbeaf0', '#f8e8cd']).forEach((h, i) => gr.addColorStop([0, .1, .19, .27][i], h)); q.fillStyle = gr; q.fillRect(0, 0, 4, 512); const st = new T.CanvasTexture(sky); st.colorSpace = T.SRGBColorSpace; S.background = st
  S.fog = new T.Fog(night ? '#5a4a66' : '#cfdbe0', 190, night ? 570 : 640)
  const cam = new T.PerspectiveCamera(39, W / HH, 1, 1500); cam.position.set(2, 122, 208); cam.lookAt(2, 26, -58); cam.updateMatrixWorld()
  const g = new T.PlaneGeometry(SX, SZ, NX - 1, NZ - 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, Z0); const A = g.attributes.position; for (let k = 0; k < A.count; k++) A.setY(k, H[k]); g.computeVertexNormals()
  const N = g.attributes.normal, C = new Float32Array(A.count * 3), o = new T.Color(), straw = c('#c2a869'), wheat = c('#d3b878'), sage = c('#8d9159'), green = c('#66794a'), rock = c('#9a7a60'), dark = c('#5f4c44'), red = c('#a9785a'), snow = c('#f4f4f6'), wild = new Float32Array(A.count)
  for (let k = 0; k < A.count; k++) { const x = A.getX(k), z = A.getZ(k), h = H[k], n = fbm(x * .028, z * .028, 4), f = fbm(x * .4, z * .4, 3), steep = 1 - N.getY(k); o.copy(straw).lerp(wheat, sm(-.2, .5, fbm(x * .02 + 9, z * .02, 3))).lerp(sage, sm(.0, .5, n) * .8).lerp(green, sm(.28, .7, n) * .7); o.lerp(red, sm(40, 70, h + n * 12) * .55); o.lerp(rock.clone().lerp(dark, sm(-.5, .5, fbm(x * .12, z * .12 + h * .05, 3))), sm(.13, .36, steep) * .92); o.lerp(snow, sm(62, 74, h + n * 14 - steep * 26)); o.multiplyScalar(1 + f * .15); wild[k] = steep < .22 && h < 62 ? sm(-.1, .5, n + f * .2) : 0; C.set([o.r, o.g, o.b], k * 3) }
  g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); const land = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); land.castShadow = land.receiveShadow = true; S.add(land)
  // the strip is cut out of the land for the pictures of the work: the bands below take its place
  const cut = g.clone(), B = cut.attributes.position; for (let k = 0; k < B.count; k++) if (near[k] < 6.2 * 6.2) B.setY(k, H[k] - 4); const land2 = new T.Mesh(cut, land.material); land2.receiveShadow = land2.castShadow = true; S.add(land2)
  // shrubs all over, trees in the hollows
  const crown = new T.IcosahedronGeometry(1, 1); { const v = crown.attributes.position; for (let i = 0; i < v.count; i++) v.setXYZ(i, v.getX(i) * (.9 + .25 * noise(v.getY(i) * 3, i)), v.getY(i) * .9 + .9, v.getZ(i) * (.9 + .25 * noise(i, v.getX(i) * 3))); crown.computeVertexNormals() }
  const M = new T.Object3D(), grow = (count, tones, lo, hi, dens) => { const L = []; for (let t = 0; t < 500000 && L.length < count; t++) { const i = (R() * NX) | 0, j = (R() * NZ) | 0, k = j * NX + i; if (wz(j) > 100 || near[k] < 81 || R() > wild[k] * dens + .012) continue; if (H[k] > 58) continue; L.push([wx(i), H[k], wz(j)]) } const m = new T.InstancedMesh(crown, std('#fff', { roughness: 1 }), L.length); L.forEach(([x, y, z], i) => { const s = lo + R() * (hi - lo); M.position.set(x, y - .15, z); M.scale.set(s * (.8 + R() * .5), s * (.7 + R() * .5), s * (.8 + R() * .5)); M.rotation.set(0, R() * 6, 0); M.updateMatrix(); m.setMatrixAt(i, M.matrix); m.setColorAt(i, c(tones[(R() * tones.length) | 0]).multiplyScalar(.85 + R() * .35)) }); m.castShadow = m.receiveShadow = true; S.add(m) }
  grow(9000, ['#6f7a45', '#7f8a4e', '#5c6b3f', '#8c8a50'], .8, 1.75, .3); grow(13000, ['#9a925a', '#8a8a52', '#a89a62', '#77793f'], .28, .7, .25)
  // the works
  const soil = '#cbab7c', soilD = '#b08f62', grade = () => band([[-6.6, -.25, '#b99c68'], [-5.6, .12, soilD], [-3.4, .1, soil], [-1, .1, '#d4b688'], [1.4, .1, soil], [3.6, .1, soilD], [5.6, .12, soil], [6.6, -.25, '#b99c68']], 0, N1, .1), G1 = new T.Group(), G2 = new T.Group(), G3 = new T.Group(), G0 = new T.Group(), pipe = '#e9b22f'
  G1.add(grade(), tube(1.6, 1.75, .95, pipe), many(new T.CylinderGeometry(1.02, 1.02, .5, 14).rotateX(Math.PI / 2), std('#3a3f46'), every(9, 1.6, 1.75)), many(new T.BoxGeometry(2.6, .8, .7), std('#6b4a2e'), every(6, 1.6, .45)))
  // the dug earth lies on the side away from the viewer, so the pipe in the trench is always seen; it changes sides at the bends
  const heap = (sign) => (y) => .1 + 2.1 * sm(.1, .55, y * sign)
  G2.add(band([[-6.6, -.25, '#b99c68'], [-5.8, .12, soilD], [-4.6, heap(1), '#c79f69'], [-3.8, heap(1), '#bb925c'], [-2.5, .12, soilD], [-1.9, .1, '#a98556'], [-1.55, -1.9, '#7a5a3c'], [1.55, -1.9, '#7a5a3c'], [1.9, .1, '#a98556'], [2.5, .12, soilD], [3.8, heap(-1), '#c79f69'], [4.6, heap(-1), '#bb925c'], [5.8, .12, soilD], [6.6, -.25, '#b99c68']], 0, N1, .2), tube(0, -.75, 1, pipe), many(new T.CylinderGeometry(1.07, 1.07, .5, 14).rotateX(Math.PI / 2), std('#3a3f46'), every(9, 0, -.75)))
  G3.add(band([[-6.6, -.25, '#a59a5c'], [-4.6, .1, '#97985a'], [-2, .22, '#84914d'], [0, .5, '#8f9b55'], [2, .22, '#84914d'], [4.6, .1, '#97985a'], [6.6, -.25, '#a59a5c']], 0, N1, .14), many(new T.BoxGeometry(.42, 2.6, .42), std('#f2c21c'), every(26, 2.4, 1.4)), many(new T.BoxGeometry(.5, .5, .5), std('#c93a26'), every(26, 2.4, 2.9)))
  G0.add(many(new T.BoxGeometry(.28, 1.7, .28), std('#f3efe4'), [...every(20, -5, .8), ...every(20, 5, .8)]), many(new T.BoxGeometry(.34, .5, .34), std('#e2572b'), [...every(20, -5, 1.8), ...every(20, 5, 1.8)]))
  S.add(G0, G1, G2, G3)
  S.add(new T.HemisphereLight(night ? '#8a94cc' : '#c4daf0', night ? '#453648' : '#8a7a5a', night ? 1.6 : 1.45)); const K = 5; for (let i = 0; i < K; i++) { const a = (i / (K - 1) - .5) * .2, L = new T.DirectionalLight(night ? '#ff9a58' : '#fff0d2', (night ? 3.1 : 3.4) / K); L.position.set(-300 * Math.cos(a) - 40 * Math.sin(a), night ? 118 : 210, -60 * Math.cos(a) + 300 * Math.sin(a)); L.castShadow = true; L.shadow.mapSize.set(3072, 3072); Object.assign(L.shadow.camera, { left: -290, right: 290, top: 260, bottom: -260, near: 1, far: 900 }); L.shadow.bias = -.0005; L.shadow.normalBias = .4; L.shadow.radius = 2.2; S.add(L) }
  const v = new T.Vector3(), on = (i, a, u) => { v.set(RD[i].x + side[i].x * a, RD[i].y + u, RD[i].z + side[i].y * a).project(cam); return [+((v.x + 1) / 2).toFixed(4), +((1 - v.y) / 2).toFixed(4)] }
  const first = 70, last = 1040, edge = (a, u) => Array.from({ length: 241 }, (_, i) => on(Math.round(first + (last - first) * i / 240), a, u))
  window.shot = (k) => { land.visible = G0.visible = k === 0; land2.visible = k > 0; [G1, G2, G3].forEach((x, i) => { x.visible = k === i + 1 }); r.render(S, cam) }
  // near side and far side of the strip: which of the two is higher in the picture changes at every bend
  return JSON.stringify({ mid: edge(0, .3), left: edge(-7.6, 0), right: edge(7.6, 0), top: edge(0, 4) })
}

/** the machines of the work fronts, each alone on nothing: a welding shelter, a sideboom, an excavator */
window.machine = (kind, night) => {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), S = new T.Scene(), cam = new T.PerspectiveCamera(16, 1.25, 1, 200); r.setSize(1000, 800); r.setClearColor(0, 0); document.body.replaceChildren(r.domElement); r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = night ? 1.1 : 1; r.shadowMap.enabled = true
  cam.position.set(9, 15.5, 30); cam.lookAt(0, 1.9, 0); const g = new T.Group(); S.add(g); g.rotation.y = kind === 'weld' ? .12 : .5
  const box = (w, h, d, x, y, z, col, rz = 0, o = {}) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color: col, roughness: .6, ...o })); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = m.receiveShadow = true; g.add(m); return m }, cyl = (rad, len, x, y, z, col, rx = 0, rz = 0) => { const m = new T.Mesh(new T.CylinderGeometry(rad, rad, len, 20), new T.MeshStandardMaterial({ color: col, roughness: .6 })); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = m.receiveShadow = true; g.add(m) }
  const yel = '#f0b01e', blk = '#2b2e33', tracks = () => { for (const z of [-1.25, 1.25]) { box(4.2, .95, .75, 0, .5, z, blk); cyl(.48, .76, -2.1, .5, z, blk, Math.PI / 2); cyl(.48, .76, 2.1, .5, z, blk, Math.PI / 2) } }
  if (kind === 'weld') { box(4.6, 3, 3.4, 0, 1.6, 0, '#f2f4f2'); box(4.7, .35, 3.6, 0, 3.2, 0, '#2f7fb8'); box(1.3, 1.9, .1, -.6, 1.2, 1.73, '#24425a'); box(1, .9, .1, 1.2, 2, 1.73, '#ffd98a', 0, { emissive: '#ffb84d', emissiveIntensity: night ? 2.4 : .5 }); box(1.7, 1.1, 1.2, 3.6, .75, .7, yel); cyl(.1, .9, 3.9, 1.7, .7, blk) }
  if (kind === 'boom') { tracks(); box(3, 1.3, 1.7, -.2, 1.6, 0, yel); box(1.4, 1.5, 1.5, .3, 2.9, 0, '#2f4555'); box(1.6, .2, 1.7, .3, 3.75, 0, yel); for (const z of [1.1, 1.9]) box(.22, 6, .22, 1.6, 4, z, yel, -.35); box(.3, .3, 1.2, 2.6, 6.8, 1.5, blk); cyl(.05, 4.4, 2.7, 4.5, 1.5, blk); box(.7, .5, .7, 2.7, 2.3, 1.5, '#c93a26'); box(1.1, 1.2, 1.2, -1.6, 1.7, -1.5, blk) }
  if (kind === 'dig') { tracks(); cyl(1, .4, 0, 1.15, 0, blk); box(3.4, 1.3, 2.3, -.4, 2, 0, yel); box(1.4, 1.5, 1, .7, 3, .7, '#2f4555'); box(.4, 3.9, .5, 2.2, 3.9, -.2, yel, -.75); box(.36, 3.2, .45, 4.2, 3.9, -.2, yel, .5); box(1.1, .9, 1.1, 4.8, 2.1, -.2, blk, .3) }
  S.add(new T.HemisphereLight(night ? '#8a94cc' : '#d4e4f4', night ? '#453648' : '#9a8866', night ? 1.7 : 1.7)); const L = new T.DirectionalLight(night ? '#ff9a58' : '#fff0d2', 3.2); L.position.set(-14, 13, 14); L.castShadow = true; S.add(L); r.render(S, cam)
}
