import type { CSSProperties } from 'react'
import { Check, FileCheck2, NotebookPen, PenLine, Plane, Send, UserCheck, Wallet, type LucideIcon } from 'lucide-react'
import { STEPS, STEP_OWNER, stepIndex } from '../lib/workflow'
import type { MissionStatus } from '../types'
import { durationText } from '../lib/stageTimes'

/** One icon per workflow step (same order as STEPS): request · executive approval · ticket form · tickets · visit & report · report approval · claim. */
const STEP_ICON: LucideIcon[] = [Send, UserCheck, PenLine, Plane, NotebookPen, FileCheck2, Wallet]

/**
 * The mission's seven-step timeline. Done = green with the step's own icon and a tick, current = accent (orange when the
 * mission was sent back), upcoming = quiet outline. Motion is state indication only: nodes and connectors stagger in once
 * on mount (transform/opacity), and the current step carries a slow ring. `compact` is the icon-only version for list rows.
 */
export function MissionTimeline({ status, compact, durations, onOpen, active, skipped = [] }: {
  status: MissionStatus; compact?: boolean; durations?: (number | null)[]
  /** steps passed over (the report and its approval, when the claim was settled without the report) */
  skipped?: number[]
  /** when given, the steps reached so far are buttons that open their document */
  onOpen?: (step: number, el: HTMLElement) => void
  /** the step whose document is open */
  active?: number | null
}) {
  const idx = stepIndex(status)
  if (idx < 0) return null
  const sentBack = status === 'returned' || status === 'revision_requested'
  // the time each step took, written small under its connector (the current one counts on, in the accent)
  const dur = (i: number) => (durations && i <= idx && durations[i] != null ? durationText(durations[i]!) : null)
  return (
    <ol className={`ms-tl ${compact ? 'is-compact' : ''} ${durations ? 'has-dur' : ''}`} aria-label="مراحل مأموریت">
      {STEPS.map((label, i) => {
        const state = skipped.includes(i) && i < idx ? 'skip' : i < idx ? 'done' : i === idx ? 'now' : 'todo'
        const Icon = STEP_ICON[i]
        return (
          <li
            key={label}
            className={`ms-tl-step is-${state} ${state === 'now' && sentBack ? 'is-warn' : ''}`}
            style={{ '--i': i } as CSSProperties}
            aria-current={state === 'now' ? 'step' : undefined}
            title={`${label} · ${STEP_OWNER[i]}${dur(i) ? ` · ${i === idx ? 'تاکنون ' : ''}${dur(i)}` : ''}`}
          >
            {onOpen && i <= idx ? (
              <button type="button" className={`ms-tl-node is-btn ${active === i ? 'is-open' : ''}`} aria-label={`باز کردن ${label}`} aria-expanded={active === i} onClick={(e) => onOpen(i, e.currentTarget)}>
                <Icon size={compact ? 12 : 17} aria-hidden />
                {state === 'done' && !compact && <span className="ms-tl-tick"><Check size={9} strokeWidth={3.5} aria-hidden /></span>}
              </button>
            ) : (
              <span className="ms-tl-node">
                <Icon size={compact ? 12 : 17} aria-hidden />
                {state === 'done' && !compact && <span className="ms-tl-tick"><Check size={9} strokeWidth={3.5} aria-hidden /></span>}
              </span>
            )}
            {!compact && (
              <span className="ms-tl-label">
                {label}
                <small>{state === 'skip' ? 'بدون گزارش' : STEP_OWNER[i]}</small>
              </span>
            )}
            {i < STEPS.length - 1 && <span className="ms-tl-link" aria-hidden><i /></span>}
            {dur(i) && <span className={`ms-tl-dur ${i === STEPS.length - 1 ? 'is-last' : ''}`}>{dur(i)}</span>}
          </li>
        )
      })}
    </ol>
  )
}
