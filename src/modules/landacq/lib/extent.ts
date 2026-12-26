import type { LandProjectData } from '../types'
import { faNum } from './fa'

const EPS = 0.01
export type OutsideKind = 'parcel' | 'station' | 'crossing' | 'activity'
export interface OutsideItem { kind: OutsideKind; id: string; name: string; km: number }
export const OUTSIDE_LABEL: Record<OutsideKind, string> = { parcel: 'قطعه', station: 'ایستگاه', crossing: 'عبور', activity: 'فعالیت اجرایی' }

/**
 * Whatever is recorded at a chainage the route does not have — usually left over when the route was replaced by a shorter one. It
 * stays in the lists and the counts, so it must be corrected or removed by a person; this only finds it.
 */
export function outsideRoute(data: Pick<LandProjectData, 'route' | 'parcels' | 'crossings' | 'activities'>): OutsideItem[] {
  const r = data.route
  if (!r || !(r.totalKm > 0)) return []
  const a = r.startKm - EPS, b = r.startKm + r.totalKm + EPS
  const out: OutsideItem[] = []
  for (const p of data.parcels) if (p.kmStart < a || (p.kind === 'station' ? p.kmStart : p.kmEnd) > b) out.push({ kind: p.kind === 'station' ? 'station' : 'parcel', id: p.id, name: p.title || p.code, km: p.kmStart })
  for (const c of data.crossings) if (c.km < a || c.km > b) out.push({ kind: 'crossing', id: c.id, name: c.name || c.code, km: c.km })
  for (const x of data.activities) if (x.kmStart < a || x.kmEnd > b) out.push({ kind: 'activity', id: x.id, name: x.name, km: x.kmEnd > b ? x.kmEnd : x.kmStart })
  return out
}
export const countOutside = (items: OutsideItem[]): string =>
  (Object.keys(OUTSIDE_LABEL) as OutsideKind[]).map((k) => [k, items.filter((x) => x.kind === k).length] as const).filter(([, n]) => n > 0).map(([k, n]) => `${faNum(n)} ${OUTSIDE_LABEL[k]}`).join('، ')

/** The parcel a payment of an old parcel belongs to after the route was cut again: the one holding its middle, else the nearest. */
export function heirOf<T extends { kmStart: number; kmEnd: number }>(old: { kmStart: number; kmEnd: number }, made: T[]): T | null {
  const m = (old.kmStart + old.kmEnd) / 2
  const away = (p: T) => (m < p.kmStart ? p.kmStart - m : m > p.kmEnd ? m - p.kmEnd : 0)
  return made.reduce<T | null>((best, p) => (!best || away(p) < away(best) ? p : best), null)
}
