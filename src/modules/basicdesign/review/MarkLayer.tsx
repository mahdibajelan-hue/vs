import { dirOf, keepTags } from './faText'
import { arrowHead, boundsOf, cloudPath, linesFor, pinAt, wordsBox, type Geom, type Shape } from './reviewCore'

export interface Mark { id: string; label: string; shape: Shape; geom: Geom; color: string; /** advisory comments have a hollow pin */ solid: boolean; faded?: boolean; dashed?: boolean; title: string; /** the words shown on the page itself (text, callout) */ text?: string }

/** one marking in the pixels of the shown page */
export function MarkShape({ m, w, h, active }: { m: Pick<Mark, 'shape' | 'geom' | 'color' | 'dashed'>; w: number; h: number; active?: boolean }) {
  const g = m.geom.map(([x, y]) => [x * w, y * h] as [number, number]), sw = active ? 3 : 2
  const line = { stroke: m.color, strokeWidth: sw, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, strokeDasharray: m.dashed ? '6 5' : undefined }
  const b = boundsOf(g)
  switch (m.shape) {
    case 'highlight': return <>{Array.from({ length: Math.floor(g.length / 2) }, (_, i) => { const r = boundsOf(g.slice(i * 2, i * 2 + 2)); return <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={m.color} fillOpacity={active ? 0.42 : 0.26} /> })}</>
    case 'box': return <rect x={b.x} y={b.y} width={b.w} height={b.h} {...line} fill={m.color} fillOpacity={active ? 0.1 : 0.03} rx={2} />
    case 'cloud': return <path d={cloudPath(b, Math.max(9, Math.min(18, (b.w + b.h) / 14)))} {...line} fill={m.color} fillOpacity={active ? 0.1 : 0.03} />
    case 'arrow': { const [a, z] = [g[0], g[g.length - 1]], [p, q] = arrowHead(a, z, 13); return <path d={`M${a.join(' ')}L${z.join(' ')}M${p.join(' ')}L${z.join(' ')}L${q.join(' ')}`} {...line} /> }
    case 'pen': return <path d={`M${g.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`} {...line} />
    case 'point': case 'note': return null
    default: { const d = linesFor(m.shape, g, w).map((l) => `M${l.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`).join(''), stamp = m.shape === 'check' || m.shape === 'cross'
      return <><path d={d} stroke="transparent" strokeWidth={12} fill="none" /><path d={d} {...line} strokeWidth={stamp ? sw + 1.2 : sw} fill={m.shape === 'text' || m.shape === 'callout' ? '#fff' : m.shape === 'ellipse' ? m.color : 'none'} fillOpacity={m.shape === 'ellipse' ? 0.04 : 0} /></> }
  }
}
/** the comments of one page: shapes under numbered pins */
export function MarkLayer({ marks, w, h, active, onPick }: { marks: Mark[]; w: number; h: number; active: string | null; onPick: (id: string) => void }) {
  return (
    <>
      <svg className="rv-shapes" width={w} height={h} aria-hidden>{marks.map((m) => <g key={m.id} opacity={m.faded && active !== m.id ? 0.4 : 1} className="rv-hit" onClick={() => onPick(m.id)}><MarkShape m={m} w={w} h={h} active={active === m.id} /></g>)}</svg>
      {marks.map((m) => { const b = m.text ? wordsBox(m.shape, m.geom) : null; return b && <div key={`t${m.id}`} className="rv-words" dir={dirOf(m.text!)} title={m.text} style={{ left: b.x * w, top: b.y * h, width: b.w * w, height: b.h * h, borderColor: m.color, fontSize: Math.min(15, Math.max(8, w * 0.0135)) }} onClick={() => onPick(m.id)}>{keepTags(m.text!)}</div> })}
      {marks.filter((m) => m.shape !== 'check').map((m) => { const [x, y] = pinAt(m.shape, m.geom); return (
        <button key={m.id} type="button" className={`rv-pin${active === m.id ? ' on' : ''}${m.solid ? '' : ' is-soft'}${m.shape === 'note' ? ' is-note' : ''}`} style={{ left: x * w, top: y * h, ['--c' as string]: m.color, opacity: m.faded && active !== m.id ? 0.55 : 1 }} title={m.title} aria-label={`کامنت ${m.label}`} onClick={(e) => { e.stopPropagation(); onPick(m.id) }}>{m.label}</button>) })}
    </>
  )
}
