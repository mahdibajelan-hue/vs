import type { CSSProperties } from 'react'
import { BadgeX, CalendarPlus, Check, PenLine, Plane, Repeat, Send, Undo2, UserCheck, type LucideIcon } from 'lucide-react'
import { requestOwner, requestStep, requestSteps, requestTitle, type RequestCore, type RequestKind, type RequestStep } from '../../lib/requests'

const KIND_ICON: Record<RequestKind, LucideIcon> = { book: Undo2, cancel: BadgeX, change: Repeat, extend: CalendarPlus }
const STEP_ICON: Record<RequestStep['key'], LucideIcon> = { requester: PenLine, manager: UserCheck, admin_affairs: Send, support: Plane }

/**
 * The half timeline of one later form (a return ticket, a cancellation, …), under the mission's own seven steps: it hangs
 * from the visit step, so it reads as part of the same mission, and opens on its own. `compact` is the row in the lists.
 */
export function ExtraTimeline({ r, signed, compact, mine, active, when, onOpen }: {
  r: RequestCore; signed: readonly string[]; compact?: boolean; /** it waits for the person looking at it */ mine?: boolean; active?: boolean; when?: string; onOpen?: (el: HTMLElement) => void
}) {
  const steps = requestSteps(r)
  const at = requestStep(r, signed)
  const owner = requestOwner(r, signed)
  const closed = r.status === 'cancelled'
  const state = closed ? 'بسته شد' : at >= steps.length ? 'انجام شد' : mine ? 'منتظر شما' : `منتظر ${owner}`
  const Kind = KIND_ICON[r.kind]
  const body = (
    <>
      <span className="ms-xt-name">
        <span className="ms-xt-kind"><Kind size={compact ? 12 : 15} aria-hidden /></span>
        <span className="min-w-0">
          <b>{requestTitle(r)}</b>
          <small className={mine ? 'is-mine' : ''}>{state}{when && !compact ? ` · ${when}` : ''}</small>
        </span>
      </span>
      <ol className="ms-tl ms-xt-tl is-compact" aria-label={`مراحل ${requestTitle(r)}`}>
        {steps.map((s, i) => {
          const st = closed ? 'skip' : i < at ? 'done' : i === at ? 'now' : 'todo'
          const Icon = st === 'done' ? Check : STEP_ICON[s.key]
          return (
            <li key={s.key} className={`ms-tl-step is-${st} ${st === 'now' && mine ? 'is-warn' : ''}`} style={{ '--i': i } as CSSProperties} aria-current={st === 'now' ? 'step' : undefined} title={`${s.label} · ${s.owner}`}>
              <span className="ms-tl-node"><Icon size={compact ? 11 : 13} aria-hidden /></span>
              {!compact && <span className="ms-tl-label">{s.label}<small>{s.owner}</small></span>}
              {i < steps.length - 1 && <span className="ms-tl-link" aria-hidden><i /></span>}
            </li>
          )
        })}
      </ol>
    </>
  )
  const cls = `ms-xt ${compact ? 'is-compact' : ''} ${mine ? 'is-mine' : ''} ${active ? 'is-open' : ''} ${closed ? 'is-closed' : ''}`
  return onOpen
    ? <button type="button" className={cls} aria-expanded={!!active} aria-label={`باز کردن فرم ${requestTitle(r)} — ${state}`} onClick={(e) => onOpen(e.currentTarget)}>{body}</button>
    : <span className={cls}>{body}</span>
}
