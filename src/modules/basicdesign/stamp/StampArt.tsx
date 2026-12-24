import { QRCodeSVG } from 'qrcode.react'
import { useId, useMemo } from 'react'
import { artOf, SIZE, type Face, type Op, type Style } from '../../../../supabase/functions/esign/stampArt.ts'

let ctx: CanvasRenderingContext2D | null | undefined
const FONT = 'Vazirmatn, sans-serif'
/** the server makes a line smaller when it does not fit; so does the picture */
function fit(o: Extract<Op, { t: 'text' }>): number {
  if (ctx === undefined) ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return o.size
  ctx.font = `${o.bold ? 700 : 400} 100px ${FONT}`
  return Math.min(o.size, (o.w * 100) / Math.max(1, ctx.measureText(o.s).width))
}
/** a stamp as the server will draw it: the same list of marks (supabase/functions/esign/stampArt.ts), as a picture */
export function StampArt({ style, face, className }: { style: Style; face: Face; className?: string }) {
  const { w, h } = SIZE[style], ops = useMemo(() => artOf(style, face), [style, face]), id = useId()
  return (
    <svg className={className} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${face.title}، ${face.doc}`} style={{ fontFamily: FONT, display: 'block' }}>{ops.map((o, i) => {
      if (o.t === 'text') return <text key={i} x={o.align === 'center' ? o.x + o.w / 2 : o.align === 'start' ? o.x + o.w : o.x} y={o.y} direction="rtl" textAnchor={o.align === 'center' ? 'middle' : o.align} fontSize={fit(o)} fontWeight={o.bold ? 700 : 400} fill={o.color}>{o.s}</text>
      if (o.t === 'arc') return <g key={i}><path id={`${id}${i}`} d={`M${o.x - o.r} ${o.y}A${o.r} ${o.r} 0 0 ${o.bottom ? 0 : 1} ${o.x + o.r} ${o.y}`} fill="none" /><text direction="ltr" fontSize={o.size} fontWeight={700} letterSpacing={o.size * 0.1} fill={o.color} textAnchor="middle"><textPath href={`#${id}${i}`} startOffset="50%">{o.s}</textPath></text></g>
      if (o.t === 'qr') return <g key={i}><rect x={o.x - 2} y={o.y - 2} width={o.size + 4} height={o.size + 4} fill="#fff" /><QRCodeSVG value={o.s} level="M" x={o.x} y={o.y} width={o.size} height={o.size} fgColor="#111827" /></g>
      const ink = { fill: o.fill ?? 'none', stroke: o.stroke, strokeWidth: o.sw, opacity: o.o }
      return o.t === 'rect' ? <rect key={i} x={o.x} y={o.y} width={o.w} height={o.h} {...ink} /> : o.t === 'circle' ? <circle key={i} cx={o.x} cy={o.y} r={o.r} {...ink} /> : <path key={i} d={o.pts.map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('') + (o.close ? 'Z' : '')} {...ink} />
    })}</svg>)
}
