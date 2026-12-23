import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { isCancel, TextLayer, type Hit, type Pdf, type PdfPage } from './pdf'
import { MarkLayer, MarkShape, type Mark } from './MarkLayer'
import { boundsOf, calloutGeom, ON_TEXT, ONE_CLICK, roundGeom, thin, type Box, type Geom, type Shape } from './reviewCore'

export type Tool = 'select' | 'hand' | Shape
export interface PdfViewHandle { goTo: (page: number, box?: Box | null) => void; setZoom: (z: number | 'width' | 'page') => void; step: (d: 1 | -1) => void }
interface Size { w: number; h: number }
const GAP = 14, MIN = 0.1, MAX = 8, SMOOTH = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' as const : 'smooth' as const
/** the biggest canvas for one page: beyond it only the part on the screen is drawn at full sharpness */
const MAX_PX = 12_000_000
const clamp = (z: number) => Math.min(MAX, Math.max(MIN, z))

interface Props {
  pdf: Pdf; tool: Tool; marks: Map<number, Mark[]>; active: string | null; hits: Hit[]; hitAt: number
  pending: { page: number; shape: Shape; geom: Geom } | null
  onPick: (id: string) => void; onDraw: (page: number, shape: Shape, geom: Geom) => void
  onPage: (page: number) => void; onZoom: (z: number) => void
}
/** the document: one long column of pages; only the pages near the screen are drawn, so a file of hundreds of pages stays light */
export const PdfView = forwardRef<PdfViewHandle, Props>(function PdfView(p, ref) {
  const { pdf } = p
  const box = useRef<HTMLDivElement>(null)
  const [sizes, setSizes] = useState<Size[]>([])
  const [zoom, setZoomState] = useState(1)
  const [span, setSpan] = useState<[number, number]>([1, 3])
  const [view, setView] = useState({ top: 0, left: 0, w: 0, h: 0 })
  const zoomRef = useRef(1), hold = useRef<{ fx: number; fy: number; px: number; py: number } | null>(null)
  const cur = useRef(1)
  const fit = useRef<'width' | 'page' | null>('width')

  useEffect(() => {
    let live = true
    void (async () => {
      const one = async (n: number) => { const pg = await pdf.getPage(n), v = pg.getViewport({ scale: 96 / 72 }); return { w: v.width, h: v.height } }
      const first = await one(1); if (!live) return
      setSizes(Array.from({ length: pdf.numPages }, () => first))
      // the true size of every page, in steps, so the first pages show at once
      for (let from = 1; from <= pdf.numPages && live; from += 40) {
        const part = await Promise.all(Array.from({ length: Math.min(40, pdf.numPages - from + 1) }, (_, i) => one(from + i)))
        if (live) setSizes((s) => { if (part.every((x, i) => s[from - 1 + i].w === x.w && s[from - 1 + i].h === x.h)) return s; const n = [...s]; part.forEach((x, i) => { n[from - 1 + i] = x }); return n })
      }
    })().catch(() => undefined)
    return () => { live = false }
  }, [pdf])

  const tops = useMemo(() => { let y = GAP; return sizes.map((s) => { const t = y; y += s.h * zoom + GAP; return t }) }, [sizes, zoom])
  const total = sizes.length ? tops[tops.length - 1] + sizes[sizes.length - 1].h * zoom + GAP : 0
  const width = Math.max(0, ...sizes.map((s) => s.w * zoom)) + 2 * GAP
  const { onPage, onZoom } = p

  const read = useCallback(() => {
    const el = box.current; if (!el || !tops.length) return
    const a = el.scrollTop, z = a + el.clientHeight
    let i = tops.findIndex((t, k) => t + sizes[k].h * zoom > a); if (i < 0) i = tops.length - 1
    let j = i; while (j + 1 < tops.length && tops[j + 1] < z) j++
    const mid = a + el.clientHeight * 0.4
    let c = i; while (c < j && tops[c + 1] <= mid) c++
    cur.current = c + 1; onPage(c + 1)
    setSpan((s) => { const n: [number, number] = [Math.max(1, i), Math.min(tops.length, j + 2)]; return s[0] === n[0] && s[1] === n[1] ? s : n })
    setView({ top: a, left: Math.abs(el.scrollLeft), w: el.clientWidth, h: el.clientHeight })
  }, [tops, sizes, zoom, onPage])
  useLayoutEffect(read, [read])

  const setZoom = useCallback((z: number, at?: { x: number; y: number }) => {
    const el = box.current; if (!el) return
    const n = clamp(z), old = zoomRef.current; if (Math.abs(n - old) < 1e-4) return
    const r = el.getBoundingClientRect(), px = at ? at.x - r.left : el.clientWidth / 2, py = at ? at.y - r.top : el.clientHeight / 2
    hold.current = { fx: (el.scrollLeft + px) / Math.max(1, el.scrollWidth), fy: (el.scrollTop + py) / Math.max(1, el.scrollHeight), px, py }
    zoomRef.current = n; setZoomState(n); onZoom(n)
  }, [onZoom])
  // the point under the pointer stays where it was
  useLayoutEffect(() => {
    const el = box.current, h = hold.current; if (!el || !h) return
    hold.current = null; el.scrollLeft = h.fx * el.scrollWidth - h.px; el.scrollTop = h.fy * el.scrollHeight - h.py
  }, [zoom])
  const fitNow = useCallback((mode: 'width' | 'page') => {
    const el = box.current, s = sizes[cur.current - 1]; if (!el || !s) return
    const w = (el.clientWidth - 2 * GAP - 4) / s.w
    setZoom(mode === 'width' ? w : Math.min(w, (el.clientHeight - 2 * GAP) / s.h))
  }, [sizes, setZoom])
  useEffect(() => {
    const el = box.current; if (!el) return
    const o = new ResizeObserver(() => { if (fit.current) fitNow(fit.current); else read() }); o.observe(el); return () => o.disconnect()
  }, [fitNow, read])

  useImperativeHandle(ref, () => ({
    goTo: (n, b) => {
      const el = box.current; if (!el || !sizes[n - 1]) return
      const s = sizes[n - 1]
      const y = tops[n - 1] + (b ? (b.y + b.h / 2) * s.h * zoom - el.clientHeight / 2 : -GAP)
      const x = b ? (Math.max(el.clientWidth, width) - s.w * zoom) / 2 + (b.x + b.w / 2) * s.w * zoom - el.clientWidth / 2 : el.scrollLeft
      el.scrollTo({ top: y, left: x, behavior: Math.abs(y - el.scrollTop) < el.clientHeight * 3 ? SMOOTH : 'auto' })
    },
    setZoom: (z) => { if (z === 'width' || z === 'page') { fit.current = z; fitNow(z) } else { fit.current = null; setZoom(z) } },
    step: (d) => { fit.current = null; setZoom(zoomRef.current * (d > 0 ? 1.25 : 0.8)) },
  }), [sizes, tops, zoom, width, fitNow, setZoom])

  // Ctrl + wheel (and a trackpad pinch) zooms on the pointer
  useEffect(() => {
    const el = box.current; if (!el) return
    const f = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); fit.current = null; setZoom(zoomRef.current * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)), { x: e.clientX, y: e.clientY }) }
    el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f)
  }, [setZoom])

  // the hand tool, or the middle button with any tool
  const pan = useRef<{ x: number; y: number; l: number; t: number } | null>(null)
  const down = (e: React.PointerEvent) => {
    const el = box.current!
    if (!(e.button === 1 || (p.tool === 'hand' && e.button === 0 && e.pointerType === 'mouse'))) return
    e.preventDefault(); pan.current = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop }; el.setPointerCapture(e.pointerId); el.classList.add('is-pan')
  }
  const move = (e: React.PointerEvent) => { const s = pan.current; if (!s) return; box.current!.scrollLeft = s.l - (e.clientX - s.x); box.current!.scrollTop = s.t - (e.clientY - s.y) }
  const up = () => { pan.current = null; box.current?.classList.remove('is-pan') }

  const shown = sizes.length ? Array.from({ length: Math.max(0, span[1] - span[0] + 1) }, (_, i) => span[0] + i).filter((n) => sizes[n - 1]) : []
  return (
    <div ref={box} className={`rv-doc t-${p.tool}`} dir="ltr" tabIndex={0} role="region" aria-label="صفحه‌های مدرک" onScroll={read} onPointerDownCapture={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div style={{ position: 'relative', height: total, width, minWidth: '100%' }}>
        {shown.map((n) => { const s = sizes[n - 1], w = s.w * zoom, h = s.h * zoom; return (
          <Page key={n} {...p} n={n} w={w} h={h} top={tops[n - 1]} view={view} marksHere={p.marks.get(n) ?? NONE} />) })}
      </div>
    </div>
  )
})
const NONE: Mark[] = []

function Page({ pdf, n, w, h, top, view, tool, marksHere, active, hits, hitAt, pending, onPick, onDraw }: Props & { n: number; w: number; h: number; top: number; view: { top: number; left: number; w: number; h: number }; marksHere: Mark[]}) {
  const el = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), tile = useRef<HTMLCanvasElement>(null), text = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState<PdfPage | null>(null)
  const [draw, setDraw] = useState<Geom | null>(null)
  useEffect(() => { let live = true; void pdf.getPage(n).then((x) => live && setPage(x)).catch(() => undefined); return () => { live = false } }, [pdf, n])
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5)

  // the whole page; while the zoom changes the old picture is stretched, then redrawn once
  useEffect(() => {
    if (!page || !base.current) return
    const vp1 = page.getViewport({ scale: 1 }); let scale = (w / vp1.width) * dpr
    const px = vp1.width * scale * vp1.height * scale; if (px > MAX_PX) scale *= Math.sqrt(MAX_PX / px)
    let task: ReturnType<PdfPage['render']> | null = null
    const t = setTimeout(() => {
      const vp = page.getViewport({ scale }), c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height)
      task = page.render({ canvas: c, viewport: vp })
      task.promise.then(() => { const b = base.current; if (!b) return; b.width = c.width; b.height = c.height; b.getContext('2d')!.drawImage(c, 0, 0); b.dataset.drawn = '1' }, (e) => { if (!isCancel(e)) console.warn('page', n, e) })
    }, base.current.dataset.drawn ? 140 : 0)
    return () => { clearTimeout(t); task?.cancel() }
  }, [page, w, dpr, n])

  // a big drawing at high zoom: the part on the screen again, at full sharpness
  const over = w * h * dpr * dpr > MAX_PX * 1.1
  useEffect(() => {
    const c = tile.current; if (!c) return
    if (!page || !over) { c.style.display = 'none'; return }
    let task: ReturnType<PdfPage['render']> | null = null
    const t = setTimeout(() => {
      const host = el.current; if (!host) return
      const left = host.offsetLeft, x0 = Math.max(0, view.left - left - 60), y0 = Math.max(0, view.top - top - 60), x1 = Math.min(w, view.left - left + view.w + 60), y1 = Math.min(h, view.top - top + view.h + 60)
      if (x1 <= x0 || y1 <= y0) { c.style.display = 'none'; return }
      const vp = page.getViewport({ scale: (w / page.getViewport({ scale: 1 }).width) * dpr }), k = document.createElement('canvas')
      k.width = Math.floor((x1 - x0) * dpr); k.height = Math.floor((y1 - y0) * dpr)
      task = page.render({ canvas: k, viewport: vp, transform: [1, 0, 0, 1, -x0 * dpr, -y0 * dpr] })
      task.promise.then(() => { c.width = k.width; c.height = k.height; c.getContext('2d')!.drawImage(k, 0, 0); Object.assign(c.style, { display: 'block', left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` }) }, () => undefined)
    }, 160)
    return () => { clearTimeout(t); task?.cancel() }
  }, [page, over, w, h, top, dpr, view.top, view.left, view.w, view.h])
  // a stretched tile of another zoom would be wrong at once
  useLayoutEffect(() => { if (tile.current) tile.current.style.display = 'none' }, [w])

  // the text over the picture, for selecting and copying
  useEffect(() => {
    const host = text.current; if (!page || !host) return
    const vp = page.getViewport({ scale: w / page.getViewport({ scale: 1 }).width })
    let layer: InstanceType<typeof TextLayer> | null = null
    const t = setTimeout(() => {
      host.replaceChildren(); host.style.setProperty('--total-scale-factor', String(vp.scale)); host.style.setProperty('--scale-factor', String(vp.scale))
      layer = new TextLayer({ textContentSource: page.streamTextContent(), container: host, viewport: vp }); layer.render().catch(() => undefined)
    }, 180)
    return () => { clearTimeout(t); layer?.cancel() }
  }, [page, w])

  const at = (e: React.PointerEvent): [number, number] => { const r = el.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }
  const drawing = tool !== 'select' && tool !== 'hand' && !ON_TEXT.includes(tool)
  const shape = drawing ? tool as Shape : null
  const start = (e: React.PointerEvent) => { if (!shape || e.button !== 0) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDraw([at(e), at(e)]) }
  const go = (e: React.PointerEvent) => { if (!draw || !shape) return; const q = at(e); setDraw(shape === 'pen' ? [...draw, q] : [draw[0], q]) }
  const end = () => {
    if (!draw || !shape) return
    setDraw(null)
    if (ONE_CLICK.includes(shape)) { onDraw(n, shape, roundGeom([draw[0]])); return }
    if (shape === 'callout') { const [a, z] = [draw[0], draw[draw.length - 1]], far = Math.hypot((a[0] - z[0]) * w, (a[1] - z[1]) * h) > 24; onDraw(n, shape, roundGeom(calloutGeom(a, far ? z : [a[0] + 0.2, a[1] - 0.09]))); return }
    // a click with the text tool opens a box of a usual size there
    if (shape === 'text' && Math.abs(draw[1][0] - draw[0][0]) * w < 24) { const x = Math.min(0.73, draw[0][0]), y = Math.min(0.93, draw[0][1]); onDraw(n, shape, roundGeom([[x, y], [x + 0.26, y + 0.06]])); return }
    const b = boundsOf(draw); if (b.w * w < 6 && b.h * h < 6) return // a click, not an area
    onDraw(n, shape, roundGeom(shape === 'pen' ? thin(draw) : draw))
  }
  const mineHits = hits.map((x, i) => ({ x, i })).filter(({ x }) => x.page === n)
  return (
    <div ref={el} className="rv-page" data-page={n} style={{ width: w, height: h, top, left: `max(${GAP}px, calc(50% - ${w / 2}px))` }}>
      <canvas ref={base} className="rv-base" aria-label={`صفحهٔ ${n.toLocaleString('fa-IR')}`} role="img" />
      <canvas ref={tile} className="rv-tile" aria-hidden />
      {mineHits.map(({ x, i }) => x.boxes.map((b, k) => <i key={`${i}-${k}`} className={`rv-found${i === hitAt ? ' on' : ''}`} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />))}
      <div ref={text} className="textLayer" />
      <MarkLayer marks={marksHere} w={w} h={h} active={active} onPick={onPick} />
      {(draw || pending?.page === n) && <svg className="rv-shapes is-new" width={w} height={h} aria-hidden>
        {draw && shape && !ONE_CLICK.includes(shape) && <MarkShape m={{ shape, geom: shape === 'callout' ? calloutGeom(draw[0], draw[draw.length - 1]) : draw, color: '#7c3aed' }} w={w} h={h} />}
        {!draw && pending?.page === n && <><MarkShape m={{ shape: pending.shape, geom: pending.geom, color: '#7c3aed', dashed: true }} w={w} h={h} active />{(pending.shape === 'point' || pending.shape === 'note') && <circle cx={pending.geom[0][0] * w} cy={pending.geom[0][1] * h} r={9} fill="#7c3aed" stroke="#fff" strokeWidth={2} />}</>}
      </svg>}
      {drawing && <div className="rv-draw" onPointerDown={start} onPointerMove={go} onPointerUp={end} onPointerCancel={() => setDraw(null)} />}
    </div>
  )
}
/** the lines of the text the user has selected on one page, as corners in fractions of it */
export function selectionOn(root: HTMLElement | null): { page: number; geom: Geom; text: string; at: { x: number; y: number } } | null {
  const s = window.getSelection(); if (!s || s.isCollapsed || !s.rangeCount || !root) return null
  const r = s.getRangeAt(0), host = (r.startContainer.parentElement ?? null)?.closest<HTMLElement>('.rv-page')
  if (!host || !root.contains(host)) return null
  const b = host.getBoundingClientRect()
  const rects = [...r.getClientRects()].filter((x) => x.width > 1 && x.height > 1 && x.width < b.width * 0.98 && x.left >= b.left - 2 && x.right <= b.right + 2 && x.top >= b.top - 2 && x.bottom <= b.bottom + 2).slice(0, 60)
  if (!rects.length) return null
  const lines: { l: number; t: number; r: number; b: number }[] = []
  for (const x of rects) { const m = lines.find((k) => Math.abs(k.t - x.top) < x.height * 0.5 && Math.abs(k.b - x.bottom) < x.height * 0.5); if (m) { m.l = Math.min(m.l, x.left); m.r = Math.max(m.r, x.right) } else lines.push({ l: x.left, t: x.top, r: x.right, b: x.bottom }) }
  const last = lines[lines.length - 1]
  return { page: Number(host.dataset.page), text: s.toString().replace(/\s+/g, ' ').trim().slice(0, 1000), at: { x: (last.l + last.r) / 2, y: last.b },
    geom: roundGeom(lines.flatMap((k): Geom => [[(k.l - b.left) / b.width, (k.t - b.top) / b.height], [(k.r - b.left) / b.width, (k.b - b.top) / b.height]])) }
}
