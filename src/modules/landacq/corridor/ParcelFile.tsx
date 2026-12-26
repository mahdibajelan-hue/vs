import { useState } from 'react'
import { useLandStore } from '../store/useLandStore'
import type { Analysis } from '../lib/kpis'
import { faNum, fmtDate } from '../lib/fa'
import { parcelHeading } from '../lib/facilities'
import { LAND_TYPE_LABEL, OWNERSHIP_LABEL, STAGE_LABEL } from '../lib/labels'
import { ownerCountOf } from '../lib/scoring'
import { ApprovalStrip } from '../components/ApprovalStrip'
import { IssueButton } from '../components/IssueButton'
import { DeleteParcel, ParcelBody, type ParcelTab } from '../components/ParcelDrawer'
import { LevelBadge, StatusBadge } from '../components/ui'
import { reasonOf, standingOf, stepsOf } from './corridorModel'

const km = (n: number) => faNum(+n.toFixed(2))

/** A parcel's file on the page itself, under its place in the picture: where its steps stand, why it is held, whose turn it is — and then the same nine sections as ever. */
export function ParcelFile({ a, list, start, onParcel, onClose }: { a: Analysis; list: Analysis[]; start: ParcelTab; onParcel: (id: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<ParcelTab>(start), today = useLandStore((s) => s.today), p = a.parcel
  const { steps, next } = stepsOf(p, a.released), i = list.findIndex((x) => x.parcel.id === p.id), stand = standingOf(a), turn = next >= 0 ? steps[next] : null
  const facts: [string, string][] = [
    ['نوع زمین', LAND_TYPE_LABEL[p.landType]], ['مالکیت', OWNERSHIP_LABEL[p.ownershipClass]], ['مالکان', ownerCountOf(p) ? `${faNum(ownerCountOf(p))} نفر` : 'ثبت نشده'], ...(p.areaM2 ? [['مساحت', `${faNum(+(p.areaM2 / 1e4).toFixed(2))} هکتار`] as [string, string]] : []),
    ['پیمانکار می‌رسد', a.early.needBy ? fmtDate(a.early.needBy) : 'برنامه ندارد'], ['آزاد می‌شود', a.stay ? 'معلوم نیست' : a.released ? 'آزاد است' : fmtDate(a.early.projectedRelease)],
  ]
  return (
    <div className="cdr-file">
      <main>
        <div className="cdr-bar-top"><h2>{p.kind === 'station' ? parcelHeading(p) : <><bdi>{p.code}</bdi>، کیلومتر {km(p.kmStart)} تا {km(p.kmEnd)}</>}{p.title && p.kind !== 'station' && <small>{p.title}</small>}</h2>
          <span className="la-root cdr-badges">{a.status !== 'critical' && <StatusBadge status={a.status} payRisk={a.payRisk} />}<LevelBadge level={a.crit.level} score={a.crit.score} assessed={a.assessed} /></span>
          <span className="cdr-turn"><button type="button" className="cdr-btn" disabled={i <= 0} onClick={() => onParcel(list[i - 1].parcel.id)}>زمین قبلی</button><button type="button" className="cdr-btn" disabled={i < 0 || i >= list.length - 1} onClick={() => onParcel(list[i + 1].parcel.id)}>زمین بعدی</button></span></div>
        <dl className="cdr-info">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <ol className="cdr-steps">{steps.map((s, k) => {
          const done = s.status === 'done', now = k === next && !(a.released && !a.payRisk && p.acquisitionRoute !== 'art9'), late = !done && !!s.plannedDate && s.plannedDate < today
          return <li key={s.key} data-state={done ? 'done' : now ? (late || s.status === 'blocked' ? 'late' : 'now') : undefined}><b>{STAGE_LABEL[s.key]}</b><small>{done ? (s.actualDate ? fmtDate(s.actualDate) : 'انجام شد') : s.status === 'blocked' ? 'متوقف' : s.plannedDate ? (late ? `مهلت ${fmtDate(s.plannedDate)} گذشته` : `برنامه: ${fmtDate(s.plannedDate)}`) : now ? 'نوبت این مرحله' : ''}</small></li>
        })}</ol>
        <div className="la-root cdr-forms"><ParcelBody a={a} open={tab} onOpen={setTab} /></div>
      </main>
      <aside>
        <p className="cdr-why" data-tone={stand === 'free' ? 'ok' : stand === 'time' ? 'wait' : 'bad'}>{reasonOf(a, today)}</p>
        {turn && !(a.released && !a.payRisk && turn.key !== 'undertaking' && p.acquisitionRoute !== 'art9') && <button type="button" className="cdr-btn" data-first onClick={() => setTab('workflow')}>ثبت «{STAGE_LABEL[turn.key]}»</button>}
        <div className="la-root cdr-side"><IssueButton a={a} /><DeleteParcel a={a} onGone={onClose} /></div>
        <div className="la-root cdr-chain"><ApprovalStrip p={p} /></div>
      </aside>
    </div>
  )
}
