import type { PackageItem, PoLine, PurchaseOrder } from '../../types'
import type { Position } from './model'
import { orderAllowance } from './allowance.ts'

export interface OrderLine { materialId: string; on: boolean; /** in the package; already ordered in any order of the project; still free to order without a reason */ packaged: number; ordered: number; free: number; qty: number; price: number; currency: string; delivery: string | null; reason: string }

/** What an order of this package still has to contain: its goods less what earlier orders of it took, never more than the project needs. */
export function packageOrderLines(a: { packageId: string; items: PackageItem[]; purchaseOrders: PurchaseOrder[]; poLines: PoLine[]; positions: Map<string, Position>; needDate: (materialId: string) => string | null }): OrderLine[] {
  const orders = new Set(a.purchaseOrders.filter((o) => o.packageId === a.packageId && o.status !== 'cancelled').map((o) => o.id))
  const taken = (id: string) => a.poLines.filter((l) => l.materialId === id && orders.has(l.poId)).reduce((s, l) => s + l.quantityOrdered, 0)
  const by = new Map<string, OrderLine>()
  for (const i of a.items.filter((x) => x.packageId === a.packageId)) {
    const had = by.get(i.materialId)
    if (had) { had.packaged += i.qty; continue }
    const p = a.positions.get(i.materialId), al = p ? orderAllowance(p, 'order') : { state: 'locked' as const, remaining: 0, reasonAuto: '' }
    by.set(i.materialId, { materialId: i.materialId, on: false, packaged: i.qty, ordered: p?.ordered ?? 0, free: al.state === 'open' ? al.remaining : 0, qty: 0, price: i.unitPrice, currency: i.currency, delivery: i.plannedDelivery ?? a.needDate(i.materialId), reason: i.exceptionReason || al.reasonAuto })
  }
  return [...by.values()].map((l) => {
    const left = Math.max(0, Math.round((l.packaged - taken(l.materialId)) * 1e6) / 1e6)
    // goods packaged as a written exception may exceed the need; otherwise the need is the limit
    const qty = l.reason ? left : Math.min(left, l.free)
    return { ...l, qty, on: qty > 0 }
  })
}
