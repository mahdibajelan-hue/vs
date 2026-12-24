import type { VoucherOp, WarehouseReceipt } from '../../types'
import type { MatData, Position } from './model'
import { NO_PLACE, stockByLocation, type LocationStock } from './locations.ts'
import { reservations, reservedForOthers } from './reserve.ts'

export interface Take { op: VoucherOp; fromLoc: string; facility: string; front: string }
/** How much of an item a voucher may take: the stock, in the named store when one is named, without what other places reserved. Same rule as mtl_post_txn. */
export function takeable(a: { data: MatData; positions: Map<string, Position>; receipts: WarehouseReceipt[] }) {
  let places: LocationStock[] | null = null
  const at = () => (places ??= stockByLocation({ receipts: a.receipts, lines: a.data.warehouseLines, txns: a.data.txns }))
  return {
    /** named stores that hold the item: with more than one, the voucher must say which */
    stores: (materialId: string) => at().filter((r) => r.materialId === materialId && r.qty > 0 && r.location !== NO_PLACE).map((r) => r.location),
    qty(materialId: string, t: Take): number {
      const onHand = a.positions.get(materialId)?.onHand ?? 0
      const here = t.fromLoc ? at().filter((r) => r.materialId === materialId && (r.location === t.fromLoc || r.location === NO_PLACE)).reduce((s, r) => s + r.qty, 0) : onHand
      const others = t.op === 'issue' || t.op === 'consume' ? reservedForOthers(reservations(a.data.allocations.filter((x) => x.materialId === materialId), a.data.txns.filter((x) => x.materialId === materialId)), t.facility, t.front) : 0
      return Math.max(0, Math.min(here, onHand - others))
    },
  }
}
