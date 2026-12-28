import { useEffect, useState } from 'react'
import { CalendarClock, Check, FileSignature, Pencil, Plane, Printer, Send, Undo2, Wrench } from 'lucide-react'
import { JalaliDateInput } from '../../platform'
import { useNav } from '../../nav'
import { useMissionStore } from '../../store/useMissionStore'
import { NONE, useTravelStore } from '../../store/useTravelStore'
import { faNum, shamsi, timeAgoFa } from '../../lib/fa'
import { DIRECTION_LABEL, missingTickets, type Transport } from '../../lib/travel'
import { issueTicketRequest, requestReturn, sendTicketRequest, signForm, type FormSignature, type TicketRequest } from '../../repo/travelRepo'
import { MISSION_STATUS_LABEL, type Mission, type MissionStatus, type WorkflowAction } from '../../types'
import { Card, Field, Pill, SectionHead } from '../ui'
import { LegLine } from './Legs'
import { TicketsPanel } from './Tickets'
import { AllowancesPanel } from './Allowances'
import { TICKET_SLOTS } from './Papers'
import { TimeInput, TransportCards } from './inputs'

const CLAIM_STAGE: MissionStatus[] = ['ready_for_claim', 'claimed']
const SLOT_LABEL = { requester: 'متقاضی', manager: 'مجری طرح', admin_affairs: 'امور اداری', support: 'پشتیبانی' } as const
const REQ_STATUS: Record<TicketRequest['status'], [string, 'warn' | 'info' | 'good' | 'neutral']> = {
  awaiting_signatures: ['در انتظار امضا', 'warn'], sent: ['نزد پشتیبانی', 'info'], issued: ['تهیه شد', 'good'], cancelled: ['لغوشده', 'neutral'],
}

/** one workflow step back (the same mapping as ms_transition('step_back')) */
export function previousStatus(m: Mission, hasRequest = false): MissionStatus | null {
  const map: Partial<Record<MissionStatus, MissionStatus>> = {
    pending_approval: 'returned', ticket_request: 'pending_approval', ticketing: hasRequest ? 'ticket_request' : 'pending_approval',
    approved: hasRequest || m.needsTicket ? 'ticketing' : 'pending_approval', debrief: 'approved',
    report_review: 'debrief', revision_requested: 'report_review', ready_for_claim: 'report_review', claimed: 'ready_for_claim',
  }
  return map[m.status] ?? null
}

/** Route, travellers, the ticket requests (signatures → support → booked), the open return and, after the report, the claim. */
export function TravelSection({ m, isReq, isMgr, isAA, isSup, isAdmin, busy, comment, setComment, act }: {
  m: Mission; isReq: boolean; isMgr: boolean; isAA: boolean; isSup: boolean; isAdmin: boolean; busy: boolean; comment: string; setComment: (v: string) => void
  act: (action: WorkflowAction, c?: string, data?: Record<string, unknown>) => Promise<boolean>
}) {
  const { go } = useNav()
  const data = useTravelStore((s) => (s.missionId === m.id ? s.data : null))
  const load = useTravelStore((s) => s.load)
  const error = useTravelStore((s) => s.error)
  const clearError = useTravelStore((s) => s.clearError)
  useEffect(() => { load(m.id) }, [m.id, m.status, load])
  if (!data) return null

  const { legs, participants, tickets, allowances, rules, requests } = data
  const live = requests.filter((r) => r.status !== 'cancelled')
  const corrector = (isAdmin || isAA) && !['draft', 'cancelled', 'rejected'].includes(m.status)
  const prev = previousStatus(m, live.length > 0)
  const back = legs.find((l) => l.direction === 'back')
  const returnOpen = !!back?.deferred && ['approved', 'debrief', 'revision_requested'].includes(m.status)
  // missions from before the staged workflow: tickets straight from support, without a request form
  const legacyTicketing = m.status === 'ticketing' && live.length === 0
  const legacyTickets = live.length === 0 && legs.length > 0 && (legacyTicketing || tickets.length > 0)

  return (
    <>
      {error && <p role="alert" className="flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-[12.5px]" style={{ background: 'color-mix(in srgb, var(--ms-bad) 12%, transparent)' }}>{error}<button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={clearError}>بستن</button></p>}

      <Card className="p-5">
        <SectionHead eyebrow="سفر" title="مسافران و مسیر" action={
          <span className="flex flex-wrap gap-1.5">
            {(live.length > 0 || legacyTickets) && <button className="ms-btn ms-btn-sm" onClick={() => go({ kind: 'print', id: m.id, doc: 'ticket' })}><Printer size={13} aria-hidden /> فرم درخواست بلیت</button>}
            {CLAIM_STAGE.includes(m.status) && <button className="ms-btn ms-btn-sm" onClick={() => go({ kind: 'print', id: m.id, doc: 'cost' })}><Printer size={13} aria-hidden /> کلیم هزینه‌های مأموریت اداری</button>}
          </span>
        } />
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="ms-muted mb-1 text-[11px] font-bold">مسافران ({faNum(participants.length)})</p>
            <ul className="flex flex-col gap-1 text-[12.5px]">
              {participants.map((p) => <li key={p.id}><b>{p.fullName || '—'}</b> <span className="ms-muted">{p.role === 'requester' ? '· متقاضی' : '· همراه'}{p.position ? ` · ${p.position}` : ''}{p.personnelCode ? ` · کد پرسنلی ${faNum(p.personnelCode)}` : ''}</span></li>)}
            </ul>
          </div>
          <div>
            <p className="ms-muted mb-1 text-[11px] font-bold">مسیرها</p>
            {legs.length ? <ul className="flex flex-col gap-1 text-[12.5px]">{legs.map((l) => <li key={l.id}><LegLine l={l} /></li>)}</ul> : <p className="ms-muted text-[12.5px]">مسیری ثبت نشده است.</p>}
          </div>
        </div>
        {isReq && ['draft', 'returned'].includes(m.status) && <button className="ms-btn ms-btn-sm mt-3" onClick={() => go({ kind: 'form', id: m.id })}><Pencil size={13} aria-hidden /> ویرایش در فرم درخواست</button>}
      </Card>

      {live.map((r) => (
        <RequestCard key={r.id} m={m} r={r} sigs={data.signatures.filter((s) => s.doc === 'ticket' && s.requestId === r.id)} isReq={isReq} isMgr={isMgr} isAA={isAA} isSup={isSup} isAdmin={isAdmin}
          busy={busy} comment={comment} setComment={setComment} act={act} />
      ))}

      {returnOpen && (isReq || isAA || isAdmin) && back && <ReturnCard missionId={m.id} estimate={back.proposedDate} />}

      {legacyTickets && (
        <Card className="p-5">
          <SectionHead eyebrow="پشتیبانی" title={legacyTicketing ? 'تهیهٔ بلیت و خودرو' : 'بلیت‌ها و خودرو'} />
          <TicketsPanel legs={legs} participants={participants} tickets={tickets} canEdit={(isSup && legacyTicketing) || isAdmin} />
          {legacyTicketing && isSup && (() => {
            const gaps = missingTickets(legs, participants, tickets)
            return (
              <div className="mt-4 flex flex-col gap-3">
                {gaps.length > 0 && <p className="text-[12px] leading-7" style={{ color: 'var(--ms-warn)' }}>هنوز بلیت ثبت نشده: {gaps.map((g) => `${DIRECTION_LABEL[g.leg.direction]} (${g.people.map((p) => p.fullName).join('، ')})`).join('؛ ')}</p>}
                <Field label="توضیح برای متقاضی (اختیاری؛ برای برگشت درخواست الزامی)"><textarea className="ms-textarea" style={{ minHeight: 56 }} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
                <div className="flex flex-wrap gap-2">
                  <button className="ms-btn ms-btn-primary" disabled={busy || gaps.length > 0} onClick={() => act('issue_ticket', comment)}><Plane size={15} aria-hidden /> بلیت‌ها ثبت شد — اطلاع به متقاضی</button>
                  <button className="ms-btn" disabled={busy || !comment.trim()} onClick={() => act('return_ticket')}><Pencil size={14} aria-hidden /> برگشت به متقاضی برای اصلاح</button>
                </div>
              </div>
            )
          })()}
        </Card>
      )}

      {corrector && (
        <Card className="p-5">
          <SectionHead eyebrow={isAdmin ? 'مدیر سامانه' : 'امور اداری'} title="اصلاح اطلاعات مأموریت" action={<Wrench size={16} className="ms-muted" aria-hidden />} />
          <p className="ms-ink2 text-[12.5px] leading-7">ساعت و تاریخ حرکت، وسیلهٔ نقلیه و همراهان را می‌توانید اصلاح کنید. هر اصلاح با نام شما در تاریخچه ثبت می‌شود و امضاهای فرم‌هایی را که هنوز ارسال نشده‌اند باطل می‌کند تا دوباره امضا شوند.</p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            {m.status !== 'claimed' && <button className="ms-btn" onClick={() => go({ kind: 'form', id: m.id })}><Pencil size={14} aria-hidden /> ویرایش اطلاعات سفر</button>}
            {m.status === 'claimed' && <p className="ms-muted text-[12px]">مأموریت بسته شده است؛ برای اصلاح ابتدا آن را یک مرحله برگردانید.</p>}
          </div>
          {prev && (
            <div className="mt-4 flex flex-col gap-2 border-t pt-4" style={{ borderColor: 'var(--ms-line)' }}>
              <Field label={`بازگشت به مرحلهٔ «${MISSION_STATUS_LABEL[prev]}» — دلیل (الزامی، برای متقاضی نمایش داده می‌شود)`}>
                <input className="ms-input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="مثلاً: ساعت پرواز برگشت تغییر کرد؛ فرم بلیت و کلیم اصلاح و دوباره امضا شود" />
              </Field>
              <button className="ms-btn self-start" disabled={busy || !comment.trim()} onClick={() => { if (confirm(`مأموریت به مرحلهٔ «${MISSION_STATUS_LABEL[prev]}» برگردد؟${['ready_for_claim', 'claimed'].includes(m.status) ? ' امضاهای کلیم باطل و تأیید اقلام هزینه باید دوباره انجام شود.' : ''}`)) void act('step_back') }}>
                <Undo2 size={14} aria-hidden /> بازگشت به مرحلهٔ قبل
              </button>
            </div>
          )}
        </Card>
      )}

      {CLAIM_STAGE.includes(m.status) && legs.some((l) => l.transport) && (
        <Card className="p-5">
          <SectionHead eyebrow="امور اداری" title="کلیم هزینه‌های مأموریت اداری — اقلام مشمول هزینه" sub="محاسبهٔ خودکار پس از تأیید گزارش: روزها به تقویم، وعده‌ها و اسکان از زمان قطعی بلیت (یا زمان پیشنهادی برای خودرو). امور اداری بررسی، در صورت لزوم اصلاح، تأیید و امضا می‌کند." />
          <AllowancesPanel missionId={m.id} legs={legs} participants={participants} tickets={tickets} rows={allowances} rules={rules} startDate={m.startDate} rates={data.rates} canEdit={isReq && m.status === 'ready_for_claim' && ['requester', 'calc', null, undefined].includes(m.claimStage)} />
        </Card>
      )}
    </>
  )
}

/** a ticket request: the three signatures, Administrative Affairs sending it, support booking it, the applicant told */
function RequestCard({ m, r, sigs, isReq, isMgr, isAA, isSup, isAdmin, busy, comment, setComment, act }: {
  m: Mission; r: TicketRequest; sigs: FormSignature[]; isReq: boolean; isMgr: boolean; isAA: boolean; isSup: boolean; isAdmin: boolean; busy: boolean
  comment: string; setComment: (v: string) => void; act: (action: WorkflowAction, c?: string) => Promise<boolean>
}) {
  const { go } = useNav()
  const run = useTravelStore((s) => s.run)
  const data = useTravelStore((s) => s.data)!
  const people = useMissionStore((s) => s.people)
  const [note, setNote] = useState('')
  const [working, setWorking] = useState(false)
  const legs = data.legs.filter((l) => r.directions.includes(l.direction))
  const signed = (slot: string) => sigs.find((s) => s.slot === slot)
  const missing = TICKET_SLOTS.filter((s) => !signed(s))
  const gaps = missingTickets(legs, data.participants, data.tickets)
  const carGaps = legs.filter((l) => (l.transport === 'company_car' || l.transport === 'contractor_car') && !l.vehicle.supplier.trim())
  const dirs = r.directions.map((d) => DIRECTION_LABEL[d]).join(' و ')
  const [label, tone] = REQ_STATUS[r.status]
  const mySlot = r.status === 'awaiting_signatures' && ((isReq && !signed('requester')) || (isMgr && !isReq && !signed('manager')) || (isAA && !signed('admin_affairs')))
  const doIt = async (fn: () => Promise<void>) => { setWorking(true); const ok = await run(fn); setWorking(false); if (ok) { setNote(''); await useMissionStore.getState().openMission(m.id) } }
  return (
    <Card className="p-5">
      <SectionHead
        eyebrow={r.status === 'sent' ? 'پشتیبانی' : 'امور اداری'}
        title={`فرم درخواست تهیهٔ بلیت ${faNum(r.seq)} — ${dirs}`}
        action={<Pill tone={tone}>{label}</Pill>}
      />
      <ol className="mb-3 grid gap-2 sm:grid-cols-3" aria-label="امضاهای فرم">
        {TICKET_SLOTS.map((slot, i) => {
          const sg = signed(slot)
          return (
            <li key={slot} className="flex items-center gap-2 rounded-xl px-3 py-2 text-[12px]" style={{ border: '1px solid var(--ms-line)', background: sg ? 'color-mix(in srgb, var(--ms-good) 10%, transparent)' : 'var(--ms-panel-2)' }}>
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black" style={{ background: sg ? 'var(--ms-good)' : 'var(--ms-line-2)', color: sg ? '#fff' : 'var(--ms-ink-2)' }}>{sg ? <Check size={13} aria-hidden /> : faNum(i + 1)}</span>
              <span className="min-w-0"><b>{SLOT_LABEL[slot]}</b><br /><span className="ms-muted">{sg ? `${sg.name} · ${timeAgoFa(sg.signedAt)}` : 'امضا نشده'}</span></span>
            </li>
          )
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <button className={`ms-btn ${mySlot ? 'ms-btn-primary' : ''}`} onClick={() => go({ kind: 'print', id: m.id, doc: 'ticket', req: r.id })}>
          {mySlot ? <FileSignature size={14} aria-hidden /> : <Printer size={14} aria-hidden />} {mySlot ? 'باز کردن فرم و امضا' : 'مشاهده و چاپ فرم'}
        </button>
        {r.status === 'awaiting_signatures' && !isAA && <p className="ms-ink2 text-[12px]">پس از سه امضا، امور اداری فرم را برای پشتیبانی می‌فرستد.</p>}
      </div>

      {r.status === 'awaiting_signatures' && isAA && (
        <div className="mt-4 flex flex-col gap-2 border-t pt-4" style={{ borderColor: 'var(--ms-line)' }}>
          {missing.length > 0 && <p className="text-[12px]" style={{ color: 'var(--ms-warn)' }}>امضای {missing.map((s) => SLOT_LABEL[s]).join('، ')} هنوز ثبت نشده است.</p>}
          <Field label="توضیح برای پشتیبانی (اختیاری)"><input className="ms-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: پرواز صبح در اولویت است" /></Field>
          <div className="flex flex-wrap gap-2">
            <button className="ms-btn ms-btn-primary" disabled={working || missing.length > 0} onClick={() => doIt(() => sendTicketRequest(r.id, note))}><Send size={14} aria-hidden /> ارسال برای پشتیبانی</button>
            {r.seq === 1 && m.status === 'ticket_request' && <button className="ms-btn" disabled={busy || !comment.trim()} onClick={() => act('return_ticket')}><Pencil size={14} aria-hidden /> برگشت به متقاضی برای اصلاح</button>}
          </div>
          {r.seq === 1 && m.status === 'ticket_request' && <Field label="دلیل برگشت به متقاضی (فقط برای برگشت)"><input className="ms-input" value={comment} onChange={(e) => setComment(e.target.value)} /></Field>}
        </div>
      )}

      {(r.status === 'sent' || r.status === 'issued') && (
        <div className="mt-4 flex flex-col gap-3 border-t pt-4" style={{ borderColor: 'var(--ms-line)' }}>
          <p className="ms-ink2 text-[12px]">
            {r.sentAt && <>ارسال برای پشتیبانی: {shamsi(r.sentAt)}{r.sentBy ? ` توسط ${people.find((p) => p.id === r.sentBy)?.name ?? 'امور اداری'}` : ''}</>}
            {r.note && <> · توضیح: {r.note}</>}
            {r.issuedAt && <> · تهیه شد: {shamsi(r.issuedAt)}</>}
            {r.issueNote && <> · {r.issueNote}</>}
          </p>
          <TicketsPanel legs={legs} participants={data.participants} tickets={data.tickets} canEdit={(isSup && r.status === 'sent') || isAdmin} />
          {r.status === 'sent' && isSup && (
            <div className="flex flex-col gap-2">
              {gaps.length > 0 && <p className="text-[12px] leading-7" style={{ color: 'var(--ms-warn)' }}>هنوز بلیت ثبت نشده: {gaps.map((g) => `${DIRECTION_LABEL[g.leg.direction]} (${g.people.map((p) => p.fullName).join('، ')})`).join('؛ ')}</p>}
              {carGaps.length > 0 && <p className="text-[12px]" style={{ color: 'var(--ms-warn)' }}>شرکت تأمین‌کنندهٔ خودروی مسیر {carGaps.map((l) => DIRECTION_LABEL[l.direction]).join(' و ')} را ثبت کنید.</p>}
              <Field label="توضیح برای متقاضی (اختیاری)"><input className="ms-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: لطفاً یک ساعت پیش از پرواز در فرودگاه باشید" /></Field>
              <div className="flex flex-wrap gap-2">
                <button className="ms-btn ms-btn-primary" disabled={working || gaps.length > 0 || carGaps.length > 0} onClick={() => doIt(() => issueTicketRequest(r.id, note))}><Plane size={14} aria-hidden /> ثبت شد — اطلاع به متقاضی</button>
                {r.seq === 1 && m.status === 'ticketing' && <button className="ms-btn" disabled={busy || !comment.trim()} onClick={() => act('return_ticket')}><Pencil size={14} aria-hidden /> برگشت به متقاضی برای اصلاح</button>}
              </div>
              {r.seq === 1 && m.status === 'ticketing' && <Field label="دلیل برگشت به متقاضی (فقط برای برگشت)"><input className="ms-input" value={comment} onChange={(e) => setComment(e.target.value)} /></Field>}
            </div>
          )}
          {r.status === 'sent' && !isSup && <p className="ms-ink2 text-[12px]">پشتیبانی در حال تهیه است؛ پس از ثبت، مشخصات همین‌جا نمایش داده می‌شود و در کارتابل متقاضی اطلاع داده می‌شود.</p>}
        </div>
      )}
    </Card>
  )
}

/** the applicant fixes the open return: date, time and transport; a ticket or a car then gets its own request form */
export function ReturnCard({ missionId, estimate, onDone }: { missionId: string; estimate: string | null; onDone?: (requestId: string | null) => void }) {
  const run = useTravelStore((s) => s.run)
  const [date, setDate] = useState(estimate ?? '')
  const [time, setTime] = useState<string | null>(null)
  const [transport, setTransport] = useState<Transport | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = !!date && !!time && !!transport
  return (
    <Card className="p-5">
      <SectionHead eyebrow="برگشت" title="درخواست بلیت برگشت" sub={`برگشت این مأموریت باز است${estimate ? ` (تاریخ تقریبی ${shamsi(estimate)})` : ''}. وقتی زمان برگشت معلوم شد، آن را ثبت کنید؛ برای بلیت یا خودرو، فرم درخواست جداگانه با امضاهای خودش صادر می‌شود.`} action={<CalendarClock size={16} className="ms-muted" aria-hidden />} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field label="تاریخ حرکت برگشت *"><JalaliDateInput value={date} onChange={(v) => setDate(v || '')} /></Field>
        <Field label="ساعت (۲۴ ساعته) *"><TimeInput value={time} onChange={setTime} /></Field>
      </div>
      <p className="mb-2 mt-4 text-[12px] font-extrabold">وسیلهٔ نقلیهٔ برگشت</p>
      <TransportCards name="وسیلهٔ نقلیهٔ برگشت" value={transport} onChange={setTransport} />
      <Field label="توضیح (اختیاری)" className="mt-3"><input className="ms-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً ترجیح پرواز عصر" /></Field>
      <button className="ms-btn ms-btn-primary mt-3" disabled={busy || !ready} onClick={async () => {
        setBusy(true)
        // the applicant's request is their signature on the return ticket form; the executive and Administrative Affairs sign next
        let made: string | null = null
        const ok = await run(async () => { const rid = await requestReturn(missionId, { date, time: time!, transport: transport!, note }); made = rid; if (rid) await signForm(missionId, 'ticket', 'requester', rid) })
        setBusy(false)
        if (ok) { await useMissionStore.getState().openMission(missionId); onDone?.(made) }
      }}><Send size={14} aria-hidden /> {transport === 'personal_car' ? 'ثبت زمان برگشت' : 'ثبت و درخواست بلیت برگشت'}</button>
    </Card>
  )
}

const TABLE_LABEL: Record<string, string> = { ms_participants: 'مسافر', ms_legs: 'مسیر', ms_tickets: 'بلیت', ms_allowances: 'اقلام هزینه' }
const OP_LABEL: Record<string, string> = { INSERT: 'افزودن', UPDATE: 'ویرایش', DELETE: 'حذف' }
const SKIP = new Set(['updated_at', 'updated_by', 'created_at', 'created_by'])
const FIELD_LABEL: Record<string, string> = {
  origin: 'مبدأ', destination: 'مقصد', transport: 'وسیله', proposed_date: 'تاریخ پیشنهادی', proposed_time: 'ساعت پیشنهادی', vehicle: 'خودرو', note: 'توضیح',
  full_name: 'نام', national_id: 'کد ملی', phone: 'تلفن', birth_date: 'تاریخ تولد', carrier: 'شرکت حمل', ticket_no: 'شمارهٔ بلیت', seat: 'صندلی',
  depart_date: 'تاریخ حرکت', depart_time: 'ساعت حرکت', arrive_date: 'تاریخ رسیدن', arrive_time: 'ساعت رسیدن', price: 'مبلغ', file_path: 'فایل',
  computed: 'محاسبه', final: 'مقدار نهایی', lodging_type: 'نوع اسکان', reason: 'دلیل', status: 'وضعیت', explanation: 'روش محاسبه', personnel_code: 'کد پرسنلی', job_title: 'سمت', org_unit: 'واحد',
}

/** Field-level change history of the travel records (ms_change_log). */
export function TravelLog({ missionId }: { missionId: string }) {
  const log = useTravelStore((s) => (s.missionId === missionId ? s.data?.log ?? NONE : NONE))
  const people = useMissionStore((s) => s.people)
  if (!log.length) return null
  return (
    <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--ms-line)' }}>
      <p className="mb-2 text-[12.5px] font-extrabold">تغییرات مسافران، مسیر، بلیت و اقلام هزینه</p>
      <ol className="flex flex-col gap-2">
        {log.slice(0, 80).map((r) => {
          const keys = r.op === 'UPDATE' && r.before && r.after ? Object.keys(r.after).filter((k) => !SKIP.has(k) && JSON.stringify(r.before![k]) !== JSON.stringify(r.after![k])) : []
          if (r.op === 'UPDATE' && !keys.length) return null
          return (
            <li key={r.id} className="text-[12px] leading-6">
              <b>{OP_LABEL[r.op] ?? r.op} {TABLE_LABEL[r.table] ?? r.table}</b>
              {keys.length > 0 && <span className="ms-ink2">: {keys.map((k) => FIELD_LABEL[k] ?? k).join('، ')}</span>}
              <span className="ms-muted"> · {people.find((p) => p.id === r.actorId)?.name ?? 'سامانه'} · {timeAgoFa(r.at)}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
