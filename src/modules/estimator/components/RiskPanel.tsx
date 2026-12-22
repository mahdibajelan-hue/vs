import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Dices, Percent } from 'lucide-react'
import type { EstFullInputs, EstResults } from '../types'
import { MATURITY, maturityOf } from '../lib/calc'
import { RISK_IMPACT_SHARE, RISK_PROBABILITY } from '../lib/risk'
import { BORDER, fmtEUR, fmtEURm, fmtPct, GRID, INK, INK_SOFT, MUTED_FG, SAFETY, SURFACE_2, toFa, TOOLTIP_STYLE, SAFETY_INK } from '../lib/theme'
import { Card, CardTitle, Field, Segmented } from './ui'

const CURVE = '#5b8fd6'
const P_LEVELS = [
  { k: 50 as const, label: 'P50', hint: 'نیمی از حالت‌ها کمتر' },
  { k: 80 as const, label: 'P80', hint: 'مبنای متداول بودجه' },
  { k: 90 as const, label: 'P90', hint: 'محتاطانه' },
]

/**
 * Risk-based contingency: the cumulative probability curve of the Monte Carlo total (the
 * "S-curve" a cost engineer reads P-values off), the three P-levels as tiles, and the drivers
 * that push the curve right. In flat mode the card explains what the risk mode would do.
 */
export function RiskPanel({ inputs, results, onChange }: { inputs: EstFullInputs; results: EstResults; onChange: (next: EstFullInputs) => void }) {
  const o = inputs.overhead
  const eur = (usd: number) => usd * o.fxEurPerUsd
  const mode = o.contingencyMode ?? 'fixed'
  const setOverhead = (patch: Partial<EstFullInputs['overhead']>) => onChange({ ...inputs, overhead: { ...o, ...patch } })
  const r = results.risk

  const head = (
    <CardTitle icon={<Dices size={15} />} title="ذخیرهٔ پیش‌بینی‌نشده و میزان اطمینان"
      hint="به جای یک درصد ثابت، ۳٬۰۰۰ بار هزینهٔ پروژه با عدم‌قطعیت هر بخش و ریسک‌های ثبت‌شده شبیه‌سازی می‌شود (مونت‌کارلو). ذخیره، فاصلهٔ سطح اطمینان انتخابی تا برآورد پایه است."
      right={<Segmented value={mode} onChange={(v) => setOverhead({ contingencyMode: v, confidence: o.confidence ?? 80 })} options={[['risk', 'مبتنی بر ریسک'], ['fixed', 'درصد ثابت']]} />} />
  )

  if (mode !== 'risk' || !r) {
    return (
      <Card>
        {head}
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-44"><Field label="درصد پیش‌بینی‌نشده" percent value={o.contingency} step={0.01} onChange={(v) => setOverhead({ contingency: v })} /></div>
          <p className="text-[11.5px] leading-relaxed flex-1 min-w-[220px]" style={{ color: MUTED_FG }}>
            ذخیره اکنون {fmtPct(o.contingency)} ثابت از هزینهٔ پایه است و به ریسک‌های ثبت‌شده یا مرحلهٔ طراحی بستگی ندارد. با «مبتنی بر ریسک» احتمال کافی بودن بودجه هم نشان داده می‌شود.
          </p>
        </div>
      </Card>
    )
  }

  const pts = r.curve.map((c) => ({ x: eur(c.v), p: c.p }))
  const minX = pts[0]?.x ?? 0, maxX = pts[pts.length - 1]?.x ?? 1
  const pad = (maxX - minX) * 0.04
  const baseE = eur(r.base), flatE = eur(r.base * (1 + r.flatPct))
  const pv = { 50: r.p50, 80: r.p80, 90: r.p90 }
  const maxDriver = Math.max(...r.drivers.map((d) => d.expectedUsd), 1)
  const pFlat = Math.round(r.pFlat * 100)

  return (
    <Card>
      {head}
      <div className="est-risk">
        <div className="est-risk-plot">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <p className="text-[11px]" style={{ color: MUTED_FG }}>احتمال اینکه هزینهٔ نهایی از هر مبلغ بیشتر نشود</p>
            <span className="text-[10.5px]" style={{ color: MUTED_FG }}>مرحلهٔ {MATURITY[maturityOf(inputs)].label} · {toFa(inputs.risks.length)} ریسک</span>
          </div>
          <div dir="ltr">
            <ResponsiveContainer width="100%" height={230}>
              <AreaChart data={pts} margin={{ top: 18, right: 14, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="est-risk-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CURVE} stopOpacity={0.32} />
                    <stop offset="100%" stopColor={CURVE} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
                <XAxis type="number" dataKey="x" domain={[minX - pad, maxX + pad]} tickFormatter={(v) => fmtEURm(v)} tick={{ fontSize: 10.5, fill: MUTED_FG }} tickCount={6} />
                <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${toFa(v)}٪`} tick={{ fontSize: 10.5, fill: MUTED_FG }} width={38} />
                <Tooltip isAnimationActive={false} contentStyle={TOOLTIP_STYLE}
                  labelFormatter={() => ''}
                  formatter={(_v, _n, item) => {
                    const d = item.payload as { x: number; p: number }
                    return [`با احتمال ${toFa(Math.round(d.p))}٪ کمتر از ${fmtEURm(d.x)}`, '']
                  }} />
                <ReferenceLine x={baseE} stroke={INK_SOFT} strokeDasharray="2 4" label={{ value: 'پایه', fontSize: 10, fill: INK_SOFT, position: 'top' }} />
                <ReferenceLine x={flatE} stroke="#e66767" strokeDasharray="4 4" label={{ value: `ثابت ${toFa(Math.round(r.flatPct * 100))}٪`, fontSize: 10, fill: 'var(--est-danger-ink)', position: 'insideBottomRight' }} />
                {P_LEVELS.map((l) => (
                  <ReferenceLine key={l.k} x={eur(pv[l.k])} stroke={l.k === r.confidence ? SAFETY : 'rgba(200,211,230,.45)'} strokeWidth={l.k === r.confidence ? 2 : 1}
                    label={{ value: l.label, fontSize: 10.5, fontWeight: 700, fill: l.k === r.confidence ? SAFETY : INK_SOFT, position: 'top' }} />
                ))}
                <ReferenceLine y={r.confidence} stroke={SAFETY} strokeOpacity={0.35} strokeDasharray="2 3" />
                <Area type="monotone" dataKey="p" stroke={CURVE} strokeWidth={2} fill="url(#est-risk-fill)" animationDuration={700} activeDot={{ r: 4, fill: CURVE, stroke: 'var(--est-surface)', strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[11.5px] leading-relaxed mt-2" style={{ color: INK_SOFT }}>
            با ذخیرهٔ ثابت {toFa(Math.round(r.flatPct * 100))}٪، بودجه فقط با احتمال <b style={{ color: pFlat < 70 ? 'var(--est-danger-ink)' : INK }}>{toFa(pFlat)}٪</b> کافی است.
            با سطح اطمینان {toFa(r.confidence)}٪ ذخیره <b className="est-mono" style={{ color: SAFETY_INK }}>{fmtEURm(eur(r.contingency))}</b> یورو ({fmtPct(r.contingency / (r.base || 1))} پایه) می‌شود.
          </p>
        </div>

        <div className="est-risk-side">
          <div className="est-plevels" role="radiogroup" aria-label="سطح اطمینان بودجه">
            {P_LEVELS.map((l) => (
              <button key={l.k} type="button" role="radio" aria-checked={r.confidence === l.k} className={r.confidence === l.k ? 'is-on' : ''} onClick={() => setOverhead({ confidence: l.k })}>
                <span>{l.label}</span>
                <b className="est-mono">{fmtEURm(eur(pv[l.k]))}</b>
                <small>+{fmtPct(pv[l.k] / (r.base || 1) - 1)} · {l.hint}</small>
              </button>
            ))}
          </div>

          <p className="text-[11px] mt-3 mb-1.5 flex items-center gap-1" style={{ color: MUTED_FG }}><Percent size={12} /> سهم هر عامل در افزایش میانگین هزینه</p>
          <ul className="est-drivers">
            {r.drivers.slice(0, 7).map((d) => (
              <li key={d.kind + d.key}>
                <span className="min-w-0 truncate" title={d.label}>{d.label}{d.kind === 'event' && <small> · احتمال {toFa(Math.round(d.p * 100))}٪</small>}</span>
                <span className="est-driver-bar"><i style={{ width: `${(d.expectedUsd / maxDriver) * 100}%`, background: d.kind === 'event' ? '#e66767' : CURVE }} /></span>
                <b className="est-mono">{fmtEURm(eur(d.expectedUsd))}</b>
              </li>
            ))}
          </ul>
          <p className="text-[10px] mt-2 leading-relaxed" style={{ color: MUTED_FG }}>
            <i className="inline-block h-2 w-2 rounded-sm align-middle" style={{ background: CURVE }} /> عدم‌قطعیت برآورد بخش‌ها
            <i className="inline-block h-2 w-2 rounded-sm align-middle ms-2" style={{ background: '#e66767' }} /> ریسک‌های ثبت‌شده
          </p>
        </div>
      </div>

      <details className="est-risk-basis">
        <summary>مبنای تبدیل احتمال و اثر ریسک‌ها به مبلغ</summary>
        <div className="grid grid-cols-6 gap-1 mt-2 text-[11px] est-mono" style={{ color: INK_SOFT }}>
          <span style={{ color: MUTED_FG }}>امتیاز</span>{[1, 2, 3, 4, 5].map((n) => <span key={n} className="text-center">{toFa(n)}</span>)}
          <span style={{ color: MUTED_FG }}>احتمال وقوع</span>{RISK_PROBABILITY.map((p, i) => <span key={i} className="text-center">{toFa(Math.round(p * 100))}٪</span>)}
          <span style={{ color: MUTED_FG }}>اثر بر پایه</span>{RISK_IMPACT_SHARE.map((p, i) => <span key={i} className="text-center">{toFa(+(p * 100).toFixed(1))}٪</span>)}
        </div>
        <p className="text-[10.5px] mt-2 leading-relaxed" style={{ color: MUTED_FG }}>
          عدم‌قطعیت هر بخش توزیع مثلثی دارد و در مرحلهٔ مفهومی ۱٫۶ برابر و در طراحی پایه ۰٫۶ برابر مرحلهٔ امکان‌سنجی است. بخش‌ها تا حدی هم‌جهت تغییر می‌کنند (قیمت بازار مشترک).
          میانگین شبیه‌سازی {fmtEUR(eur(r.mean))}؛ P10 {fmtEURm(eur(r.p10))}.
        </p>
      </details>
      <style>{RISK_STYLE}</style>
    </Card>
  )
}

const RISK_STYLE = `
  .est-risk { display: grid; gap: 1.2rem; grid-template-columns: 1fr; }
  @media (min-width: 1024px) { .est-risk { grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); } }
  .est-plevels { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .45rem; }
  .est-plevels button { display: grid; gap: .1rem; text-align: right; padding: .65rem .7rem; border-radius: 12px; background: ${SURFACE_2}; border: 1px solid ${BORDER}; transition: border-color .15s ease, transform .14s var(--ease), background .15s ease; }
  .est-plevels button:active { transform: scale(.97); }
  .est-plevels button span { font-size: 11px; font-weight: 800; color: ${MUTED_FG}; letter-spacing: .02em; }
  .est-plevels button b { font-size: 15px; color: ${INK}; }
  .est-plevels button small { font-size: 9.5px; color: ${MUTED_FG}; line-height: 1.4; }
  .est-plevels button.is-on { border-color: ${SAFETY}; background: color-mix(in srgb, ${SAFETY} 10%, ${SURFACE_2}); box-shadow: 0 0 0 3px color-mix(in srgb, var(--est-safety) 12%, transparent); }
  .est-plevels button.is-on span, .est-plevels button.is-on b { color: ${SAFETY_INK}; }
  .est-drivers { display: grid; gap: .4rem; }
  .est-drivers li { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) auto; align-items: center; gap: .55rem; font-size: 11.5px; color: ${INK_SOFT}; }
  .est-drivers small { color: ${MUTED_FG}; font-size: 10px; }
  .est-drivers b { font-size: 11px; color: ${INK}; min-width: 3.4rem; text-align: left; }
  .est-driver-bar { height: 6px; border-radius: 99px; background: color-mix(in srgb, var(--est-ink) 5%, transparent); overflow: hidden; direction: ltr; }
  .est-driver-bar i { display: block; height: 100%; border-radius: 99px; transform-origin: left; animation: est-grow .7s var(--ease) both; }
  .est-risk-basis { margin-top: 1rem; padding-top: .8rem; border-top: 1px solid ${BORDER}; }
  .est-risk-basis summary { cursor: pointer; font-size: 11.5px; color: ${INK_SOFT}; }
`
