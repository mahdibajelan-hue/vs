/** «سرزمین مشکلات» as the name on the map: wide capitals cut out of the land itself, cold at the foot and red at the peaks,
 * crossed by its contour lines. The font holds only these letters (Archivo, SIL Open Font License). */
const W = 640, H = 58
const range = (base: number, high: number, seed: number) => { let d = `M0 ${H}`; for (let x = 0; x <= W; x += 5) { const n = Math.abs(Math.sin(x * .031 + seed)) * .55 + Math.abs(Math.sin(x * .083 + seed * 2.3)) * .3 + Math.abs(Math.sin(x * .19 + seed * 4.1)) * .15; d += `L${x} ${(base - n * high).toFixed(1)}` } return `${d}L${W} ${H}Z` }
const LINES = Array.from({ length: 9 }, (_, i) => range(58 - i * 5.4, 15, 1.3 + i * .09).replace(/^M0 58L/, 'M').replace(/L640 58Z$/, ''))
export function LandTitle() {
  return (
    <svg className="lp-title" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Land of Problems، سرزمین مشکلات">
      <defs><mask id="lp-letters"><text x={W / 2} y={47} textAnchor="middle" textLength={W - 8} fill="#fff" direction="ltr">LAND OF PROBLEMS</text></mask></defs>
      <g mask="url(#lp-letters)"><rect width={W} height={H} className="lp-t4" /><path d={range(34, 20, .4)} className="lp-t3" /><path d={range(46, 20, 2.2)} className="lp-t2" /><path d={range(56, 16, 3.6)} className="lp-t1" />{LINES.map((d) => <path key={d.slice(0, 24)} d={d} className="lp-tl" />)}</g>
    </svg>
  )
}
