import { GESTURES, LOOKS, opensDrawing, OVER_DRAWING, REST_FACE, REST_HAND, type Face, type Hand, type Mood } from './moods'
import { heard, shining } from '../lib/heard'
import { lips } from './voiceMeter'

const TAU = Math.PI * 2, LEAF_S = 1.25, RISE_S = 2.1, PAD = .09
const VERTEX = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}'

/** who is drawn: his picture, how it bends, and what belongs to him alone */
export interface Character {
  name: string
  /** the picture's size, and the coordinates of its upper left corner */
  w: number; h: number; x: number; y: number
  /** the textures T, HT, MT of his shader */
  art: string[]
  /** how wide each of them lies in the picture */
  wide: number[]
  still: string
  fragment: string
  /** a light runs along this line while he thinks */
  path: [number, number][]
  /** the colour of that line's head */
  pathColor: string
  /** he comes out of the treasury of wisdom, and his book turns its pages */
  treasury?: boolean
  /** the medallion on his chest, in the picture's coordinates: it lights up while he hears somebody */
  medal?: { x: number; y: number; rx: number; ry: number }
  /** he holds a drawing that can be rolled up */
  folds?: boolean
}
/** the light around the figure reaches this far beyond each side */
export const lightSize = (c: Character): [number, number] => [Math.round(c.w * (1 + PAD * 2)), Math.round(c.h * (1 + PAD * 2))]

export interface Living {
  mood: (m: Mood) => void
  /** he comes: the sage of the treasury through its door of light, every time */
  appear: () => void
  leave: () => void
  /** he speaks without sound that can be measured (the device's own voice): the lips follow the letters */
  words: (text: string | null) => void
  /** where the pointer is, -1..1 from his face */
  look: (x: number, y: number) => void
  run: (on: boolean) => void
  destroy: () => void
}

/** slow start, slow stop, as an arm moves */
const ease = (s: number) => (s <= 0 ? 0 : s >= 1 ? 1 : s * s * s * (10 + s * (6 * s - 15)))
const between = (a: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, a))
const any = (n: number) => (Math.random() - .5) * n

/** a path between two poses that can be read at any moment, also a little in the past */
class Glide {
  private a: number[]; private b: number[]; private at = 0; private len = 1
  constructor(rest: readonly number[]) { this.a = [...rest]; this.b = [...rest] }
  read(t: number): number[] { const s = ease((t - this.at) / this.len); return this.a.map((v, i) => v + (this.b[i] - v) * s) }
  go(to: readonly number[], now: number, len: number) { this.a = this.read(now); this.b = [...to]; this.at = now; this.len = len }
}

const LETTERS: Record<string, [number, number]> = { آ: [1, .1], ا: [.8, .15], ع: [.6, .1], ه: [.45, .1], و: [.42, -1], ی: [.3, .8], ئ: [.3, .5], ب: [0, 0], پ: [0, 0], م: [0, 0], ف: [.1, .2], ش: [.25, -.5], چ: [.25, -.5], ج: [.25, -.5], ژ: [.25, -.5] }
function lettersOf(text: string): { steps: [number, number, number][]; end: number } {
  const steps: [number, number, number][] = []; let at = .15
  for (const c of text) {
    if (/[.؟!]/.test(c)) { steps.push([at, 0, 0]); at += .42 } else if (/[،؛\s]/.test(c)) { steps.push([at, .05, 0]); at += /\s/.test(c) ? .055 : .26 } else if (c !== '‌') { const v = LETTERS[c] ?? [.3 + .14 * Math.sin(at * 23), .1]; steps.push([at, v[0], v[1]]); at += .078 }
  }
  steps.push([at, 0, 0]); return { steps, end: at + .25 }
}

/** old paper, so that a turned sheet matches the painted page blocks */
function paperOf(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); if (!x) return c
  for (let i = 0; i < 90; i++) { const a = Math.random() * 256, b = Math.random() * 256, r = 14 + Math.random() * 46, g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, Math.random() < .55 ? 'rgba(126,82,32,.13)' : 'rgba(255,246,214,.17)'); g.addColorStop(1, 'rgba(160,110,50,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256) }
  for (let i = 0; i < 210; i++) { const a = Math.random() * 256, b = Math.random() * 256, l = 18 + Math.random() * 60; x.strokeStyle = Math.random() < .6 ? 'rgba(104,66,26,.13)' : 'rgba(255,248,222,.2)'; x.lineWidth = .5 + Math.random() * .9; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + l * .5, b + any(5), a + l, b + any(7)); x.stroke() }
  return c
}

const UNIFORMS = ['t', 'breath', 'yaw', 'pitch', 'roll', 'blinkL', 'blinkR', 'gx', 'gy', 'brow', 'frown', 'smile', 'open_', 'wide', 'glow', 'show', 'swing', 'glint', 'arm', 'hnd', 'fold', 'lamp'] as const
type Uniform = typeof UNIFORMS[number]
function program(gl: WebGLRenderingContext, fragment: string, pieces: number): Record<Uniform, WebGLUniformLocation | null> {
  const part = (kind: number, src: string) => { const s = gl.createShader(kind); if (!s) throw new Error('shader'); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s }
  const p = gl.createProgram(); gl.attachShader(p, part(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(p, part(gl.FRAGMENT_SHADER, fragment)); gl.linkProgram(p); gl.useProgram(p)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  for (let n = 0; n < pieces; n++) {
    gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.uniform1i(gl.getUniformLocation(p, ['T', 'HT', 'MT'][n]), n)
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  }
  return Object.fromEntries(UNIFORMS.map((k) => [k, gl.getUniformLocation(p, k)])) as Record<Uniform, WebGLUniformLocation | null>
}
/** The painting is several times larger than he stands on the page; read as it is, its gold threads and hair break up into dots. It is brought down by halves to the size he is drawn in. */
function brought(im: HTMLImageElement, wide: number): TexImageSource {
  let from: HTMLImageElement | HTMLCanvasElement = im, w = im.naturalWidth, h = im.naturalHeight; if (wide >= w * .9) return im
  while (w > wide) { const k = Math.max(.5, wide / w), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext('2d'); if (!x) return im; x.imageSmoothingQuality = 'high'; x.drawImage(from, 0, 0, c.width, c.height); from = c; if (c.width >= w) break; w = c.width; h = c.height }
  return from
}
/** throws when the browser cannot draw him; the caller then shows the still picture */
export async function bringToLife(who: Character, o: { figure: HTMLCanvasElement; /** behind him: the turning sheets */ behind: HTMLCanvasElement; /** before him: light */ light: HTMLCanvasElement; calm: boolean; onLost: () => void }): Promise<Living> {
  const { w: W, h: H, path, treasury = false, folds = false } = who, [FX_W, FX_H] = lightSize(who)
  const gl = o.figure.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false }), back = o.behind.getContext('2d'), front = o.light.getContext('2d')
  if (!gl || !back || !front) throw new Error('no_webgl')
  const art = await Promise.all(who.art.map(async (src) => { const i = new Image(); i.decoding = 'async'; i.src = src; await i.decode(); return i }))
  const at = program(gl, who.fragment, art.length), paper = back.createPattern(paperOf(), 'repeat'), { calm } = o
  const lost = (e: Event) => { e.preventDefault(); run(false); o.onLost() }; o.figure.addEventListener('webglcontextlost', lost)

  const X = (x: number) => x - who.x + W * PAD, Y = (y: number) => y - who.y + H * PAD, KEYS = Object.keys(REST_FACE) as (keyof Face)[]
  const face: Face = { ...REST_FACE }, speed: Face = { ...REST_FACE }, arm = { x: 0, y: 0, wrist: 0, fingers: 0, thumb: 0, near: 0 }
  const hand = new Glide(REST_HAND), head = new Glide([0, 0, 0])
  let mood: Mood = 'idle', since = 0, now = 0, show = 0, rise = -9, full = false, gone = true, breath = 0
  let mouth = 0, round = 0, text: ReturnType<typeof lettersOf> | null = null, textAt = 0, talking = false, px = 0, py = 0
  let nextHand = 0, beat = -9, nextHead = 0, blinkAt = 1.6, blinkOn = -9, glintOn = -9, nextGlint = 6, swing = 0, swingV = 0, armWas = 0
  let sheets: { a: number; r: number; z: number; s: number; h: number; ph: number }[] = [], motes: { x: number; y: number; vx: number; vy: number; l: number; d: number; r: number; gold: boolean }[] = [], leaves: number[] = [], nextLeaf = 0, pathOn = 0
  const roll = new Glide([0]); let fold = 0, lamp = 0, hearing = false, woke = -9, nextRing = 0, rings: { at: number; k: number }[] = []

  function moveHand(dt: number) {
    if (calm) return
    if (now > nextHand) {
      const own = LOOKS[mood].hand
      if (talking) { const big = mood === 'explaining' ? 1 : .65, g = GESTURES[Math.floor(Math.random() * GESTURES.length)], len = .55 + Math.random() * .4; hand.go(g.map((v, i) => v * big + own[i] * .35), now, len); beat = now; nextHand = now + len + .15 + Math.random() * (mood === 'explaining' ? .7 : 1.5) }
      else { const len = 1.1 + Math.random() * .9, loose: Hand = [1.2, 1.2, .04, .065, .05, .13]; hand.go(own.map((v, i) => v + any(loose[i])), now, len); nextHand = now + len + 1.4 + Math.random() * 3.2 }
    }
    // the forearm leads; the wrist and then the fingers arrive a moment later
    const a = hand.read(now), w = hand.read(now - .1), f = hand.read(now - .19)
    arm.x = a[0]; arm.y = a[1] - breath * 1.35; arm.wrist = w[2] + breath * .0036; arm.fingers = f[3] + breath * .0054; arm.thumb = f[4]; arm.near = a[5]
    // the medallion is a small pendulum pushed by the body
    const push = (arm.x - armWas) / Math.max(dt, .001) * .0011 + face.yaw * .012; armWas = arm.x
    swingV += ((push + .006 * Math.sin(now * 1.25) - swing) * 22 - swingV * 2.2) * dt; swing = between(swing + swingV * dt, -.035, .035)
    if (now > nextGlint) { glintOn = now; nextGlint = now + 9 + Math.random() * 8 }
  }
  function step(dt: number) {
    const look = LOOKS[mood], age = now - since, to: Face = { ...REST_FACE, ...look.face, ...(folds && look.reads ? OVER_DRAWING : {}) }, live = calm ? 0 : 1 - (look.still ?? 0)
    // the head rests, then goes to a new place; it does not sway
    if (now > nextHead) { const len = .7 + Math.random() * .8; head.go([any(.62), any(.36), any(.034)], now, len); nextHead = now + len + .8 + Math.random() * 2.6 }
    const h = head.read(now); to.yaw += live * h[0]; to.pitch += live * h[1]; to.roll += live * h[2]
    if (mood === 'idle' || mood === 'listening') { to.gx += px * .75; to.gy += py * .5; to.yaw += px * .35; to.pitch += py * .2 }
    if (look.nods) { if (age < 1.5) to.pitch += .85 * Math.sin(age * 4.2); to.glow *= Math.max(.15, 1 - age * .4) }
    const heard = lips(); let open = heard?.open ?? 0, wide = heard?.wide ?? 0
    if (!heard && text) { const t = now - textAt; for (const s of text.steps) { if (s[0] > t) break; open = s[1]; wide = s[2] } if (t > text.end) text = null }
    const was = talking; talking = !!heard || !!text; if (talking !== was) nextHand = now
    mouth += (open * .78 - mouth) * (1 - Math.exp(-dt * (open < mouth ? 24 : 19))); round += (wide * .7 - round) * (1 - Math.exp(-dt * 13))
    if (talking) { to.pitch += mouth * .07 + .3 * Math.sin(Math.PI * between((now - beat - .12) / .5, 0, 1)); to.brow += mouth * .14 * Math.max(0, Math.sin(now * 1.9)) }
    for (const k of KEYS) { const s = k === 'gx' || k === 'gy' ? 260 : 46; speed[k] += ((to[k] - face[k]) * s - speed[k] * 2 * Math.sqrt(s)) * dt; face[k] += speed[k] * dt }
    if (now > blinkAt) { blinkOn = now; blinkAt = now + (Math.random() < .14 ? .32 : 2.4 + Math.random() * 3.4) }
    const q = (now % 4.6) / 4.6; breath = calm ? 0 : q < .4 ? ease(q / .4) * 2 - 1 : 1 - 2 * ease((q - .4) / .52)
    moveHand(dt); fold = roll.read(now)[0]
    show = gone ? Math.max(0, show - dt * 3.2) : calm ? 1 : Math.max(show, Math.min(1, (now - rise - (full ? .55 : .05)) / (full ? 1.05 : .6)))
  }
  function drawFigure(c: WebGLRenderingContext) {
    c.clearColor(0, 0, 0, 0); c.clear(c.COLOR_BUFFER_BIT); if (show <= 0) return
    const b = now - blinkOn, shut = b < 0 || b > .25 ? 0 : b < .075 ? b / .075 : b < .11 ? 1 : 1 - (b - .11) / .14, lid = Math.max(0, face.lid), eye = Math.min(1, Math.max(shut, lid + (1 - lid) * shut))
    const v: Partial<Record<Uniform, number>> = { t: now, breath, yaw: face.yaw, pitch: face.pitch, roll: face.roll, blinkL: eye, blinkR: eye, gx: face.gx, gy: face.gy, brow: face.brow - shut * .12, frown: face.frown, smile: face.smile, open_: mouth, wide: round, glow: face.glow, show, swing, fold, lamp, glint: between((now - glintOn) / 1.3, 0, 1) }
    for (const k in v) c.uniform1f(at[k as Uniform], v[k as Uniform] as number)
    c.uniform4f(at.arm, arm.x, arm.y, arm.wrist, arm.fingers); c.uniform3f(at.hnd, arm.thumb, arm.near, 0); c.drawArrays(c.TRIANGLES, 0, 3)
  }
  /** a sheet of the book itself, hinged at the spine. It is drawn behind him, so covers, page blocks and fingers hide it as they hide the other pages: it leaves the right block and lies down on the left one */
  function drawSheets(c: CanvasRenderingContext2D) {
    if (!treasury) return
    c.clearRect(0, 0, W, H); const q = (now - rise) / RISE_S; if (!gone && !calm && q >= 0 && q < 1) drawDoor(c, q); if (gone || show < 1) return
    const sx = 977, sy = 600 - breath * 2.3, dx = -46, dy = 190
    for (const born of leaves) {
      const k = ease((now - born) / LEAF_S), u = 1 - k, v = Math.sin(Math.PI * k), ex = sx + u * u * 96 - 124 * u * k - k * k * 207, ey = sy - u * u * 122 - 472 * u * k - k * k * 52, mx = (sx + ex) / 2 + v * 32, my = (sy + ey) / 2 - v * 19.5
      const point = (t: number, down: number): [number, number] => [(1 - t) ** 2 * sx + 2 * t * (1 - t) * mx + t * t * ex + dx * down, (1 - t) ** 2 * sy + 2 * t * (1 - t) * my + t * t * ey + dy * down]
      const top = (down: number) => { c.beginPath(); c.moveTo(sx + dx * down, sy + dy * down); c.quadraticCurveTo(mx + dx * down, my + dy * down, ex + dx * down, ey + dy * down) }
      c.save(); top(0); c.lineTo(ex + dx, ey + dy); c.quadraticCurveTo(mx + dx, my + dy, sx + dx, sy + dy); c.closePath()
      const g = c.createLinearGradient(sx, sy, ex, ey), dim = .86 + .14 * Math.cos(Math.PI * k), tint = (r: number, gr: number, b: number) => `rgb(${Math.round(r * dim)},${Math.round(gr * dim)},${Math.round(b * dim)})`
      g.addColorStop(0, tint(255, 240, 200)); g.addColorStop(.3, tint(249, 226, 176)); g.addColorStop(.72, tint(243, 216, 164)); g.addColorStop(1, tint(228, 194, 138)); c.fillStyle = g; c.fill(); c.clip()
      if (paper) { c.save(); c.translate(sx, sy); c.rotate(Math.atan2(ey - sy, ex - sx)); c.fillStyle = paper; c.fillRect(-60, -120, 360, 420); c.restore() }
      const lit = c.createRadialGradient(sx, sy, 4, sx, sy, 120); lit.addColorStop(0, 'rgba(255,238,170,.75)'); lit.addColorStop(1, 'rgba(255,226,150,0)'); c.fillStyle = lit; c.fillRect(0, 0, W, H)
      c.lineWidth = 2.1; c.strokeStyle = 'rgba(104,64,24,.2)'
      for (let i = 0; i < 14; i++) { c.setLineDash([9 + i * 5 % 9, 2.5, 17 - i % 4 * 3, 3, 6, 2]); c.beginPath(); for (let t = .12; t <= .86; t += .08) c.lineTo(...point(t, .12 + i * .06)); c.stroke() }
      c.setLineDash([]); c.strokeStyle = 'rgba(176,124,44,.6)'; c.lineWidth = 1.4; top(.055); c.stroke(); c.restore()
      c.strokeStyle = 'rgba(255,242,206,.75)'; c.lineWidth = 1.3; top(0); c.stroke(); c.strokeStyle = 'rgba(120,80,36,.35)'; c.lineWidth = .8; c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex + dx, ey + dy); c.stroke()
    }
  }
  /** the door he comes through: a pointed arch of light that opens from a slit, and closes again behind him */
  function drawDoor(c: CanvasRenderingContext2D, q: number) {
    const wide = ease(q / .34) * (1 - ease((q - .72) / .28) * .9), lit = Math.min(1, q * 7) * (1 - ease((q - .74) / .26)), cx = 600 - who.x, foot = 905 - who.y, w = 20 + 325 * wide, tip = 10, side = 330
    if (lit <= 0) return
    const arch = (k: number) => { const u = w * k, t = tip + (1 - k) * -40; c.beginPath(); c.moveTo(cx - u, foot); c.lineTo(cx - u, side); c.bezierCurveTo(cx - u, side - 150, cx - u * .42, t + 70, cx, t); c.bezierCurveTo(cx + u * .42, t + 70, cx + u, side - 150, cx + u, side); c.lineTo(cx + u, foot); c.closePath() }
    c.save(); c.globalAlpha = lit
    const halo = c.createRadialGradient(cx, 480, 40, cx, 480, 560); halo.addColorStop(0, 'rgba(255,224,150,.55)'); halo.addColorStop(.55, 'rgba(96,206,208,.16)'); halo.addColorStop(1, 'rgba(40,110,170,0)'); c.fillStyle = halo; c.fillRect(0, 0, W, H)
    arch(1); const g = c.createLinearGradient(0, tip, 0, foot); g.addColorStop(0, '#fff3cf'); g.addColorStop(.45, '#ffe1a0'); g.addColorStop(.82, 'rgba(255,205,120,.85)'); g.addColorStop(1, 'rgba(255,196,104,0)'); c.fillStyle = g; c.fill()
    c.save(); arch(1); c.clip(); const heart = c.createRadialGradient(cx, 470, 10, cx, 470, 330); heart.addColorStop(0, 'rgba(255,255,246,.95)'); heart.addColorStop(1, 'rgba(255,250,226,0)'); c.fillStyle = heart; c.fillRect(0, 0, W, H)
    // rays from the depth of the room
    for (let i = 0; i < 9; i++) { const a = (i - 4) * .17 + Math.sin(now * .7 + i) * .02; c.beginPath(); c.moveTo(cx, 430); c.lineTo(cx + Math.sin(a - .03) * 900, 430 + Math.cos(a - .03) * 900); c.lineTo(cx + Math.sin(a + .03) * 900, 430 + Math.cos(a + .03) * 900); c.fillStyle = 'rgba(255,255,255,.16)'; c.fill() }
    c.restore()
    // its two frames: gold, and turquoise around it
    const fade = (r: string) => { const s = c.createLinearGradient(0, tip, 0, foot); s.addColorStop(0, `rgba(${r},1)`); s.addColorStop(.75, `rgba(${r},.9)`); s.addColorStop(1, `rgba(${r},0)`); return s }
    c.lineWidth = 9; c.strokeStyle = fade('240,190,84'); arch(1); c.stroke(); c.lineWidth = 3; c.strokeStyle = fade('88,213,210'); arch(1.07); c.stroke()
    c.restore()
  }
  const mote = (x: number, y: number, v: number, gold: boolean) => { motes.push({ x, y, vx: any(v), vy: -(.25 + Math.random()) * v, l: 1, d: .45 + Math.random() * .7, r: .8 + Math.random() * 2, gold }) }
  function drawTreasury(c: CanvasRenderingContext2D, q: number) {
    const env = Math.sin(Math.PI * Math.min(1, q * 1.02)), cx = X(600), cy = Y(560)
    c.save(); c.globalCompositeOperation = 'lighter'
    const g = c.createRadialGradient(cx, cy, 10, cx, cy, 620); g.addColorStop(0, `rgba(255,222,140,${.75 * env})`); g.addColorStop(.35, `rgba(80,200,205,${.28 * env})`); g.addColorStop(1, 'rgba(30,90,160,0)'); c.fillStyle = g; c.fillRect(0, 0, FX_W, FX_H)
    if (full) for (let i = 0; i < 3; i++) {
      const k = 1 - i * .17 + q * .1, w = 470 * k, b = Y(900), t = b - 900 * k, s = b - 560 * k
      c.globalAlpha = env * (.55 - i * .14); c.strokeStyle = i % 2 ? '#58d5d2' : '#f0c56a'; c.lineWidth = 3 - i * .7; c.setLineDash([2600]); c.lineDashOffset = 2600 * (1 - Math.min(1, q * 2.4))
      c.beginPath(); c.moveTo(cx - w, b); c.lineTo(cx - w, s); c.bezierCurveTo(cx - w, s - 190 * k, cx - w * .42, t + 90 * k, cx, t); c.bezierCurveTo(cx + w * .42, t + 90 * k, cx + w, s - 190 * k, cx + w, s); c.lineTo(cx + w, b); c.stroke()
    }
    c.restore()
    for (const s of sheets) {
      const k = Math.max(0, (q - s.h) / (1 - s.h)), a = s.a + k * s.s * 2.1, r = s.r * (.25 + 1.1 * Math.sin(k * 2.2)), turn = Math.cos(k * 9 + s.ph)
      c.save(); c.translate(cx + Math.cos(a) * r, cy - 90 - k * 170 + Math.sin(a) * r * .55); c.rotate(a * .5 + k); c.scale(s.z * (.25 + .75 * Math.abs(turn)), s.z); c.globalAlpha = Math.sin(Math.PI * Math.min(1, k)) * .92
      c.fillStyle = turn > 0 ? '#f7e7c0' : '#e2c98f'; c.beginPath(); c.moveTo(-26, -36); c.quadraticCurveTo(0, -44, 26, -34); c.lineTo(26, 36); c.quadraticCurveTo(0, 28, -26, 36); c.fill()
      c.strokeStyle = 'rgba(120,84,32,.4)'; c.lineWidth = 1.4; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-18, -24 + i * 9); c.quadraticCurveTo(0, -29 + i * 9, 18, -23 + i * 9); c.stroke() } c.restore()
    }
    for (let i = 0; i < (full ? 3 : 1); i++) mote(X(600 + any(760)), Y(700 + any(360)), 190, Math.random() < .6)
  }
  /** the medallion listens: a short flash when the microphone opens, light and rings while a voice is heard, dark in a pause */
  function listen(dt: number) {
    const v = heard(); if ((v !== null) !== hearing) { hearing = v !== null; if (hearing) { woke = now; nextRing = now } }
    const flash = Math.max(0, 1 - (now - woke) / .7), to = Math.max(shining(), !v ? flash * .9 : Math.max(.5 + v * .5, flash * .9)), blink = calm || v === null ? 1 : .86 + .14 * Math.sin(now * 13)
    lamp += (to * blink - lamp) * (1 - Math.exp(-dt * (to > lamp ? 22 : 7))); if (lamp < .004) lamp = 0
    if (!calm && v && v > .28 && now > nextRing) { rings.push({ at: now, k: v }); nextRing = now + .34 } rings = rings.filter((r) => now - r.at < 1.1)
  }
  function drawLamp(c: CanvasRenderingContext2D) {
    const m = who.medal; if (!m || gone || show < 1 || (!lamp && !rings.length)) return
    c.save(); c.globalCompositeOperation = 'lighter'; c.translate(X(m.x - Math.sin(swing) * (m.y - 560)), Y(m.y - breath * 2.6)); c.rotate(.06)
    const g = c.createRadialGradient(0, 0, m.rx * .3, 0, 0, m.ry * 3.1); g.addColorStop(0, `rgba(150,255,246,${.7 * lamp})`); g.addColorStop(.3, `rgba(84,232,230,${.55 * lamp})`); g.addColorStop(.58, `rgba(96,214,226,${.2 * lamp})`); g.addColorStop(1, 'rgba(80,200,220,0)'); c.fillStyle = g; c.fillRect(-m.ry * 3.1, -m.ry * 3.1, m.ry * 6.2, m.ry * 6.2)
    c.strokeStyle = `rgba(190,255,248,${.9 * lamp})`; c.lineWidth = 3; c.beginPath(); c.ellipse(0, 0, m.rx, m.ry, 0, 0, TAU); c.stroke()
    for (const r of rings) { const k = (now - r.at) / 1.1, z = 1 + k * (1.3 + r.k * .9); c.strokeStyle = `rgba(112,236,232,${(1 - k) ** 2 * (.5 + .5 * r.k)})`; c.lineWidth = 5 - k * 3; c.beginPath(); c.ellipse(0, 0, m.rx * 1.15 * z, m.ry * 1.12 * z, 0, 0, TAU); c.stroke() }
    c.restore()
  }
  /** while he thinks, a light runs along the critical path on the cover */
  function drawPath(c: CanvasRenderingContext2D) {
    pathOn += ((LOOKS[mood].reads && !gone && show >= 1 && !calm && (!folds || fold > .95) ? 1 : 0) - pathOn) * .06; if (pathOn < .02) return
    const head_ = (now * .42) % 1.25 * path.length, lift = -breath * 1.9 + (treasury ? 0 : arm.y * .6), side = treasury ? 0 : arm.x * .55; c.save(); c.globalCompositeOperation = treasury ? 'lighter' : 'source-over'; c.lineCap = 'round'
    for (let i = 1; i < path.length; i++) {
      const d = head_ - i; if (d < 0 || d > 20) continue
      const a = (1 - d / 20) * pathOn, [x0, y0] = path[i - 1], [x1, y1] = path[i]
      c.beginPath(); c.moveTo(X(x0 + side), Y(y0 + lift)); c.lineTo(X(x1 + side), Y(y1 + lift)); c.strokeStyle = `rgb(${who.pathColor} / ${.16 * a})`; c.lineWidth = treasury ? 9 : 16; c.stroke(); c.strokeStyle = `rgb(${who.pathColor} / ${.9 * a})`; c.lineWidth = treasury ? 2.2 : 4; c.stroke()
    }
    c.restore()
  }
  function drawLight(c: CanvasRenderingContext2D, dt: number) {
    c.clearRect(0, 0, FX_W, FX_H); const q = (now - rise) / (full ? RISE_S : .8)
    if (treasury && !calm && !gone && q >= 0 && q < 1) drawTreasury(c, q)
    if (treasury && !gone && show >= 1 && !calm) {
      if (face.glow > .12 && Math.random() < face.glow * .3) mote(X(850 + Math.random() * 260), Y(560 - Math.random() * 20), 46, Math.random() < .8)
      if (LOOKS[mood].reads && now > nextLeaf) { leaves.push(now); nextLeaf = now + (Math.random() < .45 ? .42 : 1.5 + Math.random() * .9) }
    }
    drawPath(c); drawLamp(c); c.save(); c.globalCompositeOperation = 'lighter'
    for (const m of motes) { m.l -= dt * m.d; m.x += m.vx * dt; m.y += m.vy * dt; m.vx += Math.sin(now * 3 + m.y * .02) * 14 * dt; if (m.l <= 0) continue; c.globalAlpha = Math.min(1, m.l * 1.6) * .85; c.fillStyle = m.gold ? '#ffd98a' : '#7be6e2'; c.beginPath(); c.arc(m.x, m.y, m.r, 0, TAU); c.fill() }
    c.restore(); motes = motes.filter((m) => m.l > 0)
  }

  // drawn at twice his size on every screen, so that fine patterns stay whole when the browser brings them down
  let drawn = 0
  const fit = () => { const w = Math.round(between(o.figure.clientWidth * 2, 160, 1740)); if (gl.isContextLost()) return; if (Math.abs(drawn - w) > 8) { drawn = o.figure.width = w; o.figure.height = Math.round(w * H / W); gl.viewport(0, 0, w, o.figure.height)
    art.forEach((im, n) => { gl.activeTexture(gl.TEXTURE0 + n); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, brought(im, Math.round(who.wide[n] * w / W * 1.1))) }) } }
  const sizes = new ResizeObserver(fit); sizes.observe(o.figure); fit()
  let frame = 0, last = 0, on = false
  const tick = (ms: number) => {
    frame = requestAnimationFrame(tick); const t = ms / 1000
    // at rest thirty pictures a second are enough; movement gets all of them
    if (mood === 'idle' && !lamp && !shining() && heard() === null && show >= 1 && !motes.length && !leaves.length && !talking && (!folds || fold === 0) && t - last < .03) return
    const dt = Math.min(.05, t - last || .016); last = t; now += dt; step(dt / 2); step(dt / 2); listen(dt)
    leaves = leaves.filter((b) => now - b < LEAF_S); drawFigure(gl); drawSheets(back); drawLight(front, dt)
    if (gone && show <= 0 && !motes.length) run(false)
  }
  function run(v: boolean) { if (v === on) return; on = v; cancelAnimationFrame(frame); if (v) { last = 0; frame = requestAnimationFrame(tick) } }
  return {
    mood: (m) => { if (m === mood) return; const was = opensDrawing(mood), opens = opensDrawing(m); if (folds && was !== opens) roll.go([opens ? 1 : 0], now, calm ? .001 : opens ? 1.05 : 1.15); mood = m; since = now; nextHand = now + (m === 'idle' ? .25 : .05); if (LOOKS[m].nods || m === 'greeting') nextGlint = now + .9 },
    appear: () => { full = treasury; gone = false; rise = now; show = calm ? 1 : 0; motes = []; sheets = full && !calm ? Array.from({ length: 13 }, (_, i) => ({ a: i / 13 * TAU, r: 240 + Math.random() * 230, z: .6 + Math.random() * .7, s: 1.5 + Math.random(), h: Math.random() * .16, ph: Math.random() * 6 })) : []; run(true) },
    leave: () => { gone = true; text = null },
    words: (t) => { text = t ? lettersOf(t) : null; textAt = now },
    look: (x, y) => { px = between(x, -1, 1); py = between(y, -1, 1) },
    run,
    destroy: () => { run(false); sizes.disconnect(); o.figure.removeEventListener('webglcontextlost', lost); gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}
