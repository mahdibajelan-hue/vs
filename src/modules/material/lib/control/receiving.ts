import type { WarehouseLine, WarehouseLineCondition } from '../../types'
import type { Position } from './model'

type Planned = { materialId: string; qty: number }
const sumBy = (rows: Planned[]) => rows.reduce((m, r) => m.set(r.materialId, (m.get(r.materialId) ?? 0) + r.qty), new Map<string, number>())

type Arrived = Pick<Position, 'ordered' | 'received' | 'shortReceived' | 'rejected'> & Partial<Pick<Position, 'orderArrived'>>
/** against the order only: goods of the employer are received against its own list */
const arrived = (p: Arrived) => p.orderArrived ?? p.received - p.shortReceived - p.rejected

/**
 * What of an order or a shipment has not come yet: its lines less everything its earlier receipts brought (goods noted as short never came).
 * Receipts that name no order still count: never more than the item as a whole still expects.
 */
export function openQuantities(planned: Planned[], received: Pick<WarehouseLine, 'materialId' | 'quantityReceived' | 'condition'>[], positions?: Map<string, Arrived>): Planned[] {
  const got = sumBy(received.filter((l) => l.condition !== 'shortage').map((l) => ({ materialId: l.materialId, qty: l.quantityReceived })))
  const left = (id: string) => { const p = positions?.get(id); return p && p.ordered > 0 ? p.ordered - arrived(p) : Infinity }
  return [...sumBy(planned)].map(([materialId, qty]) => ({ materialId, qty: Math.round(Math.min(qty - (got.get(materialId) ?? 0), left(materialId)) * 1e6) / 1e6 })).filter((r) => r.qty > 0)
}

/** Items of a new receipt that bring the arrivals above the order (or have no order at all). Rejected goods do not count: their replacement is expected. */
export function overReceipt(lines: (Planned & { condition: WarehouseLineCondition })[], positions: Map<string, Arrived>): { materialId: string; ordered: number; over: number }[] {
  return [...sumBy(lines.filter((l) => l.condition !== 'shortage'))].flatMap(([materialId, qty]) => {
    const p = positions.get(materialId), ordered = p?.ordered ?? 0
    const over = (p ? arrived(p) : 0) + qty - ordered
    return over > 1e-6 ? [{ materialId, ordered, over }] : []
  })
}
