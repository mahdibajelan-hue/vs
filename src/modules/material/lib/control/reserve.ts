import type { Allocation, MtlTxn } from '../../types'

/** What one place (station and work front) reserved and has not drawn yet. Same rule as mtl_reserved_for_others() in the database. */
export interface Reservation { facility: string; front: string; open: number }
type A = Pick<Allocation, 'facility' | 'front' | 'quantityAllocated' | 'status'>
type T = Pick<MtlTxn, 'kind' | 'qty' | 'facility' | 'front' | 'status'>

/** The reservations of one item. A voucher that leaves the station or front blank counts for whatever it may belong to. */
export function reservations(allocations: A[], txns: T[]): Reservation[] {
  const by = new Map<string, Reservation>()
  for (const a of allocations) {
    if (a.status === 'returned') continue
    const facility = a.facility || '', front = a.front || '', k = `${facility}\u0000${front}`
    const r = by.get(k) ?? { facility, front, open: 0 }
    r.open += a.quantityAllocated; by.set(k, r)
  }
  const may = (mine: string, theirs: string | undefined) => !mine || !theirs || mine === theirs
  return [...by.values()].map((r) => ({ ...r, open: Math.max(0, r.open - txns.reduce((s, t) => (t.status === 'posted' && (t.kind === 'issue' || t.kind === 'return') && may(r.facility, t.facility) && may(r.front, t.front) ? s + (t.kind === 'issue' ? t.qty : -t.qty) : s), 0)) }))
}
export const reservedTotal = (r: Reservation[]) => r.reduce((s, x) => s + x.open, 0)
/** the part of the reservations a voucher for this place must leave alone */
export const reservedForOthers = (r: Reservation[], facility: string, front: string) => reservedTotal(r.filter((x) => !((!x.facility || x.facility === facility) && (!x.front || x.front === front))))
