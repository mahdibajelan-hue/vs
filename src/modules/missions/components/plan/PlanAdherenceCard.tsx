import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowLeftRight, CalendarCheck2, CircleSlash, Plus } from 'lucide-react'
import { loadPlanRows } from '../../repo/planRepo'
import { planAdherence, type PlanRow } from '../../lib/planInsights'
import { SEVERITY_LABEL, type Severity } from '../../lib/stationReport'
import { faNum } from '../../lib/fa'
import { Card, SectionHead } from '../ui'

const SEV_TONE: Record<Severity, string> = { low: 'var(--ms-muted)', medium: 'var(--ms-accent)', high: 'var(--ms-warn)', critical: 'var(--ms-bad)' }

/**
 * The managers' view of how visits follow their plans: how many planned stations were done, what was moved, dropped or
 * added on the trip and why, the problems found by severity, and the stations that keep showing problems (the next
 * templates to improve). Built from the station reports of the missions in view.
 */
export function PlanAdherenceCard({ missionIds }: { missionIds: string[] }) {
  const [rows, setRows] = useState<PlanRow[] | null>(null)
  const key = missionIds.join(',')
  useEffect(() => { let on = true; loadPlanRows(missionIds).then((r) => on && setRows(r)).catch(() => on && setRows([])); return () => { on = false } }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const a = useMemo(() => (rows ? planAdherence(rows) : null), [rows])
  if (!a || a.stations === 0) return null
  const sevTotal = Object.values(a.issues).reduce((s, n) => s + n, 0)
  return (
    <Card className="p-4">
      <SectionHead eyebrow="برنامهٔ بازدید" title="پایبندی به برنامه و یافته‌های ایستگاه‌ها" sub={`${faNum(a.missions)} مأموریت · ${faNum(a.stations)} ایستگاه`} />
      <div className="ms-pa-kpis">
        <div className="ms-pa-kpi is-main"><CalendarCheck2 size={18} aria-hidden /><b>{faNum(a.adherence)}٪</b><span>ایستگاه‌های برنامه انجام شد</span></div>
        <div className="ms-pa-kpi"><b>{faNum(a.partial + a.notDone)}</b><span>ناقص یا انجام نشد</span></div>
        <div className="ms-pa-kpi"><CircleSlash size={15} aria-hidden /><b>{faNum(a.skipped)}</b><span>حذف از برنامه</span></div>
        <div className="ms-pa-kpi"><ArrowLeftRight size={15} aria-hidden /><b>{faNum(a.moved)}</b><span>جابجا شد</span></div>
        <div className="ms-pa-kpi"><Plus size={15} aria-hidden /><b>{faNum(a.added)}</b><span>افزوده در سفر</span></div>
        <div className="ms-pa-kpi"><AlertTriangle size={15} aria-hidden /><b>{faNum(sevTotal)}</b><span>مشکل ثبت‌شده</span></div>
      </div>
      {sevTotal > 0 && (
        <div className="ms-pa-sev" aria-label="مشکلات به تفکیک شدت">
          {(['critical', 'high', 'medium', 'low'] as Severity[]).filter((s) => a.issues[s]).map((s) => (
            <span key={s} style={{ flexGrow: a.issues[s], ['--tone' as string]: SEV_TONE[s] }} title={`${SEVERITY_LABEL[s]}: ${faNum(a.issues[s])}`}>{SEVERITY_LABEL[s]} {faNum(a.issues[s])}</span>
          ))}
        </div>
      )}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-2 text-[12.5px] font-extrabold">ایستگاه‌هایی که بیشتر مشکل داشته‌اند</p>
          {a.hot.length ? (
            <ul className="flex flex-col gap-1.5">{a.hot.map((h) => (
              <li key={h.title} className="ms-pa-row"><span className="min-w-0 flex-1 truncate">{h.title}</span><span className="ms-muted text-[11px]">{faNum(h.missions)} مأموریت</span><b>{faNum(h.issues)} مشکل</b></li>
            ))}</ul>
          ) : <p className="ms-muted text-[12px]">هنوز مشکلی در گزارش ایستگاه‌ها ثبت نشده است.</p>}
          {a.hot.length > 0 && <p className="ms-muted mt-2 text-[11px] leading-6">ایستگاهی که در چند مأموریت مشکل داشته، نامزد پیگیری جدی یا افزودن مورد به چک‌لیست الگوست.</p>}
        </div>
        <div>
          <p className="mb-2 text-[12.5px] font-extrabold">چرا ایستگاه‌ها انجام نشد یا حذف شد</p>
          {a.reasons.length ? (
            <ul className="flex flex-col gap-1.5">{a.reasons.map((r) => (
              <li key={r.text} className="ms-pa-row"><span className="min-w-0 flex-1">{r.text}</span><b>{faNum(r.count)} بار</b></li>
            ))}</ul>
          ) : <p className="ms-muted text-[12px]">دلیلی ثبت نشده است.</p>}
        </div>
      </div>
      <p className="ms-muted mt-3 text-[11px] leading-6">مشکلات ایستگاه‌ها پس از ثبت گزارش نهایی در «یافته‌ها» می‌آیند و از همان‌جا به مدیریت Issue منتقل می‌شوند.</p>
    </Card>
  )
}
