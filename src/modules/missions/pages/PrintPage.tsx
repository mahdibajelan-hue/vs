import { useEffect } from 'react'
import { ArrowRight, Loader2, Printer } from 'lucide-react'
import { useMissionStore } from '../store/useMissionStore'
import { useTravelStore } from '../store/useTravelStore'
import { useNav } from '../nav'
import { CostItemsPaper, DOC_TITLE, TICKET_SLOTS, TicketRequestPaper, type SignControls } from '../components/travel/Papers'
import { signForm, unsignForm, type SignSlot } from '../repo/travelRepo'
import { useState } from 'react'
import { faNum } from '../lib/fa'
import { DIRECTION_LABEL } from '../lib/travel'
import { isExtra, requestTitle } from '../lib/requests'

/** Print preview of the two official A4 forms; only the paper is printed. A ticket form belongs to one ticket request. */
export function PrintPage({ id, doc, req: reqId }: { id: string; doc: 'cost' | 'ticket'; req?: string }) {
  const { go } = useNav()
  const bundle = useMissionStore((s) => s.bundle)
  const openMission = useMissionStore((s) => s.openMission)
  const travel = useTravelStore((s) => (s.missionId === id ? s.data : null))
  const load = useTravelStore((s) => s.load)
  const run = useTravelStore((s) => s.run)
  const error = useTravelStore((s) => s.error)
  const clearError = useTravelStore((s) => s.clearError)
  const user = useMissionStore((s) => s.user)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (bundle?.mission.id !== id) openMission(id)
    load(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const m = bundle?.mission.id === id ? bundle.mission : null
  const requests = (travel?.requests ?? []).filter((r) => r.status !== 'cancelled' || r.id === reqId)
  // the chosen request, else the one waiting for signatures, else the latest
  const req = doc === 'ticket' ? (requests.find((r) => r.id === reqId) ?? requests.find((r) => r.status === 'awaiting_signatures') ?? requests[requests.length - 1] ?? null) : null
  // a request that left for support is final: no more signing on it
  const signable = doc === 'cost' || !req || req.status === 'awaiting_signatures'
  // the same rules ms_sign_form applies on the server
  const ctl: SignControls | undefined = m && user && signable && !['cancelled', 'rejected'].includes(m.status) ? {
    busy,
    can: (slot: SignSlot) => (doc === 'ticket' && req && (!TICKET_SLOTS.includes(slot) || (isExtra(req) && slot === 'admin_affairs' && !['requester', 'manager'].every((s) => travel?.signatures.some((g) => g.requestId === req.id && g.slot === s))))) ? false
      : slot === 'requester' ? m.requesterId === user.id
      : slot === 'manager' ? (m.approverId === user.id || user.isManager) && (m.requesterId !== user.id || user.isAdmin)
      : slot === 'support' ? !!user.isSupport || user.isAdminAffairs
      : user.isAdminAffairs && (m.requesterId !== user.id || user.isAdmin),
    mine: (sg) => sg.userId === user.id || user.isAdmin || user.isAdminAffairs,
    onSign: async (slot) => { setBusy(true); await run(() => signForm(id, doc === 'cost' ? 'claim' : 'ticket', slot, req?.id)); setBusy(false) },
    onUnsign: async (sid) => { setBusy(true); await run(() => unsignForm(sid)); setBusy(false) },
  } : undefined
  return (
    <div className="flex flex-col gap-3">
      <div className="ms-no-print mx-auto flex w-full max-w-[210mm] flex-wrap items-center justify-between gap-2">
        <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => go({ kind: 'mission', id })}><ArrowRight size={14} aria-hidden /> بازگشت به مأموریت</button>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="فرم">
          {requests.length > 1 ? requests.map((r) => (
            <button key={r.id} role="tab" aria-selected={doc === 'ticket' && req?.id === r.id} className={`ms-chip ${doc === 'ticket' && req?.id === r.id ? 'is-on' : ''}`} onClick={() => go({ kind: 'print', id, doc: 'ticket', req: r.id })}>
              {isExtra(r) ? requestTitle(r) : <>فرم بلیت {faNum(r.seq)} ({r.directions.map((d) => DIRECTION_LABEL[d]).join(' و ')})</>}
            </button>
          )) : <button role="tab" aria-selected={doc === 'ticket'} className={`ms-chip ${doc === 'ticket' ? 'is-on' : ''}`} onClick={() => go({ kind: 'print', id, doc: 'ticket' })}>{DOC_TITLE.ticket}</button>}
          {m && ['ready_for_claim', 'claimed'].includes(m.status) && <button role="tab" aria-selected={doc === 'cost'} className={`ms-chip ${doc === 'cost' ? 'is-on' : ''}`} onClick={() => go({ kind: 'print', id, doc: 'cost' })}>{DOC_TITLE.claim}</button>}
        </div>
        <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={!m || !travel} onClick={() => window.print()}><Printer size={14} aria-hidden /> چاپ / ذخیرهٔ PDF</button>
      </div>
      {!m || !travel ? (
        <div className="flex h-64 items-center justify-center"><Loader2 className="animate-spin" style={{ color: 'var(--ms-accent)' }} aria-label="در حال بارگذاری" /></div>
      ) : (
        <>
          {error && <p role="alert" className="ms-no-print mx-auto flex w-full max-w-[210mm] items-center justify-between gap-2 rounded-xl px-4 py-3 text-[12.5px]" style={{ background: 'color-mix(in srgb, var(--ms-bad) 12%, transparent)' }}>{error}<button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={clearError}>بستن</button></p>}
          <p className="ms-no-print ms-muted mx-auto w-full max-w-[210mm] text-[11.5px] leading-6">
            امضا از امضای نمونهٔ ثبت‌شده در پروفیل هر کاربر درج می‌شود. {doc === 'ticket'
              ? req && !req.service ? 'دو امضا لازم است: ۱. متقاضی، ۲. مجری طرح.' : (req && req.status !== 'awaiting_signatures' ? 'این فرم برای پشتیبانی ارسال شده و دیگر امضا نمی‌شود.' : 'هر سه امضا لازم است: ۱. متقاضی، ۲. مجری طرح، ۳. امور اداری؛ سپس امور اداری فرم را برای پشتیبانی می‌فرستد. هر تغییر در مسافران یا مسیرها امضاها را باطل می‌کند.')
              : 'هر تغییر بعدی در مسافران، مسیرها، بلیت‌ها یا اقلام هزینه، امضاهای کلیم را باطل می‌کند تا دوباره امضا شود.'}
          </p>
          <div className="ms-a4-wrap">{doc === 'cost' ? <CostItemsPaper m={m} t={travel} ctl={ctl} /> : <TicketRequestPaper m={m} t={travel} ctl={ctl} req={req} />}</div>
        </>
      )}
    </div>
  )
}
