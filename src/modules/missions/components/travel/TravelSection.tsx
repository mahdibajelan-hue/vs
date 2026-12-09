import { useEffect } from 'react'
import { Pencil, Plane, Printer, Route, Undo2, Wrench } from 'lucide-react'
import { useNav } from '../../nav'
import { useMissionStore } from '../../store/useMissionStore'
import { useTravelStore } from '../../store/useTravelStore'
import { faNum, shamsi, timeAgoFa } from '../../lib/fa'
import { isTicketed, missingTickets } from '../../lib/travel'
import { MISSION_STATUS_LABEL, type Mission, type MissionStatus, type WorkflowAction } from '../../types'
import { Card, Field, Pill, SectionHead } from '../ui'
import { LegLine } from './Legs'
import { TicketsPanel } from './Tickets'
import { AllowancesPanel } from './Allowances'

const TICKET_EDIT = ['ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim']
const NO_ALLOWANCE = ['draft', 'returned', 'rejected', 'cancelled']

/** Route, travellers, tickets and allowances on the mission page, with the support / Administrative Affairs actions. */
/** one workflow step back (the same mapping as ms_transition('step_back')) */
export function previousStatus(m: Mission): MissionStatus | null {
  const map: Partial<Record<MissionStatus, MissionStatus>> = {
    pending_approval: 'returned', ticketing: 'pending_approval', approved: m.needsTicket ? 'ticketing' : 'pending_approval', debrief: 'approved',
    report_review: 'debrief', revision_requested: 'report_review', ready_for_claim: 'report_review', claimed: 'ready_for_claim',
  }
  return map[m.status] ?? null
}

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

  const { legs, participants, tickets, allowances, rules } = data
  const gaps = missingTickets(legs, participants, tickets)
  const anyTicketed = legs.some((l) => isTicketed(l.transport))
  const showTickets = legs.length > 0 && (m.status === 'ticketing' || tickets.length > 0 || legs.some((l) => l.transport && !isTicketed(l.transport)))
  const corrector = (isAdmin || isAA) && !['draft', 'cancelled', 'rejected'].includes(m.status)
  const canTickets = (isSup && TICKET_EDIT.includes(m.status)) || (isAdmin && !['cancelled', 'rejected'].includes(m.status))
  const prev = previousStatus(m)

  return (
    <>
      {error && <p role="alert" className="flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-[12.5px]" style={{ background: 'color-mix(in srgb, var(--ms-bad) 12%, transparent)' }}>{error}<button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={clearError}>بستن</button></p>}

      <Card className="p-5">
        <SectionHead eyebrow="سفر" title="مسافران و مسیر" action={
          <span className="flex flex-wrap gap-1.5">
            <button className="ms-btn ms-btn-sm" onClick={() => go({ kind: 'print', id: m.id, doc: 'ticket' })}><Printer size={13} aria-hidden /> فرم درخواست بلیت</button>
            <button className="ms-btn ms-btn-sm" onClick={() => go({ kind: 'print', id: m.id, doc: 'cost' })}><Printer size={13} aria-hidden /> کلیم مأموریت اداری</button>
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

      {corrector && (
        <Card className="p-5">
          <SectionHead eyebrow={isAdmin ? 'مدیر سامانه' : 'امور اداری'} title="اصلاح اطلاعات مأموریت" action={<Wrench size={16} className="ms-muted" aria-hidden />} />
          <p className="ms-ink2 text-[12.5px] leading-7">ساعت و تاریخ حرکت، وسیلهٔ نقلیه، مشخصات خودرو، همراهان و بلیت‌ها را می‌توانید اصلاح کنید. هر اصلاح با نام شما در تاریخچه ثبت می‌شود و امضاهای فرم‌ها را باطل می‌کند تا دوباره امضا شوند.</p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            {m.status !== 'claimed' && <button className="ms-btn" onClick={() => go({ kind: 'form', id: m.id })}><Pencil size={14} aria-hidden /> ویرایش اطلاعات سفر</button>}
            {m.status === 'claimed' && <p className="ms-muted text-[12px]">مأموریت بسته شده است؛ برای اصلاح ابتدا آن را یک مرحله برگردانید.</p>}
          </div>
          {prev && (
            <div className="mt-4 flex flex-col gap-2 border-t pt-4" style={{ borderColor: 'var(--ms-line)' }}>
              <Field label={`بازگشت به مرحلهٔ «${MISSION_STATUS_LABEL[prev]}» — دلیل (الزامی، برای متقاضی نمایش داده می‌شود)`}>
                <input className="ms-input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="مثلاً: ساعت پرواز برگشت تغییر کرد؛ بلیت و کلیم اصلاح و دوباره امضا شود" />
              </Field>
              <button className="ms-btn self-start" disabled={busy || !comment.trim()} onClick={() => { if (confirm(`مأموریت به مرحلهٔ «${MISSION_STATUS_LABEL[prev]}» برگردد؟ امضاهای فرم‌ها باطل می‌شود${['ready_for_claim', 'claimed'].includes(m.status) ? ' و تأیید اقلام هزینه باید دوباره انجام شود' : ''}.`)) void act('step_back') }}>
                <Undo2 size={14} aria-hidden /> بازگشت به مرحلهٔ قبل
              </button>
            </div>
          )}
        </Card>
      )}

      {showTickets && (
        <Card className="p-5">
          <SectionHead eyebrow="پشتیبانی" title={m.status === 'ticketing' ? 'تهیهٔ بلیت و خودرو' : 'بلیت‌ها و خودرو'} action={m.status === 'ticketing' ? <Pill tone="warn"><Route size={12} aria-hidden /> منتظر تهیهٔ بلیت</Pill> : !anyTicketed ? null : gaps.length ? <Pill tone="warn">بلیت ناقص</Pill> : <Pill tone="good"><Plane size={12} aria-hidden /> ثبت کامل {m.ticketIssuedAt ? shamsi(m.ticketIssuedAt) : ''}</Pill>} />
          <TicketsPanel legs={legs} participants={participants} tickets={tickets} canEdit={canTickets} />
          {m.status === 'ticketing' && isSup && (
            <div className="mt-4 flex flex-col gap-3">
              {gaps.length > 0 && <p className="text-[12px] leading-7" style={{ color: 'var(--ms-warn)' }}>هنوز بلیت ثبت نشده: {gaps.map((g) => `${g.leg.direction === 'out' ? 'رفت' : 'برگشت'} (${g.people.map((p) => p.fullName).join('، ')})`).join('؛ ')}</p>}
              <Field label="توضیح برای متقاضی (اختیاری؛ برای برگشت درخواست الزامی)"><textarea className="ms-textarea" style={{ minHeight: 56 }} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
              <div className="flex flex-wrap gap-2">
                <button className="ms-btn ms-btn-primary" disabled={busy || gaps.length > 0} onClick={() => act('issue_ticket', comment)}><Plane size={15} aria-hidden /> بلیت‌ها ثبت شد — تأیید و اطلاع به متقاضی</button>
                <button className="ms-btn" disabled={busy || !comment.trim()} onClick={() => act('return_ticket')}><Pencil size={14} aria-hidden /> برگشت به متقاضی برای اصلاح</button>
              </div>
            </div>
          )}
          {m.status === 'ticketing' && !isSup && <p className="ms-ink2 mt-3 text-[12.5px] leading-7">درخواست برای پشتیبانی ارسال شده است؛ پس از تهیه، مشخصات بلیت هر مسافر همین‌جا نمایش داده می‌شود.</p>}
        </Card>
      )}

      {legs.some((l) => l.transport) && !NO_ALLOWANCE.includes(m.status) && (m.status !== 'pending_approval' || isMgr || isAA) && (
        <Card className="p-5">
          <SectionHead eyebrow="امور اداری" title="اقلام مشمول هزینهٔ مأموریت" sub="محاسبهٔ خودکار از روی بلیت‌ها (یا زمان پیشنهادی تا ثبت بلیت). مقدار محاسبه‌شده و نهایی جداگانه نگه داشته می‌شود." />
          <AllowancesPanel missionId={m.id} legs={legs} participants={participants} tickets={tickets} rows={allowances} rules={rules} canEdit={isAA || isMgr} canApprove={isAA && !isReq} />
        </Card>
      )}
    </>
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
  const log = useTravelStore((s) => (s.missionId === missionId ? s.data?.log ?? [] : []))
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
