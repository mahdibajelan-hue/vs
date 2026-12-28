import type { Mission, MissionStatus } from '../types'
import type { CurrentUser } from '../repo/types'
import type { View } from '../nav'
import { daysBetween, todayIso } from './fa'
import { requestTurn, TURN_LABEL } from './requests'
import { stageTimes, type StageEvent, type StageTimes } from './stageTimes'

/**
 * The mission workflow and who owns each step:
 *   ۱ کارمند            درخواست مأموریت را ثبت و ارسال می‌کند
 *   ۲ مجری طرح          تأیید اولیه درخواست
 *   ۳ امور اداری        فرم درخواست تهیهٔ بلیت را صادر می‌کند؛ متقاضی، مجری طرح و امور اداری امضا می‌کنند و برای پشتیبانی می‌رود
 *   ۴ پشتیبانی          بلیت یا خودروی هر مسافر در هر مسیر را تهیه و ثبت می‌کند؛ متقاضی در کارتابل باخبر می‌شود
 *   ۵ کارمند            شب‌ها گزارش کوتاه روز و پس از بازگشت گزارش بازدید را ثبت می‌کند
 *   ۶ مجری طرح          تأیید گزارش
 *   ۷ امور اداری        بررسی، تأیید و امضای کلیم هزینه‌های مأموریت اداری
 * A trip by personal car skips ۳ and ۴.
 */
export const STEPS = ['درخواست', 'تأیید مجری طرح', 'فرم بلیت (اداری)', 'تهیهٔ بلیت (پشتیبانی)', 'بازدید و گزارش', 'تأیید گزارش (مجری)', 'کلیم (امور اداری)']
export const STEP_OWNER = ['کارمند', 'مجری طرح', 'امور اداری', 'پشتیبانی', 'کارمند', 'مجری طرح', 'امور اداری']

/** Index of the step a mission is currently on (STEPS.length = everything done). */
export function stepIndex(status: MissionStatus): number {
  switch (status) {
    case 'draft':
    case 'returned':
      return 0
    case 'pending_approval':
      return 1
    case 'ticket_request':
      return 2
    case 'ticketing':
      return 3
    case 'approved':
    case 'debrief':
    case 'revision_requested':
      return 4
    case 'report_review':
      return 5
    case 'ready_for_claim':
      return 6
    case 'claimed':
      return 7
    default:
      return -1
  }
}

/** Who currently has to act on the mission. */
export function waitingOn(m: Mission): string | null {
  switch (m.status) {
    case 'draft':
    case 'returned':
    case 'approved':
    case 'debrief':
    case 'revision_requested':
      return 'کارمند'
    case 'pending_approval':
    case 'report_review':
      return 'مجری طرح'
    case 'ticket_request':
      return 'امضاها و امور اداری'
    case 'ticketing':
      return 'پشتیبانی'
    case 'ready_for_claim':
      return m.claimStage === 'manager' ? 'تأیید کلیم توسط مجری طرح' : m.claimStage === 'admin_affairs' ? 'ثبت و امضای امور اداری' : 'متقاضی (ثبت اقلام شخصی کلیم)'
    default:
      return null
  }
}

export interface NextStep {
  label: string
  view: View
  tone: 'accent' | 'warn' | 'good' | 'info'
  hint: string
  /** Whose court the ball is in. */
  owner: 'requester' | 'manager' | 'adminAffairs' | 'support'
}

/** What this user can do next with this mission, if anything. */
export function nextStepFor(m: Mission, user: CurrentUser | null): NextStep | null {
  if (!user) return null
  const isReq = m.requesterId === user.id
  const isMgr = user.isManager || m.approverId === user.id
  const isAA = user.isAdminAffairs
  const isSup = !!user.isSupport
  // a form beside the main path (a later return ticket, a cancellation, …) comes first: the mission's own state does not show it
  if (!['cancelled', 'rejected'].includes(m.status)) for (const r of m.openRequests ?? []) {
    const turn = requestTurn(r, r.signed, { isReq, canApprove: isMgr && (!isReq || !!user.isAdmin), isAA, isSup, isAdmin: !!user.isAdmin })
    if (turn) return { label: TURN_LABEL[turn](r), view: { kind: 'mission', id: m.id, req: r.id }, tone: 'warn', hint: `${m.requesterName} · ${m.destination || 'مأموریت'}`, owner: turn === 'sign' ? 'requester' : turn === 'approve' ? 'manager' : turn === 'send' ? 'adminAffairs' : 'support' }
  }
  switch (m.status) {
    case 'draft':
      return isReq ? { label: 'تکمیل و ارسال درخواست', view: { kind: 'form', id: m.id }, tone: 'accent', hint: 'درخواست هنوز ارسال نشده است.', owner: 'requester' } : null
    case 'returned':
      return isReq ? { label: 'اصلاح درخواست', view: { kind: 'form', id: m.id }, tone: 'warn', hint: m.managerComment || m.adminComment || 'درخواست برای اصلاح برگردانده شد.', owner: 'requester' } : null
    case 'pending_approval':
      return isMgr ? { label: 'بررسی درخواست', view: { kind: 'mission', id: m.id }, tone: 'warn', hint: 'منتظر تأیید شما (مجری طرح) است.', owner: 'manager' } : null
    case 'ticket_request':
      if (isAA) return { label: 'فرم درخواست بلیت: امضا و ارسال', view: { kind: 'mission', id: m.id }, tone: 'warn', hint: 'فرم را با امضای متقاضی، مجری طرح و امور اداری برای پشتیبانی بفرستید.', owner: 'adminAffairs' }
      if (isReq || isMgr) return { label: 'امضای فرم درخواست بلیت', view: { kind: 'mission', id: m.id }, tone: 'warn', hint: 'فرم درخواست تهیهٔ بلیت منتظر امضاست.', owner: isReq ? 'requester' : 'manager' }
      return null
    case 'ticketing':
      return isSup || isAA ? { label: 'تهیه و ثبت بلیت / خودرو', view: { kind: 'mission', id: m.id }, tone: 'warn', hint: `سفر ${m.requesterName} از ${m.originCity || 'مبدأ'} به ${m.destinationCity || m.destination || 'مقصد'}${m.companions.length ? ` (+${m.companions.length} همراه)` : ''}`, owner: 'support' } : null
    case 'approved': {
      if (!isReq) return null
      const late = m.endDate < todayIso() ? daysBetween(m.endDate, todayIso()) : 0
      return { label: 'ثبت گزارش بازدید', view: { kind: 'interview', id: m.id }, tone: 'accent', hint: late > 0 ? `${late} روز از پایان مأموریت گذشته است.` : 'پس از بازگشت از مأموریت، گزارش بازدید را ثبت کنید.', owner: 'requester' }
    }
    case 'debrief':
      return isReq ? { label: 'ادامه گزارش‌گیری', view: { kind: 'interview', id: m.id }, tone: 'accent', hint: 'گفت‌وگوی گزارش نیمه‌تمام است.', owner: 'requester' } : null
    case 'revision_requested':
      return isReq ? { label: 'اصلاح گزارش', view: { kind: 'interview', id: m.id }, tone: 'warn', hint: m.managerComment || 'مجری طرح گزارش را برای اصلاح برگرداند.', owner: 'requester' } : null
    case 'report_review':
      return isMgr ? { label: 'بررسی گزارش', view: { kind: 'report', id: m.id }, tone: 'warn', hint: 'گزارش منتظر تأیید نهایی شماست.', owner: 'manager' } : null
    case 'ready_for_claim':
      if (!m.claimStage || m.claimStage === 'requester' || m.claimStage === 'calc') return isReq ? { label: 'ثبت اقلام شخصی و امضای کلیم', view: { kind: 'mission', id: m.id }, tone: 'warn', hint: m.adminComment || 'گزارش تأیید شد؛ اقلامی را که خودتان پرداخت کرده‌اید ثبت و کلیم هزینه‌ها را امضا کنید.', owner: 'requester' } : null
      if (m.claimStage === 'manager') return isMgr && !isReq ? { label: 'تأیید کلیم', view: { kind: 'mission', id: m.id }, tone: 'warn', hint: 'متقاضی کلیم را تأیید کرد؛ منتظر تأیید شما (مجری طرح) است.', owner: 'manager' } : null
      if (m.claimStage === 'admin_affairs') return isAA ? { label: 'ثبت در سامانهٔ نیروی انسانی و امضای کلیم', view: { kind: 'mission', id: m.id }, tone: 'warn', hint: 'متقاضی و مجری طرح کلیم را تأیید کردند.', owner: 'adminAffairs' } : null
      return null
    default:
      return null
  }
}

/** days per workflow step and days waiting in the current one, from the mission's status changes */
export function missionStageTimes(m: Mission, events?: StageEvent[]): StageTimes {
  return stageTimes(m, events ?? m.stageLog ?? [], (s) => stepIndex(s as MissionStatus), STEPS.length)
}
