import type { DiscrepancyDecision, DiscrepancyKind, DiscrepancyStatus } from '../../types'
import { faNum } from './fmt'

export interface DecisionOption {
  value: DiscrepancyDecision
  label: string
  /** what it means and what happens next, in one sentence */
  help: string
}
type Tone = 'bad' | 'warn' | 'good' | 'neutral'

/** short names: chips, filters, reports */
export const DECISION_LABEL_FA: Record<DiscrepancyDecision, string> = {
  review: 'در بررسی', deduct: 'کسر کار', extra: 'اضافه کار', keep: 'بدون تغییر', employer_supply: 'تأمین با کارفرما', order: 'سفارش داده شود', fix_design: 'طراحی اصلاح شود', reject: 'تأمین نشود', fixed: 'برطرف شد', quote: 'خرید جدید با کشف قیمت',
}

const review: DecisionOption = { value: 'review', label: 'هنوز تصمیمی گرفته نشده؛ فقط مسئول و مهلت', help: 'مغایرت باز می‌ماند و در «کارهای من» مسئول پیگیری دیده می‌شود.' }
const fixDesign = (help: string): DecisionOption => ({ value: 'fix_design', label: 'طراحی اصلاح شود', help })
const quote: DecisionOption = { value: 'quote', label: 'پیمانکار قیمت بگیرد و پس از تأیید کارفرما بخرد', help: 'با نامه از پیمانکار قیمت خواسته می‌شود. قیمت او در «اضافه کار، کسر کار و خرید جدید» ثبت می‌شود و فقط با تأیید کارفرما، قلم با همان قیمت به پیمان اضافه می‌شود.' }
const DEDUCT = 'مقدار پیمان کم می‌شود. درخواست تغییر آن خودکار ثبت می‌شود و پس از تأیید شخص دیگر در همین صفحه اعمال و قابل ابلاغ به پیمانکار است.'
const EXTRA = 'مقدار پیمان زیاد می‌شود. درخواست تغییر آن خودکار ثبت می‌شود و پس از تأیید شخص دیگر در همین صفحه اعمال و قابل ابلاغ به پیمانکار است.'

/** The decisions that make sense for this discrepancy. Someone who may not decide only names who follows it up. */
export function decisionOptions(d: { kind: DiscrepancyKind; diffQty: number | null }, x: { contractQty: number | null; detailQty: number | null; unitPrice?: number } | undefined, canDecide: boolean): DecisionOption[] {
  const contract = x?.contractQty ?? 0
  const order: DecisionOption = { value: 'order', label: 'لازم است؛ سفارش داده شود', help: 'پیمانکار باید سفارش را ثبت یا کامل کند. با ثبت سفارش، مغایرت خودکار بسته می‌شود.' }
  const supply = d.kind === 'no_order' || d.kind === 'under_ordered'
  if (!canDecide) return supply ? [order, review] : [review]
  if (d.kind === 'employer_open') return [
    { value: 'keep', label: 'تا رسیدن کالا به همین شکل پذیرفته است', help: 'هشدار بسته می‌شود، ولی مقدار در کسری و در «کالای کارفرما» باز می‌ماند. اگر مقدار نرسیده بیشتر شود، دوباره باز می‌شود.' }, review,
  ]
  if (d.kind === 'qty_diff' && (d.diffQty ?? 0) < 0) return [
    ...(contract > 0 ? [{ value: 'deduct' as const, label: 'کسر کار: نیاز نیست، از پیمان کم شود', help: DEDUCT }] : []),
    { value: 'keep', label: 'بدون کسر کار: مقدار پیمان بماند', help: 'مقدار پیمان عوض نمی‌شود و مازاد (مثلاً به‌عنوان یدکی) پذیرفته است.' },
    fixDesign('مقدار طراحی اشتباه است. با ورود ویرایش درست طراحی، مغایرت خودکار بسته می‌شود.'), review,
  ]
  if (d.kind === 'qty_diff') return [
    ...(contract <= 0 ? [quote] : []),
    ...(contract > 0 || (x?.unitPrice ?? 0) > 0 ? [{ value: 'extra' as const, label: 'اضافه کار: پیمانکار مقدار اضافه را بخرد', help: EXTRA }] : []),
    { value: 'employer_supply', label: 'مقدار اضافه را کارفرما تأمین می‌کند', help: 'مقدار پیمان عوض نمی‌شود. این مقدار خودکار به فهرست «کالای کارفرما» اضافه و تا رسیدن به کارگاه پیگیری می‌شود.' },
    fixDesign('مقدار اضافه پذیرفته نیست. با ورود ویرایش درست طراحی، مغایرت خودکار بسته می‌شود.'),
    { value: 'keep', label: 'بدون تغییر: مقدار پیمان بماند', help: 'اختلاف پذیرفته است و مقدار پیمان عوض نمی‌شود.' }, review,
  ]
  if (d.kind === 'not_in_contract') return [
    quote,
    // without a price there is nothing to buy at: then the price has to be found first
    ...((x?.unitPrice ?? 0) > 0 ? [{ value: 'extra' as const, label: 'پیمانکار با قیمت ثبت‌شدهٔ قلم بخرد', help: EXTRA }] : []),
    { value: 'employer_supply', label: 'تأیید شد، کارفرما تأمین می‌کند', help: 'قلم به پیمان اضافه نمی‌شود. خودکار به فهرست «کالای کارفرما» می‌رود و تا رسیدن به کارگاه پیگیری می‌شود.' },
    { value: 'reject', label: 'تأمین نشود: قلم پذیرفته نیست', help: 'این قلم خرید و پرداخت نمی‌شود. تا در طراحی بماند جزو نیاز شمرده می‌شود، پس طراحی هم باید اصلاح شود.' }, review,
  ]
  if (supply) return [
    order,
    // goods the design asks for stay needed whatever the contract says: there the design is what has to change
    ...(x?.detailQty != null || contract <= 0 ? [fixDesign('این قلم در طراحی آمده است. اگر لازم نیست، ویرایش درست طراحی را وارد کنید؛ سپس کسر کار از ردیف «اختلاف مقدار» ثبت می‌شود.')] : [{ value: 'deduct' as const, label: 'کسر کار: نیاز نیست، سفارش داده نشود', help: DEDUCT }]),
    { value: 'keep', label: 'فعلاً به همین شکل پذیرفته است', help: 'سفارش تازه‌ای خواسته نمی‌شود، ولی مقدار نیاز و کسری در گزارش‌ها می‌ماند.' }, review,
  ]
  return [
    { value: 'fixed', label: 'برطرف شد', help: 'موضوع اصلاح شده است؛ توضیح دهید چگونه.' },
    { value: 'keep', label: 'بدون اصلاح، به همین شکل پذیرفته است', help: 'اختلاف باقی است ولی مشکلی برای کار ندارد.' }, review,
  ]
}

export const movesContract = (v: string | null | undefined) => v === 'deduct' || v === 'extra'
export const needsReason = (v: string | null | undefined) => !!v && v !== 'review' && v !== 'order'

/** The new contract quantity as a sentence, or what is wrong with it. */
export function contractMove(decision: string, from: number, to: number, unit: string): { ok: boolean; text: string } {
  const d = to - from
  if (to < 0 || (decision === 'deduct' ? d >= 0 : d <= 0)) return { ok: false, text: decision === 'deduct' ? `برای کسر کار، مقدار جدید باید کمتر از مقدار پیمان (${faNum(from, 2)} ${unit}) باشد.` : `برای اضافه کار، مقدار جدید باید بیشتر از مقدار پیمان (${faNum(from, 2)} ${unit}) باشد.` }
  return { ok: true, text: `مقدار پیمان از ${faNum(from, 2)} به ${faNum(to, 2)} ${unit} می‌رسد: ${faNum(Math.abs(d), 2)} ${unit} ${d < 0 ? 'کسر کار' : 'اضافه کار'}.` }
}

/** What the row shows: the decision when there is one, and how far its contract change has come. */
export function decisionState(d: { status: DiscrepancyStatus; decision: DiscrepancyDecision | null }, change: { status: 'requested' | 'approved' | 'rejected' } | undefined, statusLabel: string): { label: string; tone: Tone; note: string } {
  const undecided = d.status === 'open' || d.status === 'cleared'
  const label = !undecided && d.decision ? DECISION_LABEL_FA[d.decision] : statusLabel
  const note = !d.decision || !movesContract(d.decision) || !change ? '' : change.status === 'rejected' ? `تغییر پیمان (${DECISION_LABEL_FA[d.decision]}) رد شد` : undecided ? '' : change.status === 'requested' ? 'منتظر تأیید تغییر پیمان' : 'تأیید شد؛ قابل ابلاغ'
  const tone: Tone = d.status === 'open' ? 'bad' : d.status === 'in_review' || d.status === 'escalated' || (note && change?.status === 'requested') ? 'warn' : d.status === 'rejected' || d.status === 'cleared' ? 'neutral' : 'good'
  return { label, tone, note }
}

