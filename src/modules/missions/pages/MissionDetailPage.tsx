import { useEffect, useState } from 'react'
import { ArrowRight, CalendarDays, Calculator, ClipboardList, History, MapPin, Pencil, Undo2 } from 'lucide-react'
import { useMissionStore } from '../store/useMissionStore'
import { useNav } from '../nav'
import { faNum, missionDays, shamsiLong, timeAgoFa } from '../lib/fa'
import { Avatar, Card, Pill, ScoreGauge, StatusPill } from '../components/ui'
import { DeleteMissionButton } from '../components/DeleteMissionButton'
import { TravelLog, previousStatus } from '../components/travel/TravelSection'
import { MissionFlow } from '../components/flow/MissionFlow'
import { useTravelStore } from '../store/useTravelStore'
import { EVENT_LABEL, MISSION_STATUS_LABEL, VISIT_TYPE_LABEL } from '../types'
import { PlanEditor } from '../components/plan/PlanEditor'
import { PlanCalendar } from '../components/plan/PlanCalendar'
import { BaleTripPanel } from '../components/plan/BaleTripPanel'

/**
 * The mission page is its document flow: a short header, the step bar (each step icon opens its paper to sign, return
 * or cancel) and, folded away, the history. Nothing else — the details live on the papers.
 */
/** statuses in which the visit plan is shown as the trip calendar */
const TRIP = ['approved', 'debrief', 'revision_requested', 'report_review', 'ready_for_claim', 'claimed']

export function MissionDetailPage({ id, open, focus, req }: { id: string; open?: number; focus?: 'plan'; req?: string }) {
  const { go } = useNav()
  const user = useMissionStore((s) => s.user)
  const bundle = useMissionStore((s) => s.bundle)
  const openMission = useMissionStore((s) => s.openMission)
  const transition = useMissionStore((s) => s.transition)
  const requests = useTravelStore((s) => (s.missionId === id ? s.data?.requests.length ?? 0 : 0))
  const companions = useTravelStore((s) => (s.missionId === id ? s.data?.participants ?? null : null))
  const [reason, setReason] = useState('')
  const [waive, setWaive] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // arriving from a Bale reminder: straight to the visit plan
  const ready = !!bundle && bundle.mission.id === id
  useEffect(() => {
    if (focus !== 'plan' || !ready) return
    const t = window.setTimeout(() => document.getElementById('ms-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 500)
    return () => window.clearTimeout(t)
  }, [focus, ready])

  useEffect(() => {
    openMission(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (!bundle || bundle.mission.id !== id) return null
  const { mission: m, events } = bundle
  const isReq = m.requesterId === user?.id
  const isMgr = !!user?.isManager || m.approverId === user?.id
  const isAA = !!user?.isAdminAffairs
  const isAdmin = !!user?.isAdmin
  const canSeeReport = isReq || isMgr || isAdmin
  const days = missionDays(m.startDate, m.endDate)
  const corrector = (isAdmin || isAA) && !['draft', 'cancelled', 'rejected'].includes(m.status)
  const prev = previousStatus(m, requests > 0)
  // the plan: the applicant while the request is open, the executive while approving, the team during the trip
  const trip = ['ticketing', 'approved', 'debrief', 'revision_requested'].includes(m.status)
  const isTeam = isReq || !!companions?.some((p) => p.userId === user?.id)
  // the claim without the report: the executive or Administrative Affairs, once the trip is over (not for one's own mission)
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' })
  // for his own mission only the executive (or the system admin) decides; Administrative Affairs never for their own
  const canWaive = (isReq ? !!user?.isManager || isAdmin : isMgr || isAA || isAdmin) && ['approved', 'debrief', 'revision_requested', 'report_review'].includes(m.status)
  const tripOver = m.endDate <= today
  const canPlan = isAdmin || (['draft', 'returned'].includes(m.status) && isReq) || (m.status === 'pending_approval' && isMgr) || (trip && (isTeam || m.approverId === user?.id))

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div>
        <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => go({ kind: 'list' })}><ArrowRight size={14} aria-hidden /> مأموریت‌ها</button>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <Avatar name={m.requesterName} src={m.requesterAvatar} size={44} />
            <div className="min-w-0">
              <p className="ms-muted text-[12px] font-bold">{m.code} · {m.requesterName}{m.requesterPosition ? ` · ${m.requesterPosition}` : ''}</p>
              <h1 className="text-[20px] font-black leading-9">{m.projectName}</h1>
              <div className="ms-ink2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] leading-7">
                <span className="inline-flex items-center gap-1.5"><MapPin size={13} aria-hidden />{m.destination || '—'}</span>
                <span className="inline-flex items-center gap-1.5"><CalendarDays size={13} aria-hidden />{shamsiLong(m.startDate)} تا {shamsiLong(m.endDate)} ({faNum(days)} روز)</span>
                <span>{VISIT_TYPE_LABEL[m.visitType]}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-2"><StatusPill status={m.status} />{m.approverName && <Pill>مجری طرح: {m.approverName}</Pill>}</div>
            </div>
          </div>
          <div className="flex items-start gap-3">
            {canSeeReport && m.qualityScore != null && <ScoreGauge value={m.qualityScore} size={76} label="کیفیت گزارش" />}
            <DeleteMissionButton mission={m} onDeleted={() => go({ kind: 'list' })} />
          </div>
        </div>

        {(m.managerComment || m.adminComment) && ['returned', 'revision_requested', 'rejected'].includes(m.status) && (
          <p className="mt-3 rounded-xl px-4 py-2.5 text-[12.5px] leading-7" style={{ background: 'color-mix(in srgb, var(--ms-warn) 13%, transparent)', border: '1px solid color-mix(in srgb, var(--ms-warn) 35%, transparent)' }}>
            <b>{m.managerComment ? 'نظر مجری طرح' : 'نظر امور اداری'}:</b> {m.managerComment || m.adminComment}
          </p>
        )}

        {m.reportWaivedAt && ['ready_for_claim', 'claimed'].includes(m.status) && (
          <p className="mt-3 rounded-xl px-4 py-2.5 text-[12.5px] leading-7" style={{ background: 'color-mix(in srgb, var(--ms-accent) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--ms-accent) 30%, transparent)' }}>
            <b>هزینه‌ها بدون گزارش مأموریت محاسبه می‌شود</b> — به تأیید {m.reportWaivedByName || 'مجری طرح / امور اداری'}{m.reportWaivedReason ? `؛ دلیل: ${m.reportWaivedReason}` : ''}
          </p>
        )}
        {canWaive && (
          <div className="mt-3 rounded-xl px-4 py-3" style={{ background: 'var(--ms-panel-2)' }}>
            {waive === null ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12.5px] leading-7"><b>محاسبهٔ هزینه‌ها بدون گزارش مأموریت</b><span className="ms-muted"> — با تأیید {isAA && !isMgr && !isReq ? 'امور اداری' : 'مجری طرح'}، مأموریت بدون ثبت گزارش به مرحلهٔ کلیم می‌رود و هزینه‌های افراد محاسبه و ثبت می‌شود.</span></p>
                <button className="ms-btn ms-btn-sm" disabled={!tripOver} title={tripOver ? undefined : 'پس از پایان سفر'} onClick={() => setWaive('')}><Calculator size={14} aria-hidden /> {tripOver ? 'محاسبهٔ هزینه بدون گزارش' : `پس از پایان سفر (${shamsiLong(m.endDate)})`}</button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <label className="text-[12.5px] font-bold" htmlFor="ms-waive">دلیل محاسبهٔ هزینه بدون گزارش (الزامی؛ در کلیم و تاریخچه ثبت می‌شود)</label>
                <input id="ms-waive" className="ms-input" value={waive} onChange={(e) => setWaive(e.target.value)} placeholder="مثلاً: مأموریت کوتاه هماهنگی؛ گزارش لازم نیست" />
                <div className="flex flex-wrap gap-2">
                  <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy || !waive.trim()} onClick={async () => {
                    if (!confirm('مأموریت بدون گزارش به مرحلهٔ کلیم برود و هزینه‌ها محاسبه شود؟')) return
                    setBusy(true); if (await transition('waive_report', waive.trim(), m.id)) setWaive(null); setBusy(false)
                  }}><Calculator size={14} aria-hidden /> تأیید و رفتن به کلیم هزینه‌ها</button>
                  <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => setWaive(null)}>انصراف</button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-5"><MissionFlow bundle={bundle} autoOpen={open} autoReq={req} who={{ isReq, isMgr, isAA, isSup: isAA || !!user?.isSupport, isAdmin, isExec: !!user?.isManager }} /></div>
      </Card>

      <details id="ms-plan" className="ms-card p-4" open={focus === 'plan' || ['pending_approval', 'ticketing', 'approved', 'debrief', 'revision_requested'].includes(m.status)}>
        <summary className="flex cursor-pointer items-center gap-2 text-[13px] font-extrabold"><ClipboardList size={15} aria-hidden /> برنامهٔ بازدید</summary>
        {/* once the trip is booked the agreed plan becomes a calendar: changes need a reason, results are marked on it */}
        <div className="mt-3">{TRIP.includes(m.status)
          ? <>
              <PlanCalendar missionId={m.id} start={m.startDate} end={m.endDate} editable={canPlan && ['approved', 'debrief', 'revision_requested'].includes(m.status)} />
              {['approved', 'debrief'].includes(m.status) && <BaleTripPanel missionId={m.id} />}
            </>
          : <PlanEditor missionId={m.id} discipline={m.discipline} visitType={m.visitType} start={m.startDate} end={m.endDate} editable={canPlan} />}</div>
      </details>

      <details className="ms-card p-4">
        <summary className="flex cursor-pointer items-center gap-2 text-[13px] font-extrabold"><History size={15} aria-hidden /> سوابق و تاریخچه{corrector ? ' · ابزار اصلاح' : ''}</summary>
        {corrector && (
          <div className="mt-3 flex flex-col gap-2 rounded-xl p-3" style={{ background: 'var(--ms-panel-2)' }}>
            <p className="text-[12px] font-bold">{isAdmin ? 'مدیر سامانه' : 'امور اداری'}: اصلاح اطلاعات سفر یا بازگشت یک مرحله (هر اصلاح در تاریخچه ثبت و امضاهای فرم‌های ارسال‌نشده باطل می‌شود)</p>
            <div className="flex flex-wrap items-center gap-2">
              {m.status !== 'claimed' && <button className="ms-btn ms-btn-sm" onClick={() => go({ kind: 'form', id: m.id })}><Pencil size={13} aria-hidden /> ویرایش اطلاعات سفر</button>}
              {prev && <>
                <input className="ms-input min-w-[14rem] flex-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={`دلیل بازگشت به «${MISSION_STATUS_LABEL[prev]}» (الزامی)`} aria-label="دلیل بازگشت به مرحلهٔ قبل" />
                <button className="ms-btn ms-btn-sm" disabled={busy || !reason.trim()} onClick={async () => { if (!confirm(`مأموریت به مرحلهٔ «${MISSION_STATUS_LABEL[prev]}» برگردد؟`)) return; setBusy(true); if (await transition('step_back', reason.trim(), m.id)) setReason(''); setBusy(false) }}><Undo2 size={13} aria-hidden /> بازگشت به مرحلهٔ قبل</button>
              </>}
            </div>
          </div>
        )}
        <ol className="mt-3 flex flex-col gap-3">
          {[...events].reverse().map((e) => (
            <li key={e.id} className="flex gap-3">
              <span className="mt-2 h-2 w-2 shrink-0 rounded-full" style={{ background: 'var(--ms-accent)' }} aria-hidden />
              <div>
                <p className="text-[12.5px] font-bold leading-7">{EVENT_LABEL[e.event] ?? e.event}</p>
                <p className="ms-muted text-[11px]">{e.actorName} · {timeAgoFa(e.createdAt)}</p>
                {e.comment && <p className="ms-ink2 text-[12px] leading-6">«{e.comment}»</p>}
              </div>
            </li>
          ))}
        </ol>
        <TravelLog missionId={id} />
      </details>
    </div>
  )
}
