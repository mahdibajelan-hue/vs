// The way of the goods from the maker to the trench, seen from the air, day and dusk: the ground not yet ordered (piles seen
// through), the pipe mill, the road, the inspection gate, the store yard and the works. window.make draws the empty land;
// window.patches then lays the goods down one pipe after another and keeps, for every pipe, only the points that changed. Laid
// over the empty picture in the same order they give the scene with that many pipes, light and shadow included.
import * as T from 'three'
import { machine, R, noise, fbm, sm } from '../spread-scene/machines.js'
const Q = Math.PI / 2
// how many pipes each place has room for; the piles at the back are filled first, so a later pipe never stands behind an earlier one
const ROOM = { none: 70, mill: 140, store: 120, used: 1, wait: 12, road: 18 }
window.make = (mode, W, H) => {
  const n = ROOM, slots = { none: [], mill: [], store: [], used: [], wait: [], road: [] }
  let into = null
  const night = mode === 'night', C = (h) => new T.Color(h)
  const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); document.body.replaceChildren(r.domElement); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = night ? 1.05 : 1
  const S = new T.Scene(); S.background = C(night ? '#2b2a44' : '#dfe6e2'); S.fog = new T.Fog(night ? '#2b2a44' : '#dfe6e2', 235, 520)
  const cam = new T.PerspectiveCamera(25, W / H, 1, 1200); cam.position.set(3, 94, 194); cam.lookAt(3, 0, -25)
  const std = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: .8, ...o }), put = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; S.add(m); return m }
  const box = (w, h, d, x, y, z, c, o, ry = 0) => put(new T.BoxGeometry(w, h, d), std(c, o), x, y + h / 2, z, 0, ry), glow = (c, k) => ({ emissive: c, emissiveIntensity: night ? k : k * .12 })
  const roadZ = (x) => 27 + 5 * Math.sin(x * .045 + .6) - 12 * Math.exp(-(((x - 8) / 20) ** 2)), inBox = (x, z, a) => x > a[0] && x < a[1] && z > a[2] && z < a[3]
  const PADS = [[33, 82, -46, 19], [86, 112, -24, 19], [-70, -22, -36, 19], [-20, -4, -8, 13]], rowZ = -4
  // land: fields, dry hills behind, graded yards, the road, the strip of the works
  { const NX = 1500, NZ = 1000, g = new T.PlaneGeometry(560, 420, NX - 1, NZ - 1); g.rotateX(-Q); g.translate(0, 0, -120); const A = g.attributes.position, col = new Float32Array(A.count * 3), o = C('#fff')
    for (let i = 0; i < A.count; i++) {
      const x = A.getX(i), z = A.getZ(i), f = fbm(x * .4, z * .4, 3), w = fbm(x * .03, z * .03, 4), far = sm(-52, -150, z)
      let h = far * (10 + 46 * Math.max(0, fbm(x * .009 + 4, z * .012 + 1, 6) + .35)) + .25 * noise(x * .3, z * .3), dr = Math.abs(z - roadZ(x))
      const cx = Math.floor((x + z * .18) / 21), cz = Math.floor((z + 7 * Math.sin(cx)) / 17), k = Math.abs(Math.sin(cx * 12.9 + cz * 78.2) * 43758.5) % 1
      o.set(['#8f9a4e', '#a9a35a', '#b79c5c', '#74884a', '#c0a868', '#86924c'][Math.floor(k * 6)]); if (Math.abs(((k > .5 ? x : z) % 1.7 + 1.7) % 1.7 - .85) < .3) o.multiplyScalar(.9)
      o.lerp(C('#9a8560').lerp(C('#78865a'), sm(-.2, .5, w)), sm(-46, -70, z)); o.lerp(C(night ? '#6f6a78' : '#93826f'), sm(16, 42, h + w * 8) * .8)
      for (const a of PADS) if (inBox(x + noise(z * .4, 2), z + noise(x * .4, 5), a)) { o.set('#c2ab84'); h = .02 }
      if (x < -73 + noise(z * .3, 1) && Math.abs(z - rowZ) < 15 + noise(x * .2, 4) * 2) { o.set('#c39c66'); h = .02; const t = Math.abs(z - rowZ - 6); if (t < 2.6 && x > -112 + 0) { h = -3.4 * sm(2.6, 1.5, t); o.set('#8a6440') } }
      if (dr < 6.4) { h *= sm(4.6, 6.4, dr); o.lerp(C('#b9a27a'), sm(6.4, 5, dr)); if (dr < 4.4) { o.set('#5d5f63'); h = .05; } }
      o.multiplyScalar(1 + f * .1); A.setY(i, h); o.toArray(col, i * 3)
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals(); const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); m.receiveShadow = m.castShadow = true; S.add(m) }
  { const mark = (a, b, d, w) => { const V = [], I = []; for (let x = a, i = 0; x <= b; x += .6, i++) { V.push(x, .14, roadZ(x) + d - w, x, .14, roadZ(x) + d + w); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1) } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(V, 3)); g.setIndex(I); g.computeVertexNormals(); const m = new T.Mesh(g, std('#f0e8d2', { side: T.DoubleSide })); m.receiveShadow = true; S.add(m) }; mark(-170, 170, -3.9, .14); mark(-170, 170, 3.9, .14); for (let x = -168; x < 168; x += 7) mark(x, x + 3.6, 0, .15) }
  // one pipe, end on to the eye, and the piles they make
  const skin = std('#edb12c', { roughness: .42 }), hole = std('#33290f', { side: T.DoubleSide }), lip = std('#c9ced3', { roughness: .35, metalness: .5 }), RR = 1.12, LEN = 13
  const pipe = (x, y, z, ry = 0, len = LEN) => { const g = new T.Group(), a = (geo, m, zz) => { const k = new T.Mesh(geo, m); k.rotation.x = Q; k.position.z = zz; k.castShadow = k.receiveShadow = true; g.add(k) }; a(new T.CylinderGeometry(RR, RR, len, 26, 1, true), skin, 0); a(new T.CylinderGeometry(RR * .88, RR * .88, len, 22, 1, true), hole, 0); const e = new T.Mesh(new T.RingGeometry(RR * .86, RR, 26), lip); e.position.z = len / 2 + .01; g.add(e); a(new T.CylinderGeometry(RR * 1.012, RR * 1.012, .9, 26, 1, true), lip, len / 2 - .45); g.position.set(x, y, z); g.rotation.y = ry; S.add(g); into?.push(g); return g }
  const piles = (key, spots, base, rows) => { into = slots[key]; const cap = Array.from({ length: rows }, (_, i) => base - i).reduce((a, b) => a + b, 0); let count = n[key]; for (const [x, z] of spots) { if (count <= 0) break; const c = Math.min(cap, count); let k = 0; for (let row = 0; row < rows && k < c; row++) for (let i = 0; i < base - row && k < c; i++, k++) { const g = pipe(x + (i + row / 2) * RR * 2.02, RR + .3 + row * RR * 1.75, z + (R() - .5) * .5); if (!k) for (const e of [-4, 4]) g.attach(box(base * RR * 2.05 + 1, .3, .6, x + (base - 1) * RR, 0, z + e, '#7b5734')) } count -= c } into = null }
  // the mill
  const lit = (w, h, x, y, z, k = 1.6) => put(new T.BoxGeometry(w, h, .15), std('#ffd790', glow('#ffb347', k)), x, y, z)
  box(44, 11, 17, 57, 0, -36, '#cfd6d8'); for (let i = 0; i < 8; i++) { const s = new T.Shape([[0, 0], [5.4, 0], [0, 3.4]].map((p) => new T.Vector2(...p))), g = new T.ExtrudeGeometry(s, { depth: 17, bevelEnabled: false }); put(g, std(i % 2 ? '#5b7f92' : '#668b9e'), 35.2 + i * 5.45, 11, -44.5) }
  for (let i = 0; i < 9; i++) lit(3, 1.6, 38.5 + i * 4.6, 7.6, -27.4); box(9, 7, .3, 57, 0, -27.4, '#26323c'); lit(7.6, 5, 57, 2.9, -27.2, .9)
  for (const x of [70, 75]) { put(new T.CylinderGeometry(1.2, 1.7, 25, 20), std('#d9d3c8'), x, 12.5, -47); for (const y of [21, 24]) put(new T.CylinderGeometry(1.32, 1.36, 1.3, 20), std('#d2452f'), x, y, -47) }
  piles('mill', [[37, -13], [60, -13], [37, 9], [60, 9]], 9, 5)
  // the ground still empty: the piles that should stand there, seen through
  { const ghost = std('#ffffff', { transparent: true, opacity: night ? .1 : .2, depthWrite: false, roughness: .3 }), rim = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .85 }); let c = n.none; for (const [x, z] of [[88, -13], [88, 9]]) { let k = 0; for (let row = 0; row < 5 && c > 0; row++) for (let i = 0; i < 9 - row && c > 0; i++, k++, c--) { const g = new T.Mesh(new T.CylinderGeometry(RR, RR, LEN, 20, 1, true), ghost), e = new T.Mesh(new T.RingGeometry(RR * .84, RR, 24), rim), b = e.clone(); g.rotation.x = Q; for (const m of [g, e, b]) { m.position.set(x + (i + row / 2) * RR * 2.02, RR + .3 + row * RR * 1.75, z); S.add(m) } e.position.z += LEN / 2; b.position.z -= LEN / 2; const o = new T.Group(); S.add(o); o.add(g, e, b); slots.none.push(o) } } }
  const M = (k, x, z, o = {}) => { const g = machine(k, night); g.position.set(x, o.y || 0, z); g.scale.set(o.s || 1.3, o.s || 1.3, (o.s || 1.3) * (o.m ? -1 : 1)); g.rotation.y = o.r || 0; S.add(g); return g }
  // lorries: six pipes each
  const lorry = (x, count) => { const g = new T.Group(), load = [], a = (geo, c, X, Y, Z, rx = 0, o) => { const m = new T.Mesh(geo, std(c, o)); m.position.set(X, Y, Z); m.rotation.x = rx; m.castShadow = m.receiveShadow = true; g.add(m) }; for (const X of [-6, -4.6, 3, 5.6]) for (const Z of [-1.15, 1.15]) a(new T.CylinderGeometry(.68, .68, .55, 18), '#1f2226', X, .68, Z, Q); a(new T.BoxGeometry(12.6, .45, 2.8), '#4a4e55', -1.6, 1.5, 0); a(new T.BoxGeometry(2.5, 3, 2.8), '#f0f2f2', 6, 2.6, 0); a(new T.BoxGeometry(.12, 1.2, 2.4), '#27394a', 7.28, 3.2, 0); for (const Z of [-.95, .95]) a(new T.BoxGeometry(.14, .4, .5), '#fff2c4', 7.3, 1.6, Z, 0, glow('#ffe9ae', 5)); for (let i = 0; i < count; i++) { const row = i < 3 ? 0 : i < 5 ? 1 : 2, z = row === 0 ? (i - 1) * 1.02 : row === 1 ? (i - 3.5) * 1.02 : 0; const one = new T.Group(); g.add(one); load.push(one); for (const [rad, c] of [[.5, '#edb12c'], [.42, '#33290f']]) { const m = new T.Mesh(new T.CylinderGeometry(rad, rad, rad > .45 ? 12 : 12.05, 18), std(c)); m.rotation.z = Q; m.position.set(-1.7, 2.25 + row * .9, z); m.castShadow = true; one.add(m) } } const d = .5, s = (roadZ(x + d) - roadZ(x - d)) / (2 * d); g.position.set(x, .05, roadZ(x) - 2); g.rotation.y = Math.PI + Math.atan(-s) ; g.scale.setScalar(1.12); S.add(g); load.forEach((o, i) => slots.road.push(i ? [o] : [o, g])) }
  { let left = n.road, x = 26; while (left > 0 && x > -16) { lorry(x, Math.min(6, left)); left -= 6; x -= 19.5 } }
  // inspection: an open gate with its lamps
  for (const x of [-19, -5]) for (const z of [-7, 7]) box(.6, 7.4, .6, x, 0, z, '#dfe3e4'); box(16.4, .7, 17, -12, 7.4, 0, '#2f8fa6'); box(16.6, 1.5, .3, -12, 7.2, 8.5, '#f4f1e6', glow('#ffe7b0', .7)); piles('wait', [[-16.6, 1]], 5, 3)
  // the store and its yard
  box(38, 8.5, 14, -46, 0, -28, '#dcd3c2'); { const s = new T.Shape([[-8, 0], [8, 0], [0, 4]].map((p) => new T.Vector2(...p))), g = new T.ExtrudeGeometry(s, { depth: 39, bevelEnabled: false }); put(g, std(night ? '#6b4f4c' : '#96604f'), -65.5, 8.5, -28, 0, Q) } for (let i = 0; i < 4; i++) { box(5.6, 5.6, .3, -60 + i * 9.4, 0, -20.9, '#39505f'); lit(4.6, .5, -60 + i * 9.4, 6.5, -20.8, 3) }
  piles('store', [[-45, -9], [-67, -9], [-45, 10], [-67, 10]], 9, 4)
  for (let i = 0; i < 5; i++) box(2.6, 2 + R() * 1.6, 2.6, -28 - (i % 2) * 3.4, 0, -14 + i * 3, ['#9a6b3f', '#b27f4c', '#3f6d94'][i % 3])
  // the works: the line in its trench, side booms, a digger
  { const before = S.children.length, P = [], y0 = -1.6; for (let x = -160; x <= -78; x += 2) P.push(new T.Vector3(x, y0 + 2.8 * sm(-92, -80, x), rowZ + 6 - 5 * sm(-94, -80, x))); const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(P), 160, 1.25, 24), skin); m.castShadow = m.receiveShadow = true; S.add(m); for (let x = -79; x > -140; x -= 6.4) { const t = (x + 160) / 82, p = new T.CatmullRomCurve3(P).getPointAt(Math.min(1, t)); put(new T.CylinderGeometry(1.3, 1.3, .8, 24), lip, p.x, p.y, p.z, 0, 0, Q) } M('side', -84, rowZ - 4, { m: 1, s: 1.35 }); M('side', -95, rowZ - 3.4, { m: 1, s: 1.35 }); slots.used.push(S.children.slice(before)); M('exc', -104, rowZ - 3, { m: 1, s: 1.35 }); for (let x = -79; x > -125; x -= 3.2) put(new T.SphereGeometry(1, 12, 8), std('#a07a4e'), x, 0, rowZ - 12, 0, R()).scale.set(2.8, 1.8, 2) }
  // trees along the fields, never on the ways of the work
  { const spots = []; for (let i = 0; i < 5200; i++) { const x = (R() - .5) * 340, z = 62 - R() * 240; if (Math.abs(z - roadZ(x)) < 9 || PADS.some((a) => inBox(x, z, [a[0] - 3, a[1] + 3, a[2] - 3, a[3] + 5])) || (x < -68 && Math.abs(z - rowZ) < 19)) continue; const hedge = z > -58 && Math.abs(((x + z * .18) / 21) % 1) < .07; if (!hedge && fbm(x * .04 + 9, z * .04, 3) < (z > -58 ? .34 : .16)) continue; const h = sm(-52, -150, z) * (10 + 46 * Math.max(0, fbm(x * .009 + 4, z * .012 + 1, 6) + .35)); spots.push([x, h, z, .7 + R() * 1.15]) }
    const g = new T.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = new T.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(1 + .2 * noise(v.x * 2.3 + v.z, v.y * 2.3)); p.setXYZ(i, v.x, v.y, v.z) } g.computeVertexNormals(); const m = new T.InstancedMesh(g, std('#ffffff'), spots.length), o = new T.Object3D(); spots.forEach(([x, h, z, s], i) => { o.position.set(x, h + s * .95, z); o.rotation.set(0, R() * 6, 0); o.scale.set(s * 1.05, s * (1.1 + R() * .4), s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, C(['#4f6b35', '#5f7a3a', '#3f5a33', '#76853f'][i % 4])) }); m.castShadow = m.receiveShadow = true; S.add(m) }
  // lamps of the yards
  if (night) for (const [x, y, z, c, k, d] of [[48, 12, 4, '#ffbe6a', 900, 60], [70, 12, 4, '#ffbe6a', 900, 60], [57, 7, -20, '#ffb05a', 500, 40], [-12, 6, 2, '#bff0ff', 260, 26], [-40, 12, 2, '#ffbe6a', 800, 56], [-60, 12, 2, '#ffbe6a', 800, 56], [-90, 11, 2, '#ffcf8f', 520, 46], [98, 12, 4, '#cfe0ff', 260, 40]]) { const l = new T.PointLight(c, k, d); l.position.set(x, y, z); S.add(l) }
  S.add(new T.HemisphereLight(night ? '#7f86c8' : '#d9e8f5', night ? '#3b3c52' : '#9a8a62', night ? 1.25 : 1.6)); const l = new T.DirectionalLight(night ? '#ffb48c' : '#fff0d2', night ? 1.15 : 3); l.position.set(-120, 95, 70); l.castShadow = true; l.shadow.mapSize.set(8192, 8192); Object.assign(l.shadow.camera, { left: -170, right: 170, top: 130, bottom: -130, near: 1, far: 500 }); l.shadow.normalBias = .08; S.add(l)
  const show = (slot, on) => { for (const o of [slot].flat()) o.visible = on }
  for (const k in slots) for (const x of slots[k]) show(x, false)
  r.render(S, cam)
  const url = r.domElement.toDataURL('image/webp', .9)
  // the window of the picture each place can touch: left, top, right, bottom (shares)
  const AREA = { none: [.8, .3, 1, .72], mill: [.62, .3, .93, .72], store: [.13, .3, .43, .72], used: [0, .3, .2, .7], wait: [.36, .4, .52, .68], road: [.32, .48, .7, .78] }
  window.patches = (key) => {
    const [a, b, c, d] = AREA[key], x0 = Math.round(a * W), y0 = Math.round(b * H), w = Math.round((c - a) * W), h = Math.round((d - b) * H), k = document.createElement('canvas'); k.width = w; k.height = h
    const q = k.getContext('2d', { willReadFrequently: true }), shot = () => { r.render(S, cam); q.drawImage(r.domElement, 0, 0); return q.getImageData(0, 0, w, h) }
    r.setSize(w, h); cam.setViewOffset(W, H, x0, y0, w, h); let was = shot(); const out = []
    for (const slot of slots[key]) {
      show(slot, true); const now = shot(), A = was.data, B = now.data, on = new Uint8Array(w * h); let l = w, t = h, rr = -1, bb = -1
      for (let i = 0; i < w * h; i++) { const j = i * 4; if (Math.abs(A[j] - B[j]) + Math.abs(A[j + 1] - B[j + 1]) + Math.abs(A[j + 2] - B[j + 2]) > 9) { on[i] = 1; const X = i % w, Y = (i - X) / w; if (X < l) l = X; if (X > rr) rr = X; if (Y < t) t = Y; if (Y > bb) bb = Y } }
      if (rr < 0) { out.push(null); was = now; continue }
      const pw = rr - l + 1, ph = bb - t + 1, m = document.createElement('canvas'); m.width = pw; m.height = ph; const mq = m.getContext('2d'), im = mq.createImageData(pw, ph)
      for (let Y = 0; Y < ph; Y++) for (let X = 0; X < pw; X++) { const i = (Y + t) * w + X + l, o = (Y * pw + X) * 4; if (on[i]) { im.data[o] = B[i * 4]; im.data[o + 1] = B[i * 4 + 1]; im.data[o + 2] = B[i * 4 + 2]; im.data[o + 3] = 255 } }
      mq.putImageData(im, 0, 0); out.push({ x: x0 + l, y: y0 + t, w: pw, h: ph, url: m.toDataURL('image/png') }); was = now
    }
    return out
  }
  return { url }
}
