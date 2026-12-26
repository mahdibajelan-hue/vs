// The work as a pipe on steel towers over a wide valley, seen from the air, day and dusk: the camp on the right bank where it
// starts, forty spans, the finish on the left bank. A span is solid where the work is approved, seen through where the plan
// should have been by now, and only its footing after that. window.make draws the empty valley; window.patches keeps, for every
// solid span, every seen-through span and every place of the crane, only the points that change, so the page lays them over it.
import * as T from 'three'
import { machine, R, noise, fbm, sm } from '../spread-scene/machines.js'
const Q = Math.PI / 2, N = 40, X0 = 78, STEP = 156 / N
const vec = (a) => new T.Vector3(...a)
window.make = (mode, W, H) => {
  const slots = { solid: [], ghost: [], crane: [] }, keep = (list, f) => { const n = S.children.length; f(); list.push(S.children.slice(n)) }
  const night = mode === 'night', C = (h) => new T.Color(h)
  const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); document.body.replaceChildren(r.domElement); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = night ? 1.1 : 1
  const S = new T.Scene(), haze = night ? '#6d5470' : '#d8e3e4'; S.fog = new T.Fog(haze, 230, 760)
  { const k = document.createElement('canvas'); k.width = 4; k.height = 512; const q = k.getContext('2d'), g = q.createLinearGradient(0, 0, 0, 512); (night ? ['#141a35', '#3a3558', '#a0637a', '#f0a070'] : ['#6aaede', '#a9d2ea', '#dcebee', '#f3ead6']).forEach((h, i) => g.addColorStop([0, .1, .2, .3][i], h)); q.fillStyle = g; q.fillRect(0, 0, 4, 512); const t = new T.CanvasTexture(k); t.colorSpace = T.SRGBColorSpace; S.background = t }
  const cam = new T.PerspectiveCamera(26, W / H, 1, 1600); cam.position.set(6, 44, 206); cam.lookAt(0, -3, 0)
  const std = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: .75, ...o }), put = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, to = S) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; to.add(m); return m }
  const box = (w, h, d, x, y, z, c, o, ry = 0) => put(new T.BoxGeometry(w, h, d), std(c, o), x, y + h / 2, z, 0, ry), glow = (c, k) => ({ emissive: c, emissiveIntensity: night ? k : k * .1 })
  // the valley runs away from the eye; both banks are level where the work starts and ends
  const mid = (z) => -10 + 16 * Math.sin(z * .011 + .3) - 7 * Math.sin(z * .03), WATER = -37
  const land = (x, z) => { const c = x - mid(z), a = Math.abs(c), side = c > 0 ? 1 : .94, wall = sm(9, 82 * side, a + 7 * fbm(x * .03, z * .03, 4)), step = .5 * wall + .5 * (Math.floor(wall * 5) + sm(.25, .8, (wall * 5) % 1)) / 5
    let h = -41 + 41 * step + 4 * fbm(x * .05 + 3, z * .05, 4) * wall * (1 - .85 * sm(74, 88, Math.abs(x)) * sm(-60, -20, z)); const far = sm(-70, -330, z); h += far * wall * (26 + 80 * Math.max(0, fbm(x * .006 + 8, z * .007 + 2, 6) + .3)); if (Math.abs(x) > 76 && z > -34 && z < 40) h = h * (1 - sm(76, 84, Math.abs(x)) * sm(-34, -26, z)) - .3; return h }
  { const NX = 1300, NZ = 1000, g = new T.PlaneGeometry(760, 760, NX - 1, NZ - 1); g.rotateX(-Q); g.translate(0, 0, -250); const A = g.attributes.position, col = new Float32Array(A.count * 3), o = C('#fff'), h = new Float32Array(A.count); for (let i = 0; i < A.count; i++) A.setY(i, h[i] = land(A.getX(i), A.getZ(i)))
    for (let i = 0; i < A.count; i++) { const x = A.getX(i), z = A.getZ(i), y = h[i], dx = Math.abs(h[Math.min(A.count - 1, i + 1)] - h[Math.max(0, i - 1)]) / 1.17, f = fbm(x * .2, z * .2, 3), w = fbm(x * .03, z * .03, 4)
      o.set('#8a9455').lerp(C('#b59d63'), sm(-.3, .5, w)); o.lerp(C(night ? '#8d7468' : '#a87b58').lerp(C(night ? '#6a5a5a' : '#7f5e4c'), sm(-.4, .5, f + Math.sin(y * 1.3) * .35)), sm(.35, .95, dx)); o.lerp(C('#c2a273'), sm(WATER + 4, WATER + .4, y)); if (Math.abs(x) > 80 && z > -28 && z < 34) o.lerp(C('#bfa47a'), sm(80, 85, Math.abs(x))); o.lerp(C('#8e7d78'), sm(20, 70, y) * .7); o.multiplyScalar(1 + f * .14); o.toArray(col, i * 3) }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals(); const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); m.receiveShadow = m.castShadow = true; S.add(m)
    const wg = new T.PlaneGeometry(260, 760, 160, 380); wg.rotateX(-Q); wg.translate(0, WATER, -250); const p = wg.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, WATER + .16 * noise(p.getX(i) * .3, p.getZ(i) * .25)); wg.computeVertexNormals(); put(wg, std(night ? '#3b5a86' : '#4d93a8', { roughness: .16, metalness: .25 }), 0, 0, 0) }
  // the spans
  const steel = std('#8fa3b2', { roughness: .45, metalness: .45 }), skin = std('#f0b42a', { roughness: .4 }), band = std('#cfd5d9', { roughness: .35, metalness: .5 }), deck = std('#5b6670'), conc = std('#d2ccc0'), glass = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: night ? .16 : .36, depthWrite: false })
  const bar = (a, b, w, mat, to) => { const A = vec(a), B = vec(b), l = A.distanceTo(B), m = put(new T.BoxGeometry(w, l, w), mat, 0, 0, 0, 0, 0, 0, to); m.position.copy(A).lerp(B, .5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize()); return m }
  const xAt = (i) => X0 - i * STEP
  const wire = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: night ? .72 : .95 }), seg = (P) => { for (const [a, b] of P.length && P[0].length === 6 ? P.map((p) => [p.slice(0, 3), p.slice(3)]) : P.reduce((o, p, i) => (i % 2 ? o[o.length - 1].push(p) : o.push([p]), o), [])) { const m = bar(a, b, .2, wire); m.castShadow = m.receiveShadow = false } }
  for (let i = 0; i < N; i++) {
    const a = xAt(i), b = xAt(i + 1), foot = land(b, 0) - .6, low = foot > -3.4, y = -2.1, hi = Math.max(0, y - foot), sp = 1.5 + hi * .085
    if (!low && i % 2) for (const z of [-sp, sp]) { const h = Math.max(2.4, WATER + 2 - foot); put(new T.BoxGeometry(2.5, h, 2.5), conc, b, foot + h / 2 - .6, z); put(new T.BoxGeometry(1.4, .9, 1.4), band, b, foot + h - .3, z) }
    keep(slots.solid, () => {
      put(new T.CylinderGeometry(1.35, 1.35, a - b, 28), skin, (a + b) / 2, .7, 0, 0, 0, Q); put(new T.CylinderGeometry(1.42, 1.42, .55, 28), band, b, .7, 0, 0, 0, Q); put(new T.BoxGeometry(a - b, .4, 4.6), deck, (a + b) / 2, -1.05, 0); for (const z of [-1.9, 1.9]) bar([a, -1.8, z], [b, -1.8, z], .45, steel); for (const z of [2.25]) { bar([a, .5, z], [b, .5, z], .1, band); bar([b, -.8, z], [b, .5, z], .1, band) }
      if (!low && i % 2) for (const z of [-1, 1]) { bar([b - .9, y, z * 1.5], [b - 1.1, foot + 1, z * sp], .5, steel); bar([b + .9, y, z * 1.5], [b + 1.1, foot + 1, z * sp], .5, steel); const k = Math.max(1, Math.round(hi / 5)); for (let j = 0; j < k; j++) { const A = j / k, B = (j + 1) / k, p = (t, s) => [b + s * (.9 + .2 * t), y + (foot + 1 - y) * t, z * (1.5 + (sp - 1.5) * t)]; bar(p(A, -1), p(B, 1), .24, steel); bar(p(A, 1), p(B, -1), .24, steel); bar(p(B, -1), p(B, 1), .28, steel); if (z > 0) bar(p(B, 1), [p(B, 1)[0], p(B, 1)[1], -p(B, 1)[2]], .28, steel) } }
    })
    keep(slots.ghost, () => {
      const m = put(new T.CylinderGeometry(1.35, 1.35, a - b, 24, 1, true), glass, (a + b) / 2, .7, 0, 0, 0, Q); m.castShadow = false; const L = []; for (const [yy, z] of [[2.05, 0], [.7, 1.35], [-.65, 0], [-1.3, 2.3], [-1.3, -2.3]]) L.push([a, yy, z], [b, yy, z]); for (let q = 0; q < 14; q++) { const A = q / 14 * 6.2832, B = (q + 1) / 14 * 6.2832; L.push([b, .7 + 1.35 * Math.cos(A), 1.35 * Math.sin(A)], [b, .7 + 1.35 * Math.cos(B), 1.35 * Math.sin(B)]) } L.push([b, -1.3, 2.3], [b, -1.3, -2.3])
      if (!low && i % 2) { for (const z of [-1, 1]) for (const s of [-1, 1]) L.push([b + s * .9, y, z * 1.5], [b + s * 1.1, foot + 1, z * sp]); const k = Math.max(1, Math.round(hi / 5)); for (let j = 0; j < k; j++) { const p = (t, s) => [b + s * (.9 + .2 * t), y + (foot + 1 - y) * t, 1.5 + (sp - 1.5) * t]; L.push(p(j / k, -1), p((j + 1) / k, 1), p(j / k, 1), p((j + 1) / k, -1), p((j + 1) / k, -1), p((j + 1) / k, 1)) } } seg(L)
    })
  }
  // the crane at the head of the work, with the next length on its hook
  for (let n = 0; n <= N; n++) keep(slots.crane, () => { const h = xAt(n), g = new T.Group(), A = (a, b, w, m) => bar(a, b, w, m, g), red = std('#d9482f'), dark = std('#2a2d32'); g.position.set(Math.min(h + 7, 88), h > 74 ? .2 : -.8, h > 70 ? -8.5 : -5.5); S.add(g); put(new T.BoxGeometry(6, 1.4, 1.4), dark, 0, .8, -1.7, 0, 0, 0, g); put(new T.BoxGeometry(6, 1.4, 1.4), dark, 0, .8, 1.7, 0, 0, 0, g); put(new T.BoxGeometry(5.4, 2.4, 3.4), red, .8, 2.8, 0, 0, 0, 0, g); put(new T.BoxGeometry(1.8, 2, 1.5), std('#33495a'), -2, 3.1, 1.2, 0, 0, 0, g); put(new T.BoxGeometry(1.6, 2.2, 3.4), dark, 3.9, 2.8, 0, 0, 0, 0, g)
    const top = [-15, 21, 0]; for (const [y, z] of [[0, -.8], [0, .8], [1.4, 0]]) A([-1.6, 3.6 + y * .4, z], [top[0], top[1] + y * .3, z * .35], .28, red); for (let i = 0; i < 9; i++) { const t = i / 9, u = (i + 1) / 9, p = (t, z) => [-1.6 + (top[0] + 1.6) * t, 3.6 + (top[1] - 3.6) * t, z * (1 - .65 * t)]; A(p(t, -.8), p(u, .8), .16, red); A(p(t, .8), p(u, -.8), .16, red) } A([3.4, 4, 0], [2.4, 9, 0], .3, dark); A([2.4, 9, 0], top, .09, dark); A([top[0], top[1], 0], [top[0], 9.6, 0], .1, dark); for (const s of [-3, 3]) A([top[0], 9.6, 0], [top[0] + s, 7.3, 0], .1, dark); put(new T.CylinderGeometry(1.2, 1.2, 10, 24), skin, top[0], 6, 0, 0, 0, Q, g) })
  put(new T.CylinderGeometry(1.35, 1.35, 13, 28), band, X0 + 6.5, .7, 0, 0, 0, Q)
  // the camp: offices, stores, the pipes still to go, machines
  const cabin = (x, z, c, w = 9, two = 0) => { for (let f = 0; f <= two; f++) { box(w, 3.1, 3.6, x, f * 3.3, z, c); box(w + .3, .3, 3.9, x, f * 3.3 + 3.1, z, '#eef0ee'); for (let i = 0; i < Math.floor(w / 3); i++) put(new T.BoxGeometry(1.5, 1.1, .1), std('#ffd58c', glow('#ffb64f', 2.4)), x - w / 2 + 1.7 + i * 2.8, f * 3.3 + 1.9, z + 1.82) } }
  cabin(90, -17, '#e9e4d8', 9, 1); cabin(100.5, -17, '#4d87a6'); cabin(95, -25, '#e9e4d8', 12); cabin(106, -6, '#d98a3a', 7); for (let i = 0; i < 12; i++) { const row = i < 5 ? 0 : i < 9 ? 1 : 2, k = row === 0 ? i : row === 1 ? i - 5 : i - 9; put(new T.CylinderGeometry(1.15, 1.15, 12, 24), skin, 96, 1.2 + row * 2, 14 + (k + row / 2) * 2.35, 0, 0, Q) } const M = (k, x, z, ry = 0, s = 1.25) => { const g = machine(k, night); g.position.set(x, 0, z); g.scale.setScalar(s); g.rotation.y = ry; S.add(g) }; M('loader', 88, 6, 2.6); M('haul', 104, 6, Math.PI, 1.1); M('dozer', 86, 26, 2.9)
  put(new T.CylinderGeometry(.18, .25, 15, 10), band, 85, 7.5, -10); put(new T.PlaneGeometry(4.4, 2.6, 1, 1), std('#ef7d2a', { side: T.DoubleSide, ...glow('#ef7d2a', .5) }), 82.7, 13.4, -10)
  // the finish: the station that waits for the line
  box(15, 6.5, 10, -95, 0, -12, '#dfe3df'); box(16, .6, 11, -95, 6.5, -12, '#3d7a8f'); for (let i = 0; i < 4; i++) put(new T.BoxGeometry(2.2, 1.7, .1), std('#ffd58c', glow('#ffb64f', 2)), -100.5 + i * 3.7, 3.8, -6.9); for (const z of [2, 6]) put(new T.CylinderGeometry(1, 1, 13, 20), std('#eef0ee'), -96, 1.4, z, 0, 0, Q); put(new T.CylinderGeometry(1.35, 1.35, 9, 28), band, -86, .7, 0, 0, 0, Q); put(new T.SphereGeometry(2.6, 24, 16), std('#eef0ee'), -106, 3, 5); put(new T.CylinderGeometry(.18, .25, 17, 10), band, -83, 8.5, -8)
  { const k = document.createElement('canvas'); k.width = 64; k.height = 40; const q = k.getContext('2d'); for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) { q.fillStyle = (i + j) % 2 ? '#16181b' : '#ffffff'; q.fillRect(i * 8, j * 8, 8, 8) } const t = new T.CanvasTexture(k); t.colorSpace = T.SRGBColorSpace; put(new T.PlaneGeometry(6, 3.7), new T.MeshStandardMaterial({ map: t, side: T.DoubleSide }), -86.1, 15, -8) }
  // trees on the slopes
  { const g = new T.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = new T.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(1 + .2 * noise(v.x * 2.3 + v.z, v.y * 2.3)); p.setXYZ(i, v.x, v.y, v.z) } g.computeVertexNormals(); const spots = []; for (let i = 0; i < 9000; i++) { const x = (R() - .5) * 520, z = 70 - R() * 420, y = land(x, z), sl = Math.abs(land(x + 1, z) - y) + Math.abs(land(x, z + 1) - y); if (y < WATER + 2.5 || sl > 1.05 || (Math.abs(x) > 76 && Math.abs(x) < 116 && z > -34 && z < 36) || (Math.abs(z) < 9 && Math.abs(x) < 84) || fbm(x * .035, z * .035, 3) < -.02) continue; spots.push([x, y, z, .8 + R() * 1.5]) } const m = new T.InstancedMesh(g, std('#ffffff'), spots.length), o = new T.Object3D(); spots.forEach(([x, y, z, s], i) => { o.position.set(x, y + s * .8, z); o.rotation.y = R() * 6; o.scale.set(s, s * 1.25, s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, C(['#4f6b35', '#5f7a3a', '#3f5a33', '#7d8a42'][i % 4])) }); m.castShadow = m.receiveShadow = true; S.add(m) }
  if (night) for (const [x, y, z, c, k, d] of [[94, 11, 4, '#ffbe6a', 900, 56], [93, 8, -12, '#ffb05a', 260, 30], [-94, 10, 2, '#ffcf8f', 700, 50]]) { const l = new T.PointLight(c, k, d); l.position.set(x, y, z); S.add(l) }
  S.add(new T.HemisphereLight(night ? '#8d92d2' : '#d9e8f5', night ? '#4b3d52' : '#9a8a62', night ? 1.35 : 1.55)); const l = new T.DirectionalLight(night ? '#ffb287' : '#fff0d2', night ? 1.8 : 3); l.position.set(night ? -150 : -110, night ? 62 : 120, 90); l.castShadow = true; l.shadow.mapSize.set(8192, 8192); Object.assign(l.shadow.camera, { left: -170, right: 170, top: 130, bottom: -130, near: 1, far: 600 }); l.shadow.normalBias = .1; S.add(l)
  const show = (slot, on) => { for (const o of slot) o.visible = on }
  for (const k in slots) for (const x of slots[k]) show(x, false)
  r.render(S, cam); const url = r.domElement.toDataURL('image/webp', .9)
  const x0 = Math.round(.1 * W), y0 = Math.round(.2 * H), w = Math.round(.84 * W), h = Math.round(.72 * H), k = document.createElement('canvas'); k.width = w; k.height = h
  const q = k.getContext('2d', { willReadFrequently: true }), shot = () => { r.render(S, cam); q.drawImage(r.domElement, 0, 0); return q.getImageData(0, 0, w, h).data }
  const patch = (A, B) => {
    const on = new Uint8Array(w * h); let l = w, t = h, rr = -1, bb = -1
    for (let i = 0; i < w * h; i++) { const j = i * 4; if (Math.abs(A[j] - B[j]) + Math.abs(A[j + 1] - B[j + 1]) + Math.abs(A[j + 2] - B[j + 2]) > 9) { on[i] = 1; const X = i % w, Y = (i - X) / w; if (X < l) l = X; if (X > rr) rr = X; if (Y < t) t = Y; if (Y > bb) bb = Y } }
    if (rr < 0) return null
    const pw = rr - l + 1, ph = bb - t + 1, m = document.createElement('canvas'); m.width = pw; m.height = ph; const mq = m.getContext('2d'), im = mq.createImageData(pw, ph)
    for (let Y = 0; Y < ph; Y++) for (let X = 0; X < pw; X++) { const i = (Y + t) * w + X + l, o = (Y * pw + X) * 4; if (on[i]) { im.data[o] = B[i * 4]; im.data[o + 1] = B[i * 4 + 1]; im.data[o + 2] = B[i * 4 + 2]; im.data[o + 3] = 255 } }
    mq.putImageData(im, 0, 0); return { x: x0 + l, y: y0 + t, w: pw, h: ph, url: m.toDataURL('image/png') }
  }
  let ready = false; const frame = () => { if (ready) return; ready = true; r.setSize(w, h); cam.setViewOffset(W, H, x0, y0, w, h) }
  window.patches = (part) => {
    frame(); const out = { solid: [], ghost: [], crane: [] }; let was = shot()
    if (part === 'ghost') { for (const g of slots.ghost) { show(g, true); out.ghost.push(patch(was, shot())); show(g, false) } return out }
    for (let n = 0; n <= N; n++) { show(slots.crane[n], true); out.crane.push(patch(was, shot())); show(slots.crane[n], false); if (n < N) { show(slots.solid[n], true); const now = shot(); out.solid.push(patch(was, now)); was = now } }
    for (const g of slots.solid) show(g, false); return out
  }
  return { url }
}
