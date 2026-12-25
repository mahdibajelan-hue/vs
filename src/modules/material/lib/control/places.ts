import type { Material } from '../../types'

/** where a design row is used */
export interface Place { facility: string; area: string; front: string; pipelineNo: string; isometricNo: string; pidNumber: string; tagNumber: string; usageLocation: string }
export const PLACE_KEYS = ['facility', 'area', 'front', 'pipelineNo', 'isometricNo', 'pidNumber', 'tagNumber', 'usageLocation'] as const satisfies readonly (keyof Place)[]
export const placeText = (l: Omit<Place, 'isometricNo' | 'pidNumber'>) => [l.facility, l.area, l.front, l.pipelineNo, l.tagNumber, l.usageLocation].filter(Boolean).join(' · ')

/** a row of the current design with what it is joined to */
export interface PlacedLine extends Place { id: string; qty: number; links: { materialId: string; qty: number; factor: number }[] }
export interface Use<L extends PlacedLine = PlacedLine> { line: L; /** in the unit of the item */ qty: number }

export function usesByMaterial<L extends PlacedLine>(lines: L[]): Map<string, Use<L>[]> {
  const g = new Map<string, Use<L>[]>()
  for (const line of lines) for (const k of line.links) { const u = { line, qty: k.qty * k.factor }, a = g.get(k.materialId); if (a) a.push(u); else g.set(k.materialId, [u]) }
  return g
}

const distinct = (v: string[]) => [...new Set(v.map((x) => x.trim()).filter(Boolean))]
/** The design says where the goods are used: an item with design rows shows all of their places; what the rows leave empty stays as written on the item. */
export function withPlaces(materials: Material[], uses: Map<string, Use[]>): Material[] {
  if (!uses.size) return materials
  return materials.map((m) => {
    const u = uses.get(m.id); if (!u) return m
    const out: Material = { ...m }
    for (const k of PLACE_KEYS) { const v = distinct(u.map((x) => x.line[k])); if (v.length) { out[k] = v.join('، '); if (k === 'facility') out.stations = v } }
    return out
  })
}
/** every station of an item — more than one when the design uses it at several */
export const stationsOf = (m: Pick<Material, 'facility' | 'stations'>): string[] => m.stations ?? (m.facility ? [m.facility] : [])

/** What is still missing to tie goods to where they are used. An isometric is a drawing too. */
export function missingPlace(at: Place[]): string[] {
  return [at.some((u) => !u.facility) && 'ایستگاه', at.some((u) => !(u.pipelineNo || u.isometricNo || u.tagNumber || u.usageLocation)) && 'خط/ایزو/تگ', at.some((u) => !(u.pidNumber || u.isometricNo)) && 'نقشه'].filter(Boolean) as string[]
}

/** quantity per station, in the order of the design */
export function perStation(uses: Use[]): { station: string; qty: number }[] {
  const g = new Map<string, number>()
  for (const u of uses) { const k = u.line.facility || 'بدون ایستگاه'; g.set(k, (g.get(k) ?? 0) + u.qty) }
  return [...g].map(([station, qty]) => ({ station, qty }))
}

const lineKey = (p: Place) => [p.facility, p.pipelineNo, p.tagNumber, p.usageLocation].map((x) => x.trim().toLowerCase()).join('|')
/** other rows on the same line or tag of the same station that have no drawing yet */
export function sameLineWithoutDrawing<L extends PlacedLine>(lines: L[], id: string, at: Place): L[] {
  if (!(at.pipelineNo || at.tagNumber || at.usageLocation)) return []
  const k = lineKey(at)
  return lines.filter((l) => l.id !== id && !l.pidNumber && !l.isometricNo && lineKey(l) === k)
}

/** A new revision that leaves the drawing empty keeps the one people gave the same goods at the same place before. Returns how many rows were filled. */
export function keepDrawings(rows: (Place & { sig: string })[], old: (Place & { sig: string })[]): number {
  const known = new Map<string, Place>()
  for (const o of old) if (o.pidNumber || o.isometricNo) known.set(`${o.sig}#${lineKey(o)}`, o)
  let n = 0
  for (const r of rows) {
    if (r.pidNumber || r.isometricNo) continue
    const o = known.get(`${r.sig}#${lineKey(r)}`); if (!o) continue
    r.pidNumber = o.pidNumber; r.isometricNo = o.isometricNo; n++
  }
  return n
}
