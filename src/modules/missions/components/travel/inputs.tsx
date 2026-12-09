import { useEffect, useState } from 'react'
import { Bus, Car, CarFront, Check, Plane, TrainFront, Truck, type LucideIcon } from 'lucide-react'
import { faNum } from '../../lib/fa'
import { normalizeTime, TRANSPORT_LABEL, type Transport } from '../../lib/travel'

/** A 24-hour time typed as text (7, 730, 7:30, ۱۹:۳۰ …), stored as «HH:MM». */
export function TimeInput({ value, onChange, disabled, id, invalid }: { value: string | null; onChange: (v: string | null) => void; disabled?: boolean; id?: string; invalid?: boolean }) {
  const [text, setText] = useState(value ?? '')
  useEffect(() => setText(value ?? ''), [value])
  const commit = () => {
    if (!text.trim()) { onChange(null); return }
    const t = normalizeTime(text)
    if (t) { setText(t); onChange(t) } else setText(value ?? '')
  }
  return (
    <input
      id={id}
      className="ms-input ms-time"
      dir="ltr"
      inputMode="numeric"
      placeholder="HH:MM"
      aria-invalid={invalid || undefined}
      maxLength={5}
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
    />
  )
}

export const TRANSPORT_ICON: Record<Transport, LucideIcon> = { air: Plane, rail: TrainFront, bus: Bus, company_car: Car, contractor_car: Truck, personal_car: CarFront }
const TRANSPORT_HINT: Record<Transport, string> = {
  air: 'بلیت برای هر مسافر',
  rail: 'بلیت برای هر مسافر',
  bus: 'بلیت برای هر مسافر',
  company_car: 'خودرو و راننده شرکت',
  contractor_car: 'خودروی تأمین‌شده پیمانکار',
  personal_car: 'بدون نیاز به تهیهٔ بلیت',
}
/** the order on screen: public transport, then the cars */
const ORDER: Transport[] = ['air', 'rail', 'bus', 'company_car', 'contractor_car', 'personal_car']

/**
 * The six ways to travel, as a radio group of cards. The chosen card's icon tile fills with the accent and the icon
 * glides in from the travel direction (RTL: from the right), with a check badge — all CSS transitions on transform
 * and opacity, under 250 ms and interruptible; arrow keys move the choice like any radio group.
 */
export function TransportCards({ value, onChange, disabled, name }: { value: Transport | null; onChange: (t: Transport) => void; disabled?: boolean; name: string }) {
  const move = (from: number, step: number) => {
    const next = ORDER[(from + step + ORDER.length) % ORDER.length]
    onChange(next)
    requestAnimationFrame(() => (document.querySelector(`[data-transport-group="${CSS.escape(name)}"] [data-k="${next}"]`) as HTMLElement | null)?.focus())
  }
  return (
    <div className="ms-transport" role="radiogroup" aria-label={name} data-transport-group={name}>
      {ORDER.map((k, i) => {
        const Icon = TRANSPORT_ICON[k]
        const on = value === k
        return (
          <button
            key={k}
            type="button"
            role="radio"
            data-k={k}
            aria-checked={on}
            tabIndex={on || (!value && i === 0) ? 0 : -1}
            disabled={disabled}
            className={`ms-transport-card ${on ? 'is-on' : ''}`}
            onClick={() => onChange(k)}
            onKeyDown={(e) => {
              // RTL: the left arrow goes forward
              if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); move(i, 1) }
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); move(i, -1) }
            }}
          >
            <span className="ms-transport-ico" aria-hidden>
              <Icon size={22} strokeWidth={1.7} />
              <span className="ms-transport-tick"><Check size={11} strokeWidth={3} /></span>
            </span>
            <b>{TRANSPORT_LABEL[k]}</b>
            <small>{TRANSPORT_HINT[k]}</small>
          </button>
        )
      })}
    </div>
  )
}

/** «HH:MM» shown with Persian digits */
export const faTime = (t: string | null | undefined) => (t ? faNum(t) : '—')

/** a signed shift in minutes as «۲ ساعت و ۱۰ دقیقه دیرتر» */
export function shiftText(min: number): string {
  if (min === 0) return 'مطابق زمان پیشنهادی'
  const a = Math.abs(min), h = Math.floor(a / 60), m = a % 60
  const parts = [h ? `${faNum(h)} ساعت` : '', m ? `${faNum(m)} دقیقه` : ''].filter(Boolean).join(' و ')
  return `${parts} ${min > 0 ? 'دیرتر' : 'زودتر'} از زمان پیشنهادی`
}
