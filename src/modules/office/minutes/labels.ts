/** Persian labels and colours of the minutes and resolutions centre (one place for forms, lists, print and reports) */

export const MTYPE: Record<string, string> = {
  management: 'مدیریتی', technical: 'فنی', executive: 'اجرایی', contractual: 'قراردادی', coordination: 'هماهنگی',
  supervisory: 'نظارتی', followup: 'پیگیری مصوبات', other: 'سایر',
}
export const MODE: Record<string, string> = { in_person: 'حضوری', online: 'آنلاین', hybrid: 'ترکیبی' }

export const M_STATUS: Record<string, { fa: string; c: string; step: number }> = {
  draft: { fa: 'پیش‌نویس', c: '#64748b', step: 0 },
  chair_returned: { fa: 'برگشت از رئیس جلسه', c: '#d97706', step: 0 },
  chair_review: { fa: 'منتظر تأیید رئیس جلسه', c: '#7c5cf0', step: 1 },
  signing: { fa: 'در حال تأیید شرکت‌کنندگان', c: '#0ea5e9', step: 2 },
  final: { fa: 'نهایی و ابلاغ‌شده', c: '#16a34a', step: 3 },
  cancelled: { fa: 'لغوشده', c: '#ef4444', step: -1 },
}

export const P_ROLE: Record<string, string> = { chair: 'رئیس جلسه', secretary: 'دبیر جلسه', member: 'عضو', guest: 'مدعو', observer: 'ناظر' }
export const ATTEND: Record<string, { fa: string; c: string }> = {
  present: { fa: 'حاضر', c: '#16a34a' }, online: { fa: 'حضور آنلاین', c: '#0ea5e9' }, absent: { fa: 'غایب', c: '#ef4444' },
  excused: { fa: 'غایب با عذر', c: '#d97706' }, no_show: { fa: 'غایب بدون اعلام', c: '#b91c1c' },
}
export const SIGN: Record<string, { fa: string; c: string }> = {
  none: { fa: '—', c: '#94a3b8' }, pending: { fa: 'در انتظار تأیید', c: '#d97706' }, approved: { fa: 'تأییدشده', c: '#16a34a' },
  rejected: { fa: 'مخالف (با ذکر دلیل)', c: '#ef4444' }, no_response: { fa: 'عدم اظهارنظر تا پایان مهلت', c: '#64748b' }, exempt: { fa: 'مستثنا از امضا', c: '#94a3b8' },
}

export const R_TYPE: Record<string, string> = {
  resolution: 'مصوبه', commitment: 'تعهد', decision: 'تصمیم مدیریتی', agreement: 'توافق', executive_action: 'اقدام اجرایی', technical_action: 'اقدام فنی',
  contractual_action: 'اقدام قراردادی', review_request: 'درخواست بررسی', referral: 'ارجاع', issue_fix: 'رفع مسئله', other: 'سایر',
}
export const R_PRIORITY: Record<string, { fa: string; c: string }> = {
  low: { fa: 'کم', c: '#64748b' }, medium: { fa: 'متوسط', c: '#0ea5e9' }, high: { fa: 'زیاد', c: '#d97706' }, critical: { fa: 'بحرانی', c: '#ef4444' },
}
/** a resolution's state; «معوق» is not stored: it is a published/in-progress resolution past its deadline */
export const R_STATUS: Record<string, { fa: string; c: string }> = {
  draft: { fa: 'پیش‌نویس', c: '#64748b' }, pending_publish: { fa: 'در انتظار ابلاغ', c: '#7c5cf0' }, published: { fa: 'ابلاغ‌شده', c: '#0ea5e9' },
  in_progress: { fa: 'در حال انجام', c: '#4a4ad1' }, done_pending: { fa: 'انجام‌شده، در انتظار تأیید', c: '#d97706' }, approved: { fa: 'تأییدشده', c: '#16a34a' },
  returned: { fa: 'برگشت‌خورده برای اصلاح', c: '#db2777' }, overdue: { fa: 'معوق', c: '#ef4444' }, cancelled: { fa: 'لغوشده', c: '#94a3b8' },
}
export const OPEN_R = new Set(['published', 'in_progress', 'returned', 'done_pending'])

export interface ResLike { status: string; needs_followup: boolean; due_date: string | null }
/** the state shown to people: a late open resolution that needs follow-up reads «معوق» */
export function effStatus(r: ResLike, today: string): string {
  if (r.needs_followup && r.due_date && r.due_date < today && (r.status === 'published' || r.status === 'in_progress' || r.status === 'returned')) return 'overdue'
  return r.status
}
/** whether a closed resolution was done on time (by the moment its action was verified, else by its claim) */
export function onTime(due: string | null, doneAt: string | null): boolean | null {
  if (!due || !doneAt) return null
  return doneAt.slice(0, 10) <= due
}

export const STEP_KIND: Record<string, string> = {
  submit: 'ارسال برای رئیس جلسه', chair: 'رئیس جلسه', participant: 'شرکت‌کننده', exception: 'ابلاغ با استثنا', publish: 'نهایی‌سازی و ابلاغ',
  amend: 'اصلاح مصوبه پس از ابلاغ', cancel: 'لغو', remind: 'یادآوری', new_version: 'نسخهٔ تازه',
}
export const STEP_RESULT: Record<string, string> = {
  submitted: 'فرستاده شد', approved: 'تأیید', rejected: 'مخالفت', returned: 'برگشت', published: 'ابلاغ شد', amended: 'اصلاح شد',
  cancelled: 'لغو شد', reminded: 'یادآوری شد', opened: 'باز شد',
}
export const POLICY: Record<string, string> = {
  all_responded: 'همهٔ شرکت‌کنندگان پاسخ داده باشند (تأیید یا مخالفت مستند)',
  all_approved: 'همهٔ شرکت‌کنندگان تأیید کرده باشند',
  chair_only: 'تأیید رئیس جلسه کافی است',
}
