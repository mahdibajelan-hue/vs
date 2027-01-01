import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as Point } from 'react'
import { AlignRight, RotateCcw, X } from 'lucide-react'
import { formatJalaliFa } from '../../../lib/jalali'
import type { DiscKey } from '../../epc/epcCurves'
import type { EpcPicture } from '../../epc/loadEpcCurves'
import { shines } from '../lib/heard'
import { paintBeam, paintSource, sheetBox, smooth, sourceOf, type Box, type Spot } from './beam'
import { circling, Simorgh, swoop } from './simorgh'
import './projection.css'

const PARTS: { k: DiscKey; name: string }[] = [{ k: 'total', name: 'کل EPC' }, { k: 'eng', name: 'مهندسی (E)' }, { k: 'proc', name: 'تأمین کالا (P)' }, { k: 'cons', name: 'اجرا (C)' }]
const fa = (v: number, d = 1) => v.toLocaleString('fa-IR', { maximumFractionDigits: d }), ms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (x: number) => { const v = Math.min(1, Math.max(0, x)); return v < .5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2 }
/** how long the bird takes from the medallion to the sheet, to the beginning of the plan, back to the beginning of what was done, and away */
const RISE = 1000, GO = 640, BACK = 860, AWAY = 1300
/** the sheet unfolds, the plan is drawn, then what was really done; the numbers come last */
const OPEN = 560, UNFOLD = 900, PLAN = 1350, REAL = 1350, OVERLAP = 300, COUNT = 650, REST = 1100
const PAD = { l: 16, r: 46, t: 46, b: 30 }

export interface ProjectionProps { project: string; part?: DiscKey; name: string; /** where he stands now; a new value measures him again */ at: unknown; page: HTMLElement; onWords: () => void; onClose: () => void; /** there is nothing to draw */ onNone: (why: string) => void; /** everything is drawn: what the picture says, for the ear */ onDrawn: (say: string) => void }
/**
 * Avid's answer about one project, thrown into the air of the home page by the light of his medallion: the S-curve of the EPC contract, planned and actual, drawn
 * by the simorgh that flies out of it and leaves the page when it is done, with the day and the distance between the two. The numbers are the project dashboard's own (loadEpcCurves).
 */
export function Projection({ project, part, name, at, page, onWords, onClose, onNone, onDrawn }: ProjectionProps) {
  const [data, setData] = useState<EpcPicture | null>(null), [chosen, setChosen] = useState<DiscKey>(part ?? 'total'), [run, setRun] = useState(0), [done, setDone] = useState(false), [out, setOut] = useState(false), [near, setNear] = useState<number | null>(null)
  const [place, setPlace] = useState<{ page: { w: number; h: number }; from: Spot; sheet: Box & { side: 'left' | 'right' } } | null>(null), [size, setSize] = useState({ w: 0, h: 0 })
  const canvas = useRef<HTMLCanvasElement>(null), plot = useRef<HTMLDivElement>(null), plan = useRef<SVGPathElement>(null), real = useRef<SVGPathElement>(null), planFill = useRef<SVGRectElement>(null), realFill = useRef<SVGRectElement>(null), sky = useRef<HTMLCanvasElement>(null), bird = useRef<Simorgh | null>(null), plain = useRef(false), stood = useRef(''), count = useRef<HTMLElement>(null), born = useRef(0), none = useRef(onNone); none.current = onNone
  const drawn = useRef(onDrawn); drawn.current = onDrawn
  useEffect(() => {
    let live = true
    void import('../../epc/loadEpcCurves').then((m) => m.loadEpcCurves(project)).then((d) => { if (!live) return; if (d) setData(d); else none.current('برای رسم منحنی S این پروژه، تاریخ‌های برنامه‌ای ثبت نشده است یا برای شما باز نیست.') }, () => { if (live) none.current('منحنی S خوانده نشد؛ اتصال را ببینید و دوباره بپرسید.') })
    return () => { live = false }
  }, [project])
  useLayoutEffect(() => {
    const measure = () => {
      const p = page.getBoundingClientRect(), rel = (e: Element | null): Box | null => { const r = e?.getBoundingClientRect(); return r ? { x: r.left - p.left, y: r.top - p.top, w: r.width, h: r.height } : null }
      const him = rel(page.querySelector('.av-figure')), head = rel(page.querySelector('.launchpad-header')), dock = rel(page.querySelector('.dh-dock')); if (!him) return
      setPlace({ page: { w: p.width, h: p.height }, from: sourceOf(him), sheet: sheetBox({ w: p.width, h: p.height }, him, (head ? head.y + head.h : 76) + 14, (dock ? dock.y : p.height) - 26) })
    }
    measure(); window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure)
  }, [page, at])
  useLayoutEffect(() => { const e = plot.current; if (!e) return; const r = new ResizeObserver(() => setSize({ w: e.clientWidth, h: e.clientHeight })); r.observe(e); return () => r.disconnect() }, [!!place])

  const parts = useMemo(() => (data ? PARTS.filter((p) => data.curves[p.k]) : []), [data]), key = parts.some((p) => p.k === chosen) ? chosen : parts[0]?.k ?? 'total'
  const shape = useMemo(() => {
    const rows = data?.curves[key]; if (!data || !rows || size.w < 50 || size.h < 50) return null
    const a = ms(rows[0].date), b = ms(rows[rows.length - 1].date), x = (d: string) => PAD.l + ((ms(d) - a) / Math.max(1, b - a)) * (size.w - PAD.l - PAD.r), y = (v: number) => size.h - PAD.b - (Math.min(100, Math.max(0, v)) / 100) * (size.h - PAD.t - PAD.b)
    const planned = rows.filter((r) => r.planned != null).map((r) => ({ x: x(r.date), y: y(r.planned as number) })), actual = rows.filter((r) => r.actual != null && r.date <= data.today).map((r) => ({ x: x(r.date), y: y(r.actual as number) }))
    const now = rows.find((r) => r.date === data.today), p = now?.planned ?? null, v = now?.actual ?? null, gap = p != null && v != null ? v - p : null, tx = x(data.today), n = Math.max(2, Math.min(6, Math.floor(size.w / 150)))
    const under = (l: Spot[]) => (l.length > 1 ? `${smooth(l)}L${l[l.length - 1].x},${y(0)}L${l[0].x},${y(0)}Z` : '')
    return { rows, x, y, plan: smooth(planned), real: smooth(actual), planUnder: under(planned), realUnder: under(actual), p, v, gap, tx, py: p != null ? y(p) : 0, vy: v != null ? y(v) : 0, left: tx + 190 > size.w, days: Array.from({ length: n + 1 }, (_, i) => new Date(a + ((b - a) * i) / n).toISOString().slice(0, 10)).filter((d, i, l) => l.indexOf(d) === i) }
  }, [data, key, size])

  // one clock for the beam, the bird and the two curves; when everything stands, the clock stops
  useEffect(() => {
    const c = canvas.current, g = c?.getContext('2d'), a = sky.current, air = a?.getContext('2d'); if (!c || !g || !a || !air || !place) return
    const fine = Math.min(1.5, window.devicePixelRatio || 1); c.width = Math.round(place.page.w); c.height = Math.round(place.page.h); a.width = Math.round(place.page.w * fine); a.height = Math.round(place.page.h * fine); air.scale(fine, fine); born.current ||= performance.now()
    const P = plan.current, R = real.current, lp = P?.getTotalLength() ?? 0, lr = R?.getTotalLength() ?? 0, gap = shape?.gap ?? 0, { from, sheet } = place, mine = `${key}/${run}`
    const show = (e: SVGPathElement | null, f: SVGRectElement | null, l: number, k: number) => { if (!e) return; e.style.strokeDasharray = k >= 1 ? 'none' : `${l} ${l + 2}`; e.style.strokeDashoffset = k >= 1 ? '0' : String(l * (1 - k)); e.style.opacity = k > 0 ? '1' : '0'; f?.setAttribute('width', String(k <= 0 || !l ? 0 : k >= 1 ? size.w : e.getPointAtLength(l * k).x)) }
    const write = (k: number) => { if (count.current) count.current.textContent = fa(Math.abs(gap) * k) }
    // the beam hangs behind him and the sheet; its beginning, and the bird, before him
    const light = (t: number, o: { open: number; power: number; dust: number; pen: Spot | null }) => { paintBeam(g, { w: c.width, h: c.height }, from, sheet, t, o); air.clearRect(0, 0, place.page.w, place.page.h); paintSource(air, from, sheet, o.power); shines(o.power) }
    // without motion, or when only the window has changed: everything stands at once
    if (calm() || (shape && stood.current === mine)) { bird.current = null; light(0, { open: 1, power: .5, dust: 0, pen: null }); if (shape) { show(P, planFill.current, lp, 1); show(R, realFill.current, lr, 1); write(1); stood.current = mine; setDone(true) } return }
    show(P, planFill.current, lp, 0); show(R, realFill.current, lr, 0); write(0); setDone(false)
    const flies = !plain.current, big = Math.max(120, Math.min(190, sheet.w * .17)), mid: Spot = { x: sheet.x + sheet.w / 2, y: sheet.y + sheet.h * .46 }
    // from the layout, not from the screen: the sheet may still be unfolding
    const off: Spot = { x: sheet.x + (plot.current?.offsetLeft ?? 0), y: sheet.y + (plot.current?.offsetTop ?? 0) }
    const on = (e: SVGPathElement, l: number): Spot => { const q = e.getPointAtLength(l); return { x: off.x + q.x, y: off.y + q.y } }, towards = (e: SVGPathElement, l: number, v: number): Spot => { const m = e.getTotalLength(), u = on(e, Math.max(0, l - 3)), w = on(e, Math.min(m, l + 3)), d = Math.hypot(w.x - u.x, w.y - u.y) || 1; return { x: ((w.x - u.x) / d) * v, y: ((w.y - u.y) / d) * v } }
    // what the bird does, one after the other; each leg begins where it is at that moment
    type Leg = { ms: number; at: (k: number, s: { p: Spot; v: Spot }) => Spot; during?: (k: number) => void; draws?: boolean }
    const legs: Leg[] = []
    if (shape && flies) {
      if (P && lp) legs.push({ ms: GO, at: (k, s) => swoop(s.p, s.v, on(P, 0), towards(P, 0, 260), k, GO / 1000) }, { ms: PLAN, draws: true, at: (k) => on(P, lp * ease(k)), during: (k) => show(P, planFill.current, lp, ease(k)) })
      if (R && lr) legs.push({ ms: BACK, at: (k, s) => swoop(s.p, legs.length > 3 ? { x: 900, y: -520 } : s.v, on(R, 0), towards(R, 0, 260), k, BACK / 1000) }, { ms: REAL, draws: true, at: (k) => on(R, lr * ease(k)), during: (k) => show(R, realFill.current, lr, ease(k)) })
    }
    const drawn_ = legs.reduce((n, l) => n + l.ms, 0), out_: Spot = { x: place.page.w + big, y: -big * .6 }
    if (legs.length) legs.push({ ms: AWAY, at: (k, s) => swoop(s.p, { x: 160, y: 60 }, out_, { x: 1500, y: -700 }, k * k * (1.6 - .6 * k), AWAY / 1000) })
    let paint: (() => void) | null = null
    let id = 0, start = 0, told = false, was = 0, leg = -1, begun = 0, since = { p: { ...from }, v: { x: 0, y: 0 } }
    const finish = () => { if (told) return; told = true; stood.current = mine; setDone(true) }
    const frame = (t: number) => {
      const age = t - born.current, open = 1 - (1 - Math.min(1, age / OPEN)) ** 3, dt = Math.min(.05, was ? (t - was) / 1000 : .016); let pen: Spot | null = null, power = open, dust = 1, over = false; was = t; paint = null
      if (flies) {
        const b = (bird.current ??= new Simorgh(from)), grown = 1 - (1 - Math.min(1, age / RISE)) ** 3; let to: Spot, far = 0
        if (shape) start ||= Math.max(t, born.current + UNFOLD)
        if (!shape || t < start || !legs.length) { const [p, v] = circling(mid, sheet.w * .27, sheet.h * .15, Math.max(0, age - RISE) / 1000); to = age < RISE ? swoop(from, { x: (mid.x - from.x) * .5, y: -420 }, p, v, age / RISE, RISE / 1000) : p; if (shape && t >= start) finish() }
        else {
          const s = t - start; let n = 0, head = 0; while (n < legs.length - 1 && s >= head + legs[n].ms) head += legs[n++].ms
          if (n !== leg) { for (let i = Math.max(0, leg); i < n; i++) legs[i].during?.(1); leg = n; begun = head; since = { p: { x: b.x, y: b.y }, v: { x: b.vx, y: b.vy } } }
          const l = legs[n], k = Math.min(1, (s - begun) / l.ms); to = l.at(k, since); l.during?.(k); if (l.draws) pen = to; far = n === legs.length - 1 ? k : 0
          if (s >= drawn_) { const q = Math.min(1, (s - drawn_) / COUNT); write(1 - (1 - q) ** 3); finish() }
          power = open * (1 - .5 * far); dust = 1 - far; over = far >= 1
        }
        if (!over) { const z = big * (.1 + .9 * grown); b.move(to, dt, z); paint = () => b.draw(air, z, Math.min(1, age / 220)) } else bird.current = null
      } else if (shape) {
        start ||= Math.max(t, born.current + UNFOLD)
        const s = (t - start) / .62, a_ = ease(s / PLAN), begin = lp ? PLAN - OVERLAP : 0, b = ease((s - begin) / REAL), end = begin + REAL
        show(P, planFill.current, lp, a_); show(R, realFill.current, lr, b)
        const e = s > begin + OVERLAP / 2 && lr ? R : P; if (s < end && e) pen = on(e, e === R ? lr * b : lp * a_)
        if (s >= end) { write(1 - (1 - Math.min(1, (s - end) / COUNT)) ** 3); finish() }
        const rest = Math.min(1, Math.max(0, (s - end) / REST)); power = open * (1 - .5 * rest); dust = 1 - rest; over = rest >= 1
      }
      light(t, { open, power, dust: over ? 0 : dust, pen }); paint?.(); if (!over) id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame); return () => cancelAnimationFrame(id) // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, shape, run, page])

  useEffect(() => () => shines(0), [])

  // told once for the whole contract; the disciplines are read by the eye
  const total = data?.curves.total?.find((q) => q.date === data.today)
  useEffect(() => { if (!done || total?.actual == null || total.planned == null) return; const g = total.actual - total.planned; drawn.current(`پیشرفت قرارداد EPC تا امروز ${fa(total.actual)} درصد است، برنامه ${fa(total.planned)} درصد؛ ${Math.abs(g) < .05 ? 'یعنی برابر با برنامه' : `یعنی ${fa(Math.abs(g))} واحد درصد ${g < 0 ? 'عقب‌تر از' : 'جلوتر از'} برنامه`}.`) }, [done, total])

  const leave = (then: () => void) => { setOut(true); window.setTimeout(then, calm() ? 0 : 180) }, close = useRef(() => {}); close.current = () => leave(onClose)
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [])
  const pick = (e: Point<SVGSVGElement>) => { if (!shape || !done) return; const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setNear(shape.rows.reduce((b, r, i) => (Math.abs(shape.x(r.date) - x) < Math.abs(shape.x(shape.rows[b].date) - x) ? i : b), 0)) }
  const now = (k: DiscKey) => { const r = data?.curves[k]?.find((q) => q.date === data.today); return { p: r?.planned ?? null, v: r?.actual ?? null } }
  if (!place) return null
  const s = place.sheet, hot = near != null && shape ? shape.rows[near] : null, behind = (shape?.gap ?? 0) < 0, even = Math.abs(shape?.gap ?? 0) < .05, words = even ? 'برابر با برنامه' : behind ? 'واحد درصد عقب‌تر از برنامه' : 'واحد درصد جلوتر از برنامه'
  const tagY = shape ? (behind || even ? Math.max((shape.py + shape.vy) / 2, shape.py + 44) : Math.min((shape.py + shape.vy) / 2, shape.vy - 44)) : 0
  return (
    <><div className="pj" data-out={out || undefined} dir="rtl">
      <canvas ref={canvas} aria-hidden />
      <section className="pj-sheet" aria-label={`منحنی پیشرفت ${name}`} style={{ left: s.x, top: s.y, width: s.w, height: s.h, transformOrigin: `${place.from.x - s.x}px ${place.from.y - s.y}px` }}>
        <header><div><h2>{name}</h2><p>منحنی S قرارداد EPC، {PARTS.find((p) => p.k === key)?.name}</p></div>
          <button type="button" onClick={() => leave(onWords)}><AlignRight size={17} aria-hidden />متن پاسخ</button>
          <button type="button" className="is-icon" disabled={!data} aria-label="رسم دوباره" title="رسم دوباره" onClick={() => { plain.current = false; born.current = performance.now() - UNFOLD; bird.current = null; setRun((n) => n + 1) }}><RotateCcw size={17} aria-hidden /></button>
          <button type="button" className="is-icon" aria-label="بستن منحنی" title="بستن منحنی" onClick={() => leave(onClose)}><X size={18} aria-hidden /></button></header>
        {shape && <p className="pj-key"><span data-c="plan"><i />برنامه <b>{shape.p != null ? `${fa(shape.p)}٪` : 'ثبت نشده'}</b></span><span data-c="real"><i />واقعی <b>{shape.v != null ? `${fa(shape.v)}٪` : 'ثبت نشده'}</b></span></p>}
        <div ref={plot} className="pj-plot" data-done={done || undefined}>
          {!data && <p className="pj-wait" role="status">برنامه و پیشرفت پروژه خوانده می‌شود…</p>}
          {shape && <svg key={key} width={size.w} height={size.h} role="img" aria-label={`برنامه ${shape.p != null ? fa(shape.p) : 'نامشخص'} درصد، واقعی ${shape.v != null ? fa(shape.v) : 'نامشخص'} درصد در ${formatJalaliFa(data!.today)}`} onPointerMove={pick} onPointerLeave={() => setNear(null)}>
            <defs>{([['plan', shape.plan, planFill], ['real', shape.real, realFill]] as const).map(([k, , box]) => <clipPath key={k} id={`pj-c-${k}`}><rect ref={box} x="0" y="0" width="0" height={size.h} /></clipPath>)}
              {(['plan', 'real'] as const).map((k) => <linearGradient key={k} id={`pj-l-${k}`} gradientUnits="userSpaceOnUse" x1={PAD.l} x2={k === 'real' ? Math.max(PAD.l + 1, shape.tx) : size.w - PAD.r} y1="0" y2="0"><stop className={`is-a-${k}`} /><stop offset="1" className={`is-b-${k}`} /></linearGradient>)}
              {(['plan', 'real'] as const).map((k) => <linearGradient key={k} id={`pj-u-${k}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={PAD.t} y2={size.h - PAD.b}><stop className={`is-b-${k}`} stopOpacity={k === 'real' ? .5 : .3} /><stop offset="1" className={`is-a-${k}`} stopOpacity=".02" /></linearGradient>)}</defs>
            <g className="pj-grid">{[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={PAD.l} x2={size.w - PAD.r} y1={shape.y(v)} y2={shape.y(v)} /><text x={size.w - PAD.r + 8} y={shape.y(v) + 4} textAnchor="start" direction="ltr">{fa(v)}٪</text></g>)}
              {shape.days.map((d, i, l) => <text key={d} x={shape.x(d)} y={size.h - 8} textAnchor={i === 0 ? 'start' : i === l.length - 1 ? 'end' : 'middle'} direction="ltr">{formatJalaliFa(d).split('/').slice(0, 2).join('/')}</text>)}</g>
            <path d={shape.planUnder} fill="url(#pj-u-plan)" clipPath="url(#pj-c-plan)" /><path d={shape.realUnder} fill="url(#pj-u-real)" clipPath="url(#pj-c-real)" />
            <path ref={plan} className="pj-plan" stroke="url(#pj-l-plan)" d={shape.plan} /><path ref={real} className="pj-real" stroke="url(#pj-l-real)" d={shape.real} />
            <g className="pj-today"><line x1={shape.tx} x2={shape.tx} y1={PAD.t - 12} y2={size.h - PAD.b} />
              {shape.gap != null && !even && <line className="pj-gap" x1={shape.tx} x2={shape.tx} y1={shape.py} y2={shape.vy} />}
              {shape.p != null && <circle className="is-plan" cx={shape.tx} cy={shape.py} r="5.5" />}{shape.v != null && <circle className="is-real" cx={shape.tx} cy={shape.vy} r="6.5" />}</g>
            {hot && <g className="pj-hot"><line x1={shape.x(hot.date)} x2={shape.x(hot.date)} y1={PAD.t} y2={size.h - PAD.b} />{hot.planned != null && <circle className="is-plan" cx={shape.x(hot.date)} cy={shape.y(hot.planned)} r="4.5" />}{hot.actual != null && <circle className="is-real" cx={shape.x(hot.date)} cy={shape.y(hot.actual)} r="4.5" />}</g>}
          </svg>}
          {shape && <p className="pj-day" style={{ left: Math.min(size.w - 78, Math.max(78, shape.tx)) }}>امروز <b>{formatJalaliFa(data!.today)}</b></p>}
          {shape?.gap != null && <p className="pj-tag" data-side={shape.left ? 'left' : 'right'} data-tone={even ? undefined : behind ? 'bad' : 'good'} style={{ left: shape.tx, top: Math.min(size.h - PAD.b - 36, Math.max(PAD.t + 34, tagY)) }}>{!even && <b ref={count}>{fa(Math.abs(shape.gap))}</b>}<span>{words}</span></p>}
          {hot && shape && <p className="pj-tip" data-side={shape.x(hot.date) > size.w / 2 ? 'left' : 'right'} style={{ left: shape.x(hot.date) }}><b>{formatJalaliFa(hot.date)}</b>{hot.planned != null && <span data-c="plan"><i />برنامه {fa(hot.planned)}٪</span>}{hot.actual != null && <span data-c="real"><i />واقعی {fa(hot.actual)}٪</span>}{hot.planned != null && hot.actual != null && <span>اختلاف {fa(Math.abs(hot.actual - hot.planned))} واحد درصد</span>}</p>}
        </div>
        {parts.length > 1 && <div className="pj-parts" role="group" aria-label="بخش قرارداد">{parts.map(({ k, name: n }) => { const q = now(k); return <button key={k} type="button" aria-pressed={k === key} onClick={() => { if (k !== key) { plain.current = true; bird.current = null; setNear(null); setRun((x) => x + 1); setChosen(k) } }}><b>{n}</b><span>واقعی {q.v != null ? `${fa(q.v)}٪` : 'ندارد'}، برنامه {q.p != null ? `${fa(q.p)}٪` : 'ندارد'}</span><i aria-hidden style={{ ['--v' as string]: `${q.v ?? 0}%`, ['--p' as string]: `${q.p ?? 0}%` }} /></button> })}</div>}
      </section>
    </div><canvas ref={sky} className="pj-sky" data-out={out || undefined} aria-hidden /></>
  )
}
