import { JalaliDateInput } from './JalaliDateInput'

/**
 * A Jalali date with a time of day, for fields that were `<input type="datetime-local">`. The value keeps that input's
 * format (local `YYYY-MM-DDTHH:mm`), so the callers' parsing is unchanged; only what the person sees and picks is Jalali.
 * `max` (same format) caps the value, e.g. a meeting that cannot be in the future.
 */
export function JalaliDateTimeInput({ value, onChange, max, label }: { value: string; onChange: (v: string) => void; max?: string; label?: string }) {
  const date = value.slice(0, 10), time = value.slice(11, 16)
  const emit = (d: string, t: string) => {
    if (!d) { onChange(''); return }
    let v = `${d}T${t || '08:00'}`
    if (max && v > max) v = max
    onChange(v)
  }
  return (
    <span className="jdt" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 7.5rem', gap: '.35rem', alignItems: 'center' }}>
      <JalaliDateInput value={date} onChange={(d) => emit(d, time)} />
      <TimeOfDay label={label} value={time} disabled={!date} onChange={(t) => emit(date, t)} />
    </span>
  )
}

const FA = (n: number) => String(n).padStart(2, '0').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
/**
 * A time of day as two lists, minute then hour read right to left as «۱۴:۳۰»: Persian digits, 24-hour, no AM/PM.
 * Minutes step by five; an existing value off that step stays selectable.
 */
export function TimeOfDay({ value, onChange, disabled, label }: { value: string; onChange: (v: string) => void; disabled?: boolean; label?: string }) {
  const [h, m] = value ? value.split(':').map(Number) : [NaN, NaN]
  const mins = Array.from({ length: 12 }, (_, i) => i * 5)
  if (!Number.isNaN(m) && !mins.includes(m)) mins.push(m), mins.sort((a, b) => a - b)
  const set = (hh: number, mm: number) => onChange(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`)
  return (
    <span className="tod" dir="ltr" role="group" aria-label={label ? `ساعت ${label}` : 'ساعت'}>
      <select className="tod-sel" aria-label="ساعت" disabled={disabled} value={Number.isNaN(h) ? '' : h} onChange={(e) => set(Number(e.target.value), Number.isNaN(m) ? 0 : m)}>
        {Number.isNaN(h) && <option value="">--</option>}
        {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{FA(i)}</option>)}
      </select>
      <b aria-hidden>:</b>
      <select className="tod-sel" aria-label="دقیقه" disabled={disabled} value={Number.isNaN(m) ? '' : m} onChange={(e) => set(Number.isNaN(h) ? 8 : h, Number(e.target.value))}>
        {Number.isNaN(m) && <option value="">--</option>}
        {mins.map((x) => <option key={x} value={x}>{FA(x)}</option>)}
      </select>
    </span>
  )
}
