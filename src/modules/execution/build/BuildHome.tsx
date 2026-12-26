import { useMemo } from 'react'
import { EX_ROLE_LABEL_FA } from '../types'
import { fa, pct } from '../components/common'
import { useRoleDesk } from '../components/RoleDesk'
import { metricTotals } from '../lib/engine/aggregate'
import { cumulative, type DeviationDriver } from '../lib/progress'
import { jalaliText } from '../lib/periods'
import { workMoney } from '../lib/workMoney'
import type { ExecutionModel } from '../lib/useExecutionModel'
import type { ExTab } from '../ExecutionApp'
import type { Pace } from './buildModel'

const DOOR: Record<string, string> = { today: 'میز کار خط', ret: 'میز کار خط', inbox: 'کارتابل بررسی', welds: 'سرجوش‌ها', ncr: 'کنترل کیفیت', drivers: 'پیشرفت فیزیکی', look: 'برنامهٔ هفته', delay: 'تأخیرات', gaps: 'کسری‌ها' }
const LEVEL = { bad: 0, warn: 1, good: 2 }
const bn = (n: number) => fa(n / 1e9, Math.abs(n) < 1e10 ? 1 : 0)

/** Under the picture: which work the gap comes from, in whose hands today's work is, and whether this pace gets there; then the figures. */
export function BuildHome({ m, list, speed, plannedFinish, waitingFinish, onGo, onGap }: { m: ExecutionModel; list: (DeviationDriver & { share: number })[]; speed: Pace; plannedFinish: string | null; waitingFinish: boolean; onGo: (t: ExTab, s?: string) => void; onGap: () => void }) {
  const { shown, s } = useRoleDesk(m), money = useMemo(() => workMoney(m), [m])
  const metrics = useMemo(() => { const cum = cumulative(m.workReports, m.workLines, { until: m.today, mode: 'approved', employer: m.employer }); return metricTotals(m.activities.filter((a) => a.active && a.approval === 'approved').map((a) => ({ id: a.id, metric: a.metric, baseQty: m.baseOf(a), unit: a.unit })), cum).filter((x) => x.base > 0 && x.label !== 'qty').slice(0, 3) }, [m])
  // the shares of the gap are in the panel beside, so the desk does not say them again
  const tasks = shown.filter((t) => t.tone !== 'good' && t.key !== 'drivers').sort((a, b) => LEVEL[a.tone] - LEVEL[b.tone]).slice(0, 3)
  const top = Math.max(speed.need ?? 0, speed.crews ?? 0, speed.recent ?? 0) || 1, week = (v: number | null) => (v == null ? '—' : `${fa(v * 100, 2)}٪ در هفته`)
  const facts: [string, string, (() => void)?][] = [
    ...metrics.map((x): [string, string] => [x.label, `${fa(x.done)} ${x.unit === 'm' ? 'متر' : x.unit}، ${pct(x.pct, 0)}`]),
    ['ارزش کارکرد تأییدشده', `${bn(money.done)} میلیارد ریال${money.contract > 0 ? `، ${pct(money.done / money.contract, 1)}` : ''}`, () => onGo('reports', 'statement')], ['در انتظار تأیید', `${bn(money.pending)} میلیارد ریال`, () => onGo('review')],
    ['تمدید مستند زمان', `${fa(s.d.eot.days, 1)} روز`, () => onGo('reports', 'delays')], ['NCR باز', fa(s.openNcr.length), () => onGo('qc', 'qc')], ['کسری گزارش‌ها', fa(s.gaps.length), () => onGo('gaps')],
  ]
  return (
    <>
      <div className="sup-low">
        <section><h2>عقب‌ماندگی از کدام کار است؟</h2>
          {list.length ? <><p>سهم هر فعالیت از کل عقب‌ماندگی</p>
            <ul className="sup-fronts bld-drivers">{list.slice(0, 5).map((d) => <li key={d.activity.id}><b title={d.activity.title}>{d.activity.title}</b><u aria-hidden><i style={{ width: `${Math.max(3, (d.share / list[0].share) * 100)}%` }} /></u><em>{pct(d.share, 0)}</em></li>)}</ul>
            {list.length > 5 && <button type="button" className="sup-more" onClick={onGap}>هر {fa(list.length)} فعالیت عقب‌مانده</button>}</> : <p>هیچ فعالیتی از برنامه عقب نیست.</p>}
        </section>
        <section><h2>کار امروز دست کیست؟</h2>
          {tasks.length ? <ul className="sup-todo">{tasks.map((t, i) => <li key={t.key}><span><b>{t.title}</b><small>{t.detail}{` · ${t.roles.slice(0, 2).map((r) => EX_ROLE_LABEL_FA[r]).join('، ')}`}</small></span><button type="button" className="sup-btn" data-first={i === 0 || undefined} onClick={() => onGo(t.go[0], t.go[1])}>{DOOR[t.key]}</button></li>)}</ul> : <p>کار عقب‌افتاده‌ای برای نقش شما نیست.</p>}
        </section>
        <section><h2>با این سرعت می‌رسیم؟</h2>
          {speed.over && <p>تاریخ پایان برنامه گذشته است و کار هنوز تمام نشده.</p>}
          <ul className="bld-pace">
            {([['لازم برای پایان به‌موقع', speed.need, 'need'], ['توان اکیپ‌های فعلی', speed.crews, 'crews'], ['چهار هفتهٔ اخیر', speed.recent, 'recent']] as const).filter((x) => x[2] !== 'need' || !speed.over).map(([label, v, k]) => <li key={k} data-k={k}>{label}<em>{k === 'crews' && waitingFinish ? 'در حال محاسبه…' : week(v)}</em><u aria-hidden><i style={{ width: `${Math.min(100, ((v ?? 0) / top) * 100)}%` }} /></u></li>)}
          </ul>
          {plannedFinish && <p>پایان برنامه: {jalaliText(plannedFinish)}</p>}
        </section>
      </div>
      <dl className="sup-facts">{facts.map(([k, v, go]) => <div key={k}><dt>{k}</dt><dd>{go ? <button type="button" onClick={go}>{v}</button> : v}</dd></div>)}</dl>
    </>
  )
}
