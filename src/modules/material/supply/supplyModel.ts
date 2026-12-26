import type { Position } from '../lib/control/model'
import type { FrontRisk, Priority } from '../lib/control/priority'
import type { OrderTrack } from '../lib/control/orderTrack'

/** The way of the goods, from what nobody has ordered to what is built in: the six places of the picture. */
export type Place = 'none' | 'mill' | 'road' | 'wait' | 'store' | 'used'
export const PLACES: Place[] = ['none', 'mill', 'road', 'wait', 'store', 'used']
export const PLACE_FA: Record<Place, string> = { none: 'سفارش‌نشده', mill: 'در کارخانه', road: 'در راه', wait: 'منتظر بازرسی', store: 'در انبار', used: 'مصرف‌شده' }
/** places whose goods have not reached the work yet */
export const AHEAD: Place[] = ['none', 'mill', 'road', 'wait']

/** pipes the picture has room for at each place; the line of the works is there or not */
export const ROOM: Record<Exclude<Place, 'used'>, number> = { none: 70, mill: 140, road: 18, wait: 12, store: 120 }

const EPS = 1e-6
/** Where the quantity of one item is now. What came and was rejected is at none of these places. */
export function whereIs(p: Position): Record<Place, number> {
  const road = Math.min(p.inTransit, p.inbound)
  return { none: p.orderGap + p.employerWaiting, mill: Math.max(0, p.inbound - road), road, wait: p.quarantine, store: p.onHand, used: p.netConsumed }
}

export interface PlaceRow { materialId: string; qty: number; value: number }
export interface Supply {
  /** worth in the base currency, or the number of items when no item has a price */
  money: boolean
  places: Record<Place, { total: number; rows: PlaceRow[] }>
  need: number
  /** the part of the need that is in the store or built in, never more than the need */
  arrived: number
  rejected: number
}
export function supplyOf(items: { id: string; unitPrice: number; fxRate: number | null }[], positions: Map<string, Position>): Supply {
  const price = (m: { unitPrice: number; fxRate: number | null }) => m.unitPrice * (m.fxRate || 1), money = items.some((m) => price(m) > 0)
  const places = Object.fromEntries(PLACES.map((k) => [k, { total: 0, rows: [] as PlaceRow[] }])) as Supply['places']
  let need = 0, arrived = 0, rejected = 0
  for (const m of items) {
    const p = positions.get(m.id); if (!p) continue
    const pr = price(m), at = whereIs(p)
    for (const k of PLACES) if (at[k] > EPS) { const value = at[k] * pr; places[k].rows.push({ materialId: m.id, qty: at[k], value }); places[k].total += money ? value : 1 }
    const here = Math.min(p.requiredQty, p.netConsumed + p.onHand)
    if (p.requiredQty > EPS) { need += money ? p.requiredQty * pr : 1; arrived += money ? here * pr : here / p.requiredQty }
    if (p.rejected > EPS) rejected += money ? p.rejected * pr : 1
  }
  for (const k of PLACES) places[k].rows.sort((a, b) => b.value - a.value || b.qty - a.qty)
  return { money, places, need, arrived, rejected }
}

/** What one pipe of the picture stands for: the smallest round worth with which every place still has room for its goods. */
export function pipeWorth(s: Supply): number {
  const least = Math.max(0, ...(Object.keys(ROOM) as (keyof typeof ROOM)[]).map((k) => s.places[k].total / ROOM[k]))
  if (least <= 0) return s.money ? 1e9 : 1
  if (!s.money && least <= 1) return 1
  const ten = 10 ** Math.floor(Math.log10(least) + 1e-9)
  return [1, 2, 2.5, 5, 10].map((x) => x * ten).find((x) => x >= least * (1 - 1e-9) && (s.money || Number.isInteger(x)))!
}
/** pipes at each place: something there is never drawn as nothing */
export function pipesAt(s: Supply): Record<Place, number> {
  const one = pipeWorth(s), n = (k: keyof typeof ROOM) => (s.places[k].total <= 0 ? 0 : Math.min(ROOM[k], Math.max(1, Math.round(s.places[k].total / one))))
  return { none: n('none'), mill: n('mill'), road: n('road'), wait: n('wait'), store: n('store'), used: s.places.used.total > 0 ? 1 : 0 }
}

const WHERE: Record<Place, string> = { none: 'هنوز سفارش نشده', mill: 'در کارخانه مانده', road: 'در راه است', wait: 'منتظر بازرسی است', store: '', used: '' }
/** The one sentence over the picture, by a fixed rule: the largest worth that has not reached the work, and how much of the need has. */
export function headline(s: Supply): { before: string; strong: string; rest: string } {
  const pct = s.need > 0 ? Math.floor((s.arrived / s.need) * 100 + 1e-9) : 0, most = AHEAD.reduce((a, b) => (s.places[b].total > s.places[a].total ? b : a))
  if (s.need <= 0) return { before: 'نیاز پروژه ', strong: 'هنوز ثبت نشده', rest: ' است' }
  if (s.places[most].total <= 0 || pct >= 100) return { before: '', strong: `${pct.toLocaleString('fa-IR')}٪ نیاز`, rest: ' به کارگاه رسیده است' }
  const all = PLACES.every((k) => s.places[k].total <= s.places[most].total)
  return { before: all ? 'بیشترین کالا ' : 'بیشترین کالای نرسیده ', strong: WHERE[most], rest: `؛ ${pct.toLocaleString('fa-IR')}٪ نیاز به کارگاه رسیده` }
}

/** The orders that have something to do with a place now, the latest first. */
export function ordersAt(orders: OrderTrack[], place: Place): OrderTrack[] {
  const fits = (o: OrderTrack) => {
    const some = (f: (d: OrderTrack['lines'][number]) => boolean) => o.lines.some(f)
    if (place === 'none') return o.po.status === 'draft'
    if (o.po.status === 'draft') return false
    const gone = (l: OrderTrack['lines'][number]) => Math.max(l.done.shipping, l.done.site_receipt)
    if (place === 'mill') return !o.closed && some((l) => gone(l) < l.ordered - EPS)
    if (place === 'road') return !o.closed && some((l) => l.done.shipping > l.done.site_receipt + EPS)
    if (place === 'wait') return !o.closed && some((l) => l.done.site_receipt > l.done.entry_inspection + EPS)
    if (place === 'store') return !o.closed && some((l) => l.need.mrs && l.done.entry_inspection > l.done.mrs + EPS)
    return false
  }
  return orders.filter(fits).sort((a, b) => b.late - a.late)
}

/** The fronts by how late their last goods come; only those that really stop. */
export const lateFronts = (fronts: FrontRisk[], top = 5) => fronts.filter((f) => f.worstSlack != null && f.worstSlack <= 0).sort((a, b) => a.worstSlack! - b.worstSlack!).slice(0, top)

export interface Todo { key: string; kind: 'item' | 'order' | 'inspect' | 'discrepancy'; id?: string }
/** What to take up today, one of each kind: the item that stops work first, the order furthest behind, goods waiting for inspection, open discrepancies. */
export function todos(a: { priorities: Priority[]; orders: OrderTrack[]; waiting: number; discrepancies: number }): Todo[] {
  const out: Todo[] = [], item = a.priorities.find((p) => p.stopRisk), order = [...a.orders].filter((o) => !o.closed && o.late > 0).sort((x, y) => y.late - x.late)[0]
  if (item) out.push({ key: 'item', kind: 'item', id: item.materialId })
  if (order) out.push({ key: 'order', kind: 'order', id: order.po.id })
  if (a.waiting) out.push({ key: 'inspect', kind: 'inspect' })
  if (a.discrepancies) out.push({ key: 'disc', kind: 'discrepancy' })
  return out.slice(0, 3)
}
