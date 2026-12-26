// Two tall pictures of the project map: 'bridge' (contract and cost: two sides joined by a stone bridge over a gorge) and
// 'pass' (risk and issues: a mountain road under a storm, closed by fallen rock). Terrain and rain as in gates-scene.
import * as T from 'three'
let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647
const G = Array.from({ length: 256 }, () => { const a = R() * 6.2832; return [Math.cos(a), Math.sin(a)] }), P = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [P[i], P[j]] = [P[j], P[i]] }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, d = (a, b) => { const g = G[P[(P[(i + a) & 255] + j + b) & 255]]; return g[0] * (u - a) + g[1] * (v - b) }, p = fade(u), q = fade(v); return ((d(0, 0) * (1 - p) + d(1, 0) * p) * (1 - q) + (d(0, 1) * (1 - p) + d(1, 1) * p) * q) * 1.5 }
// every octave is turned, so no straight edges of the noise grid show in the hills
const turn = (x, y) => [x * 1.62 - y * 1.21 + 5.3, x * 1.21 + y * 1.62 + 1.7]
const fbm = (x, y, o) => { let s = 0, a = 1; while (o--) { s += noise(x, y) * a; a *= .47; [x, y] = turn(x, y) } return s }
const ridge = (x, y) => { let s = 0, a = 1, w = 1; for (let o = 0; o < 7; o++) { let r = 1 - Math.abs(noise(x, y)) * 1.35; r = Math.max(0, r) ** 2 * w; w = Math.min(1, r * 1.5); s += r * a; a *= .44; [x, y] = turn(x, y) } return s }
const N1 = 900, S1 = 340, Z0 = -70, wx = (i) => (i / (N1 - 1) - .5) * S1, wz = (j) => (j / (N1 - 1) - .5) * S1 + Z0, H = new Float32Array(N1 * N1)
const at = (x, y) => { const i = Math.min(N1 - 2, Math.max(0, x | 0)), j = Math.min(N1 - 2, Math.max(0, y | 0)), u = x - i, v = y - j, k = j * N1 + i, a = H[k], b = H[k + 1], c = H[k + N1], d = H[k + N1 + 1]; return { h: (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v, gx: (b - a) * (1 - v) + (d - c) * v, gy: (c - a) * (1 - u) + (d - b) * u } }
const hgt = (x, z) => at((x / S1 + .5) * (N1 - 1), ((z - Z0) / S1 + .5) * (N1 - 1)).h
const put = (x, y, q) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * N1 + i; H[k] += q * (1 - u) * (1 - v); H[k + 1] += q * u * (1 - v); H[k + N1] += q * (1 - u) * v; H[k + N1 + 1] += q * u * v }
function rain(n) {
  while (n--) {
    let x = 4 + R() * (N1 - 9), y = 4 + R() * (N1 - 9), dx = 0, dy = 0, v = 1, w = 1, s = 0
    for (let t = 0; t < 60; t++) {
      const p = at(x, y); dx = dx * .08 - p.gx * .92; dy = dy * .08 - p.gy * .92; const l = Math.hypot(dx, dy); if (l < 1e-6) break; dx /= l; dy /= l
      const nx = x + dx, ny = y + dy; if (nx < 4 || ny < 4 || nx > N1 - 5 || ny > N1 - 5) break
      const dh = at(nx, ny).h - p.h, cap = Math.max(-dh, .004) * v * w * 5
      if (s > cap || dh > 0) { const q = dh > 0 ? Math.min(dh, s) : (s - cap) * .3; s -= q; put(x, y, q) } else { const q = Math.min((cap - s) * .22, -dh); s += q; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) H[((y | 0) + b) * N1 + (x | 0) + a] -= q / 9 }
      v = Math.sqrt(Math.max(.01, v * v - dh * 3)); w *= .985; x = nx; y = ny
    }
  }
}
const bend = (z) => 9 * Math.sin(z * .021 + .6) + 5 * Math.sin(z * .05)
const SHAPE = {
  bridge: (x, z) => { const d = Math.abs(x - bend(z)), up = sm(7, 46, d); return -3 + 38 * up + 7 * fbm(x * .02, z * .02, 5) * up + (10 + 52 * sm(-70, -215, z)) * ridge(x * .0105 + 2.1, z * .0105 + 5.2) * sm(24, 95, d) },
  pass: (x, z) => { const side = sm(10, 95, Math.abs(x - bend(z))); return 8 + 22 * sm(80, -190, z) + 5 * fbm(x * .03, z * .03, 5) + (22 + 58 * side + 34 * sm(-120, -220, z)) * ridge(x * .0125 + 8.4, z * .0125 + 3.7) * Math.max(side, sm(-150, -220, z)) },
}
const SKY = { bridge: { day: ['#5fa5d6', '#a5d0ea', '#e6efec', '#f6ecd9'], night: ['#0a1428', '#22365f', '#7a6283', '#e09468'] }, pass: { day: ['#4d5866', '#6f7a86', '#a3a9ab', '#c5c0b4'], night: ['#070b16', '#141c33', '#34344f', '#6a4b52'] } }
window.make = (kind, mode, W, HH, drops) => {
  const night = mode === 'night', storm = kind === 'pass', ROAD = storm
  for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) H[j * N1 + i] = SHAPE[kind](wx(i), wz(j))
  rain(drops)
  const lane = (z) => bend(z) + 2, ry = (z) => 9 + 22 * sm(80, -190, z)
  if (ROAD) for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) { const d = Math.abs(wx(i) - lane(wz(j))), k = j * N1 + i; if (d < 22) H[k] = ry(wz(j)) + (H[k] - ry(wz(j))) * sm(4.2, 20, d) }
  const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, HH); document.body.replaceChildren(r.domElement); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = night ? (storm ? 1.75 : 1.12) : storm ? .95 : 1
  const S = new T.Scene(), sky = document.createElement('canvas'); sky.width = 512; sky.height = 1024; const q = sky.getContext('2d'), gr = q.createLinearGradient(0, 0, 0, 1024); SKY[kind][mode].forEach((c, i) => gr.addColorStop([0, .14, .27, .36][i], c)); q.fillStyle = gr; q.fillRect(0, 0, 512, 1024)
  if (storm) { const im = q.getImageData(0, 0, 512, 420), D = im.data; for (let y = 0; y < 420; y++) for (let x = 0; x < 512; x++) { const n = fbm(x * .008 + 2, y * .013 + 3, 6), m = 1 + n * .62 - .1, k = (y * 512 + x) * 4; for (let e = 0; e < 3; e++) D[k + e] *= Math.max(.25, m) } q.putImageData(im, 0, 0)
    /* the sky goes down into the mist of the valley */ const mist = night ? '38,42,66' : '139,146,152', g2 = q.createLinearGradient(0, 130, 0, 318); g2.addColorStop(0, `rgba(${mist},0)`); g2.addColorStop(1, `rgb(${mist})`); q.fillStyle = g2; q.fillRect(0, 130, 512, 894)
    const bolt = (x, y, w, n) => { q.beginPath(); q.moveTo(x, y); for (let i = 0; i < n; i++) { const X = x + (R() - .5) * 26, Y = y + 9 + R() * 13; q.lineTo(X, Y); x = X; y = Y; if (w > 1.4 && R() < .22) { q.lineWidth = w; q.stroke(); bolt(x, y, w * .5, 5); q.beginPath(); q.moveTo(x, y) } } q.lineWidth = w; q.stroke() }
    if (night) { q.strokeStyle = '#dfe6ff'; q.shadowColor = '#8fa4ff'; q.shadowBlur = 16; bolt(262, 6, 3, 17) } }
  const st = new T.CanvasTexture(sky); st.colorSpace = T.SRGBColorSpace; S.background = st
  S.fog = new T.Fog(storm ? (night ? '#262a42' : '#8b9298') : night ? '#4b4a6b' : '#c3d9e4', storm ? 90 : 150, storm ? 330 : 430)
  const cam = new T.PerspectiveCamera(storm ? 46 : 44, W / HH, 1, 1500); if (storm) { cam.position.set(4, 74, 118); cam.lookAt(3, 26, -52) } else { cam.position.set(16, 84, 104); cam.lookAt(2, 18, -46) } cam.updateMatrixWorld()
  const g = new T.PlaneGeometry(S1, S1, N1 - 1, N1 - 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, Z0); const A = g.attributes.position; for (let k = 0; k < A.count; k++) A.setY(k, H[k]); g.computeVertexNormals()
  const c = (h) => new T.Color(h), Nn = g.attributes.normal, C = new Float32Array(A.count * 3), o = new T.Color(), wild = new Float32Array(A.count)
  const meadow = c(storm ? '#6d7058' : '#7f9150'), grass = c(storm ? '#55604c' : '#5f7d43'), dry = c('#a89468'), rock = c(storm ? '#6c6462' : '#8b7a6c'), dark = c(storm ? '#443f44' : '#5d5350'), snow = c('#f3f6fb'), road = c('#cbbfa2')
  for (let k = 0; k < A.count; k++) { const x = A.getX(k), z = A.getZ(k), h = H[k], n = fbm(x * .03, z * .03, 4), f = fbm(x * .4, z * .4, 3), steep = 1 - Nn.getY(k); o.copy(meadow).lerp(grass, sm(-.3, .4, n)).lerp(dry, sm(.15, .7, fbm(x * .02 + 9, z * .02, 3)) * (storm ? .3 : .6)); o.lerp(rock.clone().lerp(dark, sm(-.5, .5, fbm(x * .12, z * .12 + h * .05, 3))), sm(.12, .34, steep) * .95); o.lerp(snow, sm(storm ? 62 : 72, storm ? 76 : 84, h + n * 14 - steep * 26)); o.multiplyScalar(1 + f * .15); if (ROAD) { const d = Math.abs(x - lane(z)); o.lerp(road, sm(3.6, 3, d)) } else o.lerp(c('#b9ab8a'), sm(2.2, .4, h) * .7); wild[k] = steep < .22 && h > 2.6 && h < 62 + n * 14 && (!ROAD || Math.abs(x - lane(z)) > 8) ? sm(-.12, .5, n + f * .18) * (storm ? .4 : 1) : 0; C.set([o.r, o.g, o.b], k * 3) }
  g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); const land = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); land.castShadow = land.receiveShadow = true; S.add(land)
  const pts = []; for (let t = 0; t < 400000 && pts.length < 17000; t++) { const i = (R() * N1) | 0, j = (R() * N1) | 0, k = j * N1 + i; if (!wild[k] || wz(j) > 88 || R() > wild[k] * .6) continue; if (!storm && Math.abs(wz(j) + 46) < 7 && Math.abs(wx(i)) < 62) continue; pts.push([wx(i), H[k], wz(j)]) }
  const cone = new T.ConeGeometry(.8, 3.2, 7); cone.translate(0, 1.7, 0); const crown = new T.IcosahedronGeometry(1.05, 1); { const e = crown.attributes.position; for (let i = 0; i < e.count; i++) e.setXYZ(i, e.getX(i) * (.9 + .25 * noise(e.getY(i) * 3, i)), e.getY(i) * .95 + 1.25, e.getZ(i)); crown.computeVertexNormals() }
  const M = new T.Object3D(), plant = (geo, list, tones) => { const trees = new T.InstancedMesh(geo, new T.MeshStandardMaterial({ roughness: 1 }), list.length); list.forEach(([x, y, z], i) => { const s = .8 + R() * .9; M.position.set(x, y - .2, z); M.scale.set(s, s * (.85 + R() * .5), s); M.rotation.set((R() - .5) * .1, R() * 6, (R() - .5) * .1); M.updateMatrix(); trees.setMatrixAt(i, M.matrix); trees.setColorAt(i, c(tones[(R() * tones.length) | 0]).multiplyScalar(.85 + R() * .35)) }); trees.castShadow = trees.receiveShadow = true; S.add(trees) }
  const fir = [], leaf = []; pts.forEach((p) => (storm || noise(p[0] * .025 + 40, p[2] * .025) + R() * .5 < .3 ? fir : leaf).push(p)); plant(cone, fir, storm ? ['#3b4a40', '#46543f', '#4c5745'] : ['#3d6340', '#4a7145', '#577c48']); if (leaf.length) plant(crown, leaf, ['#6d8f45', '#7f9c4c', '#8fa552', '#a3a653'])
  if (!storm) {
    // the river, and the bridge: seven arches on slender piers, the same road arriving from both sides
    const w = new T.Mesh(new T.PlaneGeometry(S1, S1).rotateX(-Math.PI / 2).translate(0, .4, Z0), new T.MeshStandardMaterial({ color: night ? '#2d4a78' : '#4f93a8', roughness: .22, metalness: .1 })); w.receiveShadow = true; S.add(w)
    const stone = new T.MeshStandardMaterial({ color: night ? '#d3c5b6' : '#efe7d6', roughness: .9 }), L = 66, top = 37, sh = new T.Shape(); sh.moveTo(-L, top); sh.lineTo(L, top); sh.lineTo(L, 6); sh.lineTo(-L, -8); sh.closePath()
    for (let i = -4; i <= 4; i++) { const x = i * 14, a = 5.3, h = new T.Path(); h.moveTo(x - a, -30); h.lineTo(x - a, top - 9.6); h.absarc(x, top - 9.6, a, Math.PI, 0, true); h.lineTo(x + a, -30); h.closePath(); sh.holes.push(h) }
    const clean = new T.Shape(); clean.moveTo(-L, top); clean.lineTo(L, top); for (let i = 4; i >= -4; i--) { const x = i * 14, a = 5.3; clean.lineTo(x + a + (i === 4 ? 4 : 0), i === 4 ? top - 2.6 : -10); if (i === 4) clean.lineTo(x + a, -10); clean.lineTo(x + a, top - 9.6); clean.absarc(x, top - 9.6, a, 0, Math.PI, false); clean.lineTo(x - a, -10) } clean.lineTo(-L, -10); clean.closePath()
    const e = new T.ExtrudeGeometry(clean, { depth: 5.4, bevelEnabled: false, curveSegments: 20 }); e.translate(0, 0, -48.7); const b = new T.Mesh(e, stone); b.castShadow = b.receiveShadow = true; S.add(b)
    const box = (x, y, z, a, h, d, m) => { const t = new T.Mesh(new T.BoxGeometry(a, h, d), m); t.position.set(x, y, z); t.castShadow = t.receiveShadow = true; S.add(t) }
    box(0, top + .2, -46, L * 2, .5, 6.8, new T.MeshStandardMaterial({ color: '#c9b993', roughness: 1 })); for (const s of [-1, 1]) box(0, top + 1, -46 + s * 3.2, L * 2, 1.2, .5, stone)
    for (let i = -4; i < 4; i++) { const x = i * 14 + 7; if (hgt(x, -46) < 2) box(x, .6, -46, 5.4, 3.4, 8.4, stone) }
    window.lamps = Array.from({ length: 19 }, (_, i) => [-63 + i * 7, top + 2.6, -42.8])
  } else {
    // the fall: rock from the right slope lies over the road, a striped barrier and two lamps stand before it
    const rg = new T.IcosahedronGeometry(1, 1); { const e = rg.attributes.position; for (let i = 0; i < e.count; i++) { const f = .78 + .5 * Math.abs(noise(e.getX(i) * 2.3 + 5, e.getY(i) * 2.3 + e.getZ(i))); e.setXYZ(i, e.getX(i) * f, e.getY(i) * f, e.getZ(i) * f) } rg.computeVertexNormals() }
    const n = 420, rocks = new T.InstancedMesh(rg, new T.MeshStandardMaterial({ roughness: 1, flatShading: true }), n), zc = -58; for (let i = 0; i < n; i++) { const u = Math.pow(R(), .8), x = lane(zc) - 7 + u * 42 + (R() - .5) * 5, z = zc + (R() + R() - 1) * (8 + u * 9), s = (R() < .09 ? 2.6 + R() * 1.9 : .5 + R() * 1.3) * (1.05 - u * .3); M.position.set(x, hgt(x, z) + s * .35, z); M.scale.set(s, s * .8, s * (.8 + R() * .4)); M.rotation.set(R() * 6, R() * 6, R() * 6); M.updateMatrix(); rocks.setMatrixAt(i, M.matrix); rocks.setColorAt(i, c(['#8a7f78', '#6f6662', '#9a8d82'][i % 3]).multiplyScalar(.85 + R() * .3)) } rocks.castShadow = rocks.receiveShadow = true; S.add(rocks)
    const z = -36, x0 = lane(z), y = ry(z); for (let i = 0; i < 8; i++) { const t = new T.Mesh(new T.BoxGeometry(1.15, 1.1, .4), new T.MeshStandardMaterial({ color: i % 2 ? '#f2ece2' : '#d8391f', roughness: .8, emissive: i % 2 ? '#000' : '#4a0d04' })); t.position.set(x0 - 4 + i * 1.15, y + 2.4, z); t.castShadow = true; S.add(t) } for (const s of [-3.6, 3.6]) { const t = new T.Mesh(new T.BoxGeometry(.4, 3, .4), new T.MeshStandardMaterial({ color: '#d9d2c6' })); t.position.set(x0 + s, y + 1.4, z); t.castShadow = true; S.add(t) }
    window.lamps = [[x0 - 4.4, y + 3.9, z], [x0 + 4.4, y + 3.9, z]]
  }
  S.add(new T.HemisphereLight(night ? '#7d92cc' : storm ? '#c3ccd4' : '#bcd8f2', night ? '#3a3450' : '#78735a', storm ? (night ? 1.25 : 2.1) : night ? 1.7 : 1.55))
  const K = 5; for (let i = 0; i < K; i++) { const a = (i / (K - 1) - .5) * (storm ? .5 : .2), L = new T.DirectionalLight(night ? (storm ? '#93a5e8' : '#ff9d5e') : storm ? '#f3e6cf' : '#fff0d4', (storm ? (night ? 1.7 : 1.9) : 3.2) / K); L.position.set(-240 * Math.cos(a) - 40 * Math.sin(a), night && !storm ? 105 : 190, 90 * Math.cos(a) + 240 * Math.sin(a)); L.castShadow = true; L.shadow.mapSize.set(3072, 3072); Object.assign(L.shadow.camera, { left: -190, right: 190, top: 190, bottom: -190, near: 1, far: 700 }); L.shadow.bias = -.0005; L.shadow.normalBias = .4; L.shadow.radius = 2.4; S.add(L) }
  if (night || storm) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), d = x.createRadialGradient(32, 32, 0, 32, 32, 32); const rgb = storm ? ['255,170,120', '255,80,40'] : ['255,226,170', '255,170,80']; d.addColorStop(0, `rgba(${rgb[0]},1)`); d.addColorStop(.16, `rgba(${rgb[1]},.7)`); d.addColorStop(1, `rgba(${rgb[1]},0)`); x.fillStyle = d; x.fillRect(0, 0, 64, 64); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; for (const p of window.lamps) { const w = new T.Sprite(new T.SpriteMaterial({ map: t, blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: night ? .95 : .7 })); w.position.set(...p); w.scale.setScalar(storm ? 8 : 5); S.add(w) } }
  r.render(S, cam)
}
