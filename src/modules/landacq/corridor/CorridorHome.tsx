import { useMemo } from 'react'
import { useLandStore, useLandAnalysis } from '../store/useLandStore'
import { NoRoute } from '../components/shared'
import { OutsideAlert } from '../components/OutsideAlert'
import { faNum, fmtDate, fmtLen, fmtMonth } from '../lib/fa'
import { diffDays } from '../lib/dates'
import { lateActions } from '../lib/kpis'
import { APPROVAL_STEPS, ROLE_LABEL } from '../lib/approval'
import type { ParcelTab } from '../components/ParcelDrawer'
import { activityName, leader, marchSpan, STANDING_LABEL, standingOf, todos, type Standing } from './corridorModel'
import { TONE } from './RoutePicture'

const WHO: Record<string, string> = { draft: 'پیمانکار؛ هنوز نفرستاده', submitted: 'مشاور؛ منتظر بررسی', consultant_approved: 'حقوقی کارفرما؛ منتظر گواهی', legal_attested: 'مدیر پروژه؛ منتظر تأیید نهایی', approved: 'تأیید نهایی شده' }
/** where a thing to do is done, inside the parcel's file */
const DOOR = (key: string): ParcelTab => (/^(stay|pay|price)/.test(key) ? 'finance' : 'workflow')

/** Under the picture, before anything is opened: when the contractor arrives against when the land is free, what to do today, and in whose hands the files are. */
export function CorridorHome({ onParcel }: { onParcel: (id: string, tab?: ParcelTab) => void }) {
  const data = useLandStore((s) => s.data), setTab = useLandStore((s) => s.setTab), selectCrossing = useLandStore((s) => s.selectCrossing)
  const { rows, stations, crossings, kpis, actions, settings, today } = useLandAnalysis()
  const startKm = data?.route?.startKm ?? 0
  const list = useMemo(() => todos({ rows, crossings, startKm, today }), [rows, crossings, startKm, today])
  if (!data?.route) return <div className="la-root cdr-page"><NoRoute /></div>
  const count = (k: string) => rows.filter((r) => r.parcel.approvalStatus === k).length, missing = data.caps?.missing ?? []
  const facts: [string, string, (() => void)?][] = [
    ['طول آزادشده', `${fmtLen(kpis.releasedKm)} از ${fmtLen(kpis.totalKm)} کیلومتر`], ['مراحل طی‌شده', `${faNum(kpis.progressPct)}٪`], ['در حال تحصیل', `${fmtLen(kpis.acquiringKm)} کیلومتر`], ['طول پرریسک', `${fmtLen(kpis.riskKm)} کیلومتر`],
    ['نقاط بحرانی', faNum(kpis.criticalCount), () => setTab('actions')], ['نقاط اختلاف', faNum(kpis.disputeCount)], ['مالکان', faNum(kpis.ownerCount)], [`نیاز اجرا در ${faNum(settings.horizonDays)} روز آینده`, `${faNum(kpis.impactingSoon)} زمین`, () => setTab('schedule')],
    ['مهلت قانونی گذشته', faNum(kpis.legalOverdue), () => setTab('actions')], ['اقدام عقب‌افتاده', faNum(lateActions(actions).length), () => setTab('actions')], ['ایستگاه‌های تملک‌شده', `${faNum(stations.filter((r) => r.released).length)} از ${faNum(stations.length)}`, () => setTab('stations')], ['عبورهای دارای مجوز', `${faNum(crossings.filter((x) => x.c.permitStatus === 'issued').length)} از ${faNum(crossings.length)}`, () => setTab('crossings')],
  ]
  return (
    <>
      <div className="cdr-low">
        <section><h2>پیمانکار کِی می‌رسد و زمین کِی آزاد می‌شود؟</h2><March onParcel={onParcel} /></section>
        <section><h2>امروز سراغ کدام زمین برویم؟</h2>
          {list.length ? <ul className="cdr-todo">{list.map((t, i) => <li key={t.key}><span><b>{t.title}</b><small>{t.note}</small></span><button type="button" className="cdr-btn" data-first={i === 0 || undefined} onClick={() => (t.crossingId ? (setTab('crossings'), selectCrossing(t.crossingId)) : onParcel(t.parcelId!, DOOR(t.key)))}>{t.label}</button></li>)}</ul> : <p>کار فوری یا عقب‌افتاده‌ای روی زمین‌های مسیر نیست.</p>}
        </section>
        <section><h2>پرونده‌ها دست کیست؟</h2>
          <dl className="cdr-hands">{[...APPROVAL_STEPS.map((s) => s.status), 'approved' as const].map((s) => <div key={s}><dt data-tone={s === 'approved' ? 'ok' : s === 'draft' || !count(s) ? undefined : 'wait'}>{faNum(count(s))}</dt><dd>{WHO[s]}</dd></div>)}</dl>
          {missing.length > 0 && <button type="button" className="cdr-btn" onClick={() => setTab('settings')}>{missing.map((r) => ROLE_LABEL[r]).join(' و ')} تعیین نشده است</button>}
          {!settings.budgetAmount && <button type="button" className="cdr-btn" onClick={() => setTab('finance')}>بودجهٔ تملک ثبت نشده است</button>}
        </section>
      </div>
      <dl className="cdr-facts">{facts.map(([k, v, go]) => <div key={k}><dt>{k}</dt><dd>{go ? <button type="button" onClick={go}>{v}</button> : v}</dd></div>)}</dl>
      <div className="la-root cdr-more"><OutsideAlert /></div>
    </>
  )
}

const W = 720, H = 262, X0 = 66, B = 232
/** Kilometre across, date upwards: the line is the contractor's first activity on its way, each block the day a parcel is expected to be free. */
function March({ onParcel }: { onParcel: (id: string, tab?: ParcelTab) => void }) {
  const data = useLandStore((s) => s.data)!, { rows, today } = useLandAnalysis()
  const act = leader(data.activities, today)?.activity ?? null, { t0, span, ticks } = marchSpan(rows, act, today), r = data.route!
  const x = (k: number) => X0 + (Math.max(0, Math.min(1, (k - r.startKm) / (r.totalKm || 1)))) * (W - X0 - 8), y = (d: string) => B - (diffDays(d, t0) / span) * (B - 10)
  if (!rows.length) return <p>هنوز قطعه‌ای ساخته نشده است.</p>
  const used = (['free', 'time', 'late', 'stuck'] as Standing[]).filter((s) => rows.some((a) => standingOf(a) === s || (s === 'time' && a.payRisk)))
  const line = act && act.kmEnd > act.kmStart ? { a: Math.max(act.kmStart, r.startKm), b: Math.min(act.kmEnd, r.startKm + r.totalKm) } : null, on = (k: number) => y(act!.startDate) + (y(act!.endDate) - y(act!.startDate)) * ((k - act!.kmStart) / (act!.kmEnd - act!.kmStart))
  return (
    <>
      <p>{act ? `خط روشن، روز رسیدن ${activityName(act)} به هر کیلومتر است. هر زمینی که بالاتر از آن ایستاده، دیر آزاد می‌شود.` : 'برنامهٔ پیمانکار هنوز ثبت نشده؛ فقط روز آزاد شدن زمین‌ها دیده می‌شود.'}</p>
      <svg className="cdr-march" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="روز رسیدن پیمانکار و روز آزاد شدن هر زمین، روی کیلومتر مسیر">
        {ticks.map((d) => <g key={d}><line x1={X0} x2={W - 8} y1={y(d)} y2={y(d)} className="cdr-grid" /><text x={X0 - 6} y={y(d) + 5} textAnchor="end">{fmtMonth(d)}</text></g>)}
        {rows.map((a) => {
          const p = a.parcel, left = x(p.kmStart), w = Math.max(1.4, x(p.kmEnd) - left - (rows.length > 90 ? 0.3 : 1)), s = standingOf(a), c = TONE[s], day = a.early.projectedRelease
          return (
            <g key={p.id} className="cdr-bar" onClick={() => onParcel(p.id)}>
              {a.stay ? <rect x={left} y={10} width={Math.max(3, w)} height={B - 10} fill={c} opacity={0.75} /> : a.released ? <rect x={left} y={B - 7} width={w} height={8} rx={1.5} fill={c} /> : <><rect x={left} y={y(day)} width={w} height={B - y(day)} fill={c} opacity={0.28} /><rect x={left} y={y(day) - 2} width={w} height={4.5} rx={1.2} fill={c} /></>}
              <title>{`${p.code}: ${a.stay ? 'متوقف با دستور دادگاه، تاریخ آزاد شدن معلوم نیست' : a.released ? STANDING_LABEL[s] : `آزاد ${fmtDate(day)}${a.early.needBy ? `، نیاز پیمانکار ${fmtDate(a.early.needBy)}` : ''}`}`}</title>
            </g>
          )
        })}
        {line && <line x1={x(line.a)} y1={on(line.a)} x2={x(line.b)} y2={on(line.b)} className="cdr-walk" />}
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => <text key={t} x={x(r.startKm + r.totalKm * t)} y={H - 8} textAnchor={t === 1 ? 'end' : 'middle'}>{faNum(+(r.startKm + r.totalKm * t).toFixed(1))}</text>)}
      </svg>
      <ul className="cdr-key">{used.map((s) => <li key={s}><i style={{ background: TONE[s] }} />{s === 'time' && rows.some((a) => a.payRisk) ? 'هنوز وقت دارد، یا پول مالک مانده' : STANDING_LABEL[s]}</li>)}</ul>
    </>
  )
}
