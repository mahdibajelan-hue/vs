import { registerKey } from './registers'

/**
 * «ورود لوله به کارگاه» on the line workbench: a truck or trailer arrives from the coating plant with a load of pipes and
 * unloads them at a depot. One truck = one way bill: its pipes become rows of the day's pipe-delivery minute (and, once
 * that minute is sent, entries of the project's pipe register — the base of stringing and of every later form).
 */
export interface Truck {
  truckNo: string; billNo: string; wayBill: string; origin: string; depot: string
  loadDate: string; unloadDate: string; sizeIn: number | null
}
export interface LoadPipe { no: string; lengthM: number | null; thkIn: number | null }

/**
 * The pipe numbers typed for a load: «P1201-P1206», «P1201, P1203 P1208», one per line, or a mix; a range keeps the
 * prefix and the width of its first number («P0098-P0102» → P0098 … P0102). At most 60 pipes (a load, not a yard).
 */
export function parsePipeList(text: string): string[] {
  const out: string[] = []
  for (const part of text.split(/[\s,،;]+/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^([A-Za-z]*[-_]?)(\d+)\s*[-–~تا]+\s*(?:[A-Za-z]*[-_]?)?(\d+)$/.exec(part)
    if (m) {
      const [, pre, a, b] = m, from = Number(a), to = Number(b)
      if (to >= from && to - from < 60) for (let n = from; n <= to; n++) out.push(`${pre}${String(n).padStart(a.length, '0')}`)
      else out.push(part)
    } else out.push(part)
    if (out.length >= 60) break
  }
  return [...new Set(out.map((x) => x.toUpperCase()))].slice(0, 60)
}

/** pipe numbers of a load that are already known (in the register or on another delivery row) */
export function knownPipes(load: string[], known: Iterable<unknown>): Set<string> {
  const k = new Set([...known].map((x) => registerKey(x)).filter(Boolean))
  return new Set(load.filter((p) => k.has(registerKey(p))))
}

/** the delivery rows of one truck: one per pipe, with the truck's way bill, its depot and dates */
export function deliveryRows(t: Truck, pipes: LoadPipe[]): Record<string, unknown>[] {
  return pipes.map((p) => {
    const row: Record<string, unknown> = { pipeNo: p.no, status: 'سالم' }
    if (p.lengthM != null) row.lengthM = p.lengthM
    if (p.thkIn != null) row.thkIn = p.thkIn
    if (t.sizeIn != null) row.sizeIn = t.sizeIn
    for (const k of ['wayBill', 'billNo', 'truckNo', 'loadDate', 'unloadDate', 'depot', 'origin'] as const) if (String(t[k] ?? '').trim()) row[k] = String(t[k]).trim()
    return row
  })
}

export interface TruckView { truckNo: string; billNo: string; depot: string; pipes: { no: string; thkIn: number | null; lengthM: number | null }[] }
/** the trucks a day's delivery minute holds, grouped by truck (and way bill) in the order they came */
export function trucksOf(rows: { detail: Record<string, unknown> }[], headerDepot = ''): TruckView[] {
  const by = new Map<string, TruckView>()
  for (const r of rows) {
    const d = r.detail, truckNo = String(d.truckNo ?? '').trim(), billNo = String(d.billNo ?? d.wayBill ?? '').trim()
    const key = `${truckNo}|${billNo}`
    const t = by.get(key) ?? { truckNo, billNo, depot: String(d.depot ?? '').trim() || headerDepot, pipes: [] }
    t.pipes.push({ no: String(d.pipeNo ?? ''), thkIn: Number(d.thkIn) || null, lengthM: Number(d.lengthM) || null })
    by.set(key, t)
  }
  return [...by.values()]
}
