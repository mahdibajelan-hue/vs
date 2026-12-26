import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { fa } from '../components/common'
import { cumulative } from '../lib/progress'
import { plain } from '../lib/linkSuggest'
import type { Activity } from '../types'
import type { ExecutionModel } from '../lib/useExecutionModel'
import { planOf, type SurchargeRow } from './plan'
import { usePriceLib } from './usePriceLib'
import { groupOfWork } from './works'
import './pricelib.css'

export interface RowPick { works: { work: string; group: string; rows: Activity[] }[]; all: Activity[]; /** fed by a site minute: recorded there, never here */ counted: Set<string>; surchargesOf: (id: string) => SurchargeRow[]; withAlways: (a: Activity) => Activity[]; left: (a: Activity) => number | null }
/** the rows of the contract as the site looks for them: under the name of the work */
export function useRowPick(m: ExecutionModel, on: boolean): RowPick {
  const lib = usePriceLib()
  useEffect(() => { if (!on) return; if (!lib.loaded) void lib.load(); if (lib.project !== m.projectId) void lib.loadProject(m.projectId) }, [on, m.projectId]) // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => {
    const none: RowPick = { works: [], all: [], counted: new Set(), surchargesOf: () => [], withAlways: () => [], left: () => null }
    if (!on) return none
    const own = lib.project === m.projectId, p = planOf(m.activities, m.maps, own ? lib.works : [], own ? lib.uses : [], lib.rules), by = new Map<string, Activity[]>()
    // a row nobody has sorted yet stands under the work its words tell: the site never waits for the office
    for (const x of [...p.sorted, ...p.proposals]) { const l = by.get(x.work); if (l) l.push(x.activity); else by.set(x.work, [x.activity]) }
    if (p.unknown.length) by.set('سایر ردیف‌ها', p.unknown)
    const counted = new Set(p.counted.map((a) => a.id)), fed = new Set(m.maps.map((x) => x.activityId)), done = cumulative(m.workReports, m.workLines, { mode: 'registered' })
    const surchargesOf = (id: string) => p.surcharges.filter((s) => s.use?.mode !== 'none' && !fed.has(s.activity.id) && s.parents.some((x) => x.id === id))
    return {
      works: [...by].map(([work, rows]) => ({ work, group: groupOfWork(work), rows })).sort((a, b) => a.group.localeCompare(b.group, 'fa') || a.work.localeCompare(b.work, 'fa')),
      all: [...by.values()].flat().concat(p.surcharges.filter((s) => !fed.has(s.activity.id) && s.use?.mode !== 'none').map((s) => s.activity)), counted, surchargesOf,
      withAlways: (a) => surchargesOf(a.id).filter((s) => s.use?.mode === 'always').map((s) => s.activity),
      left: (a) => { const base = m.baseOf(a); return base > 0 ? base - (done.get(a.id) ?? 0) : null },
    }
  }, [on, m, lib.project, lib.works, lib.uses, lib.rules])
}

/** first the work («کابل‌کشی»), then one of its rows; or the words of a row, or its number */
export function RowPicker({ pick, chosen, onPick }: { pick: RowPick; chosen: (string | null)[]; onPick: (a: Activity) => void }) {
  const [work, setWork] = useState(''), [q, setQ] = useState(''), words = plain(q).split(' ').filter(Boolean)
  const rows = words.length ? pick.all.filter((a) => { const t = `${plain(a.title)} ${a.itemNo}`; return words.every((w) => t.includes(w)) }) : pick.works.find((w) => w.work === work)?.rows ?? []
  const groups = [...new Set(pick.works.map((w) => w.group))]
  return (
    <div className="pl-pick no-print">
      <label className="pl-find"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو در شرح یا شمارهٔ ردیف" aria-label="جستجوی ردیف فهرست‌بها" /></label>
      {!words.length && <div className="pl-works">{groups.map((g) => <div key={g}><b>{g}</b>{pick.works.filter((w) => w.group === g).map((w) => <button key={w.work} type="button" aria-pressed={work === w.work} onClick={() => setWork(work === w.work ? '' : w.work)}>{w.work}<i>{fa(w.rows.length)}</i></button>)}</div>)}</div>}
      {(words.length > 0 || work) && <ul className="pl-rows">{rows.slice(0, 60).map((a) => { const left = pick.left(a), has = chosen.includes(a.id); return (
        <li key={a.id}><button type="button" onClick={() => onPick(a)} disabled={has}><span><b>{a.title}</b><small><bdi>{a.itemNo}</bdi>{a.area && ` · ${a.area}`}</small></span><em>{has ? 'اضافه شد' : left == null ? a.unit : `مانده ${fa(left, 2)} ${a.unit}`}</em></button></li>) })}
        {rows.length === 0 && <li className="pl-empty">ردیفی با این مشخصات نیست. ردیف‌هایی که از صورتجلسه‌های دیگر شمرده می‌شوند اینجا نمی‌آیند.</li>}
        {rows.length > 60 && <li className="pl-empty">{fa(rows.length - 60)} ردیف دیگر؛ جستجو را دقیق‌تر کنید.</li>}</ul>}
    </div>
  )
}

/** under a chosen row: the surcharges of the contract that may hold for this work, each by its condition */
export function SurchargeTicks<L extends { key: string; activityId: string | null }>({ main, line, rows, pick, onAdd, onDrop }: { main: Activity; line: L; rows: L[]; pick: RowPick; onAdd: (a: Activity) => void; onDrop: (key: string) => void }) {
  const xs = pick.surchargesOf(main.id); if (!xs.length) return null
  return (
    <fieldset className="pl-ticks"><legend>اضافه‌بهای این ردیف؛ کدام شرط امروز برقرار بود؟</legend>
      {xs.map((s) => { const on = rows.find((r) => r.activityId === s.activity.id && r.key !== line.key); return <label key={s.activity.id}><input type="checkbox" checked={!!on} onChange={() => (on ? onDrop(on.key) : onAdd(s.activity))} /><span>{s.condition}{s.activity.surchargePct ? ` (${fa(s.activity.surchargePct, 1)}٪)` : ''}<small><bdi>{s.activity.itemNo}</bdi></small></span></label> })}
    </fieldset>
  )
}
