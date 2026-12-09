import { ArrowLeft, CalendarClock, Clock, Info } from 'lucide-react'
import { JalaliDateInput } from '../../platform'
import { shamsiLong } from '../../lib/fa'
import { DIRECTION_LABEL, isTicketed, TRANSPORT_LABEL, type Direction, type Leg, type Transport, type Vehicle } from '../../lib/travel'
import { Field } from '../ui'
import { faTime, TimeInput, TransportCards, TRANSPORT_ICON } from './inputs'

export type LegDraft = Pick<Leg, 'direction' | 'origin' | 'destination' | 'transport' | 'proposedDate' | 'proposedTime' | 'note' | 'vehicle' | 'deferred'> & { id?: string }
export const EMPTY_VEHICLE: Vehicle = { supplier: '', vehicleType: '', plate: '', driver: '' }
export const emptyLeg = (direction: Direction): LegDraft => ({ direction, origin: '', destination: '', transport: null, proposedDate: null, proposedTime: null, note: '', vehicle: { ...EMPTY_VEHICLE }, deferred: false })

function DirHead({ dir }: { dir: Direction }) {
  return <span className="ms-leg-dir"><i aria-hidden>{dir === 'out' ? '۱' : '۲'}</i> مسیر {DIRECTION_LABEL[dir]}</span>
}

/** what happens with the chosen transport, in one line under the cards */
function TransportNote({ t }: { t: Transport | null | undefined }) {
  if (!t) return null
  const text = t === 'personal_car'
    ? 'با خودروی شخصی، فرم درخواست بلیت و اقدام پشتیبانی لازم نیست.'
    : isTicketed(t)
      ? `پس از تأیید مجری طرح، امور اداری فرم درخواست را صادر می‌کند و پشتیبانی بلیت ${TRANSPORT_LABEL[t]} هر مسافر را تهیه و ثبت می‌کند.`
      : 'پس از تأیید مجری طرح، امور اداری درخواست خودرو را صادر می‌کند و پشتیبانی مشخصات خودرو و راننده را ثبت می‌کند.'
  return <p className="ms-muted mt-3 flex items-start gap-1.5 text-[11.5px] leading-6"><Info size={13} className="mt-1 shrink-0" aria-hidden /> {text}</p>
}

/**
 * Step 3: each leg in one card — where from and to, the proposed departure (date + 24-hour time) and, right under it,
 * the transport. The return can be left open (one-way ticket): then only an estimated date is asked, and the
 * applicant requests the return ticket later on the same mission.
 */
export function TripEditor({ legs, onChange, disabled }: { legs: LegDraft[]; onChange: (dir: Direction, patch: Partial<LegDraft>) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {legs.map((l) => {
        const open = l.direction === 'back' && !!l.deferred
        return (
          <section key={l.direction} className="ms-leg" aria-label={`مسیر ${DIRECTION_LABEL[l.direction]}`}>
            <div className="ms-leg-head flex-wrap">
              <DirHead dir={l.direction} />
              {l.direction === 'back' ? (
                <label className="ms-switch">
                  <input type="checkbox" checked={open} disabled={disabled} onChange={(e) => onChange('back', { deferred: e.target.checked })} />
                  برگشت باز (بلیت یک‌طرفه)
                </label>
              ) : <span className="ms-muted inline-flex items-center gap-1 text-[11px]"><Clock size={12} aria-hidden /> زمان پیشنهادی متقاضی</span>}
            </div>
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <Field label="مبدأ"><input className="ms-input" disabled={disabled} value={l.origin} onChange={(e) => onChange(l.direction, { origin: e.target.value })} placeholder="مثلاً تهران" /></Field>
                <ArrowLeft size={16} className="ms-muted mb-3" aria-hidden />
                <Field label="مقصد"><input className="ms-input" disabled={disabled} value={l.destination} onChange={(e) => onChange(l.direction, { destination: e.target.value })} placeholder="مثلاً اهواز" /></Field>
              </div>
              <div className={`grid gap-3 ${open ? '' : 'grid-cols-[1fr_auto]'}`}>
                <Field label={open ? 'تاریخ تقریبی برگشت' : 'تاریخ حرکت'}><JalaliDateInput value={l.proposedDate ?? ''} onChange={(v) => onChange(l.direction, { proposedDate: v || null })} /></Field>
                {!open && <Field label="ساعت (۲۴ ساعته)"><TimeInput value={l.proposedTime} disabled={disabled} onChange={(v) => onChange(l.direction, { proposedTime: v })} /></Field>}
              </div>
            </div>
            <div className={`ms-trip-fold ${open ? 'is-closed' : ''}`} aria-hidden={open || undefined}>
              <div>
                <p className="mb-2 mt-4 text-[12px] font-extrabold">وسیلهٔ نقلیهٔ {DIRECTION_LABEL[l.direction]}</p>
                <TransportCards name={`وسیلهٔ نقلیهٔ ${DIRECTION_LABEL[l.direction]}`} value={l.transport} disabled={disabled || open} onChange={(t) => onChange(l.direction, { transport: t })} />
                <TransportNote t={l.transport} />
              </div>
            </div>
            {open && (
              <p className="mt-3 flex items-start gap-1.5 rounded-xl px-3 py-2 text-[11.5px] leading-6" style={{ background: 'var(--ms-accent-soft)' }}>
                <CalendarClock size={14} className="mt-1 shrink-0" aria-hidden />
                فعلاً فقط بلیت رفت درخواست می‌شود. هر وقت زمان برگشت معلوم شد، از صفحهٔ همین مأموریت «درخواست بلیت برگشت» را بزنید؛ فرم جداگانه‌ای با امضاهای خودش صادر می‌شود و کلیم مأموریت یکی می‌ماند.
              </p>
            )}
            <Field label="توضیح (اختیاری)" className="mt-3"><input className="ms-input" disabled={disabled} value={l.note} onChange={(e) => onChange(l.direction, { note: e.target.value })} placeholder={l.direction === 'out' ? 'مثلاً ترجیح پرواز صبح' : 'مثلاً ترجیح قطار شب'} /></Field>
          </section>
        )
      })}
    </div>
  )
}

/** the car of a leg, as support records it (supplier, vehicle, plate, driver) */
export function VehicleFields({ v, onChange, disabled, transport }: { v: Vehicle; onChange: (v: Vehicle) => void; disabled?: boolean; transport: Transport | null }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Field label="شرکت تأمین‌کننده *"><input className="ms-input" disabled={disabled} value={v.supplier} onChange={(e) => onChange({ ...v, supplier: e.target.value })} placeholder={transport === 'company_car' ? 'مثلاً نقلیهٔ شرکت' : 'نام پیمانکار'} /></Field>
      <Field label="نوع خودرو"><input className="ms-input" disabled={disabled} value={v.vehicleType} onChange={(e) => onChange({ ...v, vehicleType: e.target.value })} placeholder="مثلاً سمند / ون" /></Field>
      <Field label="پلاک"><input className="ms-input" disabled={disabled} value={v.plate} onChange={(e) => onChange({ ...v, plate: e.target.value })} /></Field>
      <Field label="نام راننده"><input className="ms-input" disabled={disabled} value={v.driver} onChange={(e) => onChange({ ...v, driver: e.target.value })} /></Field>
    </div>
  )
}

/** a one-line summary of a leg (read-only places) */
export function LegLine({ l }: { l: Pick<Leg, 'direction' | 'origin' | 'destination' | 'transport' | 'proposedDate' | 'proposedTime' | 'deferred'> }) {
  const Icon = l.transport ? TRANSPORT_ICON[l.transport] : null
  const open = l.direction === 'back' && !!l.deferred
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <b>{DIRECTION_LABEL[l.direction]}:</b> {l.origin || '—'} ← {l.destination || '—'}
      {open ? (
        <span className="ms-muted">· برگشت باز — تاریخ تقریبی {shamsiLong(l.proposedDate)}</span>
      ) : (
        <>
          {Icon && <span className="ms-muted inline-flex items-center gap-1">· <Icon size={13} aria-hidden /> {TRANSPORT_LABEL[l.transport!]}</span>}
          <span className="ms-muted">· {shamsiLong(l.proposedDate)} ساعت {faTime(l.proposedTime)}</span>
        </>
      )}
    </span>
  )
}

