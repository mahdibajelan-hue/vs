import type { EmployerItem, EmployerTest, EmployerTestLine, EmployerTestStatus, Material, ShipmentLine, TestKind, WarehouseLine } from '../../types'
import { signature, type MtoRowIn } from './mto.ts'
import { faDate } from './fmt.ts'

export const SOURCE_FA: Record<EmployerItem['source'], string> = { store: 'انبار کارفرما', purchase: 'خرید کارفرما' }
export const TEST_NEED_FA: Record<EmployerItem['testNeed'], string> = { unknown: 'تعیین نشده', none: 'لازم نیست', required: 'لازم است' }
export const TEST_KIND_FA: Record<TestKind, string> = { test: 'تست', overhaul: 'اورهال', repair: 'تعمیر' }
export const TEST_ACTION_FA = { repair: 'تعمیر و تست دوباره', replace: 'کارفرما جایگزین بدهد', accept: 'با همین وضعیت پذیرفته شود' } as const
type Tone = 'bad' | 'warn' | 'good' | 'neutral'
export const TEST_STATUS_FA: Record<EmployerTestStatus, { label: string; tone: Tone }> = {
  requested: { label: 'منتظر تحویل به کارگاه تعمیر', tone: 'bad' }, taken: { label: 'نزد کارگاه تعمیر', tone: 'warn' }, reported: { label: 'منتظر تصمیم روی گزارش', tone: 'bad' }, closed: { label: 'تمام شد', tone: 'good' }, cancelled: { label: 'لغو شد', tone: 'neutral' },
}

/** where one row of the employer's list stands: the first thing that is still to be done with it */
export type EmployerStage = 'ask_test' | 'need_test' | 'in_test' | 'to_ship' | 'on_way' | 'arrived'
export const EMPLOYER_STAGE_FA: Record<EmployerStage, { label: string; tone: Tone }> = {
  ask_test: { label: 'تکلیف تست معلوم نیست', tone: 'bad' }, need_test: { label: 'درخواست تست بدهید', tone: 'bad' }, in_test: { label: 'در تست / اورهال', tone: 'warn' },
  to_ship: { label: 'آمادهٔ ارسال به کارگاه', tone: 'warn' }, on_way: { label: 'در راه', tone: 'warn' }, arrived: { label: 'به کارگاه رسید', tone: 'good' },
}
export interface EmployerRow {
  item: EmployerItem
  /** left for the site, came to it (a noted shortage and rejected goods do not count), accepted there */
  shipped: number; arrived: number; accepted: number; onWay: number
  /** not at site and not on its way */
  waiting: number
  inTest: number; released: number
  /** may leave for the site now / may be sent to a test now */
  shippable: number; testable: number
  stage: EmployerStage
}
const r6 = (n: number) => Math.max(0, Math.round(n * 1e6) / 1e6)

export function employerRows(a: { items: EmployerItem[]; tests: EmployerTest[]; testLines: EmployerTestLine[]; shipmentLines: ShipmentLine[]; warehouseLines: WarehouseLine[] }): EmployerRow[] {
  const by = <T,>(xs: T[], k: (x: T) => string | null | undefined) => { const m = new Map<string, T[]>(); for (const x of xs) { const i = k(x); if (i) m.set(i, [...(m.get(i) ?? []), x]) } return m }
  const S = by(a.shipmentLines, (l) => l.employerItemId), W = by(a.warehouseLines, (l) => l.employerItemId), T = by(a.testLines, (l) => l.employerItemId), st = new Map(a.tests.map((t) => [t.id, t.status]))
  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0)
  return a.items.map((item) => {
    const s = S.get(item.id) ?? [], w = W.get(item.id) ?? [], t = T.get(item.id) ?? []
    const shipped = sum(s, (l) => l.quantityShipped), all = sum(w, (l) => l.quantityReceived)
    const arrived = sum(w.filter((l) => l.condition === 'ok' && l.inspectionStatus !== 'rejected'), (l) => l.quantityReceived)
    const accepted = sum(w.filter((l) => l.condition === 'ok' && l.inspectionStatus === 'accepted'), (l) => l.quantityReceived)
    const onWay = r6(shipped - all), waiting = r6(item.qty - arrived - onWay)
    const inTest = sum(t.filter((l) => ['requested', 'taken', 'reported'].includes(st.get(l.testId) ?? '')), (l) => l.qty)
    const released = (item.testNeed === 'required' ? item.clearedQty : 0) + sum(t.filter((l) => st.get(l.testId) === 'closed'), (l) => l.released)
    const need = item.testNeed === 'required', moved = Math.max(shipped, arrived)
    const shippable = r6(Math.min(waiting, need ? released - moved : waiting))
    const testable = r6(item.qty - inTest - (need ? released : moved))
    const stage: EmployerStage = waiting > 0 ? (item.testNeed === 'unknown' ? 'ask_test' : shippable > 0 ? 'to_ship' : inTest > 0 ? 'in_test' : 'need_test') : onWay > 0 ? 'on_way' : 'arrived'
    return { item, shipped, arrived, accepted, onWay, waiting, inTest, released, shippable, testable, stage }
  })
}

/** why the employer's goods are not on their way, as one sentence */
export function waitReason(r: EmployerRow, today: string): string {
  const d = r.item.deliveryDate
  const when = !d ? 'تاریخ تحویل آن هم مشخص نیست.' : d < today ? `تاریخ تحویل (${faDate(d)}) گذشته است.` : `تحویل برنامه‌ای ${faDate(d)} است.`
  return `${r.stage === 'ask_test' ? 'کالای در تعهد کارفرماست و هنوز معلوم نیست تست یا اورهال لازم دارد؛' : r.stage === 'need_test' ? 'کالای در تعهد کارفرماست و تست لازم دارد، ولی درخواست تست آن ثبت نشده یا جایگزین قطعهٔ مردود نیامده است؛' : r.stage === 'in_test' ? 'کالای در تعهد کارفرما در تست یا اورهال است؛' : 'کالای در تعهد کارفرما هنوز به کارگاه ارسال نشده است؛'} ${when}`
}

// ───────────── the file of the employer's list
const fa = (x: string) => x.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s‌]+/g, ' ').trim().toLowerCase()
/** «انبار تهران» → from a store, and which one; a bare «خرید» names no place */
export function readSource(x: string | undefined, where = ''): { source: EmployerItem['source']; place: string } {
  const t = fa(x ?? '')
  const source = /خرید|purchase|buy|سفارش/.test(t) ? 'purchase' : 'store'
  return { source, place: where.trim() || (['', 'انبار', 'انبار کارفرما', 'موجود', 'موجود در انبار', 'خرید', 'خرید کارفرما', 'store', 'purchase'].includes(t) ? '' : (x ?? '').trim()) }
}
export function readTestNeed(x: string | undefined): EmployerItem['testNeed'] {
  const t = fa(x ?? '')
  return !t || /نامشخص|\?/.test(t) ? 'unknown' : /^(ندارد|نیاز ندارد|خیر|نه|لازم نیست|no|n|0|-)$|نیست|ندارد/.test(t) ? 'none' : 'required'
}

/** the goods of a row as they go to the database when no item of the bank was chosen */
export const newGoods = (r: MtoRowIn, key: string, groupId: string | null, commodity: string) => ({
  new_key: key, material_code: r.materialCode, description: r.description ?? '', commodity_type: commodity, size: r.size ?? '', rating: r.rating ?? '', spec: r.spec ?? '', unit: r.unit ?? '', facility: r.facility ?? '', usage_location: r.usageLocation ?? '', tag_number: r.tagNumber ?? '', need_date: r.needDate ?? null, group_id: groupId,
})
export const goodsText = (m: Pick<Material, 'size' | 'rating' | 'spec'> | undefined) => (m ? [m.size, m.rating, m.spec].filter(Boolean).join(' · ') : '')

/** one row of the file with the goods chosen for it; without a material it becomes a new item of the bank */
export interface EmployerPick { row: MtoRowIn; materialId: string | null; factor: number; groupId: string | null; commodity: string }
/** What goes to the database. Two rows of the file for the same goods, line and store are one row with their sum — loading the file again must change it, not add to it. */
export function employerPayload(picks: EmployerPick[]): Record<string, unknown>[] {
  const out = new Map<string, Record<string, unknown> & { qty: number; delivery_date: string | null; test_need: string }>()
  for (const { row: r, materialId, factor, groupId, commodity } of picks) {
    const { source, place } = readSource(r.supplySource, r.supplyPlace), need = readTestNeed(r.needsTest), fresh = signature({ materialCode: r.materialCode, description: r.description ?? '', size: r.size ?? '', rating: r.rating ?? '', spec: r.spec ?? '', unit: r.unit ?? '' })
    const key = [materialId ?? fresh, r.lineNo ?? '', source, place].join('|'), had = out.get(key)
    const qty = Math.round(r.qty * factor * 1e6) / 1e6
    if (had) { had.qty += qty; if (r.deliveryDate && r.deliveryDate > (had.delivery_date ?? '')) had.delivery_date = r.deliveryDate; if (had.test_need === 'unknown' || need === 'required') had.test_need = need; continue }
    out.set(key, { ...(materialId ? { material_id: materialId } : newGoods(r, fresh, groupId, commodity)), line_no: r.lineNo ?? '', qty, source, place, delivery_date: r.deliveryDate ?? null, test_need: need, test_note: need === 'required' ? r.needsTest ?? '' : '' })
  }
  // a date the file does not have leaves the stored one alone
  return [...out.values()].map(({ delivery_date, ...x }) => (delivery_date ? { ...x, delivery_date } : x))
}
