/**
 * How long a mission spent in each workflow step, and how long it has been waiting in the current one — pure, no I/O.
 *
 * The source is the mission's event log (ms_events): every status change since migration 004 carries `detail.to`;
 * older events only have their name, which is mapped to the status it led to. Time spent in a step is the sum of
 * every stretch the mission stood in a status of that step (a return or a step back adds up, it is not lost).
 */

export interface StageEvent { event: string; at: string; to?: string | null }

/** the status an older event (without `detail.to`) led to */
const EVENT_TO: Record<string, string> = {
  submit_request: 'pending_approval', return_request: 'returned', reject_request: 'rejected', issue_ticket: 'approved', return_ticket: 'returned',
  send_ticket_request: 'ticketing', start_debrief: 'debrief', submit_report: 'report_review', return_report: 'revision_requested',
  approve_report: 'ready_for_claim', waive_report: 'ready_for_claim', approve_claim: 'claimed', cancel: 'cancelled',
}
const FINAL = new Set(['claimed', 'cancelled', 'rejected'])
const DAY = 864e5

export interface StageTimes {
  /** days spent in each step (index = step), null when the mission never stood there */
  perStep: (number | null)[]
  /** days in the current step so far (null when the mission is finished or cancelled) */
  currentDays: number | null
  /** when the current step began */
  currentSince: string | null
}

export function stageTimes(
  m: { status: string; createdAt: string; needsTicket?: boolean },
  events: StageEvent[],
  stepOf: (status: string) => number,
  steps: number,
  now = Date.now(),
): StageTimes {
  // the status sequence: created as a draft, then every change in time order
  const seq: { at: number; status: string }[] = [{ at: Date.parse(m.createdAt), status: 'draft' }]
  for (const e of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    const to = e.to || (e.event === 'approve_request' ? (m.needsTicket ? 'ticketing' : 'approved') : EVENT_TO[e.event])
    if (!to || to === seq[seq.length - 1].status) continue
    seq.push({ at: Date.parse(e.at), status: to })
  }
  // events that are missing (or older than the log) must not leave the mission in the wrong place
  if (seq[seq.length - 1].status !== m.status && stepOf(seq[seq.length - 1].status) !== stepOf(m.status)) seq.push({ at: seq[seq.length - 1].at, status: m.status })

  const perStep: (number | null)[] = Array.from({ length: steps }, () => null)
  seq.forEach((s, i) => {
    const step = stepOf(s.status)
    if (step < 0 || step >= steps || FINAL.has(s.status)) return
    const end = i + 1 < seq.length ? seq[i + 1].at : now
    perStep[step] = (perStep[step] ?? 0) + Math.max(0, end - s.at) / DAY
  })

  if (FINAL.has(m.status)) return { perStep, currentDays: null, currentSince: null }
  // the current step began where the last unbroken run of the same step began
  const cur = stepOf(m.status)
  let k = seq.length - 1
  while (k > 0 && stepOf(seq[k - 1].status) === cur) k--
  return { perStep, currentDays: Math.max(0, now - seq[k].at) / DAY, currentSince: new Date(seq[k].at).toISOString() }
}

const fa = (n: number) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])

/** «۳ روز», «۵ ساعت», «کمتر از ۱ ساعت» */
export function durationText(days: number): string {
  if (days >= 1) return `${fa(Math.round(days))} روز`
  const h = Math.floor(days * 24)
  return h >= 1 ? `${fa(h)} ساعت` : 'کمتر از ۱ ساعت'
}
