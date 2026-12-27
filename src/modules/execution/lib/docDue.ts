/**
 * One meaning of «overdue document» for the engineering and basic-design pages, the health centre and the site report.
 * Whoever holds the document answers for its date: with the maker the planned preparation counts, with the reviewer the
 * planned approval. The day itself is not late yet.
 */
import type { EngStatus } from '../epcTypes'

export type DocCourt = 'contractor' | 'consultant' | 'done'
/** not started, in preparation, returned (Commented / Rejected) and Approved as Noted (the final revision is due) are
 *  the contractor's; a submission waiting for review is the consultant's */
export function courtOf(status: EngStatus): DocCourt {
  if (status === 'issued' || status === 'pending_approval') return 'consultant'
  return status === 'approved' || status === 'superseded' ? 'done' : 'contractor'
}
export interface DueDoc { status: string; plannedPrepared: string | null; actualPrepared?: string | null; plannedApproved: string | null; actualApproved?: string | null }
const d10 = (x: string | null | undefined) => (x ? x.slice(0, 10) : null)
/** the date the document is judged by now; null when it is finished or has no planned date */
export function docDue(d: DueDoc): string | null {
  const c = courtOf(d.status as EngStatus)
  return c === 'done' ? null : d10(c === 'contractor' ? d.plannedPrepared ?? d.plannedApproved : d.plannedApproved)
}
/** days past that date on `at`. For a day before today the present status says nothing, so the recorded dates decide. */
export function docOverdue(d: DueDoc, at: string, today: string = at): number {
  let due: string | null
  if (at >= today) due = docDue(d)
  else {
    const prep = d10(d.actualPrepared), appr = d10(d.actualApproved)
    due = appr && appr <= at ? null : prep && prep <= at ? d10(d.plannedApproved) : d10(d.plannedPrepared ?? d.plannedApproved)
  }
  return due && due < at ? Math.round((Date.parse(`${at}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86400000) : 0
}
