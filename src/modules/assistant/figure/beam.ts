/** The geometry and the light of Avid's projection, without the page: where the sheet of light hangs, the curves' paths and the beam itself. */
export interface Box { x: number; y: number; w: number; h: number }
export interface Spot { x: number; y: number }

/** the light comes out of the medallion on his chest (share of the figure's box) */
const MEDAL = { x: .526, y: .708 }
export const sourceOf = (figure: Box): Spot => ({ x: figure.x + figure.w * MEDAL.x, y: figure.y + figure.h * MEDAL.y })

/** beside him, on the side with more room, between the header and the dock; never wider than it reads well */
export function sheetBox(page: { w: number; h: number }, figure: Box, top: number, bottom: number): Box & { side: 'left' | 'right' } {
  const gap = 56, edge = 40, right = page.w - edge - (figure.x + figure.w + gap), left = figure.x - gap - edge, side = right >= left ? 'right' : 'left'
  const room = Math.max(520, Math.min(page.w - 2 * edge, side === 'right' ? right : left)), high = Math.max(300, bottom - top)
  const w = Math.round(Math.min(room, 1120)), h = Math.round(Math.min(high, Math.max(360, w * .64))), free = room - w
  return { side, w, h, x: Math.round(side === 'right' ? page.w - edge - w - free / 2 : edge + free / 2), y: Math.round(top + (high - h) * .4) }
}

/** a smooth path through the points that never rises above or falls below them (monotone cubic) */
export function smooth(p: Spot[]): string {
  if (p.length < 2) return p.length ? `M${p[0].x},${p[0].y}` : ''
  const r = (v: number) => Math.round(v * 100) / 100, s = p.slice(1).map((b, i) => (b.y - p[i].y) / Math.max(1e-6, b.x - p[i].x))
  const m = p.map((_, i) => (i === 0 ? s[0] : i === p.length - 1 ? s[i - 1] : s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i])))
  return p.slice(1).reduce((d, b, i) => { const a = p[i], dx = (b.x - a.x) / 3; return `${d}C${r(a.x + dx)},${r(a.y + m[i] * dx)} ${r(b.x - dx)},${r(b.y - m[i + 1] * dx)} ${r(b.x)},${r(b.y)}` }, `M${r(p[0].x)},${r(p[0].y)}`)
}

/** the part of the light that lies before him: it leaves the medallion over his robe and the book and thins out towards the sheet */
export function paintSource(c: CanvasRenderingContext2D, from: Spot, sheet: Box & { side: 'left' | 'right' }, power: number) {
  if (power <= 0) return
  const near = sheet.side === 'right' ? sheet.x : sheet.x + sheet.w, far = Math.abs(near - from.x), at = (y: number) => c.lineTo(near, y)
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = power
  const g = c.createRadialGradient(from.x, from.y, 2, from.x, from.y, far * .95); g.addColorStop(0, 'rgba(190,255,246,.62)'); g.addColorStop(.18, 'rgba(160,232,255,.26)'); g.addColorStop(.55, 'rgba(130,200,250,.1)'); g.addColorStop(1, 'rgba(110,180,240,0)')
  c.fillStyle = g; c.beginPath(); c.moveTo(from.x, from.y); at(sheet.y); at(sheet.y + sheet.h); c.closePath(); c.fill()
  const s = c.createRadialGradient(from.x, from.y, 0, from.x, from.y, 52); s.addColorStop(0, 'rgba(240,255,250,.75)'); s.addColorStop(.22, 'rgba(150,246,238,.4)'); s.addColorStop(.6, 'rgba(255,206,120,.14)'); s.addColorStop(1, 'rgba(255,190,90,0)'); c.fillStyle = s; c.beginPath(); c.arc(from.x, from.y, 52, 0, 6.283); c.fill()
  c.restore()
}

const DUST = Array.from({ length: 46 }, (_, i) => { const f = (n: number) => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v) }; return { u: f(12.9898), v: f(78.233), s: .4 + f(37.719) * .9, p: f(4.1414) * 6.28 } })
/**
 * One frame of the light. `open` 0..1: how far the cone has opened; `power` 0..1: its strength; `pen`: where the light draws just now.
 */
export function paintBeam(c: CanvasRenderingContext2D, size: { w: number; h: number }, from: Spot, sheet: Box & { side: 'left' | 'right' }, t: number, o: { open: number; power: number; dust: number; pen: Spot | null }) {
  c.clearRect(0, 0, size.w, size.h); if (o.power <= 0) return
  const near = sheet.side === 'right' ? sheet.x : sheet.x + sheet.w, far = sheet.side === 'right' ? sheet.x + sheet.w : sheet.x, mid = sheet.y + sheet.h / 2, half = (sheet.h / 2) * o.open, reach = Math.hypot(far - from.x, sheet.h / 2)
  const tip = (x: number, y: number): [number, number] => [from.x + (x - from.x) * o.open, from.y + (y - from.y) * o.open]
  c.save(); c.globalCompositeOperation = 'lighter'
  const g = c.createRadialGradient(from.x, from.y, 4, from.x, from.y, reach), a = o.power
  g.addColorStop(0, `rgba(255,232,186,${.6 * a})`); g.addColorStop(.1, `rgba(196,226,255,${.3 * a})`); g.addColorStop(.42, `rgba(120,186,240,${.13 * a})`); g.addColorStop(1, `rgba(90,160,230,${.02 * a})`)
  c.fillStyle = g; c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(...tip(near, mid - half)); c.lineTo(...tip(far, mid - half)); c.lineTo(...tip(far, mid + half)); c.lineTo(...tip(near, mid + half)); c.closePath(); c.fill()
  if (o.dust > 0) for (const d of DUST) {
    const u = (d.u + t * .000035 * d.s) % 1, x = from.x + (near - from.x) * (.12 + u * .95), y = from.y + (mid - half * (1 - 2 * d.v) - from.y) * (.12 + u * .95) + Math.sin(t * .0009 * d.s + d.p) * 5
    c.fillStyle = `rgba(232,244,255,${Math.sin(u * Math.PI) * .75 * o.dust * o.open})`; c.beginPath(); c.arc(x, y, .7 + d.s * .8, 0, 6.283); c.fill()
  }
  if (o.pen) {
    const l = c.createLinearGradient(from.x, from.y, o.pen.x, o.pen.y); l.addColorStop(0, 'rgba(255,232,186,.65)'); l.addColorStop(1, 'rgba(226,242,255,.5)')
    c.strokeStyle = l; c.lineWidth = 1.4; c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(o.pen.x, o.pen.y); c.stroke()
    const p = c.createRadialGradient(o.pen.x, o.pen.y, 0, o.pen.x, o.pen.y, 26); p.addColorStop(0, 'rgba(255,255,255,.95)'); p.addColorStop(.16, 'rgba(214,236,255,.6)'); p.addColorStop(1, 'rgba(120,190,255,0)'); c.fillStyle = p; c.beginPath(); c.arc(o.pen.x, o.pen.y, 26, 0, 6.283); c.fill()
  }
  const s = c.createRadialGradient(from.x, from.y, 0, from.x, from.y, 46); s.addColorStop(0, `rgba(255,246,224,${.95 * a})`); s.addColorStop(.25, `rgba(255,222,160,${.42 * a})`); s.addColorStop(1, 'rgba(255,200,120,0)'); c.fillStyle = s; c.beginPath(); c.arc(from.x, from.y, 46, 0, 6.283); c.fill()
  c.restore()
}
