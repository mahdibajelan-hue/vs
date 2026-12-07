import { ArrowLeft, Clock } from 'lucide-react'
import { JalaliDateInput } from '../../platform'
import { shamsiLong } from '../../lib/fa'
import { DIRECTION_LABEL, isTicketed, TRANSPORT_LABEL, type Direction, type Leg, type Transport, type Vehicle } from '../../lib/travel'
import { Field } from '../ui'
import { faTime, TimeInput, TransportCards, TRANSPORT_ICON } from './inputs'

export type LegDraft = Pick<Leg, 'direction' | 'origin' | 'destination' | 'transport' | 'proposedDate' | 'proposedTime' | 'note' | 'vehicle'> & { id?: string }
export const EMPTY_VEHICLE: Vehicle = { supplier: '', vehicleType: '', plate: '', driver: '' }
export const emptyLeg = (direction: Direction): LegDraft => ({ direction, origin: '', destination: '', transport: null, proposedDate: null, proposedTime: null, note: '', vehicle: { ...EMPTY_VEHICLE } })

function DirHead({ dir }: { dir: Direction }) {
  return <span className="ms-leg-dir"><i aria-hidden>{dir === 'out' ? '۱' : '۲'}</i> مسیر {DIRECTION_LABEL[dir]}</span>
}

/** Step 3: where from, where to and the proposed departure (date + 24-hour time) of each leg. */
export function RouteEditor({ legs, onChange, disabled }: { legs: LegDraft[]; onChange: (dir: Direction, patch: Partial<LegDraft>) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {legs.map((l) => (
        <section key={l.direction} className="ms-leg" aria-label={`مسیر ${DIRECTION_LABEL[l.direction]}`}>
          <div className="ms-leg-head"><DirHead dir={l.direction} /><span className="ms-muted inline-flex items-center gap-1 text-[11px]"><Clock size={12} aria-hidden /> زمان پیشنهادی متقاضی</span></div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <Field label="مبدأ"><input className="ms-input" disabled={disabled} value={l.origin} onChange={(e) => onChange(l.direction, { origin: e.target.value })} placeholder="مثلاً تهران" /></Field>
            <ArrowLeft size={16} className="ms-muted mb-3" aria-hidden />
            <Field label="مقصد"><input className="ms-input" disabled={disabled} value={l.destination} onChange={(e) => onChange(l.direction, { destination: e.target.value })} placeholder="مثلاً اهواز" /></Field>
          </div>
          <div className="mt-3 grid grid-cols-[1fr_auto] gap-3">
            <Field label="تاریخ حرکت"><JalaliDateInput value={l.proposedDate ?? ''} onChange={(v) => onChange(l.direction, { proposedDate: v || null })} /></Field>
            <Field label="ساعت (۲۴ ساعته)"><TimeInput value={l.proposedTime} disabled={disabled} onChange={(v) => onChange(l.direction, { proposedTime: v })} /></Field>
          </div>
          <Field label="توضیح (اختیاری)" className="mt-3"><input className="ms-input" disabled={disabled} value={l.note} onChange={(e) => onChange(l.direction, { note: e.target.value })} placeholder="مثلاً ترجیح پرواز صبح" /></Field>
        </section>
      ))}
    </div>
  )
}

/** Step 4: the transport of each leg; a car needs its supplier (and, once known, the vehicle, plate and driver). */
export function TransportEditor({ legs, onChange, disabled }: { legs: LegDraft[]; onChange: (dir: Direction, patch: Partial<LegDraft>) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {legs.map((l) => (
        <section key={l.direction} className="ms-leg" aria-label={`وسیلهٔ نقلیهٔ مسیر ${DIRECTION_LABEL[l.direction]}`}>
          <div className="ms-leg-head">
            <DirHead dir={l.direction} />
            <span className="ms-ink2 text-[11.5px]">{l.origin || '—'} ← {l.destination || '—'} · {shamsiLong(l.proposedDate)} {faTime(l.proposedTime)}</span>
          </div>
          <TransportCards name={`وسیلهٔ نقلیهٔ ${DIRECTION_LABEL[l.direction]}`} value={l.transport} disabled={disabled} onChange={(t: Transport) => onChange(l.direction, { transport: t })} />
          {l.transport && !isTicketed(l.transport) && (
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <Field label="شرکت تأمین‌کننده *"><input className="ms-input" disabled={disabled} value={l.vehicle.supplier} onChange={(e) => onChange(l.direction, { vehicle: { ...l.vehicle, supplier: e.target.value } })} placeholder={l.transport === 'company_car' ? 'مثلاً نقلیهٔ شرکت' : 'نام پیمانکار'} /></Field>
              <Field label="نوع خودرو"><input className="ms-input" disabled={disabled} value={l.vehicle.vehicleType} onChange={(e) => onChange(l.direction, { vehicle: { ...l.vehicle, vehicleType: e.target.value } })} placeholder="مثلاً سمند / ون" /></Field>
              <Field label="پلاک"><input className="ms-input" disabled={disabled} value={l.vehicle.plate} onChange={(e) => onChange(l.direction, { vehicle: { ...l.vehicle, plate: e.target.value } })} /></Field>
              <Field label="نام راننده"><input className="ms-input" disabled={disabled} value={l.vehicle.driver} onChange={(e) => onChange(l.direction, { vehicle: { ...l.vehicle, driver: e.target.value } })} /></Field>
              <p className="ms-muted text-[11px] leading-6 sm:col-span-4">اگر پلاک و راننده هنوز معلوم نیست خالی بگذارید؛ پشتیبانی پس از تأیید تکمیل می‌کند.</p>
            </div>
          )}
          {l.transport && isTicketed(l.transport) && <p className="ms-muted mt-3 text-[11.5px] leading-6">بلیت {TRANSPORT_LABEL[l.transport]} برای هر مسافر پس از تأیید مجری طرح توسط پشتیبانی تهیه و ثبت می‌شود.</p>}
        </section>
      ))}
    </div>
  )
}

/** a one-line summary of a leg (read-only places) */
export function LegLine({ l }: { l: Pick<Leg, 'direction' | 'origin' | 'destination' | 'transport' | 'proposedDate' | 'proposedTime'> }) {
  const Icon = l.transport ? TRANSPORT_ICON[l.transport] : null
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <b>{DIRECTION_LABEL[l.direction]}:</b> {l.origin || '—'} ← {l.destination || '—'}
      {Icon && <span className="ms-muted inline-flex items-center gap-1">· <Icon size={13} aria-hidden /> {TRANSPORT_LABEL[l.transport!]}</span>}
      <span className="ms-muted">· {shamsiLong(l.proposedDate)} ساعت {faTime(l.proposedTime)}</span>
    </span>
  )
}
