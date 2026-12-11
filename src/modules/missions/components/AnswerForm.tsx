import { useMemo } from 'react'
import { Loader2, Mic, Square, Sparkles } from 'lucide-react'
import { formOf, type FormField } from '../lib/answerForm'

interface Props {
  template: string
  values: Record<number, string>
  onChange: (line: number, value: string) => void
  /** the field whose microphone is on (null: none) */
  micLine: number | null
  onMic: (line: number) => void
  micState: { supported: boolean; listening: boolean; transcribing: boolean; reason: string }
  /** the words being heard for the field with the live microphone */
  interim: string
  onFocusLine: (line: number) => void
  disabled?: boolean
  /** sentences from the nightly reports that may belong here: a tap adds one to the last box used */
  extras?: string[]
  onExtra?: (s: string) => void
}

/** «موردی نبود» for a plain question; a field with listed options («محقق شد / تا حدی / محقق نشد») gets those */
function quickOf(f: FormField): string[] {
  if (f.options.length) return f.options
  if (f.small) return ['نمی‌دانم']
  return ['موردی نبود', 'نمی‌دانم']
}

/**
 * The answer template as separate boxes. Each box has its own microphone, so dictation always lands in the box whose
 * microphone was pressed (the old single text area wrote at the end on phones). Repeating «what · who · by when» blocks
 * are laid out as one table row each.
 */
export function AnswerForm({ template, values, onChange, micLine, onMic, micState, interim, onFocusLine, disabled, extras = [], onExtra }: Props) {
  const groups = useMemo(() => formOf(template), [template])

  const field = (f: FormField, compact = false) => {
    const live = micLine === f.line && (micState.listening || micState.transcribing)
    const v = values[f.line] ?? ''
    const shown = live && interim ? `${v}${v ? ' ' : ''}${interim}` : v
    const quick = compact ? [] : quickOf(f)
    const id = `af-${f.line}`
    return (
      <div key={f.line} className={`ms-af-field${live ? ' is-live' : ''}${v.trim() ? ' is-filled' : ''}`}>
        {!compact && (
          <label htmlFor={id} className="ms-af-label">
            {f.label}
            {f.hint && !f.numeric && <span className="ms-muted"> ({f.hint})</span>}
          </label>
        )}
        <div className="ms-af-row">
          {f.numeric ? (
            <span className="ms-af-num">
              <input id={id} className="ms-input" inputMode="decimal" dir="rtl" value={shown} disabled={disabled} placeholder="—" aria-label={f.label}
                onFocus={() => onFocusLine(f.line)} onChange={(e) => onChange(f.line, e.target.value)} />
              <span className="ms-muted">٪</span>
            </span>
          ) : (
            <textarea id={id} className="ms-textarea ms-af-input" dir="rtl" rows={f.small || compact ? 1 : 2} value={shown} disabled={disabled}
              placeholder={live ? 'در حال گوش دادن… صحبت کنید' : compact ? f.label : 'بنویسید یا با میکروفون بگویید'} aria-label={f.label}
              onFocus={() => onFocusLine(f.line)} onChange={(e) => onChange(f.line, e.target.value)} />
          )}
          {!f.numeric && (
            <button type="button" className={`ms-btn ms-btn-icon ms-af-mic${live ? ' ms-mic-live' : ''}`} disabled={disabled || !micState.supported || (micState.transcribing && !live)}
              onClick={() => onMic(f.line)} aria-label={live ? `توقف ضبط «${f.label}»` : `گفتن «${f.label}»`} title={micState.supported ? 'گفتن با صدا' : micState.reason}>
              {live && micState.transcribing ? <Loader2 size={16} className="animate-spin" aria-hidden /> : live ? <Square size={14} aria-hidden /> : <Mic size={16} aria-hidden />}
            </button>
          )}
        </div>
        {quick.length > 0 && (
          <div className="ms-af-quick">
            {quick.map((q) => (
              <button key={q} type="button" className={`ms-chip${v.trim() === q ? ' is-on' : ''}`} disabled={disabled} onClick={() => onChange(f.line, v.trim() === q ? '' : q)}>{q}</button>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="ms-af">
      {extras.length > 0 && onExtra && (
        <div className="ms-af-extras">
          <p className="ms-af-label"><Sparkles size={13} aria-hidden /> از گزارش‌های شبانهٔ شما — برای افزودن به آخرین خانه بزنید</p>
          <div className="ms-af-quick">{extras.map((s) => <button key={s} type="button" className="ms-chip" disabled={disabled} onClick={() => onExtra(s)}>{s}</button>)}</div>
        </div>
      )}
      {groups.map((g, gi) => {
        if (g.table) {
          const [item, ...rest] = g.rows as FormField[]
          return (
            <div key={gi} className="ms-af-table">
              <span className="ms-af-table-n">{item.label}</span>
              <div className="ms-af-table-cells">
                {field({ ...item, label: 'چه کاری' }, false)}
                <div className="ms-af-table-small">{rest.map((f) => <div key={f.line}><span className="ms-af-label">{f.label}</span>{field(f, true)}</div>)}</div>
              </div>
            </div>
          )
        }
        return (
          <div key={gi} className="ms-af-group">
            {g.rows.map((r) => (r.kind === 'header' ? <p key={r.line} className="ms-af-head">{r.text}</p> : field(r)))}
          </div>
        )
      })}
    </div>
  )
}
