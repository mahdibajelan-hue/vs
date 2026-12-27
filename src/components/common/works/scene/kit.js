// What the scenes of the control modules share, drawn in a worker from the project's own figures: dusk or day, a camera, ground, trees, solids and see-through ghosts.
import * as T from 'three'
import { R, noise, fbm, sm } from './noise.js'
export { T, R, noise, fbm, sm }
export const Q = Math.PI / 2, C = (h) => new T.Color(h)
/** a drawing surface; without a graphics card the browser draws with the processor, so the picture is made at half the size */
export function surface(W, H) {
  const canvas = new OffscreenCanvas(W, H), gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true }); if (!gl) throw new Error('webgl')
  const info = gl.getExtension('WEBGL_debug_renderer_info'), slow = /swiftshader|llvmpipe|software|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '')
  return { canvas, gl, slow, W: slow ? W / 2 : W, H: slow ? H / 2 : H }
}
export function stage(mode, G, o) {
  const night = mode === 'night', { W, H } = G, r = new T.WebGLRenderer({ canvas: G.canvas, context: G.gl, antialias: true, preserveDrawingBuffer: true })
  r.setSize(W, H, false); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = night ? 1.08 : 1
  const S = new T.Scene(), sky = night ? o.night ?? '#2b2a44' : o.day ?? '#dfe6e2'; S.background = C(sky); S.fog = new T.Fog(sky, o.fog?.[0] ?? 200, o.fog?.[1] ?? 520)
  const cam = new T.PerspectiveCamera(o.fov ?? 25, W / H, 1, 1500); cam.position.set(...o.eye); cam.lookAt(...o.at)
  const std = (c, x = {}) => new T.MeshStandardMaterial({ color: c, roughness: .75, ...x }), glow = (c, k) => ({ emissive: c, emissiveIntensity: night ? k : k * .3 })
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, to = S) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = !mat.transparent; m.receiveShadow = true; to.add(m); return m }
  const box = (w, h, d, x, y, z, c, x2, ry = 0) => add(new T.BoxGeometry(w, h, d), typeof c === 'string' ? std(c, x2) : c, x, y + h / 2, z, 0, ry), cyl = (a, b, len, x, y, z, c, rx = 0, rz = 0, x2) => add(new T.CylinderGeometry(a, b, len, 32), typeof c === 'string' ? std(c, x2) : c, x, y, z, rx, 0, rz)
  const tube = (P, rad, c, x2, seg = 200) => add(new T.TubeGeometry(new T.CatmullRomCurve3(P.map((p) => new T.Vector3(...p)), false, 'catmullrom', .12), seg, rad, 24), typeof c === 'string' ? std(c, x2) : c, 0, 0, 0)
  const lamp = (x, y, z, c, k, d) => { const l = new T.PointLight(c, night ? k : k * .12, d); l.position.set(x, y, z); S.add(l) }
  const ground = (w, d, nx, nz, z0, f) => { const g = new T.PlaneGeometry(w, d, nx - 1, nz - 1); g.rotateX(-Q); g.translate(0, 0, z0); const A = g.attributes.position, col = new Float32Array(A.count * 3), c = C('#fff'); for (let i = 0; i < A.count; i++) { A.setY(i, f(A.getX(i), A.getZ(i), c)); c.toArray(col, i * 3) } g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals(); const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); m.receiveShadow = m.castShadow = true; S.add(m); return m }
  const trees = (spots, cols = ['#4f6b35', '#5f7a3a', '#3f5a33', '#76853f']) => { const g = new T.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = new T.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(1 + .2 * noise(v.x * 2.3 + v.z, v.y * 2.3)); p.setXYZ(i, v.x, v.y, v.z) } g.computeVertexNormals(); const m = new T.InstancedMesh(g, std('#fff'), spots.length), o2 = new T.Object3D(); spots.forEach(([x, h, z, s], i) => { o2.position.set(x, h + s * .9, z); o2.rotation.set(0, R() * 6, 0); o2.scale.set(s, s * (1.1 + R() * .4), s); o2.updateMatrix(); m.setMatrixAt(i, o2.matrix); m.setColorAt(i, C(cols[i % cols.length])) }); m.castShadow = m.receiveShadow = true; S.add(m) }
  // work that should be there by now, or is still to come: glass with a bright edge
  const ghost = new T.MeshStandardMaterial({ color: '#dfe8ff', transparent: true, opacity: night ? .2 : .34, depthWrite: false, roughness: .2, emissive: '#9db4ff', emissiveIntensity: night ? .35 : .05 }), rim = new T.LineBasicMaterial({ color: '#eef3ff', transparent: true, opacity: .62 })
  const ghosted = (m) => { m.material = ghost; m.castShadow = false; if (m.geometry.type.startsWith('Tube')) { const p = m.geometry.parameters, V = []; for (let a = 0; a < 6; a++) { const G = new T.TubeGeometry(p.path, p.tubularSegments, p.radius, 6).attributes.position, L = []; for (let i = 0; i <= p.tubularSegments; i++) L.push(new T.Vector3().fromBufferAttribute(G, i * 7 + a)); m.add(new T.Line(new T.BufferGeometry().setFromPoints(L), rim)) } } else m.add(new T.LineSegments(new T.EdgesGeometry(m.geometry, 32), rim)); return m }
  const sun = (p, k = 1, half = 170) => { S.add(new T.HemisphereLight(night ? '#8a90d0' : '#d9e8f5', night ? '#3b3c52' : '#9a8a62', night ? 1.3 : 1.6)); const l = new T.DirectionalLight(night ? '#ffb48c' : '#fff0d2', (night ? 1.3 : 3) * k); l.position.set(...p); l.castShadow = true; l.shadow.mapSize.set(G.slow ? 2048 : 4096, G.slow ? 2048 : 4096); Object.assign(l.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 700 }); l.shadow.normalBias = .1; S.add(l) }
  // the sky or the wall behind it all, as a run of colours from the top down
  const backdrop = (stops, y = 82, h = 190, z = -300) => { const c = new OffscreenCanvas(4, 256), g = c.getContext('2d'), f = g.createLinearGradient(0, 0, 0, 256); for (const [a, b] of stops) f.addColorStop(a, b); g.fillStyle = f; g.fillRect(0, 0, 4, 256); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const m = add(new T.PlaneGeometry(1100, h), new T.MeshBasicMaterial({ map: t, fog: false, toneMapped: false }), 0, y, z); m.castShadow = m.receiveShadow = false; return m }
  // where a point of the scene falls on the picture, in shares of its width and height
  const at = (x, y, z) => { cam.updateMatrixWorld(); const v = new T.Vector3(x, y, z).project(cam); return [(v.x + 1) / 2, (1 - v.y) / 2] }
  const shoot = () => { r.render(S, cam) }
  return { night, S, cam, std, glow, add, box, cyl, tube, lamp, ground, trees, ghost, ghosted, sun, backdrop, at, shoot }
}
