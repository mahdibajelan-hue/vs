import './reliefTitle.css'

/** The name of a place on the map, in wide capitals cut out of the land itself: four layers of hills (--t1 at the foot to
 * --t4 at the peaks, set by the page) crossed by contour lines. The font file holds only the letters of «LAND OF PROBLEMS»,
 * «THE CLIMB», «THE GATES» and «THE LINE» (Archivo, SIL Open Font License): a new name needs its letters added. */
const H = 58
const hills = (w: number, base: number, high: number, seed: number) => { let d = ''; for (let x = 0; x <= w; x += 5) { const n = Math.abs(Math.sin(x * .031 + seed)) * .55 + Math.abs(Math.sin(x * .083 + seed * 2.3)) * .3 + Math.abs(Math.sin(x * .19 + seed * 4.1)) * .15; d += `${d ? 'L' : 'M'}${x} ${(base - n * high).toFixed(1)}` } return d }
export function ReliefTitle({ text, label, width, id }: { text: string; label: string; /** the drawing's width for a height of 58 */ width: number; id: string }) {
  const layer = (base: number, high: number, seed: number) => `${hills(width, base, high, seed)}L${width} ${H}L0 ${H}Z`
  return (
    <svg className="relief-title" viewBox={`0 0 ${width} ${H}`} role="img" aria-label={label}>
      <defs><mask id={id}><text x={width / 2} y={47} textAnchor="middle" textLength={width - 8} fill="#fff" direction="ltr">{text}</text></mask></defs>
      <g mask={`url(#${id})`}>
        <rect width={width} height={H} style={{ fill: 'var(--t4)' }} /><path d={layer(34, 20, .4)} style={{ fill: 'var(--t3)' }} /><path d={layer(46, 20, 2.2)} style={{ fill: 'var(--t2)' }} /><path d={layer(56, 16, 3.6)} style={{ fill: 'var(--t1)' }} />
        {Array.from({ length: 9 }, (_, i) => <path key={i} className="relief-line" d={hills(width, 58 - i * 5.4, 15, 1.3 + i * .09)} />)}
      </g>
    </svg>
  )
}
