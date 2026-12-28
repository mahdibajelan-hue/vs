import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, FileSignature, Loader2, Pencil, Play, Plane, Printer, Repeat, Send, Trash2, Undo2, X } from 'lucide-react'
import { useNav } from '../../nav'
import { useMissionStore } from '../../store/useMissionStore'
import { useTravelStore } from '../../store/useTravelStore'
import { missionStageTimes, STEPS, stepIndex, waitingOn } from '../../lib/workflow'
import { durationText } from '../../lib/stageTimes'
import { calculateFor, DIRECTION_LABEL, isTicketed, missingTickets } from '../../lib/travel'
import { isExtra, requestOwner, requestTitle, requestTurn, TURN_LABEL } from '../../lib/requests'
import { claimAmounts, hasClaim } from '../../lib/claim'
import { faNum, shamsi } from '../../lib/fa'
import { tehranToday } from '../../lib/dailyLogs'
import { closeTicketRequest, issueTicketRequest, refundTickets, saveAllowance, signForm, signStep, type SignStep, type TicketRequest } from '../../repo/travelRepo'
import { NedaPointer } from '../../../../components/common/NedaPointer'
import type { MissionBundle, WorkflowAction } from '../../types'
import { MissionTimeline } from '../MissionTimeline'
import { Pill } from '../ui'
import { CostItemsPaper, TICKET_SLOTS, TicketRequestPaper } from '../travel/Papers'
import { TicketFiles, TicketsPanel } from '../travel/Tickets'
import { AllowancesPanel } from '../travel/Allowances'
import { DailyLogCard } from '../travel/DailyLogCard'
import { ReturnCard } from '../travel/TravelSection'
import { BoardingPasses } from '../travel/BoardingPass'
import { ChangeForm, RefundPanel, type Money } from '../travel/TripChange'
import { DocSheet } from './DocSheet'
import { ExtraTimeline } from './ExtraTimeline'
import { RequestPaper } from './RequestPaper'

type Who = { isReq: boolean; isMgr: boolean; isAA: boolean; isSup: boolean; isAdmin: boolean; /** holds the executive role (not only named approver) */ isExec?: boolean }
/** an action under the paper; `reason` asks for a reason first (returning, rejecting, cancelling) */
interface Act { key: string; label: string; icon: ReactNode; primary?: boolean; danger?: boolean; /** something above is still missing */ off?: boolean; reason?: string; run: (reason: string) => Promise<boolean> }

/** sheets beside the seven steps: a later form, the «change» form, the return ticket */
const EXTRA = 10, CHANGE = 11, RETURN = 12

/**
 * The mission as a flow of documents: the step bar is the page. Each step icon opens its paper (request form, ticket
 * form, tickets, report, claim) in a sheet, and the person whose turn it is signs, returns or cancels under the paper.
 */
export function MissionFlow({ bundle, who, autoOpen, autoReq }: { bundle: MissionBundle; who: Who; autoOpen?: number; /** arriving at one later form */ autoReq?: string }) {
  const { go } = useNav()
  const m = bundle.mission
  const transition = useMissionStore((s) => s.transition)
  const openMission = useMissionStore((s) => s.openMission)
  const t = useTravelStore((s) => (s.missionId === m.id ? s.data : null))
  const loadTravel = useTravelStore((s) => s.load)
  const run = useTravelStore((s) => s.run)
  const travelError = useTravelStore((s) => s.error)
  const clearTravelError = useTravelStore((s) => s.clearError)
  const missionError = useMissionStore((s) => s.error)
  const [open, setOpen] = useState<{ step: number; el: HTMLElement | null; req?: string } | null>(null)
  const [pending, setPending] = useState<Act | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  // right after support records the tickets: reopen the travel cards as a preview to check and send
  const [review, setReview] = useState<string | null>(null)
  const reopen = useRef<{ step: number; req?: string } | null>(null)
  const [money, setMoney] = useState<Money>({})
  useEffect(() => { loadTravel(m.id) }, [m.id, m.status, loadTravel])
  // arriving from the request form (or a link) with a document to show
  useEffect(() => { if (autoOpen != null) setOpen({ step: autoOpen, el: null }) }, [autoOpen, m.id])
  useEffect(() => { if (autoReq) setOpen({ step: EXTRA, el: null, req: autoReq }) }, [autoReq, m.id])

  const idx = stepIndex(m.status)
  const times = missionStageTimes(m, bundle.events.map((e) => ({ event: e.event, at: e.createdAt, to: (e.detail as { to?: string }).to ?? null })))
  const { isReq, isMgr, isAA, isSup, isAdmin } = who
  const canApprove = isMgr && (!isReq || isAdmin)
  // the claim of his own mission is signed by the executive too (Administrative Affairs still sign it last)
  const canApproveClaim = canApprove || (isReq && !!who.isExec)
  const canSeeReport = isReq || isMgr || isAdmin
  // the mission's own ticket form(s); every later form has its half timeline below
  const requests = (t?.requests ?? []).filter((r) => r.status !== 'cancelled' && !isExtra(r))
  const extras = (t?.requests ?? []).filter(isExtra)
  const viewer = { isReq, canApprove, isAA, isSup, isAdmin }
  const back = t?.legs.find((l) => l.direction === 'back')
  const travelling = ['approved', 'debrief', 'revision_requested'].includes(m.status)
  const slotsOf = (r: TicketRequest) => (t?.signatures ?? []).filter((s) => s.doc === 'ticket' && s.requestId === r.id).map((s) => s.slot)
  const sigOf = (r: TicketRequest, slot: string) => t?.signatures.find((s) => s.doc === 'ticket' && s.requestId === r.id && s.slot === slot)
  const myExtra = ['cancelled', 'rejected'].includes(m.status) ? undefined : extras.find((r) => requestTurn(r, slotsOf(r), viewer))
  /** the mission's ticket form, when it waits for this user's signature */
  const myRequest = requests.find((r) => r.status === 'awaiting_signatures' && (
    (isAA && !sigOf(r, 'admin_affairs') && TICKET_SLOTS.filter((s) => s !== 'admin_affairs').every((s) => sigOf(r, s))) ||
    (isReq && !sigOf(r, 'requester')) || (canApprove && !sigOf(r, 'manager'))))

  // ------------------------------------------------------------------------------------------ the user's next move
  const cta: { step: number; label: string; req?: string } | null =
    (m.status === 'draft' || m.status === 'returned') && isReq ? { step: 0, label: 'دیدن پیش‌نویس و امضا برای ارسال' }
      : m.status === 'pending_approval' && canApprove ? { step: 1, label: 'بررسی و امضای درخواست' }
        : myExtra ? { step: EXTRA, label: TURN_LABEL[requestTurn(myExtra, slotsOf(myExtra), viewer)!](myExtra), req: myExtra.id }
        : myRequest ? { step: 2, label: 'امضا و ارسال فرم بلیت برای پشتیبانی', req: myRequest.id }
          : m.status === 'ticketing' && isSup ? { step: 3, label: 'تهیه و ثبت بلیت / خودرو' }
            : ['approved', 'debrief', 'revision_requested'].includes(m.status) && isReq ? { step: 4, label: m.status === 'revision_requested' ? 'اصلاح گزارش بازدید' : 'گزارش شبانه و گزارش بازدید' }
              : m.status === 'report_review' && canApprove ? { step: 5, label: 'بررسی و امضای گزارش' }
                : m.status === 'ready_for_claim' && isReq && ['requester', 'calc', null, undefined].includes(m.claimStage) ? { step: 6, label: 'ثبت اقلام شخصی و امضای کلیم هزینه‌ها' }
                    : m.status === 'ready_for_claim' && canApproveClaim && m.claimStage === 'manager' ? { step: 6, label: 'بررسی و امضای کلیم' }
                      : m.status === 'ready_for_claim' && isAA && m.claimStage === 'admin_affairs' ? { step: 6, label: 'ثبت در سامانهٔ نیروی انسانی و امضای کلیم' } : null

  function openStep(step: number, el: HTMLElement | null, req?: string) {
    // the report has its own page (with the executive's decision); only those who may read it get there
    if (step === 5 && canSeeReport && bundle.report) { go({ kind: 'report', id: m.id }); return }
    setPending(null); setReason(''); setMoney({}); clearTravelError()
    setOpen({ step, el, req })
  }
  async function doRun(a: Act) {
    if (a.reason && !pending) { setPending(a); setReason(''); return }
    if (a.reason && !reason.trim()) return
    setBusy(true)
    const ok = await a.run(reason.trim())
    setBusy(false)
    if (ok) { setPending(null); setReason(''); await openMission(m.id); if (open?.step === EXTRA) refreshList(); const next = reopen.current; reopen.current = null; setOpen(next ? { ...next, el: null } : null) }
  }
  // the lists show the later forms too
  const refreshList = () => { void useMissionStore.getState().refreshPortfolio() }
  const act = (action: WorkflowAction) => (c: string) => transition(action, c, m.id)
  const sign = (step: SignStep, requestId?: string) => async (c: string) => {
    const ok = await run(() => signStep(m.id, step, c, requestId))
    return ok
  }

  // ------------------------------------------------------------------------------------------ the document of a step
  const extra = open?.step === EXTRA ? extras.find((r) => r.id === open.req) ?? null : null
  function doc(step: number): { title: string; sub?: string; body: ReactNode; acts: Act[]; print?: () => void } {
    if (step === EXTRA && extra) {
      const req = extra, signed = slotsOf(req), turn = requestTurn(req, signed, viewer)
      const acts: Act[] = []
      const legs = t ? t.legs.filter((l) => req.directions.includes(l.direction)) : []
      const booking = req.status === 'sent' && isSup && req.kind !== 'cancel'
      const gaps = t && booking ? missingTickets(legs, t.participants, t.tickets) : []
      const carGaps = booking ? legs.filter((l) => (l.transport === 'company_car' || l.transport === 'contractor_car') && !l.vehicle.supplier.trim()) : []
      const items = req.tickets.map((k) => ({ id: k.id, penalty: money[k.id]?.penalty ?? k.penalty, refund: money[k.id]?.refund ?? k.refund }))
      if (turn === 'sign') acts.push({ key: 'sign', label: 'امضا و ارسال برای مجری طرح', icon: <FileSignature size={15} />, primary: true, run: async () => run(() => signForm(m.id, 'ticket', 'requester', req.id)) })
      if (turn === 'approve') acts.push({ key: 'sign', label: req.service ? 'امضا و تأیید — ارسال به امور اداری' : 'امضا و تأیید تمدید', icon: <FileSignature size={15} />, primary: true, run: async () => run(() => signForm(m.id, 'ticket', 'manager', req.id)) })
      if (turn === 'send') acts.push({ key: 'send', label: 'امضا و ارسال برای پشتیبانی', icon: <Send size={15} />, primary: true, run: sign('send_tickets', req.id) })
      if (turn === 'issue' && req.kind === 'cancel') {
        const missing = items.some((i) => i.penalty == null)
        acts.push({ key: 'refund', label: missing ? 'ابتدا جریمهٔ هر بلیت را بنویسید' : 'بلیت باطل شد — ثبت و پایان', icon: <Check size={15} />, primary: true, off: missing, run: async () => run(() => refundTickets(req.id, items)) })
      } else if (turn === 'issue') {
        const missing = gaps.length > 0 || carGaps.length > 0
        acts.push({ key: 'issue', label: missing ? 'ابتدا بلیت / خودرو را ثبت کنید' : 'ثبت شد — پیش‌نمایش و ارسال کارت‌ها', icon: <Check size={15} />, primary: true, off: missing, run: async () => {
          const ok = await run(async () => { if (items.some((i) => money[i.id])) await refundTickets(req.id, items); await issueTicketRequest(req.id, '') })
          if (ok) { setReview(req.id); reopen.current = { step: EXTRA, req: req.id } }
          return ok
        } })
      }
      if (req.status === 'awaiting_signatures') {
        if ((turn === 'approve' || turn === 'send') && !(turn === 'send' && req.kind === 'extend')) acts.push({ key: 'refuse', label: 'نپذیرفتن', icon: <X size={14} />, danger: true, reason: 'دلیل نپذیرفتن', run: async (c) => run(() => closeTicketRequest(req.id, c)) })
        if (isReq && !(req.kind === 'extend' && signed.includes('manager'))) acts.push({ key: 'withdraw', label: 'پس گرفتن درخواست', icon: <Undo2 size={14} />, reason: 'دلیل پس گرفتن', run: async (c) => run(() => closeTicketRequest(req.id, c)) })
      }
      const owner = requestOwner(req, signed)
      const late = isSup && req.status === 'issued' && req.kind !== 'cancel' && req.tickets.some((k) => k.penalty == null)
      if (late) acts.push({ key: 'refund', label: 'ثبت جریمه و مبلغ برگشتی', icon: <Check size={15} />, run: async () => run(() => refundTickets(req.id, items)) })
      return {
        title: requestTitle(req), sub: `${m.code} · ${m.requesterName}${owner ? ` · منتظر ${turn ? 'شما' : owner}` : ''}`,
        print: () => go({ kind: 'print', id: m.id, doc: 'ticket', req: req.id }),
        body: (
          <div className="flex flex-col gap-4">
            <ExtraTimeline r={req} signed={signed} mine={!!turn} when={shamsi(req.createdAt)} />
            {req.status === 'cancelled' && <p className="ms-card p-4 text-[12.5px] leading-7"><b>{req.closedBy === m.requesterId ? 'متقاضی این درخواست را پس گرفت' : 'این درخواست پذیرفته نشد'}</b>{req.closeNote ? `: ${req.closeNote}` : ''}</p>}
            {((turn === 'issue' && (req.kind === 'cancel' || req.tickets.length > 0)) || late) && <RefundPanel req={req} value={Object.fromEntries(items.map((i) => [i.id, i]))} onChange={setMoney} />}
            {t && booking && (
              <div className="ms-card p-4">
                <p className="mb-3 text-[13px] font-extrabold">{req.kind === 'book' ? 'ثبت بلیت یا خودروی هر مسافر' : 'ثبت بلیت یا خودروی تازهٔ هر مسافر'}</p>
                <TicketsPanel legs={legs} participants={t.participants} tickets={t.tickets} canEdit />
              </div>
            )}
            {t && req.status === 'issued' && req.kind !== 'cancel' && legs.some((l) => t.tickets.some((k) => k.legId === l.id) || (l.transport && !isTicketed(l.transport) && l.transport !== 'personal_car')) && <BoardingPasses m={m} t={t} legs={legs} review={isSup && review === req.id ? req.directions : null} onSent={() => setReview(null)} />}
            {t && <div className="ms-a4-wrap"><TicketRequestPaper m={m} t={t} req={req} /></div>}
          </div>
        ),
        acts,
      }
    }
    if (step === CHANGE) return { title: 'لغو، تغییر یا تمدید', sub: `${m.code} · ${shamsi(m.startDate)} تا ${shamsi(m.endDate)}`, body: t ? <ChangeForm m={m} t={t} onDone={(id) => { refreshList(); setOpen({ step: EXTRA, el: null, req: id }) }} /> : null, acts: [] }
    if (step === RETURN) return { title: 'درخواست بلیت برگشت', sub: m.code, body: <ReturnCard missionId={m.id} estimate={back?.proposedDate ?? null} onDone={(id) => { refreshList(); setOpen(id ? { step: EXTRA, el: null, req: id } : null) }} />, acts: [] }
    if (step <= 1) {
      const acts: Act[] = []
      if ((m.status === 'draft' || m.status === 'returned') && isReq) {
        acts.push({ key: 'sign', label: 'امضا و ارسال برای مجری طرح', icon: <FileSignature size={15} />, primary: true, run: sign('submit') })
        acts.push({ key: 'edit', label: 'ویرایش درخواست', icon: <Pencil size={14} />, run: async () => { go({ kind: 'form', id: m.id }); return false } })
        acts.push({ key: 'cancel', label: 'لغو مأموریت', icon: <Trash2 size={14} />, danger: true, reason: 'دلیل لغو', run: act('cancel') })
      }
      if (m.status === 'pending_approval' && canApprove) {
        acts.push({ key: 'sign', label: 'امضا و تأیید — ارسال به امور اداری', icon: <FileSignature size={15} />, primary: true, run: sign('approve') })
        acts.push({ key: 'return', label: 'برگشت برای اصلاح', icon: <Undo2 size={14} />, reason: 'چه چیزی باید اصلاح شود؟', run: act('return_request') })
        acts.push({ key: 'reject', label: 'رد درخواست', icon: <X size={14} />, danger: true, reason: 'دلیل رد', run: act('reject_request') })
      }
      if (m.status === 'pending_approval' && isReq && !canApprove) acts.push({ key: 'cancel', label: 'پس‌گرفتن و لغو درخواست', icon: <Trash2 size={14} />, danger: true, reason: 'دلیل لغو', run: act('cancel') })
      return {
        title: 'فرم درخواست مأموریت اداری', sub: m.status === 'returned' && m.managerComment ? `نظر مجری طرح: ${m.managerComment}` : `${m.code} · ${m.requesterName}`,
        body: <RequestPaper m={m} objectives={bundle.objectives} t={t} />, acts,
      }
    }
    if (step === 2 || step === 3) {
      const req = requests.find((r) => r.id === open?.req) ?? (step === 2 ? requests.find((r) => r.status === 'awaiting_signatures') : requests.find((r) => r.status === 'sent')) ?? requests[requests.length - 1] ?? null
      const acts: Act[] = []
      const legs = t && req ? t.legs.filter((l) => req.directions.includes(l.direction)) : t?.legs ?? []
      if (req && req.status === 'awaiting_signatures') {
        if (isReq && !sigOf(req, 'requester')) acts.push({ key: 'sreq', label: 'امضای فرم (متقاضی)', icon: <FileSignature size={15} />, primary: true, run: async () => run(() => signForm(m.id, 'ticket', 'requester', req.id)) })
        if (canApprove && !sigOf(req, 'manager')) acts.push({ key: 'smgr', label: 'امضای فرم (مجری طرح)', icon: <FileSignature size={15} />, primary: !isReq, run: async () => run(() => signForm(m.id, 'ticket', 'manager', req.id)) })
        if (isAA) acts.push({ key: 'send', label: 'امضا و ارسال برای پشتیبانی', icon: <Send size={15} />, primary: true, run: sign('send_tickets', req.id) })
        if (isAA && req.seq === 1 && m.status === 'ticket_request') acts.push({ key: 'ret', label: 'برگشت به متقاضی', icon: <Undo2 size={14} />, reason: 'دلیل برگشت', run: act('return_ticket') })
      }
      const gaps = t && req ? missingTickets(legs, t.participants, t.tickets) : []
      const carGaps = legs.filter((l) => (l.transport === 'company_car' || l.transport === 'contractor_car') && !l.vehicle.supplier.trim())
      if (req && req.status === 'sent' && isSup) {
        acts.push({ key: 'issue', label: gaps.length || carGaps.length ? 'ابتدا بلیت / خودرو را ثبت کنید' : 'ثبت شد — پیش‌نمایش و ارسال کارت‌ها', icon: <Check size={15} />, primary: true, run: async () => {
          if (gaps.length || carGaps.length) return false
          const ok = await run(() => issueTicketRequest(req.id, ''))
          // nothing goes to Bale yet: support first checks the travel cards against the tickets, then sends greeting + cards
          if (ok) { setReview(req.id); reopen.current = { step: 3, req: req.id } }
          return ok
        } })
        if (req.seq === 1 && m.status === 'ticketing') acts.push({ key: 'ret', label: 'برگشت به متقاضی', icon: <Undo2 size={14} />, reason: 'دلیل برگشت', run: act('return_ticket') })
      }
      // missions from before the staged workflow: tickets straight from support
      const legacy = !req && m.status === 'ticketing' && isSup
      const issuedView = req ? req.status === 'issued' : !!t && t.tickets.length > 0 && m.status !== 'ticketing'
      if (legacy) acts.push({ key: 'issue', label: 'بلیت‌ها ثبت شد — اطلاع به متقاضی', icon: <Check size={15} />, primary: true, run: act('issue_ticket') })
      return {
        title: step === 2 ? 'فرم درخواست تهیهٔ بلیت' : issuedView ? 'کارت‌های سفر' : 'تهیهٔ بلیت و خودرو',
        sub: req ? `فرم ${faNum(req.seq)} — ${req.directions.map((d) => DIRECTION_LABEL[d]).join(' و ')}` : undefined,
        print: () => go({ kind: 'print', id: m.id, doc: 'ticket', req: req?.id }),
        body: (
          <div className="flex flex-col gap-4">
            {requests.length > 1 && !(step === 3 && issuedView) && (
              <div className="flex flex-wrap gap-1.5">{requests.map((r) => <button key={r.id} className={`ms-chip ${r.id === req?.id ? 'is-on' : ''}`} onClick={() => setOpen({ step, el: open?.el ?? null, req: r.id })}>فرم {faNum(r.seq)} ({r.directions.map((d) => DIRECTION_LABEL[d]).join(' و ')})</button>)}</div>
            )}
            {/* once booked, the travel step is the travel cards only; the ticket form step keeps its paper */}
            {t && step === 3 && issuedView && <BoardingPasses m={m} t={t} legs={req ? t.legs.filter((l) => t.requests.some((r) => r.status === 'issued' && r.kind !== 'cancel' && r.directions.includes(l.direction))) : legs} review={isSup && !!review && review === req?.id ? req.directions : null} onSent={() => setReview(null)} />}
            {t && step === 3 && issuedView && <TicketFiles legs={legs} participants={t.participants} tickets={t.tickets} canAttach={isAdmin ? !['cancelled', 'rejected'].includes(m.status) : isSup && ['ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim'].includes(m.status)} />}
            {t && step === 3 && !issuedView && ((isSup && (req?.status === 'sent' || legacy)) || isAdmin) && (
              <div className="ms-card p-4">
                <p className="mb-3 text-[13px] font-extrabold">ثبت بلیت یا خودروی هر مسافر</p>
                <TicketsPanel legs={legs} participants={t.participants} tickets={t.tickets} canEdit />
                {(gaps.length > 0 || carGaps.length > 0) && <p className="mt-3 text-[12px] leading-7" style={{ color: 'var(--ms-warn)' }}>{[gaps.length ? `بلیت ثبت نشده: ${gaps.map((g) => `${DIRECTION_LABEL[g.leg.direction]} (${g.people.map((p) => p.fullName).join('، ')})`).join('؛ ')}` : '', carGaps.length ? `شرکت تأمین‌کنندهٔ خودروی ${carGaps.map((l) => DIRECTION_LABEL[l.direction]).join(' و ')}` : ''].filter(Boolean).join(' · ')}</p>}
              </div>
            )}
            {t && !(step === 3 && issuedView) && <div className="ms-a4-wrap"><TicketRequestPaper m={m} t={t} req={req} /></div>}
          </div>
        ),
        acts,
      }
    }
    if (step === 4 || step === 5) {
      const acts: Act[] = []
      if (isReq && ['approved', 'debrief', 'revision_requested'].includes(m.status)) acts.push({ key: 'report', label: m.status === 'approved' ? 'شروع گزارش بازدید' : 'ادامهٔ گزارش بازدید', icon: <Play size={15} />, primary: true, run: async () => { go({ kind: 'interview', id: m.id }); return false } })
      if (canSeeReport && bundle.report) acts.push({ key: 'view', label: 'دیدن گزارش', icon: <Printer size={14} />, run: async () => { go({ kind: 'report', id: m.id }); return false } })
      return {
        title: 'بازدید و گزارش', sub: `${shamsi(m.startDate)} تا ${shamsi(m.endDate)}`,
        body: (
          <div className="flex flex-col gap-4">
            {!canSeeReport && <p className="ms-card p-4 text-[12.5px] leading-7">گزارش بازدید فقط برای متقاضی و مجری طرح قابل مشاهده است.</p>}
            {isReq && back?.deferred && ['approved', 'debrief', 'revision_requested'].includes(m.status) && <ReturnCard missionId={m.id} estimate={back.proposedDate} />}
            {canSeeReport && (isReq ? ['approved', 'debrief', 'revision_requested'].includes(m.status) && tehranToday() >= m.startDate : (t?.dailyLogs.length ?? 0) > 0) && <DailyLogCard m={m} canWrite={isReq} />}
            {canSeeReport && !isReq && !bundle.report && <p className="ms-card p-4 text-[12.5px] leading-7">گزارش هنوز ثبت نشده است.</p>}
          </div>
        ),
        acts,
      }
    }
    // step 6: the claim — the applicant enters the items paid personally and signs; the executive signs (or returns it);
    // Administrative Affairs enter it in the HR system and sign it for payment (or return it to the applicant)
    const acts: Act[] = []
    const stage = m.status === 'ready_for_claim' ? (m.claimStage === 'calc' ? 'requester' : m.claimStage ?? 'requester') : null
    if (stage === 'requester' && isReq && t) {
      acts.push({
        key: 'sign', label: 'امضا و ارسال کلیم برای مجری طرح', icon: <FileSignature size={15} />, primary: true,
        run: async (c) => run(async () => {
          // every staff traveller's row is (re)saved with its amounts at today's rates, so the claim keeps its money
          for (const p of t.participants.filter(hasClaim)) {
            const row = t.allowances.find((a) => a.participantId === p.id)
            const r = calculateFor(t.legs, t.tickets, p.id, t.rules)
            if ('error' in r && !row) throw new Error(`${p.fullName}: ${r.error}`)
            const computed = row?.computed ?? ('error' in r ? null : r.counts)!
            const final = row?.final ?? computed
            const amounts = claimAmounts({ counts: final, lodgingType: row?.lodgingType ?? null, legs: t.legs, tickets: t.tickets, participantId: p.id, startDate: m.startDate, years: t.rates, invoice: row?.lodgingInvoice, homeTown: row?.homeTown, homeKm: row?.homeKm })
            await saveAllowance({
              missionId: m.id, participantId: p.id, computed, final, lodgingType: row?.lodgingType ?? null, reason: row?.reason ?? '',
              explanation: row?.explanation ?? ('error' in r ? {} : { start: r.start, end: r.end, hours: r.hours, lines: r.lines, rules: t.rules }), amounts,
            })
          }
          await signStep(m.id, 'claim_requester', c)
        }),
      })
    }
    if (stage === 'manager' && canApproveClaim) {
      acts.push({ key: 'sign', label: 'امضا و تأیید کلیم (مجری طرح)', icon: <FileSignature size={15} />, primary: true, run: sign('claim_manager') })
      acts.push({ key: 'return', label: 'برگشت به متقاضی', icon: <Undo2 size={14} />, reason: 'چه چیزی باید اصلاح شود؟', run: sign('claim_return') })
    }
    if (stage === 'admin_affairs' && isAA) {
      acts.push({ key: 'sign', label: 'در سامانهٔ جامع نیروی انسانی ثبت شد — امضا و ارسال برای پرداخت', icon: <FileSignature size={15} />, primary: true, run: sign('approve_claim') })
      acts.push({ key: 'return', label: 'برگشت به متقاضی برای اصلاح', icon: <Undo2 size={14} />, reason: 'چه چیزی باید اصلاح شود؟', run: sign('claim_return') })
    }
    if (stage && isAA) acts.push({ key: 'back', label: 'برگشت به مرحلهٔ قبل (گزارش)', icon: <Undo2 size={14} />, reason: 'دلیل برگشت', run: act('step_back') })
    const STAGE_TEXT: Record<string, string> = {
      requester: 'متقاضی اقلامی را که خودش پرداخت کرده (شخصی) ثبت و کلیم را امضا می‌کند.',
      manager: 'متقاضی اقلام شخصی را ثبت و امضا کرد؛ منتظر امضای مجری طرح.',
      admin_affairs: 'متقاضی و مجری طرح امضا کردند؛ امور اداری پس از ثبت در سامانهٔ جامع نیروی انسانی امضا و برای پرداخت ارسال می‌کند.',
    }
    return {
      title: 'کلیم هزینه‌های مأموریت اداری', sub: m.claimedAt ? `تأیید ${shamsi(m.claimedAt)}` : undefined, print: () => go({ kind: 'print', id: m.id, doc: 'cost' }),
      body: t ? (
        <div className="flex flex-col gap-4">
          {stage && <ClaimStages stage={stage} text={STAGE_TEXT[stage]} returned={stage === 'requester' ? m.adminComment : ''} />}
          {stage === 'requester' && isReq && (
            <div className="ms-card p-4">
              <p className="mb-1 text-[13px] font-extrabold">اقلام شخصی هر مسافر</p>
              <p className="ms-muted mb-3 text-[11.5px] leading-6">سیستم تعداد وعده‌ها و شب‌های اسکان مأموریت را شمرده است. در ردیف «شخصی» تعدادی را بنویسید که خودتان (یا همکار همراهتان) پرداخت کرده‌اید؛ آنچه کارفرما یا شرکت تأمین کرده پرداخت نمی‌شود. نوع اسکان را هم انتخاب کنید. هر تغییر خودکار ذخیره می‌شود؛ سپس پایین فرم «امضا و ارسال کلیم برای مجری طرح» را بزنید.</p>
              <AllowancesPanel missionId={m.id} legs={t.legs} participants={t.participants} tickets={t.tickets} rows={t.allowances} rules={t.rules} canEdit startDate={m.startDate} rates={t.rates} />
            </div>
          )}
          <div className="ms-a4-wrap"><CostItemsPaper m={m} t={t} /></div>
        </div>
      ) : null,
      acts,
    }
  }

  // a later form that is not (or not yet) in the mission's data opens nothing
  const d = open && (open.step !== EXTRA || extra) ? doc(open.step) : null
  const err = travelError || missionError
  return (
    <>
      {idx >= 0 && <MissionTimeline status={m.status} durations={times.perStep} onOpen={(i, el) => openStep(i, el)} active={open?.step ?? null} skipped={m.reportWaivedAt ? [4, 5] : []} />}
      {extras.length > 0 && (
        <div className="ms-xt-list" role="group" aria-label="درخواست‌های پس از تهیهٔ بلیت">
          {extras.map((r) => <ExtraTimeline key={r.id} r={r} signed={slotsOf(r)} mine={!['cancelled', 'rejected'].includes(m.status) && !!requestTurn(r, slotsOf(r), viewer)} active={open?.req === r.id} when={shamsi(r.createdAt)} onOpen={(el) => openStep(EXTRA, el, r.id)} />)}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {cta ? (
          <button className="ms-btn ms-btn-primary" onClick={(e) => openStep(cta.step, e.currentTarget, cta.req)}><FileSignature size={15} aria-hidden /> {cta.label}</button>
        ) : waitingOn(m) ? <Pill tone="warn">منتظر: {waitingOn(m)}</Pill> : null}
        {isReq && travelling && back?.deferred && <button className="ms-btn" onClick={(e) => openStep(RETURN, e.currentTarget)}><Plane size={15} aria-hidden /> درخواست بلیت برگشت</button>}
        {(isReq || isAA || isAdmin) && travelling && t && <button className="ms-btn" onClick={(e) => openStep(CHANGE, e.currentTarget)}><Repeat size={15} aria-hidden /> لغو یا تغییر بلیت، تمدید مأموریت</button>}
        {times.currentDays != null && <span className="ms-muted text-[12px]">{durationText(times.currentDays)} در مرحلهٔ «{STEPS[Math.min(idx, STEPS.length - 1)]}»</span>}
        <span className="ms-muted text-[11.5px]">برای دیدن فرم هر مرحله روی آیکون آن بزنید.</span>
      </div>
      {isReq && !['draft', 'cancelled', 'rejected', 'claimed'].includes(m.status) && <div className="mt-3"><NedaPointer compact what="کارت سفر و اطلاعات بلیت" /></div>}

      {open && d && (
        <DocSheet origin={open.el} title={d.title} sub={d.sub} onClose={() => setOpen(null)}
          tools={d.print && <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={d.print}><Printer size={14} aria-hidden /> چاپ</button>}
          bar={(d.acts.length > 0 || err) ? (
            <>
              {err && <p role="alert" className="text-[12px]" style={{ color: 'var(--ms-bad)' }}>{err}</p>}
              {pending && (
                <label className="flex flex-col gap-1 text-[12px] font-bold">
                  {pending.reason} (الزامی؛ برای متقاضی نمایش داده می‌شود)
                  <textarea className="ms-textarea" style={{ minHeight: 60 }} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
              )}
              <div className="acts">
                {pending ? (
                  <>
                    <button className={`ms-btn ${pending.danger ? 'ms-btn-danger' : 'ms-btn-primary'}`} disabled={busy || !reason.trim()} onClick={() => doRun(pending)}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : pending.icon} تأیید: {pending.label}</button>
                    <button className="ms-btn ms-btn-ghost" disabled={busy} onClick={() => setPending(null)}>انصراف</button>
                  </>
                ) : d.acts.map((a) => (
                  <button key={a.key} className={`ms-btn ${a.primary ? 'ms-btn-primary' : a.danger ? 'ms-btn-danger' : ''}`} disabled={busy || a.off} onClick={() => doRun(a)}>
                    {busy && a.primary ? <Loader2 size={15} className="animate-spin" aria-hidden /> : a.icon} {a.label}
                  </button>
                ))}
                {!pending && d.acts.some((a) => a.key === 'sign' || a.key === 'send') && <span className="ms-muted text-[11px]">امضای نمونهٔ ثبت‌شده در پروفیل شما روی فرم درج می‌شود.</span>}
              </div>
            </>
          ) : undefined}>
          {open.step <= 1 ? <div className="ms-a4-wrap">{d.body}</div> : d.body}
        </DocSheet>
      )}
    </>
  )
}

/** where the claim is in its round */
function ClaimStages({ stage, text, returned }: { stage: string; text: string; returned?: string }) {
  const steps: [string, string][] = [['requester', 'ثبت و امضای متقاضی'], ['manager', 'تأیید مجری طرح'], ['admin_affairs', 'ثبت و امضای امور اداری'], ['paid', 'ارسال برای پرداخت']]
  const at = steps.findIndex(([k]) => k === stage)
  return (
    <div className="ms-card p-4">
      <ol className="ms-claim-steps" aria-label="مراحل تأیید کلیم">
        {steps.map(([k, label], i) => <li key={k} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} aria-current={i === at ? 'step' : undefined}>{label}</li>)}
      </ol>
      <p className="ms-ink2 mt-2 text-[12px] leading-6">{text}</p>
      {returned && <p className="mt-1 text-[12px] leading-6" style={{ color: 'var(--ms-warn)' }}>برگشت خورده: {returned}</p>}
    </div>
  )
}
