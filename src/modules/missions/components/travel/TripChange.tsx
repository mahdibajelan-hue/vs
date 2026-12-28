import { useState } from 'react'
import { BadgeX, CalendarPlus, FileText, Repeat, Send, type LucideIcon } from 'lucide-react'
import { JalaliDateInput } from '../../platform'
import { faNum, latinDigits, shamsi } from '../../lib/fa'
import { REASON_LABEL, REASONS_OF, type ChangeKind, type ChangeReason } from '../../lib/requests'
import { DIRECTION_LABEL, needsService, TRANSPORT_LABEL, type Direction, type Leg, type Transport } from '../../lib/travel'
import { requestChange, ticketFileUrl, type OldTicket, type TicketRequest, type TravelData } from '../../repo/travelRepo'
import { useMissionStore } from '../../store/useMissionStore'
import { useTravelStore } from '../../store/useTravelStore'
import type { Mission } from '../../types'
import { Field } from '../ui'
import { faTime, TimeInput, TransportCards } from './inputs'

const KINDS: { key: ChangeKind; icon: LucideIcon; title: string; text: string }[] = [
  { key: 'cancel', icon: BadgeX, title: 'لغو بلیت', text: 'بلیت پس داده می‌شود و بلیت دیگری گرفته نمی‌شود' },
  { key: 'change', icon: Repeat, title: 'تغییر پرواز یا وسیله', text: 'پرواز لغو شده یا تأخیر طولانی دارد؛ زمان دیگری لازم است' },
  { key: 'extend', icon: CalendarPlus, title: 'تمدید مأموریت', text: 'مأموریت دیرتر تمام می‌شود؛ بلیت برگشت هم جابه‌جا می‌شود' },
]
type NewLeg = { date: string; time: string | null; transport: Transport | null }

/** «لغو، تغییر یا تمدید»: the applicant says what changed and why; the form then goes its own way for approval */
export function ChangeForm({ m, t, onDone }: { m: Mission; t: TravelData; onDone: (requestId: string) => void }) {
  const run = useTravelStore((s) => s.run)
  const booked = t.legs.filter((l) => t.tickets.some((k) => k.legId === l.id)).map((l) => l.direction)
  const planned = t.legs.filter((l) => !l.deferred && l.transport).map((l) => l.direction)
  const back = t.legs.find((l) => l.direction === 'back')
  const [kind, setKind] = useState<ChangeKind | null>(null)
  const [dirs, setDirs] = useState<Direction[]>([])
  const [reason, setReason] = useState<ChangeReason | null>(null)
  const [note, setNote] = useState('')
  const [end, setEnd] = useState('')
  const [legs, setLegs] = useState<Partial<Record<Direction, NewLeg>>>({})
  const [busy, setBusy] = useState(false)

  const can: Record<ChangeKind, string | null> = {
    cancel: booked.length ? null : 'بلیتی برای لغو ثبت نشده است',
    change: planned.length ? null : 'مسیری با زمان قطعی نیست',
    extend: null,
  }
  const allowed = kind === 'cancel' ? booked : planned
  // an extension moves the return ticket, when there is one (a car or a train too); an open return needs nothing here
  const withBack = kind === 'extend' && !!back && !back.deferred && needsService(back.transport)
  const asked: Direction[] = kind === 'extend' ? (withBack ? ['back'] : []) : kind === 'change' ? dirs : []
  const legOf = (d: Direction): NewLeg => legs[d] ?? { date: d === 'back' && kind === 'extend' ? end : '', time: null, transport: t.legs.find((l) => l.direction === d)?.transport ?? null }
  const setLeg = (d: Direction, p: Partial<NewLeg>) => setLegs({ ...legs, [d]: { ...legOf(d), ...p } })
  const pick = (k: ChangeKind) => {
    setKind(k); setReason(null); setLegs({})
    const a = k === 'cancel' ? booked : planned
    setDirs(a.length === 1 ? [...a] : [])
  }
  const endOk = kind !== 'extend' || (!!end && end > m.endDate)
  const ready = !!kind && !!reason && note.trim().length >= 3 && endOk && (kind === 'extend' || dirs.length > 0) && asked.every((d) => { const l = legOf(d); return !!l.date && !!l.time && !!l.transport })

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="ms-chg-kinds" role="radiogroup" aria-label="چه چیزی تغییر کرده است؟">
        {KINDS.map((k) => (
          <button key={k.key} type="button" role="radio" aria-checked={kind === k.key} disabled={!!can[k.key]} className={`ms-chg-kind ${kind === k.key ? 'is-on' : ''}`} onClick={() => pick(k.key)}>
            <k.icon size={19} aria-hidden /><b>{k.title}</b><small>{can[k.key] ?? k.text}</small>
          </button>
        ))}
      </div>

      {kind && (
        <div className="ms-card flex flex-col gap-4 p-5">
          {kind !== 'extend' && (
            <div>
              <p className="mb-2 text-[12.5px] font-extrabold">کدام مسیر؟ *</p>
              <div className="flex flex-wrap gap-2">
                {allowed.map((d) => <button key={d} type="button" className={`ms-chip ${dirs.includes(d) ? 'is-on' : ''}`} aria-pressed={dirs.includes(d)} onClick={() => setDirs(dirs.includes(d) ? dirs.filter((x) => x !== d) : [...dirs, d])}>{legLine(t.legs.find((l) => l.direction === d)!, t)}</button>)}
              </div>
            </div>
          )}
          <div>
            <p className="mb-2 text-[12.5px] font-extrabold">دلیل *</p>
            <div className="flex flex-wrap gap-2">{REASONS_OF[kind].map((r) => <button key={r} type="button" className={`ms-chip ${reason === r ? 'is-on' : ''}`} aria-pressed={reason === r} onClick={() => setReason(r)}>{REASON_LABEL[r]}</button>)}</div>
          </div>
          {kind === 'extend' && (
            <Field label={`پایان تازهٔ مأموریت * (اکنون ${shamsi(m.endDate)})`}><JalaliDateInput value={end} onChange={(v) => setEnd(v || '')} /></Field>
          )}
          {asked.map((d) => {
            const l = legOf(d)
            return (
              <div key={d} className="ms-chg-leg">
                <p className="mb-2 text-[12.5px] font-extrabold">زمان و وسیلهٔ تازهٔ {DIRECTION_LABEL[d]}</p>
                <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                  <Field label="تاریخ حرکت *"><JalaliDateInput value={l.date} onChange={(v) => setLeg(d, { date: v || '' })} /></Field>
                  <Field label="ساعت (۲۴ ساعته) *"><TimeInput value={l.time} onChange={(v) => setLeg(d, { time: v })} /></Field>
                </div>
                <div className="mt-3"><TransportCards name={`وسیلهٔ تازهٔ ${DIRECTION_LABEL[d]}`} value={l.transport} onChange={(v) => setLeg(d, { transport: v })} /></div>
              </div>
            )
          })}
          <Field label="توضیح *"><textarea className="ms-textarea" style={{ minHeight: 70 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'extend' ? 'چه کاری مانده و چند روز لازم است؟' : 'مثلاً: پرواز ساعت ۱۸ لغو شد و ایرلاین پیامک داد'} /></Field>
          <p className="ms-muted text-[11.5px] leading-6">
            {kind === 'cancel' && reason === 'mission_off' && dirs.includes('out') && m.status === 'approved' ? 'پس از ابطال بلیت، خود مأموریت هم لغو می‌شود. ' : ''}
            {kind === 'cancel' && dirs.includes('back') && reason !== 'mission_off' ? 'پس از ابطال، برگشت باز می‌ماند و هر وقت زمان آن معلوم شد بلیت برگشت را درخواست می‌کنید. ' : ''}
            {kind === 'extend' && !withBack ? 'بلیتی جابه‌جا نمی‌شود؛ با تأیید مجری طرح، تمدید قطعی است.' : 'فرم به‌ترتیب به مجری طرح، امور اداری و پشتیبانی می‌رود.'} ثبت فرم، امضای شماست.
          </p>
          <div><button className="ms-btn ms-btn-primary" disabled={busy || !ready} onClick={async () => {
            setBusy(true)
            let id = ''
            const ok = await run(async () => {
              id = await requestChange(m.id, { kind, directions: kind === 'extend' ? ['back'] : dirs, reason: reason!, note: note.trim(), end: kind === 'extend' ? end : null, legs: Object.fromEntries(asked.map((d) => { const l = legOf(d); return [d, { date: l.date, time: l.time!, transport: l.transport! }] })) })
            })
            if (ok) { await useMissionStore.getState().openMission(m.id); onDone(id) }
            setBusy(false)
          }}><Send size={14} aria-hidden /> امضا و ارسال برای مجری طرح</button></div>
        </div>
      )}
    </div>
  )
}

/** «برگشت — هواپیما، ۱۴۰۵/۰۸/۱۲ ساعت ۱۸:۰۰»: the booked time when there is a ticket, else the planned one */
function legLine(l: Leg, t: TravelData): string {
  const k = t.tickets.find((x) => x.legId === l.id && x.departDate)
  return `${DIRECTION_LABEL[l.direction]} — ${l.transport ? TRANSPORT_LABEL[l.transport] : ''}، ${shamsi(k?.departDate ?? l.proposedDate)} ساعت ${faTime(k?.departTime ?? l.proposedTime)}`
}

export type Money = Record<string, { penalty: number | null; refund: number | null }>
const digits = (v: string) => { const d = latinDigits(v).replace(/\D/g, ''); return d ? Number(d) : null }
const show = (n: number | null) => (n == null ? '' : faNum(n.toLocaleString('en-US')).replace(/,/g, '٬'))

/** support writes what the carrier kept and what came back, per ticket; the refund follows the penalty until it is typed */
export function RefundPanel({ req, value, onChange }: { req: TicketRequest; value: Money; onChange: (v: Money) => void }) {
  const [err, setErr] = useState('')
  const set = (k: OldTicket, penalty: number | null) => onChange({ ...value, [k.id]: { penalty, refund: penalty != null && k.price != null ? Math.max(0, k.price - penalty) : value[k.id]?.refund ?? null } })
  return (
    <div className="ms-card p-4">
      <p className="mb-1 text-[13px] font-extrabold">بلیت‌هایی که پس داده می‌شوند</p>
      <p className="ms-muted mb-3 text-[11.5px] leading-6">جریمه و مبلغ برگشتی را از رسید ابطال بنویسید{req.kind === 'cancel' ? '؛ اگر جریمه‌ای نبود صفر بگذارید.' : ' (اگر هنوز معلوم نیست، بعداً هم می‌شود ثبت کرد).'}</p>
      {!req.tickets.length && <p className="ms-ink2 text-[12px]">برای این مسیر بلیتی ثبت نشده بود.</p>}
      <div className="flex flex-col gap-3">
        {req.tickets.map((k) => (
          <div key={k.id} className="ms-chg-ticket">
            <span className="min-w-0 text-[12px] leading-6"><b>{k.name}</b> · {DIRECTION_LABEL[k.direction]}<br /><span className="ms-ink2">{[k.carrier, k.ticketNo && faNum(k.ticketNo), `${shamsi(k.date)} ${faTime(k.time)}`, k.price != null ? `${show(k.price)} ریال` : ''].filter(Boolean).join(' · ')}</span>
              {k.file && <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" onClick={async () => { try { window.open(await ticketFileUrl(k.file!), '_blank', 'noopener') } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } }}><FileText size={13} aria-hidden /> فایل بلیت</button>}
            </span>
            <Field label="جریمه (ریال)"><input className="ms-input ms-money" dir="ltr" inputMode="numeric" value={show(value[k.id]?.penalty ?? null)} onChange={(e) => set(k, digits(e.target.value))} /></Field>
            <Field label="مبلغ برگشتی (ریال)"><input className="ms-input ms-money" dir="ltr" inputMode="numeric" value={show(value[k.id]?.refund ?? null)} onChange={(e) => onChange({ ...value, [k.id]: { penalty: value[k.id]?.penalty ?? null, refund: digits(e.target.value) } })} /></Field>
          </div>
        ))}
      </div>
      {err && <p role="alert" className="mt-2 text-[12px]" style={{ color: 'var(--ms-bad)' }}>{err}</p>}
    </div>
  )
}
