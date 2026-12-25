import type { Allocation, Material, MtlTxn } from '../../types'
import type { Position } from './model'
import type { Use } from './places'
import { reservations } from './reserve.ts'

/**
 * What one place of use needs of one item and how much of it is there — the single basis of every report per station, section, front, line or place of use.
 * need = consumed + ready + checking + inbound + (employer + open), and gap = need − consumed − ready.
 */
export interface Cell {
  materialId: string
  facility: string; area: string; front: string; usage: string; pipeline: string
  need: number
  /** drawn from the store for this place */
  consumed: number
  /** usable stock this place can count on: what was allocated to it, then the free stock */
  ready: number
  /** at site, still to be inspected */
  checking: number
  /** ordered or sent by the employer, not yet at site */
  inbound: number
  gap: number
  /** nothing in the store or on its way covers it; `employer` is the part the employer still has to send */
  uncovered: number
  employer: number
  /** the free stock was not enough for all the places that need it: only an allocation says whose it is */
  contested: boolean
}

const EPS = 1e-6
const r6 = (n: number) => Math.round(n * 1e6) / 1e6
const t = (s: string | null | undefined) => (s ?? '').trim()

/** the places of one item with the quantity each needs, together exactly the requirement */
function cellsOf(m: Material, need: number, uses: Use[]): Cell[] {
  const mk = (p: Partial<Cell>, q: number): Cell => ({ materialId: m.id, facility: '', area: '', front: '', usage: '', pipeline: '', ...p, need: q, consumed: 0, ready: 0, checking: 0, inbound: 0, gap: 0, uncovered: 0, employer: 0, contested: false })
  const own = { facility: t(m.facility), area: t(m.area), front: t(m.front), usage: t(m.usageLocation), pipeline: t(m.pipelineNo) }
  const total = uses.reduce((a, u) => a + u.qty, 0)
  if (!(total > 0)) return [mk(own, need)]
  // a field that no design row fills stays as written on the item (as withPlaces does)
  const val = (f: 'facility' | 'area' | 'front' | 'usageLocation' | 'pipelineNo', mine: string) => { const any = uses.some((u) => t(u.line[f])); return (u: Use) => (any ? t(u.line[f]) : mine) }
  const f = val('facility', own.facility), a = val('area', own.area), fr = val('front', own.front), us = val('usageLocation', own.usage), pl = val('pipelineNo', own.pipeline)
  const k = total > need ? need / total : 1, by = new Map<string, Cell>()
  for (const u of uses) {
    const p = { facility: f(u), area: a(u), front: fr(u), usage: us(u), pipeline: pl(u) }, key = JSON.stringify(p), c = by.get(key)
    if (c) c.need += u.qty * k; else by.set(key, mk(p, u.qty * k))
  }
  const out = [...by.values()], rest = need - total * k
  if (rest > EPS) out.push(mk({}, rest)) // needed, but the design does not say where
  return out
}

type Part = 'consumed' | 'ready' | 'checking' | 'inbound'
const open = (c: Cell) => Math.max(0, c.need - c.consumed - c.ready - c.checking - c.inbound)
/** Gives a quantity to the places that still lack it, the smallest lack first so that as many places as possible are complete. Returns what is left over. */
function give(cells: Cell[], part: Part, qty: number): number {
  let rest = qty
  for (const c of cells.filter((x) => open(x) > EPS).sort((x, y) => open(x) - open(y))) { if (rest <= EPS) break; const q = Math.min(rest, open(c)); c[part] += q; rest -= q }
  return Math.max(0, rest)
}

/** Every item with a requirement, split over the places that use it. Consumption goes to the place named on the voucher, reserved stock to the place it is allocated to; only what nobody claimed is shared out. */
export function supplyByPlace(a: { materials: Material[]; positions: Map<string, Position>; uses?: Map<string, Use[]>; allocations: Allocation[]; txns: MtlTxn[] }): Cell[] {
  const by = <T extends { materialId: string }>(xs: T[]) => { const g = new Map<string, T[]>(); for (const x of xs) { const l = g.get(x.materialId); if (l) l.push(x); else g.set(x.materialId, [x]) } return g }
  const al = by(a.allocations), tx = by(a.txns), out: Cell[] = []
  for (const m of a.materials) {
    const p = a.positions.get(m.id)
    if (!p || p.requiredQty <= 0) continue
    const cells = cellsOf(m, p.requiredQty, a.uses?.get(m.id) ?? [])
    const at = (facility: string, front: string) => cells.filter((c) => (!t(facility) || c.facility === t(facility)) && (!t(front) || c.front === t(front)))
    const net = new Map<string, { facility: string; front: string; qty: number }>()
    for (const x of tx.get(m.id) ?? []) {
      if (x.status !== 'posted' || (x.kind !== 'issue' && x.kind !== 'return')) continue
      const k = `${t(x.facility)}\u0000${t(x.front)}`, n = net.get(k) ?? { facility: t(x.facility), front: t(x.front), qty: 0 }
      n.qty += x.kind === 'issue' ? x.qty : -x.qty; net.set(k, n)
    }
    // vouchers that name a place first, then those that name none (or one the design does not know); a return without a place is taken off the latter
    let loose = 0
    for (const n of [...net.values()].sort((x, y) => Number(!!y.facility) + Number(!!y.front) - Number(!!x.facility) - Number(!!x.front))) {
      const mine = n.facility || n.front ? at(n.facility, n.front) : []
      if (mine.length && n.qty > 0) give(mine, 'consumed', n.qty) // what a place drew beyond its need does not serve another
      else loose += n.qty
    }
    if (loose > 0) give(cells, 'consumed', loose)
    let held = 0
    for (const r of reservations(al.get(m.id) ?? [], tx.get(m.id) ?? [])) {
      const q = Math.min(r.open, Math.max(0, p.onHand - held)); if (q <= 0) continue
      const mine = at(r.facility, r.front)
      if (mine.length) { give(mine, 'ready', q); held += q }
    }
    const free = p.onHand - held, rivals = cells.filter((c) => open(c) > EPS), left = give(cells, 'ready', free)
    if (free > EPS && left <= EPS && rivals.length > 1 && rivals.some((c) => open(c) > EPS)) for (const c of rivals) c.contested = true
    give(cells, 'checking', p.quarantine)
    give(cells, 'inbound', p.inbound)
    let waiting = p.employerWaiting
    for (const c of cells) {
      c.gap = r6(Math.max(0, c.need - c.consumed - c.ready)); c.uncovered = r6(open(c)); c.employer = r6(Math.min(waiting, c.uncovered)); waiting -= c.employer
      for (const k of ['need', 'consumed', 'ready', 'checking', 'inbound'] as const) c[k] = r6(c[k])
      out.push(c)
    }
  }
  return out
}

/** the share of an item's need that lies at each station (together 1), for totals that must not count shared goods twice */
export function stationShares(cells: Cell[]): Map<string, { key: string; share: number }[]> {
  const g = new Map<string, Map<string, number>>()
  for (const c of cells) { const s = g.get(c.materialId) ?? new Map<string, number>(); s.set(c.facility, (s.get(c.facility) ?? 0) + c.need); g.set(c.materialId, s) }
  return new Map([...g].map(([id, s]) => { const total = [...s.values()].reduce((a, q) => a + q, 0); return [id, [...s].map(([key, q]) => ({ key, share: total > 0 ? q / total : 0 }))] }))
}
