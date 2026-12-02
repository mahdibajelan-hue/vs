import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Mountain, Save } from 'lucide-react'
import { fa } from './common'
import { KmInput } from './KmInput'
import { EarthTable } from './EarthStage'
import { chainText } from '../lib/chainage'
import { sectionEnd, type SectionPlan } from '../lib/sections'
import { GSI_COLOR, GSI_TYPES, gsiLabel, routeRow, type EarthRow, type RouteSpan } from '../lib/earthworks'

const num = (v: string) => { const x = Number(v.replace(/[٫,]/g, '.').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))); return v.trim() !== '' && Number.isFinite(x) ? x : null }
const f2 = (x: number) => fa(Math.round(x * 100) / 100, 2)
const snap = (km: number) => Math.round(km * 100) / 100 // 10 m
const W = 1000, TRACK_Y = 34, TRACK_H = 40
const WINDOWS = [1, 2, 5, 10]

/**
 * «مسیرسازی» on the line workbench, entered on the route itself. A bar of the chainage shows every stretch already
 * prepared, coloured by its ground type (GSI 1–8), today's with a dashed edge, and the section ends. Drag along the bar
 * to pick the stretch (or tap a gap to take all of it), choose its ground type, type the volume worked out from the
 * cross sections in the spreadsheet or the survey program — the calculation itself is not entered — and save it to
 * today's minute. The kilometres can also be typed. The table above gives each ground type's contract quantity and work.
 */
export function RouteStage({ table, spans, plan, nextKm, today, disabled, onSave, onOpen }: {
  table: EarthRow[]; spans: RouteSpan[]; plan: SectionPlan; nextKm: number | null
  today: { reportNo: string; reportId: string } | null
  disabled: boolean; onSave: (row: Record<string, unknown>) => Promise<boolean>; onOpen: (reportId: string) => void
}) {
  const start0 = nextKm ?? plan.startKm
  const [span, setSpan] = useState(2)
  const [view, setView] = useState(() => Math.max(plan.startKm, Math.floor((start0 - 0.4) * 10) / 10))
  const [a, setA] = useState<number | null>(nextKm), [b, setB] = useState<number | null>(null)
  const [gsi, setGsi] = useState(1), [vol, setVol] = useState(''), [remark, setRemark] = useState('')
  const [hover, setHover] = useState<RouteSpan | null>(null)
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ from: number; moved: boolean } | null>(null)
  const x = (km: number) => ((km - view) / span) * W
  const kmAt = (e: RPointerEvent) => { const r = svg.current!.getBoundingClientRect(); return snap(view + ((e.clientX - r.left) / r.width) * span) }
  const inView = spans.filter((s) => s.to > view && s.from < view + span)
  const lo = a != null && b != null ? Math.min(a, b) : a, hi = a != null && b != null ? Math.max(a, b) : null
  const overlap = lo != null && hi != null ? spans.filter((s) => s.to > lo + 1e-6 && s.from < hi - 1e-6) : []
  const v = num(vol)
  const row = lo != null && hi != null && hi > lo && v != null && v >= 0 ? routeRow({ kmFrom: lo, kmTo: hi, volM3: v, gsi, remark }) : null
  // the gap around a km: from the end of the stretch before it to the start of the one after it (within the bar)
  const gapAt = (km: number) => {
    const before = spans.filter((s) => s.to <= km).reduce((m, s) => Math.max(m, s.to), view)
    const after = spans.filter((s) => s.from >= km).reduce((m, s) => Math.min(m, s.from), view + span)
    return [snap(before), snap(after)] as const
  }
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    if (disabled) return
    const k = kmAt(e), on = spans.find((s) => k >= s.from && k <= s.to)
    if (on) { onOpen(on.reportId); return }
    svg.current!.setPointerCapture(e.pointerId); drag.current = { from: k, moved: false }; setA(k); setB(null)
  }
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const k = kmAt(e)
    setHover(spans.find((s) => k >= s.from && k <= s.to) ?? null)
    if (!drag.current) return
    if (Math.abs(k - drag.current.from) >= 0.01) drag.current.moved = true
    setB(k)
  }
  const up = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current; drag.current = null; if (!d) return
    if (!d.moved) { const [g0, g1] = gapAt(kmAt(e)); setA(g0); setB(g1) } // a tap takes the whole gap
  }
  const save = async () => { if (!row) return; if (await onSave(row)) { setA(hi); setB(null); setVol(''); setRemark('') } }
  // the bar's ticks: kilometres and section ends
  const step = span <= 1 ? 0.1 : span <= 2 ? 0.25 : span <= 5 ? 0.5 : 1
  const ticks = useMemo(() => { const out: number[] = []; for (let k = Math.ceil(view / step) * step; k <= view + span + 1e-9; k += step) out.push(Math.round(k * 1000) / 1000); return out }, [view, span, step])
  const secEnds = useMemo(() => { const out: { sec: number; km: number }[] = []; for (let s = 0; s < 2000; s++) { const k = sectionEnd(s, plan); if (k > view + span) break; if (k >= view) out.push({ sec: s, km: k }) } return out }, [plan, view, span])
  const typed = (k: number | null, set: (n: number | null) => void) => { set(k); if (k != null && (k < view || k > view + span)) setView(Math.max(plan.startKm, Math.floor((k - span / 4) * 10) / 10)) }
  return (
    <div className="ew rt">
      <EarthTable title="حجم مسیرسازی به تفکیک نوع زمین (GSI)" table={table} />

      <section className="rt-board im-card" aria-label="بازه‌های مسیرسازی روی کیلومتراژ">
        <header>
          <b><Mountain size={15} aria-hidden /> مسیرسازی روی کیلومتراژ</b>
          <span className="rt-nav" dir="ltr">
            <button type="button" className="im-btn im-btn-sm" onClick={() => setView((x0) => Math.max(plan.startKm, x0 - span / 2))} aria-label="عقب‌تر"><ChevronLeft size={14} /></button>
            <span className="rs-toggle" role="group" aria-label="بازهٔ نمایش">{WINDOWS.map((w) => <button key={w} type="button" className={span === w ? 'on' : ''} aria-pressed={span === w} onClick={() => setSpan(w)}>{fa(w)} km</button>)}</span>
            <button type="button" className="im-btn im-btn-sm" onClick={() => setView((x0) => x0 + span / 2)} aria-label="جلوتر"><ChevronRight size={14} /></button>
          </span>
        </header>
        <div className="rt-svgwrap" dir="ltr">
          <svg ref={svg} viewBox={`0 0 ${W} 108`} className="rt-svg" role="application" aria-label="برای انتخاب بازه روی نوار بکشید؛ برای انتخاب یک فاصلهٔ خالی روی آن بزنید"
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => setHover(null)}>
            <rect x={0} y={TRACK_Y} width={W} height={TRACK_H} rx={6} className="rt-track" />
            {inView.map((s, i) => (
              <rect key={i} x={Math.max(0, x(s.from))} y={TRACK_Y} width={Math.max(1.5, Math.min(W, x(s.to)) - Math.max(0, x(s.from)))} height={TRACK_H} fill={GSI_COLOR[(s.gsi || 1) - 1]}
                className={`rt-span${s.today ? ' today' : ''}${hover === s ? ' hover' : ''}`}><title>{`${chainText(s.from)} – ${chainText(s.to)} · ${gsiLabel(s.gsi)} · ${f2(s.volM3)} m³ · ${s.reportNo}`}</title></rect>
            ))}
            {secEnds.map((s) => <g key={s.sec} className="rt-sec"><line x1={x(s.km)} x2={x(s.km)} y1={TRACK_Y - 6} y2={TRACK_Y + TRACK_H + 6} /><text x={x(s.km) + 3} y={TRACK_Y - 9}>S{s.sec + 1}</text></g>)}
            {ticks.map((k) => <g key={k} className="rt-tick"><line x1={x(k)} x2={x(k)} y1={TRACK_Y + TRACK_H} y2={TRACK_Y + TRACK_H + 5} /><text x={x(k)} y={TRACK_Y + TRACK_H + 18} textAnchor={x(k) < 30 ? 'start' : x(k) > W - 30 ? 'end' : 'middle'}>{chainText(k)}</text></g>)}
            {lo != null && <line className="rt-mark" x1={x(lo)} x2={x(lo)} y1={TRACK_Y - 4} y2={TRACK_Y + TRACK_H + 4} />}
            {lo != null && hi != null && <rect className={`rt-sel${overlap.length ? ' bad' : ''}`} x={x(lo)} y={TRACK_Y - 4} width={Math.max(2, x(hi) - x(lo))} height={TRACK_H + 8} rx={4} />}
          </svg>
        </div>
        <p className="rt-legend">{GSI_TYPES.map((g) => <span key={g}><i style={{ background: GSI_COLOR[g - 1] }} />{fa(g)}</span>)}<small>رنگ بازه‌ها: نوع زمین · لبهٔ خط‌چین: ثبت امروز · روی بازهٔ ثبت‌شده بزنید تا صورتجلسه‌اش باز شود</small></p>
        {hover && <p className="rt-hover">{chainText(hover.from)} تا {chainText(hover.to)} · {gsiLabel(hover.gsi)} · {f2(hover.volM3)} مترمکعب · صورتجلسهٔ <bdi dir="ltr">{hover.reportNo}</bdi></p>}
      </section>

      <fieldset className="lw-check ew-entry" disabled={disabled}>
        <legend><Mountain size={15} aria-hidden /> بازهٔ امروز{today && <> · <button type="button" className="im-link" onClick={() => onOpen(today.reportId)}>صورتجلسهٔ <bdi dir="ltr">{today.reportNo}</bdi></button></>}</legend>
        <div className="lw-check-row">
          <label className="lw-field"><span>از کیلومتر</span><KmInput value={lo} onValue={(k) => typed(k, setA)} label="از کیلومتر" /></label>
          <label className="lw-field"><span>تا کیلومتر</span><KmInput value={hi} onValue={(k) => typed(k, setB)} label="تا کیلومتر" /></label>
          <label className="lw-field"><span>حجم بازه (m³)</span><input inputMode="decimal" dir="ltr" value={vol} onChange={(e) => setVol(e.target.value)} placeholder="از محاسبهٔ نیم‌رخ‌ها" /></label>
        </div>
        <div className="rt-gsi" role="radiogroup" aria-label="نوع زمین (GSI)">
          {GSI_TYPES.map((g) => (
            <button key={g} type="button" role="radio" aria-checked={gsi === g} className={gsi === g ? 'on' : ''} onClick={() => setGsi(g)} style={{ ['--g' as string]: GSI_COLOR[g - 1] }}>
              <i aria-hidden /><b>{gsiLabel(g)}</b>
            </button>
          ))}
        </div>
        <label className="lw-field"><span>توضیحات</span><input value={remark} onChange={(e) => setRemark(e.target.value)} /></label>
        {overlap.length > 0 && <p className="rt-warn" role="alert">این بازه با {overlap.map((s) => `${chainText(s.from)}–${chainText(s.to)} (${s.reportNo})`).join('، ')} هم‌پوشانی دارد؛ حجم دوبار شمرده می‌شود.</p>}
        <div className="ew-calc" role="status" aria-live="polite">
          {lo != null && hi != null && hi > lo
            ? <><span>طول <b>{f2((hi - lo) * 1000)}</b> متر</span><span>{gsiLabel(gsi)}</span>{v != null && <><span>حجم <b>{f2(v)}</b> m³</span><span>≈ <b>{f2(v / ((hi - lo) * 1000))}</b> m³ در متر</span></>}</>
            : <span className="ew-hint">روی نوار کیلومتراژ بکشید (یا روی فاصلهٔ خالی بزنید) تا بازه انتخاب شود؛ سپس نوع زمین و حجم.</span>}
          <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!row || disabled || overlap.length > 0} onClick={() => void save()}><Save size={14} /> ثبت در صورتجلسهٔ امروز</button>
        </div>
      </fieldset>
    </div>
  )
}
