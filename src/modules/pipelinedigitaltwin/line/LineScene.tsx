import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Home, Minus, Plus } from 'lucide-react'
import { fa } from '../../../lib/faNum'
import { clampCam, closeCam, homeCam, zoomAt, Z_MAX, type Cam, type Frame } from './camera'
import { crewsAt, LAYER_FA, layerAt, withHints, type Front, type Layer, type Line, type Run } from './lineModel'
import { BLUR, DIR, LEFT, LEN, MID, ON, RIGHT, TOP, TRACK } from './lineScene'

const ART = import.meta.glob('./art/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const art = (name: string) => ART[`./art/${name}.webp`]
const W = 1600, H = 900, LAYERS: Exclude<Layer, 0>[] = [1, 2, 3, 4, 5, 6, 7, 8], LANE = { mid: MID, on: ON, track: TRACK }
type P = [number, number]
export interface Mark { key: string; km: number; text: string; small?: string; red?: boolean; color?: string; onClick: () => void }

const at = (A: P[], s: number): P => { const n = A.length - 1, x = Math.max(0, Math.min(1, s)) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i; return [A[i][0] + (A[i + 1][0] - A[i][0]) * f, A[i][1] + (A[i + 1][1] - A[i][1]) * f] }
/** the strip between two shares of its length, wider than drawn: the pictures are see-through outside it anyway */
const wide = (A: P[], s: number) => { const m = at(MID, s), p = at(A, s); return `${((m[0] + (p[0] - m[0]) * 1.5) * W).toFixed(1)} ${((m[1] + (p[1] - m[1]) * 1.5) * H).toFixed(1)}` }
function strip(a: number, b: number): string {
  if (b - a < 2e-4) return ''
  const n = Math.max(1, Math.ceil((b - a) * 240)), l: string[] = [], r: string[] = []
  for (let i = 0; i <= n; i++) { const s = a + ((b - a) * i) / n; l.push(wide(LEFT, s)); r.unshift(wide(RIGHT, s)) }
  return `M${[...l, ...r].join('L')}Z`
}
/** the size of one metre of the drawing at this point, as a share of the picture's width */
const metre = (s: number) => ((at(MID, s)[1] - at(TOP, s)[1]) * H) / 3.7 / .88 / W

/** the line enters the picture from its right edge: km 0 stands a little inside, or the first kilometres would be out of sight */
const START = .05
/** how low the works can stand in the picture, as a share of its height */
const LOW = .985

/** The landscape: the untouched land, over it each picture of the works cut to the stretches where they stand, then the crews and the names. It is dragged and zoomed like a map; `bar` = the height of the time bar over its foot. */
export function LineScene({ line, runs, fronts, day, dark, startKm, marks, bad, crews, near, bar, onPick }: { line: Line; runs: Run[]; fronts: Front[]; day: number; dark: boolean; startKm: number; marks: Mark[]; bad: number[]; crews: boolean; near: number | null; bar: number; onPick: (km: number) => void }) {
  const mode = dark ? 'night' : 'day', [large] = useState(() => window.innerWidth * window.devicePixelRatio > 2000), size = large ? 2560 : 1920, [ready, setReady] = useState<string | null>(null), [tip, setTip] = useState<{ x: number; y: number; km: number } | null>(null), box = useRef<HTMLDivElement>(null)
  const share = (km: number) => START + (1 - START) * (km / line.km)
  const crew = useMemo(() => crewsAt(line, fronts, day, line.km / (LEN * (1 - START))), [line, fronts, day])
  const drawn = useMemo(() => withHints(runs, crew.hints), [runs, crew.hints])
  // only the pictures this line can ever need, so that playing back never waits for one
  const need = useMemo(() => { const s = new Set<number>([1, 5]), has = (w: keyof Line['at']) => line.at[w].some((d) => d !== Infinity); if (has('strung')) s.add(2); if (has('welded')) s.add(3); if (has('dug')) s.add(4); if (has('lowered')) s.add(6); if (has('filled')) s.add(7); if (has('bund')) s.add(8); if (!has('welded')) s.delete(5); if (line.first == null) s.delete(1); return LAYERS.filter((l) => s.has(l)) }, [line])
  const find = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    let best = .02, s = -1
    MID.forEach((p, i) => { const d = Math.hypot(p[0] - x, (p[1] - y) * .5625); if (d < best) { best = d; s = i / (MID.length - 1) } })
    return s < START ? null : Math.min(1, (s - START) / (1 - START)) * line.km
  }

  // the look at the picture is written straight to the element: a drag or a turn of the wheel draws nothing again
  const cam = useRef<Cam | null>(null), back = useRef<Cam | null>(null), drag = useRef<{ x: number; y: number; from: Cam; on: boolean } | null>(null), dragged = useRef(false), [zoom, setZoom] = useState<'home' | 'free' | 'max'>('home')
  const low = useMemo(() => { const first = Math.ceil(line.bins * .27); return Object.values(line.at).some((a) => a.subarray(0, first).some((d) => d !== Infinity)) ? LOW : .8 }, [line])
  const frame = (): Frame => { const v = box.current!.parentElement!, w = Math.max(v.clientWidth, (v.clientHeight * 16) / 9); return { vw: v.clientWidth, vh: v.clientHeight, w, h: (w * 9) / 16, bar } }
  const look = (c: Cam, smooth = false) => {
    const el = box.current!, f = frame(), h = homeCam(f, low)
    cam.current = c; el.toggleAttribute('data-smooth', smooth)
    el.style.transform = `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px) scale(${c.z.toFixed(4)})`; el.style.setProperty('--z', c.z.toFixed(4))
    el.parentElement!.toggleAttribute('data-close', c.z > 1.12)
    setZoom(c.z >= Z_MAX - .001 ? 'max' : Math.abs(c.x - h.x) + Math.abs(c.y - h.y) < 2 && c.z < 1.001 ? 'home' : 'free')
  }
  const lookRef = useRef(look); lookRef.current = look
  const step = (by: number) => { const f = frame(); look(zoomAt(cam.current!, f, by, f.vw / 2, (f.vh - bar) / 2), true) }
  const move = (dx: number, dy: number) => look(clampCam({ ...cam.current!, x: cam.current!.x + dx, y: cam.current!.y + dy }, frame()), true)
  useLayoutEffect(() => {
    const view = box.current!.parentElement!, fit = () => { const f = frame(); lookRef.current(cam.current && cam.current.z > 1.001 ? clampCam(cam.current, f) : homeCam(f, low)) }
    fit()
    const ro = new ResizeObserver(fit); ro.observe(view)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [low, bar])
  useEffect(() => {
    const el = box.current!, wheel = (e: WheelEvent) => {
      const c = cam.current!, r = el.parentElement!.getBoundingClientRect(), by = Math.exp(-(e.deltaMode ? e.deltaY * 30 : e.deltaY) * (e.ctrlKey ? .01 : .0016))
      if (by < 1 && c.z <= 1.001) return // nothing further out: the wheel scrolls the page
      e.preventDefault(); setTip(null); lookRef.current(zoomAt(c, frame(), by, e.clientX - r.left, e.clientY - r.top))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bar])
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; if (near == null) return }
    if (near != null) { back.current ??= cam.current; look(closeCam(cam.current!, frame(), at(MID, share(near)) as [number, number]), true) }
    else if (back.current) { look(clampCam(back.current, frame()), true); back.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near])
  const every = line.km > 400 ? 100 : line.km > 150 ? 50 : line.km > 40 ? 10 : line.km > 12 ? 5 : 1
  const posts = Array.from({ length: Math.floor(line.km / every) }, (_, i) => (Math.ceil(startKm / every + 1e-9) + i) * every - startKm).filter((k) => k > line.km * .02 && k < line.km * .98)
  // names of crews close together stand one above the other
  let lastKm = -1e9, up = 0
  const names = [...marks].sort((a, b) => a.km - b.km).map((m) => { up = m.km - lastKm < line.km * .075 ? up + 1 : 0; lastKm = m.km; return { ...m, up } })
  return (<>
    <div ref={box} className="ln-scene" style={{ backgroundImage: `url(${dark ? BLUR.night : BLUR.day})` }}
      onPointerDown={(e) => { dragged.current = false; if (e.button === 0 && e.isPrimary) drag.current = { x: e.clientX, y: e.clientY, from: cam.current!, on: false } }}
      onPointerMove={(e) => {
        const d = drag.current; if (!d) return
        if (!d.on) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return; d.on = dragged.current = true; setTip(null); e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.setAttribute('data-drag', '') }
        look(clampCam({ z: d.from.z, x: d.from.x + e.clientX - d.x, y: d.from.y + e.clientY - d.y }, frame()))
      }}
      onPointerUp={(e) => { drag.current = null; e.currentTarget.removeAttribute('data-drag') }} onPointerCancel={(e) => { drag.current = null; e.currentTarget.removeAttribute('data-drag') }}
      onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.stopPropagation(); e.preventDefault() } }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`خط لوله به طول ${fa(line.km, 1)} کیلومتر و وضعیت ساخت هر بخش آن`} data-ready={ready === mode || undefined}
        onPointerMove={(e) => { if (e.pointerType !== 'mouse' || drag.current?.on) return; const km = find(e), v = box.current!.getBoundingClientRect(); setTip(km == null ? null : { x: ((e.clientX - v.left) / v.width) * 100, y: ((e.clientY - v.top) / v.height) * 100, km }) }} onPointerLeave={() => setTip(null)} onClick={(e) => { const km = find(e); if (km != null) { setTip(null); onPick(km) } }} style={{ cursor: tip ? 'pointer' : undefined }}>
        <defs>{need.map((l) => <clipPath key={l} id={`ln-c${l}`}><path d={drawn.filter((r) => r.layer === l).map((r) => strip(share(r.from), share(r.to))).join('')} /></clipPath>)}</defs>
        <image key={mode} href={art(`${mode}-0-${size}`)} width={W} height={H} preserveAspectRatio="none" onLoad={() => setReady(mode)} />
        {need.map((l) => <g key={`${mode}${l}`} clipPath={`url(#ln-c${l})`}><image href={art(`${mode}-${l}-${size}`)} width={W} height={H} preserveAspectRatio="none" /></g>)}
        {bad.map((k, i) => { const s = share(k), a = at(ON, s), h = metre(s) * W; return <ellipse key={i} className="ln-bad" cx={a[0] * W} cy={a[1] * H - h * 1.6} rx={Math.max(4, h * .75)} ry={Math.max(4, h * .75)} /> })}
      </svg>
      {crews && crew.machines.map((m) => { const s = share(m.km), p = at(LANE[m.lane], s); return { m, p, s } }).sort((a, b) => a.p[1] - b.p[1]).map(({ m, p, s }) => <i key={m.key} className="ln-machine" aria-hidden style={{ left: `${p[0] * 100}%`, top: `${p[1] * 100}%`, width: `${metre(s) * 1400}%`, backgroundImage: `url(${art(`${mode}-${m.m}`)})`, backgroundPositionX: `${(DIR[Math.round(s * (DIR.length - 1))] / 11) * 100}%` }} />)}
      {posts.map((k) => { const a = at(LEFT, share(k)), b = at(RIGHT, share(k)), p = a[1] > b[1] ? a : b; return <span key={k} className="ln-km" style={{ left: `${p[0] * 100}%`, top: `${p[1] * 100}%` }}>{fa(startKm + k)}</span> })}
      {names.map((m) => { const s = share(m.km), p = at(TOP, s), lift = (crews ? metre(s) * W * 4.5 / H * 100 : 0); return <button key={m.key} type="button" className="ln-mark" data-red={m.red || undefined} data-side={(p[0] > .68 && p[1] < .46) || undefined} style={{ zIndex: 9 - Math.min(6, m.up), left: `${Math.max(.05, Math.min(.9, p[0])) * 100}%`, top: `${p[1] * 100 - lift}%`, paddingBottom: 14 + m.up * 32 }} onClick={m.onClick} tabIndex={near != null ? -1 : undefined}><span>{m.color && <i style={{ background: m.color }} />}<b>{m.text}</b>{m.small && <small dir="auto">{m.small}</small>}</span></button> })}
      {tip && near == null && <div className="ln-tip" style={{ left: `${tip.x}%`, top: `${tip.y}%` }}>کیلومتر {fa(startKm + tip.km, 1)}: {LAYER_FA[layerAt(line, Math.min(line.bins - 1, Math.floor(tip.km / line.step)), day)]}</div>}
    </div>
    <div className="ln-zoom" role="group" aria-label="بزرگ‌نمایی و جابه‌جایی تصویر" style={{ bottom: bar + 16 }} onKeyDown={(e) => { const m = { ArrowUp: [0, 80], ArrowDown: [0, -80], ArrowLeft: [80, 0], ArrowRight: [-80, 0] }[e.key]; if (m) { e.preventDefault(); move(m[0], m[1]) } }}>
      <button type="button" onClick={() => step(1.5)} disabled={zoom === 'max'} aria-label="بزرگ‌تر" title="بزرگ‌تر (چرخ موس)"><Plus size={18} aria-hidden /></button>
      <button type="button" onClick={() => step(1 / 1.5)} disabled={zoom === 'home'} aria-label="کوچک‌تر" title="کوچک‌تر (چرخ موس)"><Minus size={18} aria-hidden /></button>
      <button type="button" onClick={() => look(homeCam(frame(), low), true)} disabled={zoom === 'home'} aria-label="نمای اول" title="برگشت به نمای اول"><Home size={17} aria-hidden /></button>
    </div>
  </>)
}
