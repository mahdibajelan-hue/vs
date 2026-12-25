import { useLayoutEffect, useRef, useState } from 'react'
import type { ModuleKey } from '../../../../store/useModuleStore'
import { EXECUTION, STAGES } from '../network/networkCore'
import type { RadarData } from '../radarTypes'
import { EPC_FA } from './landModel'

const fa = (v: number) => `${Math.round(v).toLocaleString('fa-IR')}٪`, EDGE = 40, MAIN = 92, ROWS = [48, 92, 136]
const MODULE: Record<string, ModuleKey> = { engineering: 'engineering', procurement: 'material', construction: 'execution' }

/** The project's own line from the network page: ten stages, and execution split into engineering, goods and construction.
 * Blue is what is done, the red stretch is what the plan had by now. */
export function Road({ data, canSee, onOpen, onGate }: { data: RadarData; canSee: (m: ModuleKey) => boolean; onOpen: (m: ModuleKey) => void; onGate: () => void }) {
  const box = useRef<HTMLElement>(null), [W, setW] = useState(0)
  useLayoutEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(() => setW(el.clientWidth)); o.observe(el); setW(el.clientWidth); return () => o.disconnect() }, [])
  const life = data.lifecycle, epc = data.epc, gated = life.length > 0 && life.every((s) => /^G\d+$/.test(s.key)), names = gated || !life.length ? STAGES : life.map((s) => s.label), n = names.length
  const split = epc && (gated || !life.length) ? EXECUTION : 0, big = split ? (W < 1000 ? 4.6 : 6.2) : 1, u = Math.max(0, W - EDGE * 2) / (n - 1 + big), wide = (k: number) => u * (k === split ? big : 1)
  const x = (k: number, f: number) => { let v = W - EDGE; for (let i = 1; i < k; i++) v -= wide(i); return v - wide(k) * f }
  const cur = life.findIndex((s) => s.state === 'current') + 1, ended = life.length > 0 && !cur, done = ended ? n : cur, now = cur ? life[cur - 1].progressPct / 100 : 0
  const [a, b] = split ? [x(split, 0) - 110, x(split, 1) + 92] : [0, 0], along = (v: number) => a - (a - b) * Math.max(0, Math.min(100, v)) / 100
  const reach = ended ? x(n, 1) : cur ? (cur === split ? x(cur, 0) : x(cur, now)) : null, gate = data.metrics?.gate?.state === 'ready' && data.nextGate.prerequisites > 0 && cur
  const total = data.hasProgress ? `کل چرخه ${fa(data.kpi.progressActual)}${data.hasPlan ? `؛ برنامه ${fa(data.kpi.progressPlanned)}` : ''}` : data.live && !life.length ? 'جایگاه در چرخهٔ عمر ثبت نشده است' : ''
  return (
    <section ref={box} className="lp-road" aria-label="مسیر پروژه در چرخهٔ عمر">
      {W > 0 && <>
        <svg aria-hidden="true">
          <path className="lp-ahead" d={split && done <= split ? `M${reach ?? W - EDGE} ${MAIN}H${x(split, 0)}M${x(split, 1)} ${MAIN}H${x(n, 1)}` : `M${reach ?? W - EDGE} ${MAIN}H${x(n, 1)}`} />
          {reach != null && <><path className="lp-done is-main" d={`M${W - EDGE} ${MAIN}H${reach}`} /><path className="lp-flow" d={`M${W - EDGE} ${MAIN}H${reach}`} /></>}
          {split > 0 && done > split && <path className="lp-done is-main" d={`M${x(split, 1)} ${MAIN}H${reach}`} />}
          {split > 0 && epc!.map((e, i) => { const y = ROWS[i], head = `M${x(split, 0)} ${MAIN}C${x(split, 0) - 22} ${MAIN} ${a + 40} ${y} ${a + 8} ${y}`, p = e.plannedPct, late = p != null && p > e.pct + .5; return (
            <g key={e.key}><path className="lp-rest" d={`${head}H${b}C${b - 30} ${y} ${x(split, 1) + 36} ${MAIN} ${x(split, 1)} ${MAIN}`} /><path className="lp-done" d={`${head}H${along(e.pct)}`} />
              {late && <><path className="lp-late" d={`M${along(e.pct)} ${y}H${along(p)}`} /><path className="lp-plan" d={`M${along(p)} ${y - 12}v24`} /></>}<path className="lp-flow" d={`${head}H${along(e.pct)}`} style={{ animationDelay: `${-i * 1.7}s` }} /></g>) })}
          {names.map((t, i) => <circle key={t} cx={x(i + 1, 1)} cy={MAIN} r={i + 1 < done || ended ? 6 : 5} data-done={i + 1 < done || ended || undefined} />)}
        </svg>
        {names.map((t, i) => i + 1 !== split && <span key={t} className="lp-stage" data-now={i + 1 === cur || undefined} title={life[i] ? `${life[i].label}: ${life[i].state === 'upcoming' ? 'پیش رو' : fa(life[i].progressPct)}` : undefined} style={{ left: (x(i + 1, 0) + x(i + 1, 1)) / 2, maxWidth: wide(i + 1) }}>{t}</span>)}
        {cur > 0 && cur !== split && <span className="lp-train" style={{ left: Math.min(x(cur, now), W - 60), top: MAIN }}>{fa(now * 100)}</span>}
        {split > 0 && epc!.map((e, i) => { const m = MODULE[e.key], p = e.plannedPct, late = p != null && p > e.pct + .5; return <span key={e.key}>
          <button type="button" className="lp-train" style={{ left: along(e.pct), top: ROWS[i] }} disabled={!canSee(m)} onClick={() => onOpen(m)} aria-label={`${EPC_FA[e.key]} ${fa(e.pct)}${p != null ? `، برنامه ${fa(p)}` : ''}`}>{EPC_FA[e.key]} {fa(e.pct)}</button>
          {late && <span className="lp-target" style={{ left: along(p) - 8, top: ROWS[i] - 15 }}>برنامه {fa(p)}</span>}</span> })}
        {total && <button type="button" className="lp-total" style={{ left: x(Math.min(3, n), .5), top: MAIN + 20 }} disabled={!canSee('stagegate')} onClick={() => onOpen('stagegate')}>{total}</button>}
        {gate ? <button type="button" className="lp-gate" style={{ right: Math.min(W - x(cur, 1) + 12, W - 290), top: MAIN + 20 }} onClick={onGate}>گیت بعدی: {data.nextGate.passed.toLocaleString('fa-IR')} از {data.nextGate.prerequisites.toLocaleString('fa-IR')} پیش‌نیاز آماده{data.nextGate.failed ? <em> · {data.nextGate.failed.toLocaleString('fa-IR')} ردشده</em> : null}</button> : null}
      </>}
    </section>
  )
}
