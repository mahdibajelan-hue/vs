import type { MtlDiscrepancy } from '../../types'
import type { Detected } from './discrepancies'
import { faNum } from './fmt'
import type { RegisterRow } from './register'

export interface MtoStep { id: 'contract' | 'employer' | 'design' | 'match' | 'inquiry' | 'settle' | 'approve' | 'announce'; title: string; note: string; sub: 'match' | 'employer' | 'inquiry' | 'discrepancy' | 'register'; state: 'done' | 'current' | 'todo' }

/** Differences between the two lists that nobody has decided yet — also those the discrepancy page has not stored so far. */
export function undecided(detected: Pick<Detected, 'kind' | 'fingerprint'>[], stored: Pick<MtlDiscrepancy, 'fingerprint' | 'status' | 'decision'>[]): number {
  const by = new Map(stored.map((d) => [d.fingerprint, d]))
  return detected.filter((x) => {
    if (x.kind !== 'qty_diff' && x.kind !== 'not_in_contract') return false
    const d = by.get(x.fingerprint)
    return !d || d.status === 'open' || d.status === 'cleared' || ((d.status === 'in_review' || d.status === 'escalated') && !d.decision)
  }).length
}

/** The road of MTO control, from the two files to the letters: what is done, what comes next, and on which page. */
export function mtoSteps(a: { contractItems: number; /** rows of the employer's list; the ones that are neither at site nor on their way */ employerItems?: number; employerOpen?: number; revisions: { status: 'draft' | 'current' | 'superseded' }[]; /** goods beyond the contract: not asked from the employer's stores yet; asked and unanswered */ toAsk?: number; asked?: number; undecided: number; pendingChanges: number; register: Pick<RegisterRow, 'stage'>[] }): MtoStep[] {
  const n = (x: number) => faNum(x, 0)
  const draft = a.revisions.some((r) => r.status === 'draft'), current = a.revisions.some((r) => r.status === 'current')
  const letters = a.register.filter((r) => r.stage === 'ready' || r.stage === 'ask_price').length, prices = a.register.filter((r) => r.stage === 'quote_wait').length, waiting = a.register.filter((r) => r.stage === 'price_wait').length
  const raw: (Omit<MtoStep, 'state'> & { ok: boolean })[] = [
    { id: 'contract', title: 'بارگذاری MTO پیمان', sub: 'match', ok: a.contractItems > 0, note: a.contractItems ? `${n(a.contractItems)} قلم` : 'وارد نشده' },
    // not every contract has such goods: an empty list never holds the work up
    { id: 'employer', title: 'کالای در تعهد کارفرما', sub: a.employerItems ? 'employer' : 'match', ok: true, note: a.employerItems ? `${n(a.employerItems)} ردیف${a.employerOpen ? `، ${n(a.employerOpen)} نرسیده` : ''}` : 'اگر هست، بارگذاری شود' },
    { id: 'design', title: 'بارگذاری MTO طراحی', sub: 'match', ok: draft || current, note: draft ? 'پیش‌نویس' : current ? 'وارد شد' : 'وارد نشده' },
    { id: 'match', title: 'تطبیق فهرست‌ها', sub: 'match', ok: current && !draft, note: draft ? 'نهایی نشده' : current ? 'نهایی شد' : 'منتظر فایل‌ها' },
    { id: 'inquiry', title: 'استعلام از انبار کارفرما', sub: 'inquiry', ok: !a.toAsk && !a.asked, note: a.toAsk ? `${n(a.toAsk)} قلم استعلام نشده` : a.asked ? `${n(a.asked)} قلم منتظر پاسخ` : 'موردی نمانده' },
    { id: 'settle', title: 'رفع مغایرت‌ها', sub: 'discrepancy', ok: a.undecided === 0, note: a.undecided ? `${n(a.undecided)} بدون تصمیم` : 'تصمیم گرفته شد' },
    { id: 'approve', title: 'تأیید تغییر مقدار', sub: 'discrepancy', ok: a.pendingChanges === 0, note: a.pendingChanges ? `${n(a.pendingChanges)} در انتظار` : 'موردی نمانده' },
    { id: 'announce', title: 'ابلاغ به پیمانکار', sub: 'register', ok: letters + prices + waiting === 0, note: letters ? `${n(letters)} قلم آمادهٔ نامه` : prices ? `${n(prices)} قیمت منتظر تأیید` : waiting ? `${n(waiting)} منتظر قیمت` : 'موردی نمانده' },
  ]
  // a later step cannot be finished before the ones it depends on
  const first = raw.findIndex((s) => !s.ok)
  return raw.map(({ ok, ...s }, i) => ({ ...s, note: ok && first >= 0 && i > first && i > 3 ? '' : s.note, state: first < 0 || i < first ? 'done' : i === first ? 'current' : 'todo' }))
}
