import { useMemo } from 'react'
import { resourceBands } from '../lib/dailyDr'
import type { ResField } from '../lib/resourceCatalog'
import type { ReportResource } from '../types'

const n = (v: number) => (v ? v.toLocaleString('fa-IR') : '·')

/**
 * «لیست نیروی انسانی» / «لیست ماشین‌آلات سبک و سنگین» as on the contractor's daily sheet: the sections in two bands
 * side by side, each section under a heading row, every row of the list, and the grand total at the foot. No text is
 * written vertically: printers and PDF makers lay vertical table text out badly.
 */
export function ResourceSheet({ rows, kind }: { rows: Pick<ReportResource, 'kind' | 'section' | 'name' | ResField>[]; kind: 'man' | 'equip' }) {
  const b = useMemo(() => resourceBands(rows, kind, 2), [rows, kind])
  return (
    <div className="rs-sheet">
      <div className="rs-title">{kind === 'man' ? 'لیست نیروی انسانی' : 'لیست ماشین‌آلات سبک و سنگین و تجهیزات اجرایی'}</div>
      {/* one table, the two halves of the list side by side in each row: a printer splits a table between pages row by row */}
      <table className="rs-pair">
        <colgroup>{[0, 1].map((h) => [<col key={`n${h}`} className="rs-cn" />, ...b.head.map((x) => <col key={`${h}${x}`} className="rs-cv" />), h === 0 ? <col key="gap" className="rs-cg" /> : null])}</colgroup>
        <thead><tr>{[0, 1].map((h) => [<th key={`n${h}`} className="rs-nameh">{kind === 'man' ? 'نیروی انسانی' : 'تجهیزات'}</th>, ...b.head.map((x) => <th key={`${h}${x}`} className="rs-v">{x}</th>), h === 0 ? <th key="gap" className="rs-gap" /> : null])}</tr></thead>
        <tbody>{pairRows(b.bands).map((row, i) => (
          <tr key={i}>{row.map((cell, h) => [
            !cell ? <td key={`e${h}`} colSpan={b.head.length + 1} className="rs-empty" />
              : cell.sec ? <td key={`s${h}`} colSpan={b.head.length + 1} className="rs-secrow">{cell.sec}</td>
              : [<td key={`n${h}`} className="rs-name">{cell.name}</td>, ...cell.vals!.map((v, k) => <td key={`${h}${k}`} className="rs-v">{n(v)}</td>)],
            h === 0 ? <td key="gap" className="rs-gap" /> : null])}</tr>
        ))}</tbody>
      </table>
      <table className="rs-total"><tbody><tr><th>جمع کل</th>{b.head.map((h, i) => <td key={h}><small>{h}</small><b>{b.total[i].toLocaleString('fa-IR')}</b></td>)}</tr></tbody></table>
    </div>
  )
}

type Cell = { sec?: string; name?: string; vals?: number[] } | undefined
/** the two bands as lines (a section heading, then its rows), paired line by line into the rows of one table */
function pairRows(bands: { section: string; span: number; name: string; vals: number[] }[][]): [Cell, Cell][] {
  const lines = (band: (typeof bands)[number] = []) => band.flatMap((r) => [...(r.span > 0 ? [{ sec: r.section }] : []), { name: r.name, vals: r.vals }])
  const a = lines(bands[0]), c = lines(bands[1])
  return Array.from({ length: Math.max(a.length, c.length) }, (_, i) => [a[i], c[i]])
}
