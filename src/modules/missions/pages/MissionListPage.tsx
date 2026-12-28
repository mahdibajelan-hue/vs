import { useMemo, useState } from 'react'
import { ArrowLeft, CalendarDays, ClipboardList, MapPin, Search } from 'lucide-react'
import { useMissionStore } from '../store/useMissionStore'
import { useNav } from '../nav'
import { missionStageTimes, nextStepFor, stepIndex, waitingOn } from '../lib/workflow'
import { faNum, shamsi, missionDays } from '../lib/fa'
import { Avatar, Card, EmptyState, Pill, StatusPill } from '../components/ui'
import { DeleteMissionButton } from '../components/DeleteMissionButton'
import { NewMissionButton } from '../components/NewMissionButton'
import { MissionTimeline } from '../components/MissionTimeline'
import { ExtraTimeline } from '../components/flow/ExtraTimeline'
import { requestTurn } from '../lib/requests'
import { MISSION_STATUS_LABEL, VISIT_TYPE_LABEL, type Mission, type MissionStatus } from '../types'

const FILTERS: { key: string; label: string; test: (m: Mission) => boolean }[] = [
  { key: 'all', label: 'همه', test: () => true },
  { key: 'active', label: 'جاری', test: (m) => ['ticket_request', 'ticketing', 'approved', 'debrief', 'pending_approval', 'report_review', 'ready_for_claim', 'revision_requested', 'returned'].includes(m.status) },
  { key: 'extra', label: 'بلیت برگشت، لغو، تمدید', test: (m) => !!m.openRequests?.length && !['cancelled', 'rejected'].includes(m.status) },
  { key: 'pending_approval', label: 'منتظر تأیید مجری طرح', test: (m) => m.status === 'pending_approval' },
  { key: 'ticketing', label: 'منتظر بلیت (اداری / پشتیبانی)', test: (m) => m.status === 'ticketing' || m.status === 'ticket_request' },
  { key: 'report_review', label: 'گزارش منتظر مجری طرح', test: (m) => m.status === 'report_review' },
  { key: 'incomplete', label: 'گزارش ناقص', test: (m) => m.status === 'debrief' || m.status === 'revision_requested' },
  { key: 'claim', label: 'کلیم منتظر امور اداری', test: (m) => m.status === 'ready_for_claim' },
  { key: 'done', label: 'تکمیل‌شده', test: (m) => m.status === 'claimed' },
  { key: 'draft', label: 'پیش‌نویس', test: (m) => m.status === 'draft' || m.status === 'returned' },
]

export function MissionListPage({ initialFilter }: { initialFilter?: string }) {
  const { go } = useNav()
  const portfolio = useMissionStore((s) => s.portfolio)
  const user = useMissionStore((s) => s.user)
  const filters = useMemo(() => [FILTERS[0], { key: 'mine', label: 'منتظر من', test: (m: Mission) => !!nextStepFor(m, user) }, ...FILTERS.slice(1)], [user])
  const [filter, setFilter] = useState(initialFilter === 'mine' || FILTERS.some((f) => f.key === initialFilter) ? (initialFilter as string) : 'all')
  const [q, setQ] = useState('')

  const missions = useMemo(() => portfolio?.missions ?? [], [portfolio])
  const shown = useMemo(() => {
    const f = filters.find((x) => x.key === filter) ?? filters[0]
    const needle = q.trim()
    return missions.filter((m) => f.test(m) && (!needle || [m.code, m.projectName, m.requesterName, m.destination].some((t) => t.includes(needle))))
  }, [missions, filters, filter, q])

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      {/* the request button sits right after the title (the reading start in RTL); search fills the rest of the row */}
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <div>
          <p className="ms-eyebrow mb-1">فهرست</p>
          <h1 className="text-[22px] font-black leading-9">مأموریت‌ها</h1>
        </div>
        <NewMissionButton />
        <div className="relative w-full sm:ms-auto sm:w-72">
          <Search size={15} className="ms-muted pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden />
          <input className="ms-input" style={{ paddingRight: 36 }} placeholder="جستجو: کد، پروژه، نام، مقصد…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="جستجو" />
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="فیلتر وضعیت">
        {filters.map((f) => {
          const n = missions.filter(f.test).length
          return (
            <button key={f.key} className={`ms-chip ${filter === f.key ? 'is-on' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label} <span className="ms-muted">{faNum(n)}</span>
            </button>
          )
        })}
      </div>

      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={ClipboardList} title="مأموریتی با این فیلتر پیدا نشد" text="فیلتر را عوض کنید یا درخواست مأموریت جدید ثبت کنید." action={<button className="ms-btn ms-btn-primary mt-2" onClick={() => go({ kind: 'form' })}>درخواست مأموریت</button>} />
        </Card>
      ) : (
        <ul className="ms-card">
          {shown.map((m) => {
            const next = nextStepFor(m, user)
            const idx = stepIndex(m.status)
            const st = missionStageTimes(m)
            const wait = st.currentDays
            return (
              <li key={m.id} className="ms-row">
                  <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:gap-6">
                    <button className="flex min-w-0 flex-1 items-start gap-3 text-right md:max-w-[46rem]" onClick={() => go({ kind: 'mission', id: m.id })}>
                      <Avatar name={m.requesterName} src={m.requesterAvatar} size={38} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <b className="text-[13.5px]">{m.projectName}</b>
                          <span className="ms-muted text-[11.5px]">{m.code}</span>
                          <StatusPill status={m.status as MissionStatus} />
                          {waitingOn(m) && <span className="ms-muted text-[11px]">منتظر: {waitingOn(m)}</span>}
                        </span>
                        <span className="ms-ink2 mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[12px] leading-6">
                          <span>{m.requesterName}</span>
                          <span className="inline-flex items-center gap-1"><MapPin size={12} aria-hidden />{m.destination || '—'}</span>
                          <span className="inline-flex items-center gap-1"><CalendarDays size={12} aria-hidden />{shamsi(m.startDate)} · {faNum(missionDays(m.startDate, m.endDate))} روز</span>
                          <span>{VISIT_TYPE_LABEL[m.visitType]}</span>
                        </span>
                        {idx >= 0 && <span className="mt-2.5 block"><MissionTimeline status={m.status as MissionStatus} compact durations={st.perStep} /></span>}
                        {(m.openRequests?.length ?? 0) > 0 && !['cancelled', 'rejected'].includes(m.status) && (
                          <span className="mt-2 flex flex-col gap-1.5">{m.openRequests!.map((r) => <ExtraTimeline key={r.id} r={r} signed={r.signed} compact
                            mine={!!user && !!requestTurn(r, r.signed, { isReq: m.requesterId === user.id, canApprove: (user.isManager || m.approverId === user.id) && (m.requesterId !== user.id || user.isAdmin), isAA: user.isAdminAffairs, isSup: !!user.isSupport, isAdmin: user.isAdmin })} />)}</span>
                        )}
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-2 md:w-72 md:gap-3">
                      {next ? (
                        <button className={`ms-btn ms-btn-sm ${next.tone === 'good' || next.tone === 'accent' ? 'ms-btn-primary' : ''}`} onClick={() => go(next.view)}>
                          {next.label} <ArrowLeft size={13} aria-hidden />
                        </button>
                      ) : (
                        <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => go({ kind: 'mission', id: m.id })}>جزئیات</button>
                      )}
                      {m.qualityScore != null && <Pill tone={m.qualityScore >= 75 ? 'good' : m.qualityScore >= 60 ? 'warn' : 'bad'} title="امتیاز کیفیت گزارش">کیفیت {faNum(Math.round(m.qualityScore))}</Pill>}
                      <DeleteMissionButton mission={m} compact />
                      {wait != null && (
                        <span className={`ms-wait ms-auto ${m.status !== 'draft' && wait >= 7 ? 'is-bad' : m.status !== 'draft' && wait >= 3 ? 'is-warn' : ''}`}
                          title={`در مرحلهٔ فعلی از ${shamsi(st.currentSince)}${waitingOn(m) ? ` · منتظر ${waitingOn(m)}` : ''}`}>
                          <b>{faNum(wait >= 1 ? Math.round(wait) : Math.floor(wait * 24))}</b>
                          <small>{wait >= 1 ? 'روز در این مرحله' : 'ساعت در این مرحله'}</small>
                        </span>
                      )}
                      </div>
                  </div>
              </li>
            )
          })}
        </ul>
      )}
      <p className="ms-muted text-[11px]">{MISSION_STATUS_LABEL.draft} و {MISSION_STATUS_LABEL.returned} فقط برای خود درخواست‌دهنده قابل ویرایش است. حذف مأموریت (مثلاً درخواست تکراری) فقط برای مجری طرح فعال است.</p>
    </div>
  )
}
