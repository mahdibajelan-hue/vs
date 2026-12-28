/**
 * What changes in a trip after its tickets are booked: a return ticket asked for later, a ticket given back, another
 * flight, a longer mission. Each is a ticket request (supabase/missions/025) with its own short path, drawn as a half
 * timeline under the mission's own: applicant → project executive → Administrative Affairs → support.
 * The words match ms_request_title / ms_my_requests in the database, so the bell, the kartabl and the page say the same.
 */
export type RequestKind = 'book' | 'cancel' | 'change' | 'extend'
export type ChangeKind = Exclude<RequestKind, 'book'>
export type ChangeReason = 'airline' | 'delay' | 'mission_off' | 'work' | 'personal' | 'other'
type Dir = 'out' | 'back'

export const REASON_LABEL: Record<ChangeReason, string> = {
  airline: 'پرواز را شرکت حمل لغو کرد', delay: 'تأخیر طولانی پرواز', mission_off: 'مأموریت منتفی شد', work: 'کار در محل زودتر یا دیرتر تمام می‌شود', personal: 'عذر متقاضی', other: 'دلیل دیگر',
}
/** the reasons that make sense for each form, the likeliest first */
export const REASONS_OF: Record<ChangeKind, ChangeReason[]> = {
  cancel: ['airline', 'mission_off', 'delay', 'work', 'personal', 'other'],
  change: ['airline', 'delay', 'work', 'personal', 'other'],
  extend: ['work', 'airline', 'delay', 'personal', 'other'],
}

/** the part of a request that its path depends on */
export interface RequestCore { kind: RequestKind; later: boolean; directions: Dir[]; status: 'awaiting_signatures' | 'sent' | 'issued' | 'cancelled'; service: boolean }

/** a request beside the mission's own ticket form: it has its own half timeline */
export const isExtra = (r: Pick<RequestCore, 'kind' | 'later'>) => r.kind !== 'book' || r.later

const ways = (d: Dir[]) => (d.length === 2 ? 'رفت و برگشت' : d[0] === 'back' ? 'برگشت' : 'رفت')
export function requestTitle(r: Pick<RequestCore, 'kind' | 'later' | 'directions'>): string {
  if (r.kind === 'extend') return 'تمدید مأموریت'
  if (r.kind === 'cancel') return `لغو بلیت ${ways(r.directions)}`
  if (r.kind === 'change') return `تغییر سفر ${ways(r.directions)}`
  return r.later ? 'بلیت برگشت' : 'درخواست تهیهٔ بلیت'
}

export interface RequestStep { key: 'requester' | 'manager' | 'admin_affairs' | 'support'; label: string; owner: string }
/** the steps of a request; an extension that needs no ticket ends with the executive */
export function requestSteps(r: Pick<RequestCore, 'kind' | 'service'>): RequestStep[] {
  const head: RequestStep[] = [{ key: 'requester', label: 'درخواست', owner: 'متقاضی' }, { key: 'manager', label: 'تأیید مجری طرح', owner: 'مجری طرح' }]
  if (r.kind === 'extend' && !r.service) return head
  return [...head, { key: 'admin_affairs', label: 'ارسال به پشتیبانی', owner: 'امور اداری' }, { key: 'support', label: r.kind === 'cancel' ? 'ابطال و تسویه' : r.kind === 'book' ? 'تهیهٔ بلیت' : 'بلیت تازه', owner: 'پشتیبانی' }]
}

/** the step a request stands on (= the number of its steps when it is complete) */
export function requestStep(r: RequestCore, signed: readonly string[]): number {
  if (r.status === 'issued') return requestSteps(r).length
  if (r.status === 'sent') return 3
  return !signed.includes('requester') ? 0 : !signed.includes('manager') ? 1 : 2
}
/** whom an open request waits for */
export const requestOwner = (r: RequestCore, signed: readonly string[]): string | null => requestSteps(r)[requestStep(r, signed)]?.owner ?? null

export type RequestTurn = 'sign' | 'approve' | 'send' | 'issue'
export interface Viewer { isReq: boolean; canApprove: boolean; isAA: boolean; isSup: boolean; isAdmin: boolean }
/** what this person has to do on a request now (the same rules as ms_my_requests) */
export function requestTurn(r: RequestCore, signed: readonly string[], w: Viewer): RequestTurn | null {
  if (r.status === 'sent') return w.isSup ? 'issue' : null
  if (r.status !== 'awaiting_signatures') return null
  const step = requestStep(r, signed)
  if (step === 0) return w.isReq ? 'sign' : null
  if (step === 1) return w.canApprove ? 'approve' : null
  return w.isAA && (!w.isReq || w.isAdmin) ? 'send' : null
}
export const TURN_LABEL: Record<RequestTurn, (r: Pick<RequestCore, 'kind' | 'later' | 'directions'>) => string> = {
  sign: (r) => `امضای فرم ${requestTitle(r)}`,
  approve: (r) => `بررسی و تأیید ${requestTitle(r)}`,
  send: (r) => `ارسال ${requestTitle(r)} به پشتیبانی`,
  issue: (r) => (r.kind === 'cancel' ? `ابطال و تسویهٔ بلیت` : r.kind === 'book' ? `تهیهٔ ${requestTitle(r)}` : `تهیهٔ بلیت تازه (${requestTitle(r)})`),
}

/** the penalty of each traveller in the tickets a form gave back (ms_ticket_requests.detail.tickets) */
export function penaltiesOf(tickets: unknown): { participantId: string; name: string; penalty: number }[] {
  const by = new Map<string, { participantId: string; name: string; penalty: number }>()
  for (const k of Array.isArray(tickets) ? (tickets as { participant?: string; name?: string; penalty?: number | string | null }[]) : []) {
    const n = Number(k.penalty ?? 0)
    if (!(n > 0)) continue
    const id = k.participant ?? '', cur = by.get(id || (k.name ?? ''))
    if (cur) cur.penalty += n; else by.set(id || (k.name ?? ''), { participantId: id, name: k.name ?? '', penalty: n })
  }
  return [...by.values()]
}
