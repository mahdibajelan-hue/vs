import { useMemo, useRef, useState } from 'react'
import type { ProfileStats } from '../lib/routeCore'
import { fa } from '../../../lib/faNum'

/** The long section of a route: elevation against distance, steep stretches shaded, the point under the pointer read out. */
export function ProfileChart({ points, stats, color = '#0ea5e9' }: { points: [number, number, number, number][]; stats: ProfileStats; color?: string }) {
  const W = 900, H = 260, P = { l: 52, r: 14, t: 14, b: 30 }
  const svg = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const g = useMemo(() => {
    const dMax = points.at(-1)?.[0] ?? 1
    const zs = points.map((p) => p[1])
    const zMin = Math.min(...zs), zMax = Math.max(...zs)
    const pad = Math.max(10, (zMax - zMin) * 0.08)
    const lo = Math.floor((zMin - pad) / 10) * 10, hi = Math.ceil((zMax + pad) / 10) * 10
    const x = (d: number) => P.l + (d / dMax) * (W - P.l - P.r)
    const y = (z: number) => P.t + (1 - (z - lo) / (hi - lo || 1)) * (H - P.t - P.b)
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('')
    const area = `${line}L${x(dMax).toFixed(1)},${H - P.b}L${P.l},${H - P.b}Z`
    const niceStep = (span: number, n: number) => { const s = span / n, m = 10 ** Math.floor(Math.log10(s)); return [1, 2, 5, 10].map((k) => k * m).find((k) => k >= s) ?? s }
    const zStep = niceStep(hi - lo, 5), dStep = niceStep(dMax / 1000, 8)
    const zTicks: number[] = []; for (let z = Math.ceil(lo / zStep) * zStep; z <= hi; z += zStep) zTicks.push(z)
    const dTicks: number[] = []; for (let d = 0; d <= dMax / 1000 + 1e-9; d += dStep) dTicks.push(d)
    return { x, y, line, area, zTicks, dTicks, dMax }
  }, [points])

  const onMove = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    const d = ((px - P.l) / (W - P.l - P.r)) * g.dMax
    let best = 0
    points.forEach((p, i) => { if (Math.abs(p[0] - d) < Math.abs(points[best][0] - d)) best = i })
    setHover(best)
  }
  const h = hover != null ? points[hover] : null

  return (
    <div className="rpl-profile">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} style={{ direction: 'ltr' }} role="img" aria-label="پروفیل طولی ارتفاع مسیر" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <path d={g.area} fill={color} opacity={0.14} />
        {stats.steep.map((s, i) => <rect key={i} x={g.x(s.fromKm * 1000)} y={P.t} width={Math.max(1, g.x(s.toKm * 1000) - g.x(s.fromKm * 1000))} height={H - P.t - P.b} fill="#ef4444" opacity={0.12} />)}
        {g.zTicks.map((z) => <g key={z}><line x1={P.l} x2={W - P.r} y1={g.y(z)} y2={g.y(z)} className="rpl-gridline" /><text x={P.l - 6} y={g.y(z) + 4} textAnchor="end" className="rpl-axis">{fa(z)}</text></g>)}
        {g.dTicks.map((d) => <text key={d} x={g.x(d * 1000)} y={H - 10} textAnchor="middle" className="rpl-axis">{fa(d, 1)}</text>)}
        <path d={g.line} fill="none" stroke={color} strokeWidth={2} />
        {h && <g><line x1={g.x(h[0])} x2={g.x(h[0])} y1={P.t} y2={H - P.b} stroke="currentColor" opacity={0.35} /><circle cx={g.x(h[0])} cy={g.y(h[1])} r={4} fill={color} stroke="#fff" strokeWidth={1.5} /></g>}
      </svg>
      <div className="rpl-profile-read">
        {h ? <>کیلومتر <b>{fa(h[0] / 1000, 3)}</b> · ارتفاع <b>{fa(h[1], 1)}</b> متر · {h[3].toFixed(5)}، {h[2].toFixed(5)}</> : 'نشانگر را روی نمودار ببرید'}
      </div>
    </div>
  )
}
