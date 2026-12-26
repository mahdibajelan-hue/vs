import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as PE, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, Pencil, X } from 'lucide-react'
import type { Found } from '../film/engine'
import type { Bead } from '../film/bead'
import { edges } from '../film/bead'
import type { Ruler } from '../film/ruler'
import { CODE_FA, type Code } from '../lib/api1104'
import { clockOfMm } from '../lib/filmplan'
import { makeRenderer, type Look, type Renderer, type Scene } from './gl'
import { Icons, type IconName } from './icons'
import { Ring, type RingPass } from './Ring'
import './table.css'

export interface TableFilm {
  image: HTMLImageElement | HTMLCanvasElement; /** the film's size in its own points: every place below is in these */ w: number; h: number
  bead: Bead; ruler: Ruler | null; pxPerMm: number; /** neither typed nor read from the belt: guessed from the bead */ rough?: boolean; /** place of the film's left end on the girth, mm from 12 o'clock; null = not recorded, so no clock is shown */ startMm: number | null
}
export interface TableSaved { id: string; name: string; more: string; box: { x: number; y: number; w: number; h: number } | null }
export interface TableMark { id: string; label: string; calib: boolean; a: P; b: P }
export interface TableWeld { label: string; facts: string[]; odMm: number; passes: RingPass[]; /** other films of the girth */ covered: { fromMm: number; toMm: number; here?: boolean }[] }
export interface TableItem extends Found { id: string; done?: 'kept' | 'dropped' }
export type Tool = 'hand' | 'loupe' | 'ruler' | 'caliper' | 'protractor' | 'square' | 'profile' | 'iqi' | 'mark' | 'calib'
type P = { x: number; y: number }

const fa = (v: number, d = 0) => v.toLocaleString('fa-IR', { maximumFractionDigits: d })
/** 7:30 on the clock of the pipe; the top is 12:00 */
export const clockFa = (h: number) => { const m = (Math.round(h * 12) * 5 + 720) % 720, H = Math.floor(m / 60) || 12; return `${fa(H)}:${(m % 60).toLocaleString('fa-IR', { minimumIntegerDigits: 2 })}` }
const nameOf = (c: string) => (CODE_FA[c as Code] ?? c).replace(/\s*\([^)]*\)\s*$/, '')
const TOOLS: { k: Tool; label: string; hint: string }[] = [
  { k: 'hand', label: 'چرخاندن فیلم', hint: 'بکشید تا فیلم روی غلتک‌ها بچرخد؛ با رها کردن آرام می‌ایستد. چرخ ماوس هم فیلم را می‌چرخاند و Ctrl با چرخ، بزرگ می‌کند.' },
  { k: 'loupe', label: 'ذره‌بین', hint: 'روی فیلم ببرید. چرخ ماوس، بزرگ‌نمایی ذره‌بین را عوض می‌کند.' },
  { k: 'ruler', label: 'خط‌کش', hint: 'از یک سر تا سر دیگر بکشید؛ درجه‌ها میلی‌متر واقعی فیلم است.' },
  { k: 'caliper', label: 'کولیس', hint: 'روی عیب بکشید. فک‌ها خودشان به لبهٔ تیرگی می‌چسبند.' },
  { k: 'protractor', label: 'نقاله', hint: 'از یک سر عیب به سر دیگر بکشید؛ زاویه نسبت به امتداد جوش خوانده می‌شود.' },
  { k: 'square', label: 'گونیا', hint: 'روی یک نقطه بزنید: فاصله از صفر نوار سربی، از مرکز جوش و ساعت آن.' },
  { k: 'profile', label: 'نمودار تیرگی', hint: 'خطی از روی عیب بکشید تا تیرگی در طول آن رسم شود.' },
  { k: 'iqi', label: 'سیم‌های IQI', hint: 'کادری روی سیم‌ها بکشید تا سیم‌های دیده‌شده شمرده شوند.' },
  { k: 'mark', label: 'کادر عیب', hint: 'دور عیبی که دستیار ندیده کادر بکشید.' },
  { k: 'calib', label: 'کالیبره', hint: 'روی یک طول معلوم خط بکشید؛ مثلاً از پلاک ۱۰ تا پلاک ۲۰ که ۱۰ سانتی‌متر است.' },
]
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (t: number) => 1 - (1 - t) ** 3

/**
 * «میز نور» — the film between two rollers on a lit bed, in a dark room whose only light is the film. It is moved as a film
 * is: pulled, let go, stopped by hand. The pipe beside it turns with it. The instruments lie on the film itself and read
 * millimetres from its own lead ruler.
 */
export function LightTable({ film, second, canCompare, onCompare, secondName, weld, items, saved = [], marks = [], films, onFilm, status, onClose, onKeep, onDrop, onDraw, onCalib, onSaveLine, keepOff, panel, onPanelClose, alert, onNoLight, note, focus, ask, onPick, tall }: {
  film: TableFilm; /** the same stretch of the girth in another round, laid on this film's points */ second?: TableFilm['image'] | null; /** there is one, it is fetched when asked for */ canCompare?: boolean; onCompare?: () => void; secondName?: [string, string]
  weld: TableWeld; items: TableItem[]; /** flaws already recorded on the film */ saved?: TableSaved[]; marks?: TableMark[]; films?: { id: string; label: string; on: boolean }[]; onFilm?: (id: string) => void
  /** the engine at work, 0…1; null when it is not */ status: number | null
  onClose?: () => void; /** `mm`: the interpreter's own length, taken with the caliper */ onKeep?: (i: TableItem, mm?: number) => void; onDrop?: (i: TableItem) => void; onDraw?: (b: { x: number; y: number; w: number; h: number }) => void; onCalib?: (a: P, b: P) => void; onSaveLine?: (a: P, b: P) => void
  /** why nothing can be recorded just now */ keepOff?: string; /** a form in place of the finds */ panel?: ReactNode; onPanelClose?: () => void; alert?: ReactNode; /** the browser has no graphics card for it */ onNoLight?: () => void; note?: ReactNode
  /** go and look there; a new `n` asks again */ focus?: { x: number; y: number; w: number; h: number; n: number } | null; /** take this instrument */ ask?: { tool: Tool; n: number } | null; /** a find was clicked on the film */ onPick?: (i: TableItem) => void; /** the form needs more room */ tall?: boolean
}) {
  const root = useRef<HTMLDivElement>(null), bed = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), cv2 = useRef<HTMLCanvasElement>(null), g = useRef<SVGGElement>(null), rule = useRef<HTMLDivElement>(null), over = useRef<HTMLDivElement>(null), ringAt = useRef<((from: number, to: number) => void) | null>(null), rolls = useRef<(HTMLElement | null)[]>([]), clockText = useRef<HTMLElement>(null), cmText = useRef<HTMLElement>(null)
  const opened = useRef<unknown>(null)
  const gl = useRef<Renderer | null>(null), gl2 = useRef<Renderer | null>(null), [size, setSize] = useState({ w: 0, h: 0 })
  const v = useRef({ x: film.w * 0.04, y: film.h / 2, s: 0.3, vx: 0, vs: 0, on: 0, to: null as null | { x: number; y: number; s: number; t0: number; ms: number; x0: number; y0: number; s0: number } })
  const look = useRef<Look>({ lo: 0, hi: 1, gamma: 0.85, lamp: 1, negative: 0, flat: 0, gain: 1 }), lens = useRef<{ x: number; y: number; zoom: number; r: number } | null>(null), lensZoom = useRef(3.2)
  const [tool, setTool] = useState<Tool>('hand'), [lamp, setLamp] = useState(1), [contrast, setContrast] = useState(1), [neg, setNeg] = useState(false), [flat, setFlat] = useState(false), [auto, setAuto] = useState(true), [shut, setShut] = useState<[number, number]>([0, 0])
  const [sel, setSel] = useState<string | null>(null), [cmp, setCmp] = useState(false), [split, setSplit] = useState(0.5), [drag, setDrag] = useState<{ a: P; b: P } | null>(null), [kept, setKept] = useState<{ tool: Tool; a: P; b: P }[]>([]), [zoomed, setZoomed] = useState(0.3), [ready, setReady] = useState(false)
  const ppm = film.pxPerMm, circ = Math.PI * weld.odMm, start = film.startMm ?? 0, placed = film.startMm != null, open = items.filter((i) => i.done !== 'dropped'), chosen = open.find((i) => i.id === sel) ?? null, chosenSaved = saved.find((i) => i.id === sel) ?? null, lenMm = film.w / ppm
  const [own, setOwn] = useState<{ id: string; mm: number } | null>(null), clock = (x: number) => clockFa(clockOfMm(start + x / ppm, circ))
  const set = useRef({ lamp, contrast, neg, flat, auto, shut, cmp, split, ppm, start, circ, placed }); set.current = { lamp, contrast, neg, flat, auto, shut, cmp, split, ppm, start, circ, placed }

  // a quarter-size copy in memory: the light follows it, the instruments read their profiles from the full image
  const small = useMemo(() => { const k = Math.min(1, 6000 / film.w), w = Math.round(film.w * k), h = Math.round(film.h * k), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { alpha: false, willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(film.image, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = d[i * 4]; return { k, w, h, d: o } }, [film.image]) // eslint-disable-line react-hooks/exhaustive-deps
  const patch = useMemo(() => { const c = document.createElement('canvas'), x = c.getContext('2d', { alpha: false, willReadFrequently: true })!, sx = film.image.width / film.w, sy = film.image.height / film.h; return (x0: number, y0: number, w: number, h: number) => { const W = Math.max(1, Math.round(w * sx)), H = Math.max(1, Math.round(h * sy)); c.width = W; c.height = H; x.drawImage(film.image, x0 * sx, y0 * sy, w * sx, h * sy, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data; return { W, H, sx, sy, at: (px: number, py: number) => { const i = Math.max(0, Math.min(W - 1, Math.round((px - x0) * sx))), j = Math.max(0, Math.min(H - 1, Math.round((py - y0) * sy))); return d[(j * W + i) * 4] } } } }, [film.image]) // eslint-disable-line react-hooks/exhaustive-deps

  const fit = useCallback(() => Math.max(0.04, (size.h * 0.985) / film.h), [size.h, film.h])
  const goTo = useCallback((x: number, y = film.h / 2, s = v.current.s, ms = 620) => { const q = v.current; q.vx = 0; if (reduced()) { q.x = x; q.y = y; q.s = s; q.to = null } else q.to = { x, y, s, t0: performance.now(), ms, x0: q.x, y0: q.y, s0: q.s } }, [film.h])
  const showItem = useCallback((i: TableItem | null) => { setSel(i?.id ?? null); if (i) { const s = Math.min(1.6, Math.max(fit() * 1.5, (size.w * 0.16) / Math.max(i.w, 20 * ppm * 0.4))); goTo(i.x + i.w / 2, s <= fit() * 1.02 ? film.h / 2 : i.y + i.h / 2, s, 760) } }, [fit, goTo, size.w, ppm, film.h])

  const showSaved = useCallback((i: TableSaved) => { setSel(i.id); const b = i.box; if (b) goTo(b.x + b.w / 2, b.y + b.h / 2, Math.min(1.6, Math.max(fit() * 1.5, (size.w * 0.16) / Math.max(b.w, 8 * ppm))), 760) }, [fit, goTo, size.w, ppm])

  useEffect(() => { if (focus && size.w) { setSel(null); goTo(focus.x + focus.w / 2, focus.y + focus.h / 2, Math.min(1.6, Math.max(fit() * 1.5, (size.w * 0.16) / Math.max(focus.w, 8 * ppm))), 760) } }, [focus?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ask) setTool(ask.tool) }, [ask?.n]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const e = bed.current; if (!e) return; const r = new ResizeObserver(() => setSize({ w: e.clientWidth, h: e.clientHeight })); r.observe(e); return () => r.disconnect() }, [])
  useEffect(() => { if (!cv.current) return; let r: Renderer | null = null; try { r = makeRenderer(cv.current, film.image, film) } catch { r = null } gl.current = r; setReady(!!r); if (!r) onNoLight?.(); return () => { r?.free(); gl.current = null } }, [film.image]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!cv2.current || !second) return; const r = makeRenderer(cv2.current, second, film); gl2.current = r; if (r && size.w) r.size(size.w, size.h); return () => { r?.free(); gl2.current = null } }, [second, film.image]) // eslint-disable-line react-hooks/exhaustive-deps

  // the clock of the whole table: one loop moves the film, the rollers, the ruler, the ring and the light of the room
  useEffect(() => {
    if (!size.w || !gl.current) return
    gl.current.size(size.w, size.h); gl2.current?.size(size.w, size.h)
    const q = v.current, again = opened.current === film.image, born = performance.now() - (again ? 1e4 : 0), still = reduced()
    // only the first look at a film opens it; when the bed changes size (a form, a notice) the film stays where it was
    if (again) { q.s = Math.max(fit(), q.to?.s ?? q.s); if (q.to) q.x = q.to.x, q.y = q.to.y; q.to = null } else { opened.current = film.image; q.s = fit(); q.y = film.h / 2 }
    if (again) { /* as it was */ } else if (!still) { q.x = film.w * 0.012; goTo(Math.min(film.w / 2, (size.w * 0.5) / q.s + film.w * 0.005), film.h / 2, q.s, 1500) } else q.x = (size.w * 0.5) / q.s
    let raf = 0, last = performance.now(), seen = '', lightAt = 0, want: [number, number] = [0, 1], lux = 0, wantLux = 0.4
    const step = (now: number) => {
      const dt = Math.min(48, now - last); last = now
      if (q.to) { const t = Math.min(1, (now - q.to.t0) / q.to.ms), e = ease(t); q.x = q.to.x0 + (q.to.x - q.to.x0) * e; q.y = q.to.y0 + (q.to.y - q.to.y0) * e; q.s = q.to.s0 * (q.to.s / q.to.s0) ** e; if (t >= 1) q.to = null }
      else if (Math.abs(q.vx) > 0.02) { q.x += q.vx * dt; q.vx *= Math.exp(-dt / 420) } else q.vx = 0
      const halfX = size.w / 2 / q.s, minS = fit(); if (q.s < minS) q.s = minS
      const m = 26 / q.s; q.x = Math.max(Math.min(halfX - m, film.w / 2), Math.min(Math.max(film.w - halfX + m, film.w / 2), q.x)); const hv = size.h / 2 / q.s; q.y = q.s <= minS * 1.02 ? film.h / 2 : Math.max(Math.min(hv, film.h / 2), Math.min(Math.max(film.h - hv, film.h / 2), q.y))
      // the lamp: two flickers and it is on
      const a = now - born; q.on = still ? 1 : a < 90 ? 0 : a < 150 ? 0.55 : a < 260 ? 0.08 : a < 330 ? 0.8 : a < 400 ? 0.35 : Math.min(1, 0.6 + (a - 400) / 900)
      const L = look.current, S = set.current, key = `${q.x.toFixed(1)}|${q.y.toFixed(1)}|${q.s.toFixed(4)}|${S.ppm}|${S.start}|${S.placed}`
      if (now - lightAt > 120) { // what the eye would do: open for the dense stretches, close for the thin ones
        lightAt = now; const h = new Uint32Array(256); let n = 0; const x0 = Math.max(0, Math.floor((q.x - halfX) * small.k)), x1 = Math.min(small.w, Math.ceil((q.x + halfX) * small.k)), y0 = Math.floor(small.h * 0.12), y1 = Math.floor(small.h * 0.88), jx = Math.max(1, Math.floor((x1 - x0) / 220)); for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += jx) { h[small.d[y * small.w + x]]++; n++ }
        const at = (p: number) => { let c = 0, i = 0; for (; i < 255; i++) { c += h[i]; if (c >= n * p) break } return i / 255 }; const lo = at(0.03), hi = at(0.93); want = S.auto ? [Math.max(0, lo - 0.03), Math.max(lo + 0.1, hi + 0.05)] : [0.02, 0.9]; wantLux = S.flat ? 0.42 : Math.min(1, (at(0.5) - want[0]) / Math.max(0.05, want[1] - want[0]) + 0.12) * S.lamp
      }
      const mid = (want[0] + want[1]) / 2, half = (want[1] - want[0]) / 2 / S.contrast, f = 1 - Math.exp(-dt / 190)
      L.lo += (mid - half - L.lo) * f; L.hi += (mid + half - L.hi) * f; L.lamp += (S.lamp - L.lamp) * f; L.negative += ((S.neg ? 1 : 0) - L.negative) * f; L.flat += ((S.flat ? 1 : 0) - L.flat) * f; L.gain = 1.5 * S.contrast
      lux += (wantLux * q.on - lux) * f; root.current?.style.setProperty('--lux', lux.toFixed(3))
      // the rollers grow and shrink with the film they hold
      const R = (len: number) => Math.sqrt(26 ** 2 + (len / film.w) * (58 ** 2 - 26 ** 2)), rl = R(Math.max(0, q.x - halfX)), rr = R(Math.max(0, film.w - q.x - halfX)), le = lens.current
      const sc: Scene = { cx: q.x, cy: q.y, s: q.s, look: L, rl, rr, sl: S.shut[0], sr: S.shut[1], lens: le ? { ...le } : null, second: 0, split: S.split, on: q.on }
      gl.current?.draw(sc); if (S.cmp && gl2.current) gl2.current.draw(sc)
      if (key !== seen) {
        seen = key; g.current?.setAttribute('transform', `translate(${size.w / 2 - q.x * q.s} ${size.h / 2 - q.y * q.s}) scale(${q.s})`); g.current?.style.setProperty('--u', String(1 / q.s))
        if (rule.current) rule.current.style.transform = `translateX(${size.w / 2 - q.x * q.s}px)`; rule.current?.style.setProperty('--s', String(q.s))
        rolls.current.forEach((r, i) => { if (!r) return; const rad = i < 2 ? rl : rr; r.style.width = `${rad * 2 + 16}px`; r.style.backgroundPositionX = `${-q.x * q.s * 0.5}px` })
        if (over.current) { const l = Math.max(0, (q.x - halfX) / film.w), e = Math.min(1, (q.x + halfX) / film.w); over.current.style.left = `${l * 100}%`; over.current.style.width = `${(e - l) * 100}%` }
        const mm = S.start + q.x / S.ppm; if (S.placed) ringAt.current?.(((S.start + (q.x - halfX) / S.ppm) / S.circ) * 360, ((S.start + (q.x + halfX) / S.ppm) / S.circ) * 360)
        if (clockText.current) clockText.current.textContent = S.placed ? clockFa(clockOfMm(mm, S.circ)) : '—'; if (cmText.current) cmText.current.textContent = fa(q.x / S.ppm / 10, 1)
        setZoomed((z) => (Math.abs(z / q.s - 1) > 0.02 ? q.s : z))
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf)
  }, [size, film.image, small, ready, fit]) // eslint-disable-line react-hooks/exhaustive-deps

  const at = (e: { clientX: number; clientY: number }): P & { sx: number; sy: number } => { const r = bed.current!.getBoundingClientRect(), q = v.current, sx = e.clientX - r.left, sy = e.clientY - r.top; return { x: (sx - size.w / 2) / q.s + q.x, y: (sy - size.h / 2) / q.s + q.y, sx, sy } }
  const pull = useRef<{ x: number; y: number; t: number; vx: number } | null>(null)
  const down = (e: PE<HTMLDivElement>) => {
    if (e.button === 2) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); v.current.to = null
    if (tool === 'hand' || tool === 'loupe' || e.button === 1) { v.current.vx = 0; pull.current = { x: e.clientX, y: e.clientY, t: performance.now(), vx: 0 }; press.current = { x: e.clientX, y: e.clientY, p } }
    else if (tool === 'square') { setDrag(null); setKept([{ tool, a: p, b: p }]) } else { setKept([]); setDrag({ a: p, b: p }) }
  }
  const move = (e: PE<HTMLDivElement>) => {
    const p = at(e); if (tool === 'loupe') lens.current = { x: p.sx, y: p.sy, r: 118, zoom: lensZoom.current }
    const u = pull.current, q = v.current
    if (u) { const now = performance.now(), dx = e.clientX - u.x, dy = e.clientY - u.y, dt = Math.max(1, now - u.t); q.x -= dx / q.s; q.y -= dy / q.s; u.vx = u.vx * 0.7 + (-dx / q.s / dt) * 0.3; u.x = e.clientX; u.y = e.clientY; u.t = now }
    else if (drag) setDrag({ a: drag.a, b: p })
    else if (tool === 'square' && e.buttons) setKept([{ tool, a: p, b: p }])
  }
  const press = useRef<{ x: number; y: number; p: P } | null>(null)
  const upp = () => {
    if (pull.current) { const u = pull.current, b = press.current; pull.current = null
      // a click, not a pull: the find under it
      if (b && Math.hypot(u.x - b.x, u.y - b.y) < 4) { const m = 1.2 * ppm, hit = open.filter((i) => b.p.x > i.x - m && b.p.x < i.x + i.w + m && b.p.y > i.y - m && b.p.y < i.y + i.h + m).sort((x, y) => x.w * x.h - y.w * y.h)[0]; if (hit) { if (onPick) onPick(hit); else showItem(hit) } return }
      if (tool === 'hand' && performance.now() - u.t < 120 && !reduced()) v.current.vx = Math.max(-14, Math.min(14, u.vx)); return }
    if (!drag) return
    const d = drag; setDrag(null); if (Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) * v.current.s < 6) return
    if (tool === 'mark') { onDraw?.({ x: Math.min(d.a.x, d.b.x), y: Math.min(d.a.y, d.b.y), w: Math.abs(d.b.x - d.a.x), h: Math.abs(d.b.y - d.a.y) }); setKept([{ tool, ...d }]) } else if (tool === 'calib') { onCalib?.(d.a, d.b); setKept([{ tool, ...d }]) } else setKept([{ tool, ...(tool === 'caliper' ? bite(d, patch, ppm) : d) }])
  }
  useEffect(() => { const e = bed.current; if (!e) return; const w = (ev: WheelEvent) => {
    ev.preventDefault(); const q = v.current; q.to = null
    if (tool === 'loupe' && !ev.ctrlKey) { lensZoom.current = Math.max(1.6, Math.min(9, lensZoom.current * (ev.deltaY < 0 ? 1.12 : 1 / 1.12))); if (lens.current) lens.current.zoom = lensZoom.current; return }
    if (ev.ctrlKey || ev.metaKey) { const r = e.getBoundingClientRect(), sx = ev.clientX - r.left - size.w / 2, sy = ev.clientY - r.top - size.h / 2, s = Math.max(fit(), Math.min(5, q.s * Math.exp(-ev.deltaY * 0.0022))); q.x += sx / q.s - sx / s; q.y += sy / q.s - sy / s; q.s = s }
    else q.vx = Math.max(-14, Math.min(14, q.vx + ((Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY) / q.s) * 0.0021))
  }; e.addEventListener('wheel', w, { passive: false }); return () => e.removeEventListener('wheel', w) }, [tool, size, fit])
  useEffect(() => { if (tool !== 'loupe') lens.current = null; setKept([]); setDrag(null) }, [tool])
  useEffect(() => { if (!panel) setKept((k) => (k[0]?.tool === 'mark' || k[0]?.tool === 'calib' ? [] : k)) }, [panel])
  const list = useMemo(() => [...open].sort((a, b) => Number(!!a.stray) - Number(!!b.stray) || a.x - b.x), [open]), jump = useCallback((d: 1 | -1) => { if (!list.length) return; const i = list.findIndex((x) => x.id === sel); showItem(list[i < 0 ? (d > 0 ? 0 : list.length - 1) : (i + d + list.length) % list.length]) }, [list, sel, showItem])
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement)?.closest?.('input,textarea,select') && e.key !== 'Escape') return
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); v.current.to = null; v.current.vx = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 7 : 2.4) / Math.max(0.3, v.current.s) } else if (e.key === 'n' || e.key === 'N') jump(1); else if (e.key === 'p' || e.key === 'P') jump(-1); else if (e.key === 'Escape') { if (panel) onPanelClose?.(); else if (kept.length || drag) { setKept([]); setDrag(null) } else if (tool !== 'hand') setTool('hand'); else onClose?.() } }
  window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [jump, kept, drag, tool, onClose, panel, onPanelClose])

  const live = drag ? { tool, ...drag } : kept[0] ?? null
  const readout = live ? readOf(live, film, patch, circ) : null
  const knob = (label: string, value: number, setV: (n: number) => void, min: number, max: number) => <Knob label={label} value={value} min={min} max={max} onChange={setV} />
  const cms = useMemo(() => Array.from({ length: Math.floor(lenMm / 10) + 1 }, (_, i) => i), [lenMm]), zero = film.ruler?.plates[0] ?? 0
  return (
    <div className="lt" ref={root} dir="rtl">
      <header className="lt-top">
        <div className="lt-id"><b>{weld.label}</b>{weld.facts.map((f) => <span key={f}>{f}</span>)}</div>
        {films && films.length > 1 && <nav className="lt-films" aria-label="فیلم‌های این سرجوش">{films.map((f) => <button key={f.id} type="button" aria-current={f.on || undefined} onClick={() => { if (!f.on) onFilm?.(f.id) }}>{f.label}</button>)}</nav>}
        <div className="lt-now"><span>ساعت <b ref={clockText as never}>۰</b></span><span><b ref={cmText as never}>۰</b> سانتی‌متر از سر فیلم</span></div>
        {onClose && <button type="button" className="lt-x" onClick={onClose} aria-label="بستن میز نور"><X size={18} /></button>}
      </header>

      {alert && <div className="lt-alert" role="status">{alert}</div>}
      <section className="lt-machine" dir="ltr">
        <div className="lt-caps is-top" aria-hidden><i ref={(e) => { rolls.current[0] = e }} /><i ref={(e) => { rolls.current[2] = e }} /></div>
        <div className="lt-ruler" aria-hidden><div ref={rule}>{cms.map((c) => <i key={c} data-ten={c % 10 === 0 || undefined} style={{ '--x': zero + c * 10 * ppm } as CSSProperties}>{c % 10 === 0 ? fa(c) : ''}</i>)}</div></div>
        <div className={`lt-bed is-${tool}`} ref={bed} onPointerDown={down} onPointerMove={move} onPointerUp={upp} onPointerCancel={upp} onPointerLeave={() => { if (tool === 'loupe') lens.current = null }} onDoubleClick={(e) => { const p = at(e), z = v.current.s > fit() * 1.2; goTo(p.x, z ? film.h / 2 : p.y, z ? fit() : Math.min(3, fit() * 3), 420) }}>
          <canvas ref={cv} /><canvas ref={cv2} style={{ visibility: cmp && second ? 'visible' : 'hidden', clipPath: `inset(0 0 0 ${split * 100}%)` }} />
          <svg className="lt-over" width={size.w} height={size.h} aria-hidden>
            <defs><linearGradient id="lt-sc"><stop stopColor="#ffc272" stopOpacity="0" /><stop offset="1" stopColor="#ffc272" stopOpacity=".34" /></linearGradient></defs>
            <g ref={g}>
              {marks.map((m) => <g key={m.id} className={`lt-mk ${m.calib ? 'is-calib' : ''}`}><path vectorEffect="non-scaling-stroke" d={`M${m.a.x} ${m.a.y}L${m.b.x} ${m.b.y}`} /><text x={Math.min(m.a.x, m.b.x)} y={Math.min(m.a.y, m.b.y) - 7 / zoomed} fontSize={12.5 / zoomed} direction="rtl" textAnchor="end">{m.label}</text></g>)}
              {saved.map((i) => i.box && <g key={i.id} className={`lt-sv ${i.id === sel ? 'is-on' : ''}`}><rect vectorEffect="non-scaling-stroke" x={i.box.x - 0.5 * ppm} y={i.box.y - 0.5 * ppm} width={i.box.w + ppm} height={i.box.h + ppm} rx={4 / zoomed} /></g>)}
              {open.map((i, n) => <Bracket key={i.id} i={i} on={i.id === sel} n={n} pad={0.9 * ppm} />)}
              {status != null && <g className="lt-scan"><rect x={status * film.w - 130 / zoomed} y={0} width={130 / zoomed} height={film.h} fill="url(#lt-sc)" /><path vectorEffect="non-scaling-stroke" d={`M${status * film.w} 0V${film.h}`} /></g>}
              {live && <Instrument t={live} film={film} z={zoomed} />}
            </g>
          </svg>
          {[0, 1].map((k) => <div key={k} className={`lt-shut is-${k ? 'r' : 'l'}`} style={{ [k ? 'right' : 'left']: `calc(${shut[k] * 100}% * var(--bed, 1))` }} role="slider" tabIndex={0} aria-label={k ? 'پردهٔ نور راست' : 'پردهٔ نور چپ'} aria-valuemin={0} aria-valuemax={90} aria-valuenow={Math.round(shut[k] * 100)} title="پردهٔ نور: برای بستن نور اطراف بکشید" onPointerDown={(e) => { e.stopPropagation(); const el = e.currentTarget; el.setPointerCapture(e.pointerId); el.onpointermove = (m) => { const r = bed.current!.getBoundingClientRect(), q = Math.max(0, Math.min(0.9 - set.current.shut[1 - k], k ? (r.right - m.clientX) / r.width : (m.clientX - r.left) / r.width)); setShut((o) => (k ? [o[0], q < 0.06 ? 0 : q] : [q < 0.06 ? 0 : q, o[1]])) }; el.onpointerup = () => { el.onpointermove = null } }} onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? 0.05 : e.key === 'ArrowDown' ? -0.05 : 0; if (d) { e.preventDefault(); e.stopPropagation(); setShut((o) => { const n: [number, number] = [...o]; n[k] = Math.max(0, Math.min(0.9 - o[1 - k], o[k] + d)); return n }) } }} />)}
          <Lens at={lens} on={tool === 'loupe'} />
          {cmp && second && <div className="lt-split" style={{ left: `${split * 100}%` }} onPointerDown={(e) => { e.stopPropagation(); const el = e.currentTarget; el.setPointerCapture(e.pointerId); el.onpointermove = (m) => { const r = bed.current!.getBoundingClientRect(); setSplit(Math.max(0.05, Math.min(0.95, (m.clientX - r.left) / r.width))) }; el.onpointerup = () => { el.onpointermove = null } }}><b dir="rtl">{secondName?.[0]}</b><i /><b dir="rtl">{secondName?.[1]}</b></div>}
          {cmp && !second && <output className="lt-read" dir="rtl"><span>در حال آوردن فیلم راند دیگر…</span></output>}
          {readout && <output className="lt-read" dir="rtl"><b>{readout.main}</b>{readout.more && <span>{readout.more}</span>}{live && !drag && live.tool === 'ruler' && onSaveLine && <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => { onSaveLine(live.a, live.b); setKept([]) }}>ذخیره روی فیلم</button>}{live && !drag && live.tool === 'caliper' && chosen && onKeep && <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => { setOwn({ id: chosen.id, mm: Math.hypot(live.b.x - live.a.x, live.b.y - live.a.y) / ppm }); setKept([]); setTool('hand') }}>طول همین عیب</button>}</output>}
        </div>
        <div className="lt-caps is-bottom" aria-hidden><i ref={(e) => { rolls.current[1] = e }} /><i ref={(e) => { rolls.current[3] = e }} /></div>
        <div className="lt-deck" dir="rtl">
          <div className="lt-tools" role="toolbar" aria-label="ابزارهای تفسیر">{TOOLS.filter((t) => (t.k !== 'mark' || onDraw) && (t.k !== 'calib' || onCalib)).map((t) => { const Ic = Icons[t.k as IconName]; return <button key={t.k} type="button" aria-pressed={tool === t.k} onClick={() => setTool(t.k)} title={t.hint}><Ic /><span>{t.label}</span></button> })}</div>
          <div className="lt-light">
            {knob('نور', lamp, (n) => setLamp(n), 0.25, 1.8)}{knob('کنتراست', contrast, setContrast, 0.5, 4)}
            <Switch on={auto} set={setAuto} icon="auto" label="نور خودکار" /><Switch on={flat} set={setFlat} icon="flat" label="زمینهٔ یکدست" /><Switch on={neg} set={setNeg} icon="negative" label="نگاتیو" />{(second || canCompare) && <Switch on={cmp} set={(b) => { setCmp(b); if (b && !second) onCompare?.() }} icon="compare" label="قبل و بعد" />}
          </div>
        </div>
      </section>

      <div className="lt-strip" dir="ltr" role="slider" aria-label="جای دید روی کل فیلم" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} tabIndex={-1} onPointerDown={(e) => { const el = e.currentTarget, mv = (m: { clientX: number }) => { const r = el.getBoundingClientRect(); v.current.vx = 0; v.current.to = null; v.current.x = ((m.clientX - r.left) / r.width) * film.w }; el.setPointerCapture(e.pointerId); mv(e); el.onpointermove = mv; el.onpointerup = () => { el.onpointermove = null } }}>
        <Overview film={film} />{saved.map((i) => i.box && <button key={i.id} type="button" className={`is-done ${i.id === sel ? 'is-on' : ''}`} style={{ left: `${((i.box.x + i.box.w / 2) / film.w) * 100}%` }} onPointerDown={(e) => e.stopPropagation()} onClick={() => showSaved(i)} aria-label={i.name} />)}{open.map((i) => <button key={i.id} type="button" className={`${i.id === sel ? 'is-on' : ''} ${i.done ? 'is-done' : ''} ${i.stray ? 'is-stray' : ''}`} style={{ left: `${((i.x + i.w / 2) / film.w) * 100}%` }} onPointerDown={(e) => e.stopPropagation()} onClick={() => showItem(i)} aria-label={nameOf(i.code)} />)}{status != null && <i className="lt-read-to" style={{ width: `${status * 100}%` }} />}<div className="lt-window" ref={over} />
      </div>

      <section className={`lt-foot ${panel ? 'has-panel' : ''} ${tall ? 'is-tall' : ''}`}>
        <Ring odMm={weld.odMm} covered={weld.covered} passes={weld.passes} placed={placed} spots={!placed ? [] : [...saved.flatMap((i) => (i.box ? [{ id: i.id, deg: ((start + (i.box.x + i.box.w / 2) / ppm) / circ) * 360, on: i.id === sel, stray: false, done: true }] : [])), ...open.map((i) => ({ id: i.id, deg: ((start + (i.x + i.w / 2) / ppm) / circ) * 360, on: i.id === sel, stray: i.stray, done: !!i.done }))]} bind={(f) => { ringAt.current = f }} onPick={(deg) => { const mm = ((deg / 360) * circ - start + circ * 2) % circ; if (placed && mm <= lenMm) goTo(mm * ppm) }} onSpot={(id) => { const k = saved.find((i) => i.id === id); if (k) showSaved(k); else showItem(open.find((i) => i.id === id) ?? null) }} />
        {panel ? <div className="lt-panel">{panel}</div> : <><div className="lt-finds">
          <header><Icons.engine /><b>{status != null ? `در حال خواندن فیلم، ${fa(status * 100)}٪` : open.length ? `${fa(open.filter((i) => !i.stray).length)} جای مشکوک${open.some((i) => i.stray) ? ` و ${fa(open.filter((i) => i.stray).length)} خراش` : ''}` : onKeep ? 'جای مشکوکی دیده نشد' : saved.length ? 'عیب‌های ثبت‌شده' : 'عیبی ثبت نشده است'}</b>{list.length > 1 && <span><button type="button" onClick={() => jump(-1)} aria-label="مورد قبل"><ChevronRight size={16} /></button><button type="button" onClick={() => jump(1)} aria-label="مورد بعد"><ChevronLeft size={16} /></button></span>}</header>
          <ol>{saved.map((i) => <li key={i.id}><button type="button" aria-pressed={i.id === sel} data-done="kept" onClick={() => showSaved(i)}>{i.box ? <Crop film={film} i={i.box} /> : <i className="none" />}<span><b>{i.name}</b><small>{i.more}</small></span><Check size={16} className="ok" aria-label="ثبت‌شده" /></button></li>)}{list.map((i, n) => <li key={i.id} style={{ '--i': n } as CSSProperties}><button type="button" aria-pressed={i.id === sel} data-stray={i.stray || undefined} data-done={i.done} onClick={() => showItem(i)}><Crop film={film} i={i} /><span><b>{i.stray ? 'خراش یا خط اسکن' : nameOf(i.code)}</b><small>{film.rough && 'حدود '}{fa(i.m.lenMm, 1)} میلی‌متر{placed && `، ساعت ${clock(i.x + i.w / 2)}`}</small></span><i style={{ '--p': i.confidence } as CSSProperties} aria-label={`اطمینان ${fa(i.confidence * 100)}٪`} /></button></li>)}</ol>
        </div>
        <div className="lt-detail" key={chosen?.id ?? 'none'}>
          {chosen ? <>
            <header><b>{chosen.stray ? 'خراش یا خط اسکن' : nameOf(chosen.code)}</b><span>اطمینان {fa(chosen.confidence * 100)}٪</span></header>
            <p>{chosen.why.replace(/[.\s]+$/, '')}.{chosen.also.length > 0 && !chosen.stray && ` شاید هم ${chosen.also.map(nameOf).join(' یا ')}.`}</p>
            <div className="lt-facts">
              <Dim label={own?.id === chosen.id ? 'طول با کولیس شما' : film.rough ? 'طول تقریبی' : 'طول'} v={fa(own?.id === chosen.id ? own.mm : chosen.m.lenMm, 1)} u="میلی‌متر" /><Dim label="پهنا" v={fa(chosen.m.widMm, 1)} u="میلی‌متر" /><Dim label="زاویه با جوش" v={fa(chosen.m.angle)} u="درجه" />{placed && <Dim label="ساعت" v={clock(chosen.x + chosen.w / 2)} />}<Dim label={!film.ruler ? 'از سر فیلم' : chosen.x + chosen.w / 2 < zero ? 'پیش از صفر نوار' : 'از صفر نوار'} v={fa(Math.abs(chosen.x + chosen.w / 2 - zero) / ppm / 10, 1)} u="سانتی‌متر" />
              <Across pos={chosen.m.pos} wid={chosen.m.widMm / Math.max(1, film.bead.width / ppm)} />
            </div>
            <footer>{onKeep && <button type="button" className="is-main" disabled={!!keepOff} title={keepOff} onClick={() => onKeep(chosen, own?.id === chosen.id ? own.mm : undefined)}><Check size={16} /> عیب است، ثبت شود</button>}{onDrop && <button type="button" onClick={() => { onDrop(chosen); jump(1) }}><X size={16} /> عیب نیست</button>}{onKeep && <button type="button" onClick={() => setTool('caliper')}><Pencil size={15} /> اندازهٔ دوباره</button>}</footer>
          </> : chosenSaved ? <><header><b>{chosenSaved.name}</b><span>ثبت‌شده</span></header><p>{chosenSaved.more}</p></> : <div className="lt-idle">{tool !== 'hand' && tool !== 'loupe' ? <p>{TOOLS.find((t) => t.k === tool)!.hint}</p> : note ?? <p>{TOOLS.find((t) => t.k === tool)!.hint}</p>}</div>}
          {live && (live.tool === 'profile' || live.tool === 'caliper' || live.tool === 'iqi') && <Plot t={live} patch={patch} ppm={ppm} />}
        </div>
        </>}
      </section>
    </div>
  )
}

const Dim = ({ label, v, u }: { label: string; v: string; u?: string }) => <div><small>{label}</small><b>{v}</b>{u && <em>{u}</em>}</div>
/** where the indication lies across the weld, as if looking at the cut face */
const Across = ({ pos, wid }: { pos: number; wid: number }) => { const x = 14 + Math.max(-0.12, Math.min(1.12, pos)) * 92; return <figure className="lt-across"><svg viewBox="0 0 120 52" aria-hidden><path d="M2 16h26l22 28h20l22-28h26v28H2Z" className="p" /><path d="M24 16c10-9 62-9 72 0L70 44c-3 5-17 5-20 0Z" className="w" /><path d={`M${x} 3v46`} className="l" /><rect x={x - Math.max(1.5, wid * 46)} y="23" width={Math.max(3, wid * 92)} height="7" rx="2" className="d" /></svg><figcaption>جا در عرض جوش (عمق از فیلم معلوم نیست)</figcaption></figure> }

function Bracket({ i, on, n, pad }: { i: TableItem; on: boolean; n: number; pad: number }) {
  const x = i.x - pad, y = i.y - pad, w = i.w + 2 * pad, h = i.h + 2 * pad, c = Math.min(w, h) * 0.32
  return <g className={`lt-br ${on ? 'is-on' : ''} ${i.stray ? 'is-stray' : ''} ${i.done ? `is-${i.done}` : ''}`} style={{ '--n': n } as CSSProperties}><path vectorEffect="non-scaling-stroke" d={`M${x} ${y + c}V${y}H${x + c}M${x + w - c} ${y}H${x + w}V${y + c}M${x + w} ${y + h - c}V${y + h}H${x + w - c}M${x + c} ${y + h}H${x}V${y + h - c}`} />{on && <path className="axis" vectorEffect="non-scaling-stroke" d={`M${i.axis[0]} ${i.axis[1]}L${i.axis[2]} ${i.axis[3]}`} />}</g>
}

/** the caliper's jaws close on the place where the darkness falls to half */
function bite(d: { a: P; b: P }, patch: Patch, ppm: number): { a: P; b: P } {
  const L = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y), u = (d.b.x - d.a.x) / L, w = (d.b.y - d.a.y) / L, pts = sample(d, patch, 5, ppm); if (pts.length < 8) return d
  const n = pts.length, e = Math.max(2, Math.round(n * 0.08)), bg = Math.min(avg(pts.slice(0, e)), avg(pts.slice(-e))), low = Math.min(...pts.slice(e, -e))
  // the darkness of the flaw as a whole, not of its darkest point: a long line is uneven along itself
  let half = (bg + low) / 2; for (let k = 0; k < 8; k++) { const dark = pts.filter((q) => q < half); half = (bg + (dark.length ? avg(dark) : low)) / 2 }
  if (bg - low < 3) return d
  // runs darker than half, joined over short breaks; the one holding the most darkness is the flaw, the rest is grain
  const runs: { a: number; b: number; m: number }[] = []; pts.forEach((q, k) => { if (q >= half) return; const r = runs[runs.length - 1]; if (r && k - r.b <= Math.max(2, n * 0.06)) { r.b = k; r.m += half - q } else runs.push({ a: k, b: k, m: half - q }) })
  const best = runs.sort((q, z) => z.m - q.m)[0]; if (!best || best.b - best.a < 1) return d; const { a, b } = best
  return { a: { x: d.a.x + u * L * (a / (n - 1)), y: d.a.y + w * L * (a / (n - 1)) }, b: { x: d.a.x + u * L * (b / (n - 1)), y: d.a.y + w * L * (b / (n - 1)) } }
}
type Patch = (x0: number, y0: number, w: number, h: number) => { at: (x: number, y: number) => number }
const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length)
/** film values along a line, each a small mean across it */
function sample(d: { a: P; b: P }, patch: Patch, across: number, ppm: number): number[] {
  const L = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y); if (L < 3) return []
  const u = (d.b.x - d.a.x) / L, w = (d.b.y - d.a.y) / L, m = across * 2 + 4, x0 = Math.min(d.a.x, d.b.x) - m, y0 = Math.min(d.a.y, d.b.y) - m, p = patch(x0, y0, Math.abs(d.b.x - d.a.x) + 2 * m, Math.abs(d.b.y - d.a.y) + 2 * m), n = Math.min(600, Math.round(L)), st = Math.max(1, ppm * 0.12)
  const raw = Array.from({ length: n }, (_, i) => { const t = (i / (n - 1)) * L; let s = 0, c = 0; for (let q = -across; q <= across; q++) { s += p.at(d.a.x + u * t - w * q * st, d.a.y + w * t + u * q * st); c++ } return s / c }); return raw.map((_, i) => avg(raw.slice(Math.max(0, i - 2), i + 3)))
}
/** the wires inside a box: bright lines standing across it. A wire is there from top to bottom; grain is not */
function wires(t: { a: P; b: P }, patch: Patch) {
  const x0 = Math.min(t.a.x, t.b.x), y0 = Math.min(t.a.y, t.b.y), w = Math.abs(t.b.x - t.a.x), h = Math.abs(t.b.y - t.a.y); if (w < 12 || h < 12) return { d: [] as number[], at: [] as number[] }
  const p = patch(x0, y0, w, h), n = Math.min(900, Math.round(w)), m = Math.min(160, Math.round(h)), r = Math.max(5, Math.round(n / 14)), med = (a: number[]) => [...a].sort((q, z) => q - z)[a.length >> 1]
  // four bands, each less its own slow background; the wire may lean a little from band to band
  const bands = [0, 1, 2, 3].map((b) => { const f = Math.floor((b * m) / 4), e = Math.max(f + 1, Math.floor(((b + 1) * m) / 4)), col = Array.from({ length: n }, (_, i) => { let s = 0; for (let j = f; j < e; j++) s += p.at(x0 + ((i + 0.5) / n) * w, y0 + ((j + 0.5) / m) * h); return s / (e - f) }), d = col.map((c, i) => c - med(col.slice(Math.max(0, i - r), i + r + 1))); return { d, sd: Math.max(0.3, med(d.map(Math.abs)) * 1.48) } })
  const d = bands[0].d.map((_, i) => avg(bands.map((b) => b.d[i]))), sd = Math.max(0.25, med(d.map(Math.abs)) * 1.48), at: number[] = [], reach = Math.max(2, Math.round(n * 0.012))
  for (let i = 2; i < n - 2; i++) if (d[i] > 2.6 * sd && d[i] === Math.max(...d.slice(Math.max(0, i - reach * 2), i + reach * 2 + 1)) && bands.filter((b) => Math.max(...b.d.slice(Math.max(0, i - reach), i + reach + 1)) > 1.6 * b.sd).length === 4) at.push(i / n)
  // a penetrameter shows its wires as a set, evenly apart: one or two lines alone are the film's own texture
  const step = at.slice(1).map((x, i) => x - at[i]), mid = step.length ? med(step) : 0, even = step.filter((q) => Math.abs(q - mid) < 0.35 * mid).length
  return { d, at: at.length >= 3 && even >= step.length * 0.5 ? at : [] }
}
function readOf(t: { tool: Tool; a: P; b: P }, f: TableFilm, patch: Patch, circ: number): { main: string; more?: string } | null {
  const mm = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) / f.pxPerMm, zero = f.ruler?.plates[0] ?? 0
  const about = f.rough ? 'حدود ' : '', more = f.rough ? 'مقیاس فیلم ثبت نشده؛ عدد تقریبی است' : undefined
  switch (t.tool) {
    case 'ruler': return { main: `${about}${fa(mm, 1)} میلی‌متر`, more }
    case 'caliper': return { main: `${about}${fa(mm, 2)} میلی‌متر`, more: more ?? 'لبه‌ها در نیمهٔ تیرگی' }
    case 'protractor': { const [t0, b0] = edges(f.bead, t.a.x - 60), [t1, b1] = edges(f.bead, t.a.x + 60), sl = Math.atan2((t1 + b1 - t0 - b0) / 2, 120), a = Math.abs((((Math.atan2(t.b.y - t.a.y, t.b.x - t.a.x) - sl) * 180) / Math.PI + 360) % 180); const d = a > 90 ? 180 - a : a; return { main: `${fa(d)} درجه با امتداد جوش`, more: d < 20 ? 'طولی' : d > 65 ? 'عرضی' : 'مورب' } }
    case 'square': { const [a, b] = edges(f.bead, t.a.x), c = (a + b) / 2; return { main: `${fa(Math.abs(t.a.x - zero) / f.pxPerMm / 10, 1)} سانتی‌متر ${!f.ruler ? 'از سر فیلم' : t.a.x < zero ? 'پیش از صفر نوار' : 'از صفر نوار'}`, more: `${f.startMm != null ? `ساعت ${clockFa(clockOfMm(f.startMm + t.a.x / f.pxPerMm, circ))}، ` : ''}${fa(Math.abs(t.a.y - c) / f.pxPerMm, 1)} میلی‌متر ${t.a.y < c ? 'بالای' : 'پایین'} مرکز جوش` } }
    case 'profile': return { main: `${fa(mm, 1)} میلی‌متر` }
    case 'iqi': { const n = wires(t, patch).at.length; return n ? { main: `${fa(n)} سیم دیده می‌شود`, more: 'با چشم هم بشمارید؛ حساسیت از نازک‌ترین سیم خوانده می‌شود' } : { main: 'سیمی دیده نشد', more: 'کادر را روی سیم‌ها، از بالا تا پایین آن‌ها بکشید' } }
    default: return null
  }
}

/** the instrument as it lies on the film */
function Instrument({ t, film, z }: { t: { tool: Tool; a: P; b: P }; film: TableFilm; z: number }) {
  const { a, b } = t, L = Math.hypot(b.x - a.x, b.y - a.y), deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, px = 1 / z, mm = film.pxPerMm
  if (t.tool === 'ruler') { const n = Math.floor(L / mm), every = mm * z > 5 ? 1 : 5; return <g transform={`translate(${a.x} ${a.y}) rotate(${deg})`} className="lt-in is-ruler"><rect x={-6 * px} y={0} width={L + 12 * px} height={34 * px} rx={3 * px} />{Array.from({ length: n + 1 }, (_, i) => i).filter((i) => i % every === 0).map((i) => <path key={i} vectorEffect="non-scaling-stroke" d={`M${i * mm} 0v${(i % 10 === 0 ? 15 : i % 5 === 0 ? 10 : 6) * px}`} />)}{Array.from({ length: Math.floor(n / 10) + 1 }, (_, i) => <text key={i} x={i * 10 * mm} y={28 * px} fontSize={11 * px}>{fa(i * 10)}</text>)}</g> }
  if (t.tool === 'caliper') return <g transform={`translate(${a.x} ${a.y}) rotate(${deg})`} className="lt-in is-caliper"><path vectorEffect="non-scaling-stroke" className="jaw" d={`M0 ${-30 * px}V${30 * px}M${L} ${-30 * px}V${30 * px}`} /><rect x={-10 * px} y={-46 * px} width={L + 34 * px} height={14 * px} rx={3 * px} /><path vectorEffect="non-scaling-stroke" d={`M0 ${-32 * px}h${-10 * px}M${L} ${-32 * px}h${10 * px}M0 0H${L}`} strokeDasharray="3 4" /></g>
  if (t.tool === 'protractor') { const [t0, b0] = edges(film.bead, a.x - 60), [t1, b1] = edges(film.bead, a.x + 60), sl = (Math.atan2((t1 + b1 - t0 - b0) / 2, 120) * 180) / Math.PI, r = Math.max(90 * px, Math.min(L * 1.1, 170 * px)); return <g className="lt-in is-pro"><g transform={`translate(${a.x} ${a.y}) rotate(${sl})`}><circle r={r} />{Array.from({ length: 36 }, (_, i) => <path key={i} vectorEffect="non-scaling-stroke" transform={`rotate(${i * 10})`} d={`M${r} 0h${-(i % 9 === 0 ? 16 : i % 3 === 0 ? 11 : 6) * px}`} />)}<path vectorEffect="non-scaling-stroke" className="base" d={`M${-r} 0H${r}`} /></g><path vectorEffect="non-scaling-stroke" className="arm" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} /></g> }
  if (t.tool === 'square') { const [u, w] = edges(film.bead, a.x), c = (u + w) / 2, y = film.ruler?.y ?? film.h * 0.85; return <g className="lt-in is-sq"><path vectorEffect="non-scaling-stroke" d={`M${a.x} ${Math.min(a.y, y)}V${Math.max(a.y, y)}M${a.x} ${y}h${22 * px}M${a.x} ${y - 12 * px}h${12 * px}v${12 * px}`} /><path vectorEffect="non-scaling-stroke" strokeDasharray="4 4" d={`M${a.x - 90 * px} ${c}H${a.x + 90 * px}`} /><circle cx={a.x} cy={a.y} r={5 * px} vectorEffect="non-scaling-stroke" /></g> }
  if (t.tool === 'profile' || t.tool === 'calib') return <g className="lt-in is-line"><path vectorEffect="non-scaling-stroke" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} /><circle cx={a.x} cy={a.y} r={4 * px} /><circle cx={b.x} cy={b.y} r={4 * px} /></g>
  return <rect className={`lt-in is-box ${t.tool === 'mark' ? 'is-mark' : ''}`} vectorEffect="non-scaling-stroke" x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)} width={Math.abs(b.x - a.x)} height={Math.abs(b.y - a.y)} />
}

function Plot({ t, patch, ppm }: { t: { tool: Tool; a: P; b: P }; patch: Patch; ppm: number }) {
  const { ys, dots } = useMemo(() => { if (t.tool === 'iqi') { const w = wires(t, patch); return { ys: w.d, dots: w.at } } const L = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) || 1, k = t.tool === 'caliper' ? Math.max(8, L * 0.35) : 0, u = ((t.b.x - t.a.x) / L) * k, w = ((t.b.y - t.a.y) / L) * k; return { ys: sample({ a: { x: t.a.x - u, y: t.a.y - w }, b: { x: t.b.x + u, y: t.b.y + w } }, patch, 3, ppm), dots: k ? [k / (L + 2 * k), (L + k) / (L + 2 * k)] : [] } }, [t, patch, ppm])
  if (ys.length < 3) return null
  const lo = Math.min(...ys), hi = Math.max(...ys, lo + 1), X = (i: number) => (i / (ys.length - 1)) * 300, Y = (q: number) => 62 - ((q - lo) / (hi - lo)) * 54, d = ys.map((q, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(q).toFixed(1)}`).join('')
  return <figure className="lt-plot"><svg viewBox="0 0 300 66" preserveAspectRatio="none" aria-hidden><path className="a" d={`${d}L300 66L0 66Z`} /><path className="l" vectorEffect="non-scaling-stroke" d={d} />{dots.map((q) => <path key={q} className="j" vectorEffect="non-scaling-stroke" d={`M${q * 300} 0V66`} />)}</svg><figcaption>{t.tool === 'iqi' ? 'روشنایی در عرض کادر؛ هر قله یک سیم است' : 'پایین‌تر یعنی تیره‌تر'}</figcaption></figure>
}

function Lens({ at, on }: { at: React.RefObject<{ x: number; y: number; r: number; zoom: number } | null>; on: boolean }) {
  const e = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!on) return; let f = 0; const s = () => { const l = at.current, d = e.current; if (d) { d.style.opacity = l ? '1' : '0'; if (l) { d.style.transform = `translate(${l.x - l.r - 9}px, ${l.y - l.r - 9}px)`; d.dataset.z = `×${fa(l.zoom, 1)}` } } f = requestAnimationFrame(s) }; f = requestAnimationFrame(s); return () => cancelAnimationFrame(f) }, [on, at])
  return on ? <div className="lt-lens" ref={e} aria-hidden><i /></div> : null
}
const Switch = ({ on, set, icon, label }: { on: boolean; set: (b: boolean) => void; icon: IconName; label: string }) => { const Ic = Icons[icon]; return <button type="button" className="lt-sw" role="switch" aria-checked={on} onClick={() => set(!on)}><Ic /><span>{label}</span></button> }
/** a turning knob: pulled up and down, or with the arrow keys */
function Knob({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const s = useRef<{ y: number; v: number } | null>(null), L = (n: number) => Math.log(n / min) / Math.log(max / min), V = (t: number) => min * (max / min) ** Math.max(0, Math.min(1, t))
  return <div className="lt-knob" role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={Math.round(value * 100) / 100} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); s.current = { y: e.clientY, v: L(value) } }} onPointerMove={(e) => { if (s.current) onChange(V(s.current.v + (s.current.y - e.clientY) / 170)) }} onPointerUp={() => { s.current = null }} onDoubleClick={() => onChange(1)} onWheel={(e) => onChange(V(L(value) - Math.sign(e.deltaY) * 0.04))} onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; if (d) { e.preventDefault(); onChange(V(L(value) + d * 0.05)) } }} style={{ '--t': L(value) } as CSSProperties}><i /><span>{label}</span></div>
}
function Overview({ film }: { film: TableFilm }) {
  const c = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const e = c.current; if (!e) return; e.width = 1600; e.height = 76; const x = e.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.filter = 'brightness(1.5) contrast(1.1)'; x.drawImage(film.image, 0, 0, 1600, 76) }, [film.image])
  return <canvas ref={c} />
}
function Crop({ film, i }: { film: TableFilm; i: { x: number; y: number; w: number; h: number } }) {
  const c = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const e = c.current; if (!e) return; const W = 132, H = 88, sx = film.image.width / film.w, sy = film.image.height / film.h, w = Math.max(i.w * 1.5, i.h * 1.5 * (W / H), 12 * film.pxPerMm), h = (w * H) / W; e.width = W; e.height = H; const x = e.getContext('2d', { alpha: false })!; x.imageSmoothingQuality = 'high'; x.drawImage(film.image, (i.x + i.w / 2 - w / 2) * sx, (i.y + i.h / 2 - h / 2) * sy, w * sx, h * sy, 0, 0, W, H)
    const d = x.getImageData(0, 0, W, H), v: number[] = []; for (let q = 0; q < d.data.length; q += 16) v.push(d.data[q]); v.sort((a, b) => a - b); const lo = v[Math.floor(v.length * 0.01)], hi = Math.max(lo + 8, v[Math.floor(v.length * 0.99)]); for (let q = 0; q < d.data.length; q += 4) d.data[q] = d.data[q + 1] = d.data[q + 2] = Math.max(0, Math.min(255, ((d.data[q] - lo) * 255) / (hi - lo))); x.putImageData(d, 0, 0) }, [film.image, i.x, i.y, i.w, i.h]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={c} />
}
