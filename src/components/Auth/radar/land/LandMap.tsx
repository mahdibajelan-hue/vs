import { useEffect, useMemo, useRef, useState } from 'react'
import type { RadarSignal } from '../radarTypes'
import { landOf, type Hill } from './landModel'
import type { Land } from './landScene'

const fa = (n: number) => n.toLocaleString('fa-IR')
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The relief with its names: a chip for every kind of problem and a mark on every critical summit. The scene (three.js) is
 * loaded only here; without WebGL the chips stay as a plain row and the page keeps working. */
export function LandMap({ signals, numbers, chosen, hot, dark, onChoose, onOpen }: { signals: RadarSignal[]; numbers: Map<string, number>; chosen: string | null; hot: string | null; dark: boolean; onChoose: (k: string) => void; onOpen: (s: RadarSignal) => void }) {
  const box = useRef<HTMLDivElement>(null), land = useRef<Land | null>(null), chips = useRef(new Map<string, HTMLElement>()), marks = useRef(new Map<string, HTMLElement>())
  const domains = useMemo(() => landOf(signals), [signals]), [flat, setFlat] = useState(false)
  const summits = useMemo(() => domains.flatMap((d) => d.hills.filter((h) => h.signal.severity === 'critical').slice(0, 14)), [domains])
  const state = useRef({ dark, chosen }); state.current = { dark, chosen }
  const pickOf = (k: string | null) => (k ? domains.findIndex((d) => d.key === k) : -1)
  useEffect(() => {
    let gone = false
    void import('./landScene').then(({ makeLand }) => {
      if (gone || !box.current) return
      const el = box.current
      const move = (e: HTMLElement | undefined, x: number, y: number) => { if (e) e.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)` }
      land.current = makeLand(el, domains, { dark: state.current.dark, calm: calm(), onFrame: (at, height) => {
        const W = el.clientWidth
        for (const d of domains) { const e = chips.current.get(d.key), half = (e?.offsetWidth ?? 0) / 2, [x, y] = at(Math.cos(d.mid) * 1.13, Math.sin(d.mid) * 1.13, Math.sin(d.mid) < -.3 && d.hills.some((h) => h.height > .5) ? .34 : 0); move(e, Math.max(half + 4, Math.min(W - half - 4, x)), Math.max(16, y)) }
        for (const h of summits) move(marks.current.get(h.signal.id), ...at(h.x, h.y, height(h.x, h.y) + .012))
      } })
      land.current.pick(pickOf(state.current.chosen))
    }).catch((e) => { console.warn('[radar] relief not available', e); if (!gone) setFlat(true) })
    return () => { gone = true; land.current?.dispose(); land.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domains])
  useEffect(() => { land.current?.pick(pickOf(chosen)) }) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { land.current?.dark(dark) }, [dark])
  useEffect(() => { const h: Hill | undefined = hot ? domains.flatMap((d) => d.hills).find((x) => x.signal.id === hot) : undefined; land.current?.look(h ?? null) }, [hot, domains])
  const keep = (m: Map<string, HTMLElement>, k: string) => (e: HTMLElement | null) => { if (e) m.set(k, e); else m.delete(k) }
  return (
    <div ref={box} className="lp-land" data-flat={flat || undefined}>
      {!flat && summits.map(({ signal: s }) => { const n = numbers.get(s.id); return <button key={s.id} type="button" ref={keep(marks.current, s.id)} className="lp-mark" data-n={n || undefined} data-hot={hot === s.id || undefined} data-faint={(chosen && chosen !== s.category) || undefined} onClick={() => onOpen(s)} aria-label={s.title}><i>{n ? fa(n) : ''}</i><span>{s.title}</span></button> })}
      {domains.map((d) => <button key={d.key} type="button" ref={keep(chips.current, d.key)} className="lp-chip" aria-pressed={chosen === d.key} onClick={() => onChoose(d.key)}>{d.label} {d.critical ? <><em>{fa(d.critical)} بحرانی</em> <small>از {fa(d.count)}</small></> : <small>{fa(d.count)}</small>}</button>)}
    </div>
  )
}
