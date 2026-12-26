import { useEffect, useRef } from 'react'
export interface RingPass { key: string; name: string; /** the welders' stamps by quarter, clockwise from 12 */ quarters: string[] }
const pol = (r: number, deg: number) => { const a = ((deg - 90) * Math.PI) / 180; return [130 + r * Math.cos(a), 130 + r * Math.sin(a)] }
const arc = (r: number, a: number, b: number) => { const s = pol(r, a), e = pol(r, Math.min(b, a + 359.9)), big = b - a > 180 ? 1 : 0; return `M${s[0]} ${s[1]}A${r} ${r} 0 ${big} 1 ${e[0]} ${e[1]}` }
const TONE = ['#d98f4e', '#c8a35c', '#9aa7b4', '#7f8ea0']
/** the pipe seen from its end: the four passes, whose stamp lies where, the films round it, and the stretch now on the table */
export function Ring({ placed = true, odMm, covered, passes, spots, bind, onPick, onSpot }: { /** the film's place on the girth is known */ placed?: boolean; odMm: number; covered: { fromMm: number; toMm: number; here?: boolean }[]; passes: RingPass[]; spots: { id: string; deg: number; on: boolean; stray: boolean; done: boolean }[]; bind: (f: (from: number, to: number) => void) => void; onPick: (deg: number) => void; onSpot: (id: string) => void }) {
  const beam = useRef<SVGPathElement>(null), now = useRef<SVGPathElement>(null), hand = useRef<SVGGElement>(null), who = useRef<SVGTextElement>(null), circ = Math.PI * odMm
  useEffect(() => { bind((a, b) => { const m = (a + b) / 2, p = pol(104, a), q = pol(104, b); beam.current?.setAttribute('d', `M130 130L${p[0]} ${p[1]}A104 104 0 0 1 ${q[0]} ${q[1]}Z`); now.current?.setAttribute('d', arc(118, a, b)); hand.current?.setAttribute('transform', `rotate(${m} 130 130)`); if (who.current) { const k = Math.floor((((m % 360) + 360) % 360) / 90); who.current.textContent = passes.map((x) => x.quarters[k]).filter(Boolean)[0] ?? '' } }) }, [bind, passes])
  return (
    <figure className="lt-ring">
      <svg viewBox="0 0 260 260" role="img" aria-label="مقطع لوله و جای فیلم" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 260 - 130, y = ((e.clientY - r.top) / r.height) * 260 - 130; if (Math.hypot(x, y) > 50) onPick(((Math.atan2(y, x) * 180) / Math.PI + 450) % 360) }}>
        <defs><radialGradient id="lt-bm" gradientUnits="userSpaceOnUse" cx="130" cy="130" r="104"><stop offset=".58" stopColor="#fff3d6" stopOpacity="0" /><stop offset="1" stopColor="#fff3d6" stopOpacity=".5" /></radialGradient></defs>
        <path ref={beam} fill="url(#lt-bm)" />
        {passes.map((p, i) => p.quarters.map((s, k) => <path key={`${p.key}${k}`} d={arc(76 + i * 7.4, k * 90 + 1.4, k * 90 + 88.6)} stroke={TONE[i]} strokeWidth="5.6" opacity={s ? 0.9 : 0.25} fill="none"><title>{`${p.name}: ${s || 'مهر ثبت نشده'}`}</title></path>))}
        {covered.map((c, i) => <path key={i} d={arc(111, (c.fromMm / circ) * 360 + 0.8, (c.toMm / circ) * 360 - 0.8)} className={`f ${c.here ? 'is-here' : ''}`} />)}
        <path ref={now} className="now" />
        {Array.from({ length: 12 }, (_, i) => { const [x, y] = pol(127, i * 30); return <text key={i} x={x} y={y + 3.6} className="h">{(i || 12).toLocaleString('fa-IR')}</text> })}
        {spots.map((s) => { const [x, y] = pol(111, s.deg); return <circle key={s.id} cx={x} cy={y} r={s.on ? 6.5 : 4.4} className={`s ${s.on ? 'is-on' : ''} ${s.stray ? 'is-stray' : ''} ${s.done ? 'is-done' : ''}`} onClick={(e) => { e.stopPropagation(); onSpot(s.id) }} /> })}
        <g ref={hand} style={{ display: placed ? undefined : 'none' }}><path d="M130 72V36" className="hd" /></g>
        {placed ? passes.length > 0 && <text x="130" y="122" className="k">مهر این‌جا</text> : <><text x="130" y="126" className="k">جای فیلم روی لوله</text><text x="130" y="144" className="k">ثبت نشده است</text></>}<text ref={who} x="130" y="146" className="w" />
      </svg>
      <figcaption>{passes.map((p, i) => <span key={p.key}><i style={{ background: TONE[i] }} />{p.name}</span>)}</figcaption>
    </figure>
  )
}
