import type { Inspection, InspectionPayer, InspectionPoint, InspectionStage, InspectionVerdict } from '../../types'

type Tone = 'bad' | 'warn' | 'good' | 'neutral'
/** the road of one visit; `who` is the one the next move belongs to */
export const INSPECTION_STAGE_FA: Record<InspectionStage, { label: string; tone: Tone; who: string }> = {
  requested: { label: 'منتظر بررسی مشاور', tone: 'bad', who: 'مشاور' }, returned: { label: 'برگشت برای اصلاح', tone: 'bad', who: 'پیمانکار' },
  assigned: { label: 'بازرسی هماهنگ شد', tone: 'warn', who: 'شرکت بازرسی' }, reported: { label: 'منتظر تحلیل مشاور', tone: 'bad', who: 'مشاور' },
  analysed: { label: 'منتظر تصمیم کارفرما', tone: 'bad', who: 'کارفرما' }, closed: { label: 'تمام شد', tone: 'good', who: '' }, cancelled: { label: 'لغو شد', tone: 'neutral', who: '' },
}
/** the same, for a visit the contractor calls: nothing waits for the consultant before the report */
export const stageOf = (i: Pick<Inspection, 'status' | 'arranger'>) => (i.status === 'requested' && i.arranger === 'contractor' ? { label: 'بازرس دعوت نشده است', tone: 'bad' as Tone, who: 'پیمانکار' } : INSPECTION_STAGE_FA[i.status])
export const ARRANGER_FA = { contractor: 'پیمانکار', consultant: 'مشاور' } as const
/** what the consultant answered to the copy */
export const attendText = (attend: boolean | null | undefined, note = '') => (attend == null ? 'رونوشت برای مشاور فرستاده شد؛ هنوز پاسخ نداده است' : `${attend ? 'مشاور در بازرسی شرکت می‌کند' : 'مشاور شرکت نمی‌کند'}${note ? `: ${note}` : ''}`)
export const INSPECTION_POINT_FA: Record<InspectionPoint, string> = { hold: 'نقطهٔ توقف (H)', witness: 'نظارت حضوری (W)', review: 'مرور مدارک (R)', surveillance: 'بازدید تصادفی (S)', final: 'بازرسی نهایی و آزادسازی' }
export const INSPECTION_RESULT_FA: Record<NonNullable<Inspection['result']>, { label: string; tone: Tone }> = { accepted: { label: 'قبول', tone: 'good' }, conditional: { label: 'قبول مشروط', tone: 'warn' }, rejected: { label: 'مردود', tone: 'bad' }, not_done: { label: 'بازرسی انجام نشد', tone: 'neutral' } }
export const VERDICT_FA: Record<InspectionVerdict, { label: string; tone: Tone }> = { release: { label: 'آزادسازی کالا', tone: 'good' }, conditional: { label: 'آزادسازی مشروط', tone: 'warn' }, hold: { label: 'توقف تا رفع ایراد', tone: 'bad' }, reinspect: { label: 'بازرسی مجدد', tone: 'bad' } }
export const PAYER_FA: Record<InspectionPayer, string> = { contractor: 'پیمانکار', consultant: 'مشاور', employer: 'کارفرما' }
export const LOG_FA: Record<string, string> = { request: 'درخواست پیمانکار', resubmit: 'ارسال دوبارهٔ درخواست', return: 'برگشت برای اصلاح', assign: 'هماهنگی با شرکت بازرسی', report: 'ثبت گزارش بازرس', analyse: 'گزارش تحلیلی مشاور', back: 'برگشت گزارش تحلیلی', decide: 'تصمیم کارفرما', attend: 'پاسخ مشاور به رونوشت', cost: 'ثبت هزینه', cancel: 'لغو' }

/** the page the consultant writes has to stay one page */
export const ANALYSIS_LIMIT = { summary: 400, findings: 600, risks: 300, advice: 400 } as const

/** a visit counts once its report has come; a visit that did not take place is counted apart */
export const visited = (i: Pick<Inspection, 'status' | 'result'>) => ['reported', 'analysed', 'closed'].includes(i.status) && i.result !== 'not_done'
/** rial; null: the contractor pays, or the price is not known yet */
export function inspectionCost(i: Pick<Inspection, 'payer' | 'manDays' | 'dayRate' | 'expenses'>): number | null {
  if (i.payer === 'contractor') return null
  const fee = i.manDays != null && i.dayRate != null ? i.manDays * i.dayRate : null
  return fee == null && i.expenses == null ? null : (fee ?? 0) + (i.expenses ?? 0)
}
export interface PayerTotal { payer: InspectionPayer; visits: number; manDays: number; cost: number; unpaid: number; /** visits whose cost is still missing */ unpriced: number }
export function payerTotals(xs: Inspection[]): PayerTotal[] {
  return (['employer', 'consultant', 'contractor'] as const).map((payer) => {
    const mine = xs.filter((i) => i.payer === payer && visited(i)), costs = mine.map((i) => [i, inspectionCost(i)] as const)
    const sum = (ys: typeof costs) => ys.reduce((a, [, c]) => a + (c ?? 0), 0)
    return { payer, visits: mine.length, manDays: mine.reduce((a, i) => a + (i.manDays ?? 0), 0), cost: sum(costs), unpaid: sum(costs.filter(([i]) => !i.paidOn)), unpriced: payer === 'contractor' ? 0 : costs.filter(([, c]) => c == null).length }
  }).filter((t) => t.visits > 0)
}

export type InspectionMove = 'edit' | 'assign' | 'return' | 'report' | 'analyse' | 'decide' | 'back' | 'attend' | 'cost' | 'cancel'
/** what this person may do with it now; the first one is the next step. Same rules as mtl_inspection_step. */
export function inspectionMoves(i: Pick<Inspection, 'status' | 'requestedBy' | 'analysedBy' | 'arranger' | 'attend'>, can: (a: string) => boolean, uid: string | null, isAdmin = false): InspectionMove[] {
  const consultant = can('decide_discrepancy'), contractor = can('submit_stage') || can('edit_packages'), boss = can('approve_stage'), own = i.arranger === 'contractor', out: InspectionMove[] = []
  if (i.status === 'requested') { if (own ? contractor : consultant) out.push('assign'); if (!own && consultant) out.push('return'); if (contractor) out.push('edit') }
  if (i.status === 'returned' && contractor) out.push('edit')
  if (i.status === 'assigned') { if (own && consultant && i.attend == null) out.push('attend'); if (can('inspect') || consultant || (own && contractor)) out.push('report'); if (own ? contractor : consultant) out.push('assign'); if (own && consultant && i.attend != null) out.push('attend') }
  if (i.status === 'reported') { if (consultant) out.push('analyse'); if (can('inspect') || consultant) out.push('report') }
  if (i.status === 'analysed') { if (boss && (isAdmin || i.analysedBy !== uid)) out.push('decide'); if (boss) out.push('back'); if (consultant) out.push('analyse') }
  if (['reported', 'analysed', 'closed'].includes(i.status) && (consultant || boss)) out.push('cost')
  if (['requested', 'returned', 'assigned'].includes(i.status) && (consultant || i.requestedBy === uid)) out.push('cancel')
  return out
}
/** the next free number of a series: TPI-001, TPI-002 … */
export function nextNo(prefix: string, used: string[]): string {
  const max = Math.max(0, ...used.map((n) => (n.startsWith(`${prefix}-`) ? parseInt(n.slice(prefix.length + 1), 10) || 0 : 0)))
  return `${prefix}-${String(max + 1).padStart(3, '0')}`
}
