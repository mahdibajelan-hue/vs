import type { Geometry, LayerCategory } from './layers.ts'

/**
 * Alternative routes by least-cost path (phase 3).
 *
 *   1. A regular grid in lon/lat over the origin, destination and waypoints (with a margin); every cell knows its
 *      ground height (from the elevation model) and which layers cover it.
 *   2. A cost surface per objective (economic, low risk, balanced): 1 per kilometre of length, plus a slope term, plus
 *      the weight of every zone the cell lies in; entering a cell that a line layer passes through (river, road,
 *      fault …) adds that crossing's penalty. Cells in a legal hard zone or a no-go area are impassable.
 *   3. A* over the 8-neighbour grid (lines are rasterised 4-connected, so no diagonal step can slip across them).
 *   4. The cell path is straightened where a straight line is not dearer (string pulling), then the exact origin,
 *      waypoints and destination are put back.
 *
 * Every number is in this file and its parameters are saved with the result, so the same inputs give the same route.
 */

export interface GridSpec { lon0: number; lat0: number; dLon: number; dLat: number; nx: number; ny: number }
export interface CostProfile {
  label: string
  /** weight of the slope term: w · (slope% / 10)^1.5 per km */
  slope: number
  /** extra cost per km inside a zone of the category */
  zone: Partial<Record<LayerCategory, number>>
  /** cost of entering a cell that a line of the category passes through (≈ km of plain ground) */
  crossing: Partial<Record<LayerCategory, number>>
  /** extra cost per km for every km of distance from the nearest road (access roads) */
  access: number
  /** cells around a residential zone that are also penalised (safety distance) */
  residentialBuffer: number
}
export type ProfileKey = 'economic' | 'low_risk' | 'balanced'
export const PROFILE_FA: Record<ProfileKey, string> = { economic: 'اقتصادی', low_risk: 'کم‌ریسک', balanced: 'متوازن' }
export const PROFILE_COLOR: Record<ProfileKey | 'initial', string> = { initial: '#9ca3af', economic: '#2563eb', low_risk: '#16a34a', balanced: '#9333ea' }

export const DEFAULT_PROFILES: Record<ProfileKey, CostProfile> = {
  economic: {
    label: 'اقتصادی', slope: 1, access: 0.15, residentialBuffer: 1,
    zone: { agricultural: 0.6, residential: 4, industrial: 2, forest: 1, protected: 3, landslide: 0.5, unstable_soil: 0.4, flood: 0.3, rocky: 0.8, subsidence: 0.3, liquefaction: 0.4 },
    crossing: { river: 3, stream: 0.5, canal: 0.5, road: 0.8, railway: 2, pipeline: 1.5, powerline: 0.3, fault: 0.5 },
  },
  low_risk: {
    label: 'کم‌ریسک', slope: 2, access: 0.3, residentialBuffer: 2,
    zone: { agricultural: 0.3, residential: 6, industrial: 2, forest: 2, protected: 6, landslide: 6, unstable_soil: 4, flood: 4, rocky: 0.5, subsidence: 3, liquefaction: 4 },
    crossing: { river: 6, stream: 1.5, canal: 1, road: 1, railway: 3, pipeline: 4, powerline: 0.8, fault: 8 },
  },
  balanced: {
    label: 'متوازن', slope: 1.5, access: 0.22, residentialBuffer: 1,
    zone: { agricultural: 0.45, residential: 5, industrial: 2, forest: 1.5, protected: 4.5, landslide: 3.2, unstable_soil: 2.2, flood: 2.1, rocky: 0.65, subsidence: 1.6, liquefaction: 2.2 },
    crossing: { river: 4.5, stream: 1, canal: 0.75, road: 0.9, railway: 2.5, pipeline: 2.8, powerline: 0.55, fault: 4.2 },
  },
}

const KM_LAT = 110.574
const kmLon = (lat: number) => 111.32 * Math.cos((lat * Math.PI) / 180)

/** a grid over the points with a margin, cells about square on the ground, at most maxCells on the longer side */
export function gridFor(points: [number, number][], maxCells = 120, marginFrac = 0.2): GridSpec {
  const lons = points.map((p) => p[0]), lats = points.map((p) => p[1])
  let a = Math.min(...lons), b = Math.min(...lats), c = Math.max(...lons), d = Math.max(...lats)
  const midLat = (b + d) / 2
  const spanKmX = (c - a) * kmLon(midLat), spanKmY = (d - b) * KM_LAT
  const marginKm = Math.max(3, Math.max(spanKmX, spanKmY) * marginFrac)
  a -= marginKm / kmLon(midLat); c += marginKm / kmLon(midLat); b -= marginKm / KM_LAT; d += marginKm / KM_LAT
  const cellKm = Math.max((c - a) * kmLon(midLat), (d - b) * KM_LAT) / maxCells
  const dLat = cellKm / KM_LAT, dLon = cellKm / kmLon(midLat)
  return { lon0: a, lat0: b, dLon, dLat, nx: Math.ceil((c - a) / dLon), ny: Math.ceil((d - b) / dLat) }
}
export const cellCenter = (g: GridSpec, ix: number, iy: number): [number, number] => [g.lon0 + (ix + 0.5) * g.dLon, g.lat0 + (iy + 0.5) * g.dLat]
export const cellOf = (g: GridSpec, lon: number, lat: number): [number, number] => [Math.min(g.nx - 1, Math.max(0, Math.floor((lon - g.lon0) / g.dLon))), Math.min(g.ny - 1, Math.max(0, Math.floor((lat - g.lat0) / g.dLat)))]
export const cellKm = (g: GridSpec) => g.dLat * KM_LAT

/** slope (%) of every cell from the heights at the cell centres (central differences; NaN heights give 0) */
export function slopes(g: GridSpec, z: ArrayLike<number>): Float32Array {
  const out = new Float32Array(g.nx * g.ny)
  const at = (x: number, y: number) => { const v = z[Math.min(g.ny - 1, Math.max(0, y)) * g.nx + Math.min(g.nx - 1, Math.max(0, x))]; return Number.isFinite(v) ? v : NaN }
  for (let y = 0; y < g.ny; y++) {
    const dxM = g.dLon * kmLon(g.lat0 + (y + 0.5) * g.dLat) * 1000, dyM = g.dLat * KM_LAT * 1000
    for (let x = 0; x < g.nx; x++) {
      const zx = (at(x + 1, y) - at(x - 1, y)) / ((x === 0 || x === g.nx - 1 ? 1 : 2) * dxM)
      const zy = (at(x, y + 1) - at(x, y - 1)) / ((y === 0 || y === g.ny - 1 ? 1 : 2) * dyM)
      const s = Math.hypot(zx, zy) * 100
      out[y * g.nx + x] = Number.isFinite(s) ? s : 0
    }
  }
  return out
}

/** every cell a straight segment passes through (grid units), 4-connected (Amanatides & Woo traversal) */
export function supercover(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  let ix = Math.floor(x0), iy = Math.floor(y0)
  const ex = Math.floor(x1), ey = Math.floor(y1)
  const out: [number, number][] = [[ix, iy]]
  const dx = x1 - x0, dy = y1 - y0
  const sx = Math.sign(dx), sy = Math.sign(dy)
  const tdx = dx === 0 ? Infinity : Math.abs(1 / dx), tdy = dy === 0 ? Infinity : Math.abs(1 / dy)
  let tx = dx === 0 ? Infinity : (sx > 0 ? ix + 1 - x0 : x0 - ix) * tdx
  let ty = dy === 0 ? Infinity : (sy > 0 ? iy + 1 - y0 : y0 - iy) * tdy
  let guard = Math.abs(ex - ix) + Math.abs(ey - iy) + 2
  while ((ix !== ex || iy !== ey) && guard-- > 0) {
    if (tx < ty) { ix += sx; tx += tdx } else { iy += sy; ty += tdy }
    out.push([ix, iy])
  }
  return out
}

function ringContains(r: number[][], lon: number, lat: number): boolean {
  let inside = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < ((r[j][0] - r[i][0]) * (lat - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside
  }
  return inside
}
const polygonContains = (p: number[][][], lon: number, lat: number) => ringContains(p[0], lon, lat) && !p.slice(1).some((h) => ringContains(h, lon, lat))

export interface SurfaceFeature { category: LayerCategory; hard: boolean; geometry: Geometry }
export interface Raster {
  g: GridSpec
  slope: Float32Array
  /** for every cell, the zone categories covering it and the line categories passing through it */
  zones: Uint8Array[]; lines: Uint8Array[]
  blocked: Uint8Array
  /** distance to the nearest road / railway cell, km (Infinity without roads) */
  roadKm: Float32Array
  cats: LayerCategory[]
}

/** rasterise the layers and constraints once; the three profiles are then cheap to evaluate */
export function rasterize(g: GridSpec, z: ArrayLike<number>, features: SurfaceFeature[], noGo: number[][][][] = []): Raster {
  const N = g.nx * g.ny
  const cats = [...new Set(features.map((f) => f.category))]
  const zones = cats.map(() => new Uint8Array(N)), lines = cats.map(() => new Uint8Array(N))
  const blocked = new Uint8Array(N)
  const markPolys = (polys: number[][][][], into: Uint8Array) => {
    for (const p of polys) {
      const xs = p[0].map((c) => c[0]), ys = p[0].map((c) => c[1])
      const [x0, y0] = cellOf(g, Math.min(...xs), Math.min(...ys)), [x1, y1] = cellOf(g, Math.max(...xs), Math.max(...ys))
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const [lon, lat] = cellCenter(g, x, y); if (polygonContains(p, lon, lat)) into[y * g.nx + x] = 1 }
    }
  }
  const markLine = (l: number[][], into: Uint8Array) => {
    for (let i = 1; i < l.length; i++) {
      const gx = (c: number[]) => (c[0] - g.lon0) / g.dLon, gy = (c: number[]) => (c[1] - g.lat0) / g.dLat
      for (const [x, y] of supercover(gx(l[i - 1]), gy(l[i - 1]), gx(l[i]), gy(l[i]))) if (x >= 0 && y >= 0 && x < g.nx && y < g.ny) into[y * g.nx + x] = 1
    }
  }
  features.forEach((f) => {
    const k = cats.indexOf(f.category), geo = f.geometry
    if (geo.type === 'Polygon' || geo.type === 'MultiPolygon') {
      const polys = geo.type === 'Polygon' ? [geo.coordinates] : geo.coordinates
      markPolys(polys, zones[k]); if (f.hard) markPolys(polys, blocked)
    } else if (geo.type === 'LineString' || geo.type === 'MultiLineString') {
      for (const l of geo.type === 'LineString' ? [geo.coordinates] : geo.coordinates) markLine(l, lines[k])
    } else {
      const pts = geo.type === 'Point' ? [geo.coordinates] : geo.coordinates
      for (const p of pts) { const [x, y] = cellOf(g, p[0], p[1]); zones[k][y * g.nx + x] = 1 }
    }
  })
  markPolys(noGo, blocked)
  // distance to roads (chamfer 3-4 approximation of Euclidean distance, in cells → km)
  const roadIdx = cats.map((c, k) => (c === 'road' || c === 'railway' ? k : -1)).filter((k) => k >= 0)
  const roadKm = new Float32Array(N).fill(Infinity)
  if (roadIdx.length) {
    const d = new Float32Array(N).fill(Infinity)
    for (let i = 0; i < N; i++) if (roadIdx.some((k) => lines[k][i] || zones[k][i])) d[i] = 0
    for (let pass = 0; pass < 2; pass++) {
      const ys = pass ? [...Array(g.ny).keys()].reverse() : [...Array(g.ny).keys()]
      const xs = pass ? [...Array(g.nx).keys()].reverse() : [...Array(g.nx).keys()]
      const s = pass ? 1 : -1
      for (const y of ys) for (const x of xs) {
        const i = y * g.nx + x
        const nb: [number, number, number][] = [[x + s, y, 1], [x, y + s, 1], [x + s, y + s, 1.4142], [x - s, y + s, 1.4142]]
        for (const [a, b, w] of nb) if (a >= 0 && b >= 0 && a < g.nx && b < g.ny) d[i] = Math.min(d[i], d[b * g.nx + a] + w)
      }
    }
    for (let i = 0; i < N; i++) roadKm[i] = d[i] * cellKm(g)
  }
  return { g, slope: slopes(g, z), zones, lines, blocked, roadKm, cats }
}

export interface Surface { cell: Float32Array; enter: Float32Array; blocked: Uint8Array }
export function surface(r: Raster, p: CostProfile): Surface {
  const { g } = r
  const N = g.nx * g.ny
  const cell = new Float32Array(N), enter = new Float32Array(N)
  const resK = r.cats.indexOf('residential')
  // safety distance around residential zones
  let resBuf: Uint8Array | null = null
  if (resK >= 0 && p.residentialBuffer > 0) {
    resBuf = new Uint8Array(N)
    const b = p.residentialBuffer
    for (let y = 0; y < g.ny; y++) for (let x = 0; x < g.nx; x++) {
      if (!r.zones[resK][y * g.nx + x]) continue
      for (let dy = -b; dy <= b; dy++) for (let dx = -b; dx <= b; dx++) { const a = x + dx, c = y + dy; if (a >= 0 && c >= 0 && a < g.nx && c < g.ny) resBuf[c * g.nx + a] = 1 }
    }
  }
  for (let i = 0; i < N; i++) {
    let c = 1 + p.slope * Math.pow(r.slope[i] / 10, 1.5)
    r.cats.forEach((cat, k) => { if (r.zones[k][i]) c += p.zone[cat] ?? 0; if (r.lines[k][i]) enter[i] += p.crossing[cat] ?? 0 })
    if (resBuf && resBuf[i] && !(resK >= 0 && r.zones[resK][i])) c += (p.zone.residential ?? 0) * 0.5
    if (Number.isFinite(r.roadKm[i])) c += p.access * r.roadKm[i]
    cell[i] = c
  }
  return { cell, enter, blocked: r.blocked }
}

/** A* from cell a to cell b; the cost of a step is its length (km) × the mean of the two cells + the entry penalty */
export function astar(g: GridSpec, s: Surface, a: [number, number], b: [number, number]): { path: [number, number][]; cost: number; visited: number } | null {
  const N = g.nx * g.ny
  const start = a[1] * g.nx + a[0], goal = b[1] * g.nx + b[0]
  if (s.blocked[start] || s.blocked[goal]) return null
  const gScore = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N)
  const heap: [number, number][] = []
  const push = (f: number, i: number) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p } }
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m } } return top }
  const kmY = g.dLat * KM_LAT
  const h = (i: number) => { const x = i % g.nx, y = (i / g.nx) | 0; const kx = g.dLon * kmLon(g.lat0 + (y + 0.5) * g.dLat); return Math.hypot((x - b[0]) * kx, (y - b[1]) * kmY) }
  gScore[start] = 0; push(h(start), start)
  let visited = 0
  while (heap.length) {
    const [, i] = pop()
    if (closed[i]) continue
    closed[i] = 1; visited++
    if (i === goal) break
    const x = i % g.nx, y = (i / g.nx) | 0
    const kx = g.dLon * kmLon(g.lat0 + (y + 0.5) * g.dLat)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= g.nx || ny >= g.ny) continue
      const j = ny * g.nx + nx
      if (closed[j] || s.blocked[j]) continue
      const step = Math.hypot(dx * kx, dy * kmY) * (s.cell[i] + s.cell[j]) / 2 + s.enter[j]
      const t = gScore[i] + step
      if (t < gScore[j]) { gScore[j] = t; from[j] = i; push(t + h(j), j) }
    }
  }
  if (!Number.isFinite(gScore[goal])) return null
  const path: [number, number][] = []
  for (let i = goal; i >= 0; i = from[i]) { path.push([i % g.nx, (i / g.nx) | 0]); if (i === start) break }
  return { path: path.reverse(), cost: gScore[goal], visited }
}

/** cost of walking a straight segment between two cells over the surface (null when it touches a blocked cell) */
export function lineCost(g: GridSpec, s: Surface, a: [number, number], b: [number, number]): number | null {
  const cells = supercover(a[0] + 0.5, a[1] + 0.5, b[0] + 0.5, b[1] + 0.5)
  const kmY = g.dLat * KM_LAT
  const kx = g.dLon * kmLon(g.lat0 + ((a[1] + b[1]) / 2 + 0.5) * g.dLat)
  const len = Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * kmY)
  let sum = 0
  for (const [x, y] of cells) { const i = y * g.nx + x; if (s.blocked[i]) return null; sum += s.cell[i] }
  const enter = cells.slice(1).reduce((t, [x, y]) => t + s.enter[y * g.nx + x], 0)
  return (len * sum) / cells.length + enter
}

/** straighten a cell path: keep a straight segment wherever it is not dearer than the steps it replaces (+tol) */
export function straighten(g: GridSpec, s: Surface, path: [number, number][], tol = 0.02): [number, number][] {
  if (path.length < 3) return path
  const stepCost: number[] = [0]
  for (let k = 1; k < path.length; k++) stepCost.push(stepCost[k - 1] + (lineCost(g, s, path[k - 1], path[k]) ?? Infinity))
  const out: [number, number][] = [path[0]]
  let i = 0
  while (i < path.length - 1) {
    let best = i + 1
    for (let j = path.length - 1; j > i + 1; j--) {
      const c = lineCost(g, s, path[i], path[j])
      if (c != null && c <= (stepCost[j] - stepCost[i]) * (1 + tol)) { best = j; break }
    }
    out.push(path[best]); i = best
  }
  return out
}

export interface LcpResult { key: ProfileKey; coords: [number, number][]; cost: number; visited: number; cells: number }
/** the least-cost route through the stops (origin, waypoints…, destination) for one profile, in lon/lat */
export function route(r: Raster, p: CostProfile, key: ProfileKey, stops: [number, number][]): LcpResult | { key: ProfileKey; error: string } {
  const s = surface(r, p)
  const g = r.g
  const coords: [number, number][] = []
  let cost = 0, visited = 0, cells = 0
  for (let k = 1; k < stops.length; k++) {
    const a = cellOf(g, ...stops[k - 1]), b = cellOf(g, ...stops[k])
    const res = astar(g, s, a, b)
    if (!res) return { key, error: s.blocked[a[1] * g.nx + a[0]] || s.blocked[b[1] * g.nx + b[0]] ? 'مبدأ، مقصد یا یک نقطهٔ اجباری داخل محدودهٔ ممنوعه است.' : 'هیچ مسیری بدون عبور از محدوده‌های ممنوعه پیدا نشد.' }
    const st = straighten(g, s, res.path)
    const pts = st.map(([x, y]) => cellCenter(g, x, y))
    pts[0] = stops[k - 1]; pts[pts.length - 1] = stops[k]
    if (coords.length) pts.shift()
    coords.push(...pts)
    cost += res.cost; visited += res.visited; cells += res.path.length
  }
  return { key, coords, cost: Math.round(cost * 100) / 100, visited, cells }
}

/** the cost of an existing route over the same surface (to compare the initial route on the same scale) */
export function costOfLine(r: Raster, p: CostProfile, coords: [number, number][]): number | null {
  const s = surface(r, p)
  let t = 0
  for (let k = 1; k < coords.length; k++) {
    const c = lineCost(r.g, s, cellOf(r.g, ...coords[k - 1]), cellOf(r.g, ...coords[k]))
    if (c == null) return null
    t += c
  }
  return Math.round(t * 100) / 100
}
