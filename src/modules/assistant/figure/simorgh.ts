/** The bird of Avid's medallion, drawn with light: wings of three rows of feathers that beat, and five long plumes that follow its flight. Knows nothing of the page it flies over. */
import type { Spot } from './beam'

const TAU = Math.PI * 2, PLUMES = 5, NODES = 16
const lerp = (a: number, b: number, k: number) => a + (b - a) * k, unit = (x: number, y: number): [number, number] => { const l = Math.hypot(x, y) || 1; return [x / l, y / l] }
/** from one place to another with the speed it has and the speed it shall have (px/s); k 0..1 of `secs` */
export function swoop(a: Spot, va: Spot, b: Spot, vb: Spot, k: number, secs: number): Spot {
  const q = Math.min(1, Math.max(0, k)), q2 = q * q, q3 = q2 * q, h0 = 2 * q3 - 3 * q2 + 1, h1 = (q3 - 2 * q2 + q) * secs, h2 = 3 * q2 - 2 * q3, h3 = (q3 - q2) * secs
  return { x: h0 * a.x + h1 * va.x + h2 * b.x + h3 * vb.x, y: h0 * a.y + h1 * va.y + h2 * b.y + h3 * vb.y }
}

const ROWS: { n: number; long: number; wide: number; root: string; tip: string }[] = [
  { n: 17, long: 1, wide: .034, root: '#ffc45e', tip: '#f0642f' }, { n: 14, long: .6, wide: .032, root: '#ffe6a6', tip: '#1fb4bd' }, { n: 12, long: .32, wide: .026, root: '#fff8df', tip: '#ffc857' },
]
const SILK = ['#ffc14d', '#22c7cf', '#ff7a52', '#22c7cf', '#ffc14d']

export class Simorgh {
  x: number; y: number; vx = 0; vy = 0
  private tilt = 0; private face = 1; private beat = 0; private ease = 1; private plumes: { x: number; y: number; px: number; py: number }[][]
  private dust: { x: number; y: number; vx: number; vy: number; l: number; r: number; blue: boolean }[] = []
  constructor(at: Spot) { this.x = at.x; this.y = at.y; this.plumes = Array.from({ length: PLUMES }, () => Array.from({ length: NODES }, () => ({ x: at.x, y: at.y, px: at.x, py: at.y }))) }
  /** the place of a point of the body on the page */
  private put(u: number, v: number, s: number): Spot { const c = Math.cos(this.tilt), n = Math.sin(this.tilt); return { x: this.x + (u * c - v * n) * this.face * s, y: this.y + (u * n + v * c) * s } }
  move(to: Spot, dt: number, size: number) {
    if (dt <= 0) return
    const near = 1 - Math.exp(-dt * 14); this.vx = lerp(this.vx, (to.x - this.x) / dt, near); this.vy = lerp(this.vy, (to.y - this.y) / dt, near); this.x = to.x; this.y = to.y
    const fast = Math.hypot(this.vx, this.vy), want = Math.abs(this.vx) > 24 ? Math.sign(this.vx) : Math.sign(this.face) || 1
    this.face = Math.max(-1, Math.min(1, this.face + Math.sign(want - this.face) * Math.min(Math.abs(want - this.face), dt * 9)))
    this.tilt = lerp(this.tilt, Math.max(-.62, Math.min(.5, Math.atan2(this.vy, Math.abs(this.vx) + 120) * .85)), 1 - Math.exp(-dt * 7))
    // it works its wings when it climbs, and sails when it comes down
    this.ease = lerp(this.ease, this.vy > 140 ? .35 : 1, 1 - Math.exp(-dt * 4)); this.beat += dt * TAU * (.95 + Math.min(1, fast / 900) * .8) * (.55 + .45 * this.ease)
    this.plumes.forEach((p, j) => {
      const root = this.put(-.2, .018 + (j - 2) * .009, size), seg = size * (.062 + .012 * (2 - Math.abs(j - 2))), side = (j - 2) * size * .55
      p.forEach((q, i) => {
        if (!i) { q.px = q.x; q.py = q.y; q.x = root.x; q.y = root.y; return }
        const k = i / NODES, vx = (q.x - q.px) * .9, vy = (q.y - q.py) * .9; q.px = q.x; q.py = q.y
        q.x += vx - Math.sign(this.face || 1) * size * 2.6 * dt * dt * 9; q.y += vy + (size * 1.1 + side + Math.sin(this.beat * .9 - i * .5 + j) * size * .9 * k) * dt * dt * 9
        const a = p[i - 1]; if (i > 1) { const b = p[i - 2], f = .3 * (1 - k * .75); q.x = lerp(q.x, 2 * a.x - b.x, f); q.y = lerp(q.y, 2 * a.y - b.y, f) }
        const d = Math.hypot(q.x - a.x, q.y - a.y) || 1; q.x = a.x + ((q.x - a.x) / d) * seg; q.y = a.y + ((q.y - a.y) / d) * seg
      })
    })
    if (this.dust.length < 90 && Math.random() < dt * (18 + fast * .05)) { const p = this.plumes[Math.floor(Math.random() * PLUMES)][4 + Math.floor(Math.random() * 10)]; this.dust.push({ x: p.x, y: p.y, vx: (Math.random() - .5) * 30, vy: Math.random() * 20, l: 1, r: .7 + Math.random() * 1.5, blue: Math.random() < .35 }) }
    for (const d of this.dust) { d.l -= dt * .9; d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 26 * dt } this.dust = this.dust.filter((d) => d.l > 0)
  }
  draw(c: CanvasRenderingContext2D, size: number, alpha = 1) {
    if (alpha <= 0) return
    c.save(); c.globalCompositeOperation = 'lighter'
    for (const d of this.dust) { c.globalAlpha = Math.min(1, d.l * 1.5) * alpha; c.fillStyle = d.blue ? '#7df0ea' : '#ffdf95'; c.beginPath(); c.arc(d.x, d.y, d.r, 0, TAU); c.fill() }
    c.globalAlpha = alpha; const g = c.createRadialGradient(this.x, this.y, 0, this.x, this.y, size * .78); g.addColorStop(0, 'rgba(255,214,130,.5)'); g.addColorStop(.4, 'rgba(255,170,80,.16)'); g.addColorStop(1, 'rgba(60,200,210,0)'); c.fillStyle = g; c.beginPath(); c.arc(this.x, this.y, size * .78, 0, TAU); c.fill(); c.restore()
    c.save(); c.globalAlpha = alpha; c.lineCap = 'round'; c.lineJoin = 'round'
    this.plumes.forEach((p, j) => this.plume(c, p, SILK[j], size))
    c.translate(this.x, this.y); c.scale((Math.abs(this.face) < .12 ? .12 * Math.sign(this.face || 1) : this.face) * size, size); c.rotate(this.tilt)
    this.wing(c, false); this.body(c); this.wing(c, true); c.restore()
  }
  private plume(c: CanvasRenderingContext2D, p: Spot[], ink: string, size: number) {
    const end = p[NODES - 1], a = p[NODES - 2], g = c.createLinearGradient(p[0].x, p[0].y, end.x, end.y); g.addColorStop(0, '#ffe2a0'); g.addColorStop(.45, ink); g.addColorStop(1, ink); c.fillStyle = g
    const l: Spot[] = [], r: Spot[] = []
    p.forEach((q, i) => { const o = p[Math.min(NODES - 1, i + 1)], b = p[Math.max(0, i - 1)], [dx, dy] = unit(o.x - b.x, o.y - b.y), w = size * (.006 + .012 * Math.sin((i / (NODES - 1)) * Math.PI)); l.push({ x: q.x - dy * w, y: q.y + dx * w }); r.unshift({ x: q.x + dy * w, y: q.y - dx * w }) })
    c.beginPath(); c.moveTo(l[0].x, l[0].y); for (const line of [l, r]) for (let i = 1; i < line.length; i++) c.quadraticCurveTo(line[i - 1].x, line[i - 1].y, (line[i - 1].x + line[i].x) / 2, (line[i - 1].y + line[i].y) / 2); c.closePath(); c.fill()
    // the eye at its end
    c.save(); c.translate(end.x, end.y); c.rotate(Math.atan2(end.y - a.y, end.x - a.x)); c.scale(size, size)
    for (const [k, f] of [[1, ink], [.68, '#fff0c2'], [.42, '#0e6f8f']] as const) { c.fillStyle = f; c.beginPath(); c.moveTo(-.05 * k + .01, 0); c.quadraticCurveTo(.0, -.036 * k, .046 * k + .01, 0); c.quadraticCurveTo(0, .036 * k, -.05 * k + .01, 0); c.fill() }
    c.restore()
  }
  /** each row hangs from the same arm; the outer half follows the inner one a moment later */
  private wing(c: CanvasRenderingContext2D, near: boolean) {
    const up = (lag: number) => .36 + .86 * Math.sin(this.beat - lag) * this.ease, out = (a: number, back: number) => unit(-back, -Math.sin(a) + (near ? .42 : -.34) * Math.cos(a)), reach = (a: number) => .62 + .38 * Math.abs(Math.sin(a)) + (near ? .08 : 0)
    const a0 = up(0), a1 = up(.5), a2 = up(.9), e0 = out(a0, -.3), e1 = out(a1, .12), e2 = out(a2, .55), S: Spot = { x: near ? .05 : .075, y: -.03 }, E: Spot = { x: S.x + e0[0] * .21 * reach(a0), y: S.y + e0[1] * .21 * reach(a0) }, W: Spot = { x: E.x + e1[0] * .27 * reach(a1), y: E.y + e1[1] * .27 * reach(a1) }
    c.save(); if (!near) c.globalAlpha *= .8
    // the arm is one soft curve through its joints
    const on = (k: number): Spot => ({ x: (1 - k) ** 2 * S.x + 2 * k * (1 - k) * (2 * E.x - (S.x + W.x) / 2) + k * k * W.x, y: (1 - k) ** 2 * S.y + 2 * k * (1 - k) * (2 * E.y - (S.y + W.y) / 2) + k * k * W.y })
    for (const row of ROWS) for (let i = 0; i < row.n; i++) {
      const s = i / (row.n - 1), { x, y } = on(s), k = Math.pow(s, 1.7), [dx, dy] = unit(lerp(-1, e2[0], k), lerp(.24, e2[1], k)), long = row.long * (.19 + .25 * Math.sin(s * 1.85)) * lerp(.95, reach(a2), s)
      this.feather(c, x, y, dx, dy, long, row.wide * (1 - .15 * s), row.root, row.tip)
    }
    c.strokeStyle = '#fff1c4'; c.lineWidth = .012; c.beginPath(); c.moveTo(S.x, S.y); for (let i = 1; i < 11; i++) { const q = on(i / 10); c.lineTo(q.x, q.y) } c.stroke(); c.restore()
  }
  private feather(c: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, l: number, w: number, root: string, tip: string) {
    const nx = -dy, ny = dx, bend = l * .1, ex = x + dx * l + nx * bend, ey = y + dy * l + ny * bend, mx = x + dx * l * .62, my = y + dy * l * .62
    const g = c.createLinearGradient(x, y, ex, ey); g.addColorStop(0, root); g.addColorStop(1, tip); c.fillStyle = g
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(mx + nx * w, my + ny * w, ex, ey); c.quadraticCurveTo(mx - nx * w * .9, my - ny * w * .9, x, y); c.fill(); c.strokeStyle = 'rgba(70,24,10,.35)'; c.lineWidth = .0035; c.stroke()
  }
  private body(c: CanvasRenderingContext2D) {
    // the crest first: it lies behind the head
    for (const [a, l, f] of [[-2.86, .15, '#22c7cf'], [-2.62, .17, '#ffc14d'], [-2.36, .13, '#ff7a52']] as const) this.feather(c, .262, -.118, Math.cos(a), Math.sin(a), l, .014, '#fff0c2', f)
    const g = c.createLinearGradient(-.22, .06, .3, -.14); g.addColorStop(0, '#ec6a35'); g.addColorStop(.4, '#ffb54a'); g.addColorStop(.75, '#ffe3a0'); g.addColorStop(1, '#fffbea'); c.fillStyle = g
    c.beginPath(); c.moveTo(-.23, .018); c.bezierCurveTo(-.13, -.045, 0, -.068, .09, -.066); c.bezierCurveTo(.16, -.064, .19, -.1, .235, -.128); c.bezierCurveTo(.262, -.144, .295, -.136, .306, -.115)
    c.bezierCurveTo(.325, -.112, .343, -.1, .338, -.078); c.bezierCurveTo(.327, -.092, .312, -.092, .298, -.09); c.bezierCurveTo(.262, -.082, .24, -.045, .19, -.002); c.bezierCurveTo(.12, .058, -.06, .064, -.23, .018); c.closePath(); c.fill()
    c.strokeStyle = 'rgba(150,62,20,.35)'; c.lineWidth = .004; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(.13 - i * .05, -.006, .032, -.9, 1.1); c.stroke() }
    c.fillStyle = '#3a1608'; c.beginPath(); c.arc(.281, -.114, .0072, 0, TAU); c.fill()
  }
}

/** one round light, made once and laid down many times */
function disc(r: number, g: number, b: number): HTMLCanvasElement {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 128
  if (x) { const f = x.createRadialGradient(64, 64, 0, 64, 64, 64); f.addColorStop(0, `rgba(${r},${g},${b},.55)`); f.addColorStop(.35, `rgba(${r},${g},${b},.2)`); f.addColorStop(1, `rgba(${r},${g},${b},0)`); x.fillStyle = f; x.fillRect(0, 0, 128, 128) }
  return c
}
/** The light the bird scatters: wide soft pools that open where it passed, and sparks that drift away from there */
export class Glow {
  pools: { x: number; y: number; l: number; r: number; gold: boolean }[] = []; sparks: { x: number; y: number; vx: number; vy: number; l: number; r: number; ph: number; gold: boolean }[] = []
  private wait = 0; private gold = true; private ink: HTMLCanvasElement[] = []
  /** `at`: where the bird is; without it nothing new is scattered */
  move(at: Spot | null, dt: number, size: number) {
    this.wait -= dt
    if (at && this.wait <= 0) { this.wait = .17; this.gold = !this.gold; this.pools.push({ x: at.x, y: at.y, l: 1, r: size * (1.5 + Math.random() * .7), gold: this.gold }); for (let i = 0; i < 7; i++) { const a = Math.random() * TAU, v = size * (.25 + Math.random() * .85); this.sparks.push({ x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, r: 1 + Math.random() * 1.9, ph: Math.random() * TAU, gold: Math.random() < .6 }) } }
    for (const p of this.pools) p.l -= dt / 2; for (const s of this.sparks) { s.l -= dt / 2.3; const slow = Math.exp(-dt * .9); s.vx *= slow; s.vy = s.vy * slow + 9 * dt; s.x += s.vx * dt; s.y += s.vy * dt }
    this.pools = this.pools.filter((p) => p.l > 0); this.sparks = this.sparks.filter((s) => s.l > 0)
  }
  draw(c: CanvasRenderingContext2D, alpha: number) {
    if (alpha <= 0) return
    if (!this.ink.length) this.ink = [disc(255, 200, 110), disc(90, 226, 232)]
    c.save(); c.globalCompositeOperation = 'lighter'
    for (const p of this.pools) { const q = 1 - p.l, r = p.r * (.35 + .65 * (1 - p.l ** 3)); c.globalAlpha = alpha * .5 * Math.min(1, q * 6) * p.l ** 1.4; c.drawImage(this.ink[p.gold ? 0 : 1], p.x - r, p.y - r, r * 2, r * 2) }
    for (const s of this.sparks) { const r = s.r * 3.4; c.globalAlpha = alpha * Math.min(1, s.l * 1.6) * (.65 + .35 * Math.sin(s.l * 16 + s.ph)); c.drawImage(this.ink[s.gold ? 0 : 1], s.x - r, s.y - r, r * 2, r * 2); c.fillStyle = s.gold ? '#ffeec2' : '#c9fbf8'; c.beginPath(); c.arc(s.x, s.y, s.r * .55, 0, TAU); c.fill() }
    c.restore()
  }
}
