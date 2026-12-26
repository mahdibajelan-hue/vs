import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { Crossing } from '../types'
import type { CrossingState } from '../lib/facilities'
import type { Analysis } from '../lib/kpis'
import { faNum } from '../lib/fa'
import { LAND_TYPE_LABEL } from '../lib/labels'
import { GROUND, STANDING_LABEL, standingOf, type Ground, type Pin } from './corridorModel'
import { BLUR, SPOTS, SPRITE_AT } from './corridorScene'

const ART = import.meta.glob('./art/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const H = 42 // the picture is 100 × 42
export const TONE = { free: '#8fc25a', unpaid: '#f0c75a', time: '#f0c75a', late: '#f08a3c', stuck: '#e8432c' } as const
/** flat ground first, trees and houses last, so nothing that stands is cut by its neighbour's window */
const ORDER: Ground[] = ['desert', 'river', 'range', 'farm', 'town', 'garden', 'forest']
type Edge = 0 | 1 | 2 | 3 | 4 // far edge of the band … near edge of the band

const n2 = (v: number) => v.toFixed(2)
const km = (n: number) => faNum(+n.toFixed(1))
/** Turns a share of the route (0–1) into a place in the picture. */
export function place(u: number, edge: Edge): [number, number] {
  const x = Math.max(0, Math.min(200, u * 200)), i = Math.min(199, Math.floor(x)), f = x - i, q = (j: number) => SPOTS[i][j] + (SPOTS[i + 1][j] - SPOTS[i][j]) * f
  return [q(edge * 2), (q(edge * 2 + 1) * H) / 100]
}
const along = (a: number, b: number, edge: Edge, dy = 0) => { const n = Math.max(1, Math.ceil((b - a) * 200)); return Array.from({ length: n + 1 }, (_, i) => { const p = place(a + ((b - a) * i) / n, edge); return [p[0], p[1] + dy] as [number, number] }) }
const pts = (L: [number, number][]) => L.map((p) => `${n2(p[0])},${n2(p[1])}`).join(' ')
const area = (a: number, b: number, far: Edge, near: Edge, up: number) => pts([...along(a, b, near), ...along(a, b, far, -up).reverse()])

const ready = (list: string) => Promise.all(list.split('|').map((h) => { const i = new Image(); i.src = h; return i.decode().catch(() => undefined) }))

interface Props { rows: Analysis[]; startKm: number; totalKm: number; until: number; dark: boolean; selected: string | null; pins: Pin[]; crossings: { c: Crossing; st: CrossingState }[]; quiet: boolean; /** brought closer: the finer drawings are fetched */ close: boolean; onParcel: (id: string) => void; onCrossing: (id: string) => void; onFronts: () => void; style?: CSSProperties }

/**
 * The route from the air. Every parcel is a window onto one of the drawings of the same place — its kind of land, and where it is
 * free, the opened right of way — so the picture is the project's own data: its parcels at their true lengths, nothing added.
 */
export const RoutePicture = memo(function RoutePicture({ rows, startKm, totalKm, until, dark, selected, pins, crossings, quiet, close, onParcel, onCrossing, onFronts, style }: Props) {
  const [size, setSize] = useState<'l' | 's'>(() => (window.innerWidth * window.devicePixelRatio > 1750 ? 'l' : 's')), mode = dark ? 'night' : 'day'
  const art = (n: string, s: 'l' | 's') => ART[`./art/${mode}-${n}-${s}.webp`], src = (n: string) => art(n, size)
  const u = (k: number) => (k - startKm) / (totalKm || 1)
  const P = useMemo(() => rows.map((a) => ({ a, from: u(a.parcel.kmStart), to: u(a.parcel.kmEnd), g: GROUND[a.parcel.landType], s: standingOf(a) })).filter((x) => x.to > 0 && x.from < 1).map((x) => ({ ...x, from: Math.max(0, x.from), to: Math.min(1, x.to) })), [rows, startKm, totalKm]) // eslint-disable-line react-hooks/exhaustive-deps
  const grounds = useMemo(() => ORDER.filter((g) => P.some((x) => x.g === g)), [P]), opened = useMemo(() => P.filter((x) => x.a.released || x.a.stay), [P])
  // everything the picture needs, shown together
  const names = ['base', ...grounds, ...(opened.length ? ['open'] : []), 'dozer', 'gate'], need = names.map(src).join('|'), fine = names.map((n) => art(n, 'l')).join('|'), [shown, setShown] = useState('')
  useEffect(() => {
    let live = true
    void ready(need).then(() => { if (live) setShown(need) })
    return () => { live = false }
  }, [need])
  // the finer set takes the place of the first only when all of it is here
  useEffect(() => {
    if (!close || size === 'l') return
    let live = true
    void ready(fine).then(() => { if (live) { setShown(fine); setSize('l') } })
    return () => { live = false }
  }, [close, size, fine])
  const end = u(until), closed = P.length > 0 && end < 0.999
  const sprite = (k: 'dozer' | 'gate', at: number) => { const i = Math.max(0, Math.min(39, Math.round(at * 39))), p = place(at, 2), q = place(i / 39, 2), c = SPRITE_AT[k][i]; return <svg x={n2(c[0] + p[0] - q[0])} y={n2((c[1] * H) / 100 + p[1] - q[1])} width={7.5} height={6} viewBox={`${(i % 10) * 7.5} ${Math.floor(i / 10) * 6} 7.5 6`}><image href={src(k)} width={75} height={24} /></svg> }
  const spot = (at: number, edge: Edge, dy = 0): CSSProperties => { const p = place(at, edge); return { left: `${n2(p[0])}%`, top: `${n2(((p[1] + dy) / H) * 100)}%` } }
  return (
    <div className="cdr-pic" style={style}>
      <img className="cdr-blur" alt="" src={dark ? BLUR.night : BLUR.day} />
      <svg viewBox={`0 0 100 ${H}`} aria-hidden data-shown={shown === need || undefined}>
        <defs>
          {grounds.map((g) => <clipPath key={g} id={`cdr-${g}`}>{P.filter((x) => x.g === g).map((x) => <polygon key={x.a.parcel.id} points={area(x.from, x.to, 0, 4, 0.55)} />)}</clipPath>)}
          <clipPath id="cdr-open">{opened.map((x) => <polygon key={x.a.parcel.id} points={area(x.from, x.to, 1, 3, 0.35)} />)}</clipPath>
          <pattern id="cdr-stop" width=".7" height=".7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".3" height=".7" fill="#e8432c" opacity=".85" /></pattern>
        </defs>
        <image href={src('base')} width={100} height={H} /><rect className="cdr-dim" width={100} height={H} />
        {grounds.map((g) => <g key={g} clipPath={`url(#cdr-${g})`}><image href={src(g)} width={100} height={H} /></g>)}
        {opened.length > 0 && <g clipPath="url(#cdr-open)"><image href={src('open')} width={100} height={H} /></g>}
        {P.filter((x) => x.a.parcel.landType === 'unknown').map((x) => <polygon key={x.a.parcel.id} className="cdr-blank" points={area(x.from, x.to, 0, 4, 0.1)} />)}
        {P.map((x) => (x.a.stay ? <polygon key={x.a.parcel.id} points={area(x.from, x.to, 1, 3, 0)} fill="url(#cdr-stop)" /> : x.a.released ? null : <g key={x.a.parcel.id} className="cdr-way"><polyline points={pts(along(x.from, x.to, 1))} /><polyline points={pts(along(x.from, x.to, 3))} /></g>))}
        {P.slice(1).map((x) => { const a = place(x.from, 0), b = place(x.from, 4); return <line key={x.a.parcel.id} className="cdr-edge" data-many={P.length > 70 || undefined} x1={n2(a[0])} y1={n2(a[1])} x2={n2(b[0])} y2={n2(b[1])} /> })}
        {P.map((x) => <polyline key={x.a.parcel.id} points={pts(along(x.from, x.to, 4, 0.28))} fill="none" stroke={TONE[x.s]} strokeWidth={0.5} />)}
        {closed && end > 0.045 && sprite('dozer', end - 0.034)}{closed && end > 0.02 && sprite('gate', end)}
        {P.map((x) => <polygon key={x.a.parcel.id} className="cdr-plot" data-on={selected === x.a.parcel.id || undefined} points={area(x.from, x.to, 0, 4, 0.2)} onClick={() => onParcel(x.a.parcel.id)}><title>{`${x.a.parcel.code}، کیلومتر ${km(x.a.parcel.kmStart)} تا ${km(x.a.parcel.kmEnd)}: ${LAND_TYPE_LABEL[x.a.parcel.landType]}، ${STANDING_LABEL[x.s]}`}</title></polygon>)}
      </svg>
      {!quiet && <>
        {closed && end > 0.1 && <button type="button" className="cdr-pin" style={{ ...spot(Math.min(0.62, end - 0.016), 0, -0.3), '--c': 'var(--go)' } as CSSProperties} onClick={onFronts}><span>زمین تا کیلومتر {km(until)} آزاد است</span><i /></button>}
        {pins.map((p) => <button key={p.key} type="button" className="cdr-pin" data-below={p.below || undefined} style={{ ...spot(u(p.at), p.below ? 4 : 0, p.below ? 0.5 : -0.3), '--c': p.bad ? 'var(--red)' : 'var(--wait)' } as CSSProperties} onClick={() => onParcel(p.parcelId)}><span>{p.text}</span><i /></button>)}
        {crossings.filter((x) => x.st.status === 'critical' && u(x.c.km) >= 0 && u(x.c.km) <= 1).map((x) => <button key={x.c.id} type="button" className="cdr-x" style={spot(u(x.c.km), 2)} onClick={() => onCrossing(x.c.id)} title={`عبور ${x.c.name || x.c.code}، کیلومتر ${km(x.c.km)}`} aria-label={`عبور ${x.c.name || x.c.code}، کیلومتر ${km(x.c.km)}`} />)}
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => <small key={t} className="cdr-km" style={spot(Math.min(0.965, Math.max(0.03, t)), 4, 1)}>{km(startKm + totalKm * t)}</small>)}
      </>}
    </div>
  )
})
