import type { DiscrepancyKind, Material, MtlSettings, PoLine, PurchaseOrder } from '../../types'
import type { MatData, Position } from './model'
import { waitReason, type EmployerRow } from './employer.ts'
import { faDate, faNum } from './fmt'

export interface Detected {
  fingerprint: string
  kind: DiscrepancyKind
  materialId: string
  diffQty: number | null
  probableCause: string
  usageLocation: string
  impact: string
  dueDate: string | null
}

const day = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000)
const place = (m: Material) => [m.facility, m.area, m.front, m.pipelineNo || m.tagNumber].filter(Boolean).join(' · ') || m.usageLocation
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10)

/** Latest planned delivery of the order lines that are still open for this material. */
export function expectedArrival(m: Material, poLines: PoLine[], pos: PurchaseOrder[], received: number, ordered: number): string | null {
  if (ordered <= 0 || received >= ordered) return null
  const live = new Set(pos.filter((p) => ['issued', 'active', 'completed'].includes(p.status)).map((p) => p.id))
  const dates = poLines.filter((l) => l.materialId === m.id && live.has(l.poId) && l.plannedDeliveryDate).map((l) => l.plannedDeliveryDate as string)
  return dates.length ? dates.sort().at(-1)! : null
}
/** …and of the employer's goods that are still to come: when everything is at site */
export function arrivalDate(m: Material, d: Pick<MatData, 'poLines' | 'purchaseOrders' | 'employerItems'>, p: Position): string | null {
  const eta = expectedArrival(m, d.poLines, d.purchaseOrders, p.orderReceived, p.ordered)
  if (p.employerQty <= p.employerArrived) return eta
  return [eta, ...(d.employerItems ?? []).filter((e) => e.materialId === m.id).map((e) => e.deliveryDate)].filter((x): x is string => !!x).sort().at(-1) ?? null
}

/**
 * Compares the contract MTO, the goods of the employer, the detail-design MTO and the real supply for every item and lists what does not fit.
 * It only detects: items outside the contract MTO are flagged, never decided on (who pays, whether to buy more, how to supply — that is for the employer and the consultant).
 */
export function detectDiscrepancies(a: { materials: Material[]; positions: Map<string, Position>; poLines: PoLine[]; purchaseOrders: PurchaseOrder[]; settings: MtlSettings; today: string; employer?: EmployerRow[] }): Detected[] {
  const out: Detected[] = []
  const tol = a.settings.qtyTolerancePct / 100
  const emp = new Map<string, EmployerRow[]>(); for (const r of a.employer ?? []) emp.set(r.item.materialId, [...(emp.get(r.item.materialId) ?? []), r])
  for (const m of a.materials) {
    const p = a.positions.get(m.id)
    if (!p) continue
    const where = place(m)
    const push = (kind: DiscrepancyKind, diff: number | null, cause: string, impact: string, due: string | null = null) =>
      out.push({ fingerprint: `${kind}:${m.id}`, kind, materialId: m.id, diffQty: diff, probableCause: cause, usageLocation: where, impact, dueDate: due })
    const inContract = (m.contractQty ?? 0) > 0
    const listed = (m.contractQty ?? 0) + p.employerQty, both = p.employerQty > 0
    const inDesign = m.detailQty != null && m.detailQty > 0

    if (inDesign && listed <= 0) {
      push('not_in_contract', m.detailQty, 'قلم در طراحی تفصیلی آمده ولی در MTO پیمان نیست؛ احتمالاً تغییر طراحی یا اقلام جاافتاده در پیمان.', 'مسئولیت و نحوهٔ تأمین باید با بررسی و تأیید کارفرما و مشاور تعیین شود.')
    } else if (listed > 0 && m.detailQty != null && Math.abs(m.detailQty - listed) > listed * tol) {
      const d = m.detailQty - listed, base = both ? 'جمع پیمان و تعهد کارفرما' : 'مقدار پیمان'
      push('qty_diff', d, d > 0 ? `مقدار طراحی تفصیلی از ${base} بیشتر است؛ احتمالاً تغییر مسیر، افزایش اقلام یا خطای برآورد پیمان.` : `مقدار طراحی تفصیلی کمتر از ${base} است؛ این مقدار مازاد است و محل مصرفی در طراحی ندارد.`, d > 0 ? 'کسری در صورت نبود سفارش مکمل' : 'اگر کسر کار نشود، ممکن است بیش از نیاز خرید و پرداخت شود')
    }
    if (m.detailSpec && m.detailSpec !== m.spec) push('spec_mismatch', null, `مشخصات پیمان «${m.spec || '—'}» با طراحی «${m.detailSpec}» فرق دارد.`, 'ممکن است کالای سفارش‌شده قابل استفاده نباشد.')
    if (m.detailUnit && m.detailUnit !== m.unit) push('unit_mismatch', null, `واحد پیمان «${m.unit}» با طراحی «${m.detailUnit}» فرق دارد.`, 'مقدارها قابل مقایسه نیستند تا واحد یکسان شود.')
    if (m.detailCode && m.detailCode !== m.materialCode) push('code_mismatch', null, `کد پیمان «${m.materialCode || '—'}» با طراحی «${m.detailCode}» فرق دارد.`, 'احتمال تکرار یا از‌قلم‌افتادن قلم در سفارش.')
    if (m.detailLocation && m.detailLocation !== m.usageLocation) push('location_mismatch', null, `محل مصرف پیمان «${m.usageLocation || '—'}» با طراحی «${m.detailLocation}» فرق دارد.`, 'تخصیص و حمل به محل درست انجام نمی‌شود.')

    // goods the employer has to give: until they are on their way they can stop the work
    if (p.employerWaiting > 1e-9 && p.siteGap > 1e-9) {
      const rows = (emp.get(m.id) ?? []).filter((r) => r.waiting > 0), dates = rows.map((r) => r.item.deliveryDate).filter((x): x is string => !!x).sort()
      const late = !!m.needDate && (dates.at(-1) ?? a.today) > m.needDate
      push('employer_open', Math.min(p.employerWaiting, p.siteGap), [...new Set(rows.map((r) => waitReason(r, a.today)))].join(' ') || 'کالای در تعهد کارفرما هنوز به کارگاه ارسال نشده است.', late ? `دیرتر از تاریخ نیاز (${faDate(m.needDate)})؛ احتمال توقف جبهه اجرایی` : 'تا رسیدن این کالا، کسری محل مصرف باز می‌ماند', dates.at(-1) ?? m.needDate)
    }
    const needed = p.contractorRequired
    if (p.requiredQty <= 0) continue
    if (inContract && p.ordered === 0 && needed > 0) {
      const lead = m.leadTimeDays ?? 0
      const lastOrder = m.needDate ? addDays(m.needDate, -(lead + a.settings.delayBufferDays)) : null
      const late = lastOrder != null && a.today > lastOrder
      push('no_order', needed, late ? 'سفارش خرید ثبت نشده و مهلت سفارش‌گذاری با توجه به زمان تأمین گذشته است.' : 'برای قلم موجود در MTO پیمان هنوز سفارش خرید ثبت نشده است.', late ? 'تأخیر قطعی نسبت به تاریخ نیاز' : 'در صورت تأخیر بیشتر، تأخیر تأمین محتمل است', lastOrder)
    } else if (p.ordered > 0 && p.ordered < needed * (1 - tol)) {
      push('under_ordered', needed - p.ordered, 'مقدار سفارش‌شده از نیاز (طراحی تفصیلی یا پیمان) کمتر است.', 'کسری در زمان مصرف در صورت عدم تکمیل سفارش')
    }
    const eta = expectedArrival(m, a.poLines, a.purchaseOrders, p.orderReceived, p.ordered)
    if (m.needDate && eta && day(addDays(eta, a.settings.delayBufferDays), m.needDate) > 0 && p.onHand < p.requiredQty) {
      const late = day(addDays(eta, a.settings.delayBufferDays), m.needDate)
      push('delay_risk', p.uncoveredGap || null, `تحویل برنامه‌ای ${faDate(eta)} است و با حاشیهٔ ${faNum(a.settings.delayBufferDays, 0)} روز، ${faNum(late, 0)} روز دیرتر از تاریخ نیاز (${faDate(m.needDate)}) می‌رسد.`, 'احتمال توقف جبهه اجرایی در محل مصرف', m.needDate)
    }
    if (p.accepted > 0 && p.allocated === 0 && p.onHand > 0) push('unallocated', p.onHand, 'کالا تحویل و پذیرفته شده ولی برای محل مصرف مشخصی تخصیص نیافته است.', 'موجودی بدون مصرف‌کننده؛ خطر ماندن در انبار')
  }
  return out
}
