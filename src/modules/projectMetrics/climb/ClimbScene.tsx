import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { formatJalali } from '../../../lib/jalali'
import { ticks, type Climb } from './climbModel'
import { makeClimb } from './climbScene'

const fa = (v: number, d = 0) => v.toLocaleString('fa-IR', { maximumFractionDigits: d }), LEFT = 70, SIDE = 44, FOOT = 36
const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
const iso = (t: number) => new Date(t).toISOString().slice(0, 10), digits = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const month = (t: number) => { const [y, m] = formatJalali(iso(t)).split('/'); return `${MONTHS[+m - 1] ?? m} ${digits(y)}` }
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The mountain and what is read on it: the plan's crest, the way walked, the money spent, today and the summit. Time runs
 * from right to left. The pointer reads any date; «پخش» walks the whole way again. */
export function ClimbScene({ climb, dark }: { climb: Climb; dark: boolean }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), scene = useRef<ReturnType<typeof makeClimb>>(null), raf = useRef(0)
  const [size, setSize] = useState({ w: 0, h: 0 }), [shown, setShown] = useState(() => (calm() ? climb.now : climb.from)), [hover, setHover] = useState<number | null>(null)
  const { w, h } = size, top = Math.max(150, h * .25), bottom = h - FOOT, span = climb.to - climb.from || 1
  const x = (t: number) => w - SIDE - ((w - LEFT - SIDE) * (t - climb.from)) / span, y = (v: number) => bottom - ((bottom - top) * v) / 100
  const paint = useRef(() => {}); paint.current = () => { if (w && h) scene.current?.draw({ width: w, height: h, left: LEFT, right: w - SIDE, top, bottom, now: (shown - climb.from) / span, dark }) }
  useLayoutEffect(() => { const el = box.current; if (!el) return; const read = () => setSize({ w: el.clientWidth, h: el.clientHeight }), o = new ResizeObserver(read); o.observe(el); read(); return () => o.disconnect() }, [])
  useEffect(() => { if (!canvas.current) return; const at = (u: number) => climb.from + u * span; scene.current = makeClimb(canvas.current, (u) => climb.plan(at(u)), (u) => climb.done(Math.min(at(u), climb.now)), () => paint.current()); return () => { scene.current?.dispose(); scene.current = null } }, [climb]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { paint.current() }, [w, h, shown, dark, climb])
  const walk = (ms: number) => { cancelAnimationFrame(raf.current); const t0 = performance.now(), step = (n: number) => { const p = Math.min(1, (n - t0) / ms), e = p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2; setShown(climb.from + (climb.now - climb.from) * e); if (p < 1) raf.current = requestAnimationFrame(step) }; raf.current = requestAnimationFrame(step) }
  useEffect(() => { if (calm()) setShown(climb.now); else walk(1500); return () => cancelAnimationFrame(raf.current) }, [climb]) // eslint-disable-line react-hooks/exhaustive-deps

  const lines = useMemo(() => { const trace = (f: (t: number) => number, to: number) => { let d = ''; const n = Math.max(2, Math.round((160 * (to - climb.from)) / span)); for (let i = 0; i <= n; i++) { const t = climb.from + ((to - climb.from) * i) / n; d += `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(f(t)).toFixed(1)}` } return d }; return { plan: trace(climb.plan, climb.to), done: trace(climb.done, shown), cost: climb.cost && trace(climb.cost, shown) } }, [climb, w, h, shown]) // eslint-disable-line react-hooks/exhaustive-deps
  const at = x(shown), plan = climb.plan(shown), done = climb.done(shown), cost = climb.cost?.(shown) ?? null, gap = plan - done, today = shown >= climb.now
  // the labels stand on the open side of today's line, clear of each other
  const flip = at < 290, place = (py: number) => ({ top: py, ...(flip ? { left: at + 18 } : { right: w - at + 18 }) }), doneY = Math.min(bottom - 22, y(done) + 24), costY = cost == null ? 0 : Math.abs(y(cost) - doneY) < 40 ? Math.min(doneY, y(cost)) - 42 : y(cost), gapY = (y(done) + y(plan)) / 2 - 4
  const read = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, t = climb.from + ((w - SIDE - px) / (w - LEFT - SIDE)) * span; setHover(py < top - 20 || t < climb.from || t > climb.to || (e.target as HTMLElement).closest('button') ? null : t) }
  const hx = hover == null ? 0 : x(hover)
  return (
    <div ref={box} className="cl-scene" onPointerMove={read} onPointerLeave={() => setHover(null)}>
      <canvas ref={canvas} aria-hidden="true" />
      {w > 0 && <>
        <svg aria-hidden="true">
          {[25, 50, 75, 100].map((v) => <path key={v} className="cl-grid" d={`M${LEFT} ${y(v)}H${w - SIDE}`} />)}
          <path className="cl-plan" d={lines.plan} />{lines.cost && <path className="cl-cost" d={lines.cost} />}<path className="cl-done" d={lines.done} />
          <path className="cl-now" d={`M${at} ${y(done)}V${bottom}`} />
          {gap >= 4 && <><path className="cl-gap" d={`M${at} ${y(done) - 10}V${y(plan) + 3}`} /><path className="cl-short" d={`M${at - 13} ${y(plan)}h26`} /></>}
          {cost != null && cost <= 118 && <circle className="cl-c2" cx={at} cy={y(cost)} r={6} />}<circle className="cl-c1" cx={at} cy={y(done)} r={9} />
          <path className="cl-pole" d={`M${x(climb.to)} ${y(climb.plan(climb.to))}v-46`} /><path className="cl-flag" d={`M${x(climb.to) + 1.5} ${y(climb.plan(climb.to)) - 46}l34 9-34 10z`} />
          {hover != null && <path className="cl-read" d={`M${hx} ${top - 10}V${bottom}`} />}
        </svg>
        {[25, 50, 75, 100].map((v) => <span key={v} className="cl-ax" style={{ left: 0, width: LEFT - 10, top: y(v) }}>{fa(v)}٪</span>)}
        {ticks(climb, Math.max(3, Math.floor(w / 130))).map((t) => <span key={t} className="cl-date" style={{ left: Math.max(46, Math.min(w - 46, x(t))), top: bottom + 18 }}>{month(t)}</span>)}
        <span className="cl-tag" style={place(doneY)}>{today ? 'امروز' : month(shown)} <b className="is-done">{fa(done, 1)}٪</b> بالا آمده‌ایم</span>
        {gap >= 4 && Math.abs(gapY - doneY) > 34 && <span className="cl-tag is-gap" style={place(gapY)}><b>{fa(gap)} واحد</b> پایین‌تر از برنامه</span>}
        {cost != null && <span className="cl-tag" style={place(Math.max(64, costY))}><b className="is-cost">{fa(cost)}٪</b> بودجه خرج شده</span>}
        <span className="cl-tag" style={{ left: x(climb.to) + 44, top: y(climb.plan(climb.to)) - 38 }}>قله: پایان کار، {month(climb.to)}</span>
        {hover != null && <div className="cl-tip" style={{ left: Math.max(10, Math.min(w - 220, hx + (hx > w / 2 ? -226 : 18))), top: Math.max(top, h * .5) }}><b>{digits(formatJalali(iso(hover)))}</b><dl><div><dt>برنامه</dt><dd>{fa(climb.plan(hover), 1)}٪</dd></div>{hover <= climb.now ? <><div><dt>انجام‌شده</dt><dd className="is-done">{fa(climb.done(hover), 1)}٪</dd></div>{climb.cost && <div><dt>خرج‌شده</dt><dd className="is-cost">{fa(climb.cost(hover), 1)}٪</dd></div>}</> : <div><dt>هنوز به این تاریخ نرسیده‌ایم</dt></div>}</dl></div>}
        <button type="button" className="cl-play" onClick={() => { if (calm()) return; walk(4200) }}><Play size={15} aria-hidden /> پخش مسیر از ابتدا</button>
      </>}
    </div>
  )
}
