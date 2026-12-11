import { useEffect, useState } from 'react'
import { loadPlan } from '../../repo/planRepo'
import { stationIssues, stationLine } from '../../lib/stationReport'
import { ITEM_STATUS_LABEL, type PlanItem } from '../../lib/visitPlan'
import { faNum } from '../../lib/fa'
import { Card } from '../ui'

const TONE: Record<string, string> = { done: 'var(--ms-good)', partial: 'var(--ms-warn)', not_done: 'var(--ms-bad)', skipped: 'var(--ms-muted)', planned: 'var(--ms-muted)' }

/** For the executive reading the report: how the visit followed its plan, station by station. */
export function StationResults({ missionId }: { missionId: string }) {
  const [items, setItems] = useState<PlanItem[] | null>(null)
  useEffect(() => { loadPlan(missionId).then(setItems).catch(() => setItems([])) }, [missionId])
  if (!items?.length) return null
  const planned = items.filter((x) => !x.addedOnTrip), done = planned.filter((x) => x.status === 'done').length
  const issues = items.reduce((s, x) => s + (x.status === 'skipped' ? 0 : stationIssues(x).length), 0)
  return (
    <Card className="p-5">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-extrabold">برنامهٔ بازدید و نتیجهٔ ایستگاه‌ها</p>
          <p className="ms-muted text-[11.5px] leading-6">{faNum(done)} از {faNum(planned.length)} ایستگاه برنامه انجام شد{issues ? ` · ${faNum(issues)} مشکل` : ''}</p>
        </div>
        <p className="shrink-0 text-[24px] font-black leading-none">{faNum(planned.length ? Math.round((done / planned.length) * 100) : 0)}<span className="ms-muted text-[12px] font-medium">٪</span></p>
      </div>
      <ul className="mt-3 flex flex-col gap-2">
        {items.map((x) => (
          <li key={x.id} className="flex gap-2 text-[12px] leading-6">
            <span className="mt-2 h-2 w-2 shrink-0 rounded-full" style={{ background: TONE[x.status] }} title={ITEM_STATUS_LABEL[x.status]} />
            <span className={x.status === 'skipped' ? 'ms-muted line-through' : ''}>{faNum(stationLine(x))}{x.addedOnTrip ? ' · افزوده در سفر' : ''}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
