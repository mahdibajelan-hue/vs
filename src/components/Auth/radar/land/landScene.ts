import { Color, CylinderGeometry, DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderer } from 'three'
import type { Domain } from './landModel'

/** Draws the land of problems. Heights are worked out once per set of signals into two textures (one channel per domain),
 * so a chosen domain can stand while the others sink without computing anything again. */
export interface Land { pick(i: number): void; dark(d: boolean): void; look(p: { x: number; y: number } | null): void; dispose(): void }
export type Project = (x: number, y: number, h: number) => [number, number]
const N = 320, TAU = Math.PI * 2, SPAN = 2.1, UP = .44

let grid: [number, number][] = [], perm: number[] = [], rough: Float32Array | null = null
function noise(x: number, y: number) {
  if (!grid.length) {
    let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
    grid = Array.from({ length: 256 }, () => { const a = r() * TAU; return [Math.cos(a), Math.sin(a)] }); const p = Array.from({ length: 256 }, (_, i) => i)
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]] } perm = [...p, ...p]
  }
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), p = f(u), q = f(v)
  const d = (a: number, b: number) => { const g = grid[perm[perm[(i + a) & 255] + ((j + b) & 255)]]; return g[0] * (u - a) + g[1] * (v - b) }
  return ((d(0, 0) * (1 - p) + d(1, 0) * p) * (1 - q) + (d(0, 1) * (1 - p) + d(1, 1) * p) * q) * 1.5
}
function ridge(x: number, y: number) { let s = 0, a = 1, w = 1; for (let o = 0; o < 6; o++) { let r = Math.max(0, 1 - Math.abs(noise(x, y)) * 1.4); r = r * r * w; w = Math.min(1, r * 1.6); s += r * a; a *= .46; const nx = x * 1.62 - y * 1.21 + 5.3; y = x * 1.21 + y * 1.62 + 1.7; x = nx } return s / 1.6 }
const at = (i: number) => (i / (N - 1) - .5) * SPAN

function heights(domains: Domain[]) {
  if (!rough) { rough = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (Math.hypot(at(i), at(j)) < 1.05) rough[j * N + i] = ridge(at(i) * 2.6 + 3, at(j) * 2.6 + 9) }
  const out = domains.map(() => new Float32Array(N * N))
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = at(i), y = at(j), r = Math.hypot(x, y); if (r > 1) continue
    const wx = x + .05 * noise(x * 3, y * 3 + 7), wy = y + .05 * noise(x * 3 + 11, y * 3), edge = Math.min(1, (1 - r) / .16), k = j * N + i
    domains.forEach((d, n) => { let h = 0; for (const s of d.hills) { const q = ((wx - s.x) ** 2 + (wy - s.y) ** 2) / (s.width * s.width); if (q < 6) h += s.height * Math.exp(-q * 1.25) } if (h) out[n][k] = (h / (1 + h * .42)) * (.5 + .72 * rough![k]) * edge })
  }
  return out
}

const FIELD = `uniform sampler2D A,B;uniform vec4 wa,wb;uniform float grow;float H(vec2 p){vec2 u=p/${SPAN}+.5;return(dot(texture2D(A,u),wa)+dot(texture2D(B,u),wb))*grow*${UP};}`
const LAND = `${FIELD}varying vec2 p;varying float h;uniform float t,dark,pick;uniform float edges[8];uniform vec2 look;
void main(){float r=length(p);if(r>1.)discard;float e=.0075;vec3 n=normalize(vec3(H(p-vec2(e,0.))-H(p+vec2(e,0.)),2.*e,H(p-vec2(0.,e))-H(p+vec2(0.,e))));
vec3 L=normalize(vec3(-.72,.5,-.42));float sh=1.;for(int i=1;i<12;i++){float d=float(i)*.04;sh=min(sh,1.-smoothstep(0.,.05,H(p+L.xz*d)-(h+L.y*d/length(L.xz))));}
float D=max(dot(n,L),0.)*mix(.25,1.,sh);
vec3 low=mix(vec3(.80,.86,.87),vec3(.085,.16,.27),dark),mid=mix(vec3(.72,.77,.70),vec3(.20,.29,.38),dark),hot=mix(vec3(.93,.66,.34),vec3(.82,.50,.24),dark),red=mix(vec3(.82,.25,.19),vec3(.93,.27,.21),dark);
vec3 c=mix(low,mid,smoothstep(.015,.09,h));c=mix(c,hot,smoothstep(.1,.21,h));c=mix(c,red,smoothstep(.235,.35,h));c*=mix(.62+.62*D,.42+1.05*D,dark);c+=mix(vec3(.05,.03,.01),vec3(.16,.09,.04),dark)*D;
float k=h/.022,w=fwidth(k);float ln=(1.-smoothstep(.3,1.2,abs(fract(k+.5)-.5)/max(w,.001)))*(1.-smoothstep(.2,.55,w))*smoothstep(.012,.04,h);c=mix(c,mix(vec3(.12,.2,.3),vec3(.8,.88,1.),dark),ln*.2);
vec3 ink=mix(vec3(.16,.26,.36),vec3(.62,.78,.95),dark);float a=atan(p.y,p.x);if(a<0.)a+=6.28318;float fw=fwidth(p.x)+fwidth(p.y),mine=-1.;
for(int i=0;i<8;i++){if(edges[i]>8.)break;float da=abs(a-edges[i]);da=min(da,6.28318-da);c=mix(c,ink,(1.-smoothstep(fw*.4,fw*1.1,da*r))*.3*step(.12,r)*step(.5,edges[7]));if(a>=edges[i])mine=float(i);}
for(int i=1;i<4;i++){float d=abs(r-float(i)*.3),f=fwidth(r);c=mix(c,ink,(1.-smoothstep(f*.4,f*1.2,d))*.13);}
if(t>=0.){float sw=mod(a-t,6.28318)/6.28318;c+=mix(vec3(.02,.16,.11),vec3(.05,.36,.27),dark)*pow(sw,14.)*.55*smoothstep(0.,.15,r);}
if(pick>=0.&&abs(mine-pick)>.5)c=mix(c,low*.9,.5);float d=length(p-look);c+=vec3(1.,.85,.6)*exp(-d*d*380.)*.5;
c=mix(c,mix(vec3(.1,.62,.47),vec3(.3,.92,.68),dark),smoothstep(.985,.995,r)*.85);gl_FragColor=vec4(c,1.);}`

export function makeLand(el: HTMLElement, domains: Domain[], { dark, calm: still0, onFrame }: { dark: boolean; calm: boolean; onFrame: (project: Project, height: (x: number, y: number) => number) => void }): Land {
  const gl = new WebGLRenderer({ antialias: true, alpha: true }); let calm = still0, weak = 0, ratio = Math.min(window.devicePixelRatio || 1, 1.75); gl.setPixelRatio(ratio); gl.setClearColor(new Color(0), 0); el.prepend(gl.domElement)
  const hs = heights(domains), tex = [0, 1].map((b) => { const a = new Uint16Array(N * N * 4); for (let n = 0; n < 4; n++) { const h = hs[b * 4 + n]; if (h) for (let k = 0; k < N * N; k++) a[k * 4 + n] = DataUtils.toHalfFloat(h[k]) } const t = new DataTexture(a, N, N, RGBAFormat, HalfFloatType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t })
  const U = { A: { value: tex[0] }, B: { value: tex[1] }, wa: { value: new Vector4(1, 1, 1, 1) }, wb: { value: new Vector4(1, 1, 1, 1) }, pick: { value: -1 }, t: { value: calm ? -1 : 0 }, dark: { value: dark ? 1 : 0 }, edges: { value: [...domains.map((d) => d.from), ...Array<number>(8).fill(9)].slice(0, 8) }, grow: { value: calm ? 1 : 0 }, look: { value: new Vector2(9, 9) } }
  // one domain alone needs no border
  if (domains.length < 2) U.edges.value[7] = 0
  const scene = new Scene(), cam = new PerspectiveCamera(26, 1, .1, 50)
  const top = new PlaneGeometry(2, 2, 220, 220); top.rotateX(-Math.PI / 2)
  const land = new Mesh(top, new ShaderMaterial({ uniforms: U, vertexShader: `${FIELD}varying vec2 p;varying float h;void main(){p=position.xz;h=H(p);gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,h,p.y,1.);}`, fragmentShader: LAND }))
  const rim = new Mesh(new CylinderGeometry(1, .965, .075, 160, 1, true), new ShaderMaterial({ uniforms: U, vertexShader: 'varying float y;varying vec3 q;void main(){y=uv.y;q=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;varying vec3 q;uniform float dark;void main(){vec3 c=mix(vec3(.55,.63,.67),vec3(.09,.15,.25),dark)*(.75-.25*q.x)*(.8+.2*step(.5,fract(y*3.+sin(q.x*6.)*.12)));gl_FragColor=vec4(c,1.);}' })); rim.position.y = -.038; scene.add(land, rim)

  let W = 1, H = 1, yaw = 0, turn = 0, raf = 0, last = 0, began = 0, seen = true, slow = 0, wait = 30, dirty = true
  const want = domains.map(() => 1), have = domains.map(() => 1), v = new Vector3()
  const project: Project = (x, y, h) => { v.set(x, h, y).project(cam); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H] }
  const height = (x: number, y: number) => { const k = Math.round((y / SPAN + .5) * (N - 1)) * N + Math.round((x / SPAN + .5) * (N - 1)); let s = 0; hs.forEach((a, n) => { s += a[k] * have[n] }); return s * U.grow.value * UP }
  const size = () => { W = el.clientWidth || 1; H = el.clientHeight || 1; gl.setSize(W, H); cam.aspect = W / H; cam.fov = Math.max(26, (2 * Math.atan(.285 / (W / H)) * 180) / Math.PI); cam.updateProjectionMatrix(); dirty = true }
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    if (!seen || document.hidden || now - last < wait) return
    // a computer without a graphics card: fewer pixels first, then fewer frames, then a still picture drawn only on change
    if (last && !calm) { slow = now - last > 80 + (weak > 1 ? 140 : 0) ? slow + 1 : Math.max(0, slow - 1); if (slow > 5) { slow = 0; weak++; if (weak === 1) { ratio = Math.min(ratio, .8); gl.setPixelRatio(ratio); size() } else if (weak === 2) wait = 140; else { calm = true; U.t.value = -1; U.grow.value = 1; dirty = true } } }
    last = now; began ||= now; const s = (now - began) / 1000
    if (!calm) { U.t.value = (s * .42) % TAU; U.grow.value = 1 - (1 - Math.min(1, s / 1.5)) ** 3 }
    const goal = (calm ? 0 : Math.sin(s * .12) * .1) + turn, still = calm && !dirty && Math.abs(goal - yaw) < .001
    if (still) return
    yaw = calm ? goal : yaw + (goal - yaw) * .12; have.forEach((h, i) => { have[i] = calm ? want[i] : h + (want[i] - h) * .14 }); dirty = false
    U.wa.value.fromArray([0, 1, 2, 3].map((i) => have[i] ?? 0)); U.wb.value.fromArray([4, 5, 6, 7].map((i) => have[i] ?? 0))
    cam.position.set(Math.sin(yaw) * 2.95, 2.75, Math.cos(yaw) * 2.95); cam.lookAt(0, .05, 0); cam.updateMatrixWorld(); gl.render(scene, cam); onFrame(project, height)
  }
  const ro = new ResizeObserver(size), io = new IntersectionObserver((e) => { seen = e[0].isIntersecting; last = 0 }); ro.observe(el); io.observe(el); size(); raf = requestAnimationFrame(frame)
  let px: number | null = null
  const down = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('button')) return; px = e.clientX; el.setPointerCapture(e.pointerId) }, move = (e: PointerEvent) => { if (px == null) return; turn -= (e.clientX - px) * .006; px = e.clientX }, up = () => { px = null }
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  return {
    pick(i) { U.pick.value = i; want.forEach((_, k) => { want[k] = i < 0 || k === i ? 1 : .28 }); dirty = true },
    dark(d) { U.dark.value = d ? 1 : 0; dirty = true },
    look(p) { U.look.value.set(p?.x ?? 9, p?.y ?? 9); dirty = true },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); tex.forEach((t) => t.dispose()); for (const m of [land, rim]) { m.geometry.dispose(); m.material.dispose() } gl.dispose(); gl.forceContextLoss(); gl.domElement.remove() },
  }
}
