import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type MouseEvent } from 'react'
import { Home, Minus, Plus } from 'lucide-react'
import { clampCam, closeCam, zoomAt, Z_MAX, type Cam, type Frame } from './camera'
import './picture.css'

/**
 * A page picture that is dragged and zoomed like a map (the line of the twin, the road of the gates). The look is written
 * straight to the element, so a drag or a turn of the wheel draws nothing again; `--z` on it lets names keep their size, and
 * `data-close` on its parent says the picture is enlarged. `bar` = px of the view's foot covered by a see-through panel;
 * `home` = the first look; `near` = a point (shares of the picture) to go close to, null to come back; `room` = the part of
 * the view's width left free by the card opened there; `off` = the page shows the picture its own way just now (the look is
 * kept for the way back); `scrolled` = the page stands scrolled, so the wheel brings it back before it brings the picture closer.
 */
export function usePictureCamera({ bar, home, near, room, onMove, off = false, scrolled }: { bar: number; home: (f: Frame) => Cam; near: readonly [number, number] | null; room?: (vw: number) => [number, number]; onMove?: () => void; off?: boolean; scrolled?: () => boolean }) {
  const box = useRef<HTMLDivElement>(null), cam = useRef<Cam | null>(null), back = useRef<Cam | null>(null), drag = useRef<{ x: number; y: number; from: Cam; on: boolean } | null>(null), dragged = useRef(false)
  const [zoom, setZoom] = useState<'home' | 'free' | 'max'>('home')
  const frame = (): Frame => { const el = box.current!, v = el.parentElement!; return { vw: v.clientWidth, vh: v.clientHeight, w: el.offsetWidth, h: el.offsetHeight, bar } }
  const look = (c: Cam, smooth = false) => {
    const el = box.current!, h = home(frame())
    cam.current = c; el.toggleAttribute('data-smooth', smooth)
    el.style.transform = `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px) scale(${c.z.toFixed(4)})`; el.style.setProperty('--z', c.z.toFixed(4))
    el.parentElement!.toggleAttribute('data-close', c.z > 1.12)
    setZoom(c.z >= Z_MAX - .001 ? 'max' : Math.abs(c.x - h.x) + Math.abs(c.y - h.y) < 2 && c.z < 1.001 ? 'home' : 'free')
  }
  const now = useRef({ look, frame, home, onMove, off, scrolled })
  useLayoutEffect(() => { now.current = { look, frame, home, onMove, off, scrolled } })
  useLayoutEffect(() => {
    if (off) { const el = box.current!; el.style.transform = ''; el.style.removeProperty('--z'); el.removeAttribute('data-smooth'); el.parentElement!.removeAttribute('data-close'); return }
    const fit = () => { const n = now.current, f = n.frame(); n.look(cam.current && cam.current.z > 1.001 ? clampCam(cam.current, f) : n.home(f)) }
    fit()
    const ro = new ResizeObserver(fit); ro.observe(box.current!.parentElement!)
    return () => ro.disconnect()
  }, [bar, off])
  useEffect(() => {
    const el = box.current!, wheel = (e: WheelEvent) => {
      if (now.current.off) return
      const c = cam.current!, r = el.parentElement!.getBoundingClientRect(), by = Math.exp(-(e.deltaMode ? e.deltaY * 30 : e.deltaY) * (e.ctrlKey ? .01 : .0016)), n = now.current
      if (by < 1 && c.z <= 1.001) return // nothing further out: the wheel scrolls the page
      if (by > 1 && c.z <= 1.001 && n.scrolled?.()) return
      e.preventDefault(); n.onMove?.(); n.look(zoomAt(c, n.frame(), by, e.clientX - r.left, e.clientY - r.top))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  const x = near?.[0], y = near?.[1], first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; if (x == null) return }
    const f = frame()
    if (x != null && y != null) { back.current ??= cam.current; look(closeCam(cam.current!, f, [x, y], room?.(f.vw)), true) }
    else if (back.current) { look(clampCam(back.current, f), true); back.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x, y])

  const end = (e: PointerEvent) => { drag.current = null; e.currentTarget.removeAttribute('data-drag') }
  return {
    box, zoom, isDragged: () => !!drag.current?.on,
    step: (by: number) => { const f = frame(); look(zoomAt(cam.current!, f, by, f.vw / 2, (f.vh - bar) / 2), true) },
    move: (dx: number, dy: number) => { const c = cam.current!; look(clampCam({ ...c, x: c.x + dx, y: c.y + dy }, frame()), true) },
    reset: () => look(home(frame()), true),
    /** spread on the picture's element, which carries `pic-cam` */
    hold: {
      onPointerDown: (e: PointerEvent) => { dragged.current = false; if (e.button === 0 && e.isPrimary) drag.current = { x: e.clientX, y: e.clientY, from: cam.current!, on: false } },
      onPointerMove: (e: PointerEvent) => {
        const d = drag.current; if (!d) return
        if (!d.on) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return; d.on = dragged.current = true; onMove?.(); e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.setAttribute('data-drag', '') }
        look(clampCam({ z: d.from.z, x: d.from.x + e.clientX - d.x, y: d.from.y + e.clientY - d.y }, frame()))
      },
      onPointerUp: end, onPointerCancel: end,
      // the click that ends a drag opens nothing
      onClickCapture: (e: MouseEvent) => { if (dragged.current) { dragged.current = false; e.stopPropagation(); e.preventDefault() } },
      onDragStart: (e: MouseEvent) => e.preventDefault(),
    },
  }
}

const ARROW: Record<string, [number, number]> = { ArrowUp: [0, 80], ArrowDown: [0, -80], ArrowLeft: [80, 0], ArrowRight: [-80, 0] }
/** closer, further, first look; the arrow keys move the picture while one of them has the focus */
export function PictureZoom({ cam, bottom }: { cam: Pick<ReturnType<typeof usePictureCamera>, 'zoom' | 'step' | 'move' | 'reset'>; /** without it the page's own style says where it stands */ bottom?: number }) {
  return (
    <div className="pic-zoom" role="group" aria-label="بزرگ‌نمایی و جابه‌جایی تصویر" style={{ bottom }} onKeyDown={(e) => { const m = ARROW[e.key]; if (m) { e.preventDefault(); cam.move(m[0], m[1]) } }}>
      <button type="button" onClick={() => cam.step(1.5)} disabled={cam.zoom === 'max'} aria-label="بزرگ‌تر" title="بزرگ‌تر (چرخ موس)"><Plus size={18} aria-hidden /></button>
      <button type="button" onClick={() => cam.step(1 / 1.5)} disabled={cam.zoom === 'home'} aria-label="کوچک‌تر" title="کوچک‌تر (چرخ موس)"><Minus size={18} aria-hidden /></button>
      <button type="button" onClick={cam.reset} disabled={cam.zoom === 'home'} aria-label="نمای اول" title="برگشت به نمای اول"><Home size={17} aria-hidden /></button>
    </div>
  )
}
