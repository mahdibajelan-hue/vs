import type { GeoPoint } from '../types'

const A = 6378137, F = 1 / 298.257223563, B = A * (1 - F), rad = Math.PI / 180
/**
 * Real geodesic distance (meters) between two lon/lat points along the WGS84 ellipsoid (Vincenty's inverse formula) — not a
 * flat-plane approximation, so it stays accurate over tens of kilometers. Written out here instead of asked from the 3D
 * globe's library, so that the page of the line opens without loading that library.
 */
export function geodesicDistance(a: GeoPoint, b: GeoPoint): number {
  const L = (b.lon - a.lon) * rad, u1 = Math.atan((1 - F) * Math.tan(a.lat * rad)), u2 = Math.atan((1 - F) * Math.tan(b.lat * rad))
  const s1 = Math.sin(u1), c1 = Math.cos(u1), s2 = Math.sin(u2), c2 = Math.cos(u2)
  let lam = L
  for (let i = 0; i < 100; i++) {
    const sl = Math.sin(lam), cl = Math.cos(lam), ss = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl)
    if (ss === 0) return 0
    const cs = s1 * s2 + c1 * c2 * cl, sig = Math.atan2(ss, cs), sa = (c1 * c2 * sl) / ss, ca2 = 1 - sa * sa, cm = ca2 ? cs - (2 * s1 * s2) / ca2 : 0
    const C = (F / 16) * ca2 * (4 + F * (4 - 3 * ca2)), next = L + (1 - C) * F * sa * (sig + C * ss * (cm + C * cs * (2 * cm * cm - 1)))
    if (Math.abs(next - lam) > 1e-12 && i < 99) { lam = next; continue }
    const k = (ca2 * (A * A - B * B)) / (B * B), P = 1 + (k / 16384) * (4096 + k * (k * (320 - 175 * k) - 768)), Q = (k / 1024) * (256 + k * (k * (74 - 47 * k) - 128))
    const d = Q * ss * (cm + (Q / 4) * (cs * (2 * cm * cm - 1) - (Q / 6) * cm * (4 * ss * ss - 3) * (4 * cm * cm - 3)))
    return B * P * (sig - d)
  }
  return 0
}

export function computeRouteLength(points: GeoPoint[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += geodesicDistance(points[i - 1], points[i])
  return total
}

/** Cumulative distance (meters) from the route's own start at each input vertex — index-aligned with `points`. */
export function cumulativeDistances(points: GeoPoint[]): number[] {
  const out = [0]
  for (let i = 1; i < points.length; i++) out.push(out[i - 1] + geodesicDistance(points[i - 1], points[i]))
  return out
}

/** "KP 24+350" — the kilometer-point chainage notation standard in pipeline construction: whole km, then meters into that km, zero-padded to 3 digits. */
export function formatChainage(meters: number): string {
  const km = Math.floor(meters / 1000)
  const rem = Math.round(meters % 1000)
  return `KP ${km}+${String(rem).padStart(3, '0')}`
}

/**
 * The lon/lat/elevation at a given distance along the route, linearly interpolated between the
 * two route vertices that bracket it. Used to place joints/valves in 3D space and to draw the
 * elevation profile — always derived from the route's own vertices, never a separate coordinate.
 */
export function pointAtChainage(points: GeoPoint[], cumulative: number[], meters: number): GeoPoint {
  if (points.length === 0) return { lon: 0, lat: 0, elevation: 0 }
  if (meters <= cumulative[0]) return points[0]
  const total = cumulative[cumulative.length - 1]
  if (meters >= total) return points[points.length - 1]

  let i = 0
  while (i < cumulative.length - 1 && cumulative[i + 1] < meters) i++
  const segStart = cumulative[i]
  const segEnd = cumulative[i + 1]
  const t = segEnd > segStart ? (meters - segStart) / (segEnd - segStart) : 0
  const a = points[i]
  const b = points[i + 1]
  return {
    lon: a.lon + (b.lon - a.lon) * t,
    lat: a.lat + (b.lat - a.lat) * t,
    elevation: a.elevation != null && b.elevation != null ? a.elevation + (b.elevation - a.elevation) * t : null,
  }
}

/** The route's own vertices between two chainages, with exact interpolated points at both ends — used to draw one pipe span per progress color without losing the route's real shape. */
export function sliceRoutePoints(points: GeoPoint[], cumulative: number[], startMeters: number, endMeters: number): GeoPoint[] {
  const result: GeoPoint[] = [pointAtChainage(points, cumulative, startMeters)]
  for (let i = 0; i < points.length; i++) {
    if (cumulative[i] > startMeters && cumulative[i] < endMeters) result.push(points[i])
  }
  result.push(pointAtChainage(points, cumulative, endMeters))
  return result
}
