import { parseRouteFile, type Coord } from './routeCore.ts'

/**
 * Spatial layers of a route-planning project (phase 2): what each category means for a pipeline, reading layer files
 * (GeoJSON with all geometry kinds and attributes, KML / KMZ / GPX, zipped ESRI shapefiles) and coordinate systems.
 *
 * Coordinates are stored in WGS84 (EPSG:4326). A shapefile in UTM (WGS84, zones 37–42 north: all of Iran) is converted
 * here with the third-order Krüger series (about a millimetre inside a zone); any other system is refused rather
 * than guessed.
 */

export type LayerCategory =
  | 'river' | 'stream' | 'canal' | 'flood' | 'catchment'
  | 'fault' | 'landslide' | 'unstable_soil' | 'rocky' | 'subsidence' | 'liquefaction'
  | 'residential' | 'agricultural' | 'industrial' | 'forest' | 'protected' | 'military'
  | 'road' | 'railway' | 'pipeline' | 'powerline' | 'facility' | 'other'

export type LayerGroup = 'hydro' | 'geo' | 'landuse' | 'infra' | 'other'
export const GROUP_FA: Record<LayerGroup, string> = { hydro: 'هیدرولوژی', geo: 'زمین‌شناسی و ژئوتکنیک', landuse: 'کاربری اراضی', infra: 'زیرساخت‌ها و دسترسی', other: 'سایر' }

/** label, group, colour on the map, and the default «hard constraint» (impassable) flag of every category */
export const CATEGORY: Record<LayerCategory, { fa: string; group: LayerGroup; color: string; hard?: boolean }> = {
  river: { fa: 'رودخانه', group: 'hydro', color: '#0284c7' },
  stream: { fa: 'مسیل و آبراهه', group: 'hydro', color: '#38bdf8' },
  canal: { fa: 'کانال آب', group: 'hydro', color: '#0891b2' },
  flood: { fa: 'پهنهٔ سیلابی', group: 'hydro', color: '#60a5fa' },
  catchment: { fa: 'حوضهٔ آبریز', group: 'hydro', color: '#93c5fd' },
  fault: { fa: 'گسل', group: 'geo', color: '#dc2626' },
  landslide: { fa: 'پهنهٔ رانشی', group: 'geo', color: '#b45309' },
  unstable_soil: { fa: 'زمین ناپایدار / خاک مسئله‌دار', group: 'geo', color: '#a16207' },
  rocky: { fa: 'منطقهٔ سنگی', group: 'geo', color: '#78716c' },
  subsidence: { fa: 'مستعد فرونشست', group: 'geo', color: '#c2410c' },
  liquefaction: { fa: 'مستعد روانگرایی', group: 'geo', color: '#ea580c' },
  residential: { fa: 'منطقهٔ مسکونی', group: 'landuse', color: '#e11d48' },
  agricultural: { fa: 'اراضی کشاورزی', group: 'landuse', color: '#65a30d' },
  industrial: { fa: 'منطقهٔ صنعتی', group: 'landuse', color: '#7c3aed' },
  forest: { fa: 'جنگل', group: 'landuse', color: '#15803d' },
  protected: { fa: 'منطقهٔ حفاظت‌شده', group: 'landuse', color: '#16a34a', hard: true },
  military: { fa: 'منطقهٔ نظامی / محدودیت قانونی', group: 'landuse', color: '#111827', hard: true },
  road: { fa: 'جاده', group: 'infra', color: '#525252' },
  railway: { fa: 'راه‌آهن', group: 'infra', color: '#404040' },
  pipeline: { fa: 'خط لولهٔ موجود (نفت و گاز)', group: 'infra', color: '#f59e0b' },
  powerline: { fa: 'خط انتقال برق', group: 'infra', color: '#eab308' },
  facility: { fa: 'تأسیسات زیرزمینی / سطحی', group: 'infra', color: '#9333ea' },
  other: { fa: 'سایر', group: 'other', color: '#64748b' },
}
export const CATEGORIES = Object.keys(CATEGORY) as LayerCategory[]

export type Geometry =
  | { type: 'Point'; coordinates: number[] }
  | { type: 'MultiPoint'; coordinates: number[][] }
  | { type: 'LineString'; coordinates: number[][] }
  | { type: 'MultiLineString'; coordinates: number[][][] }
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] }

export interface LayerFeature { name: string; geometry: Geometry; props: Record<string, unknown> }
export type LayerFormat = 'geojson' | 'kml' | 'kmz' | 'gpx' | 'shp'

export function layerFormatOf(fileName: string): LayerFormat | null {
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  if (ext === 'zip' || ext === 'shp') return 'shp'
  if (ext === 'json' || ext === 'geojson') return 'geojson'
  return ext === 'kml' || ext === 'kmz' || ext === 'gpx' ? ext : null
}

// ------------------------------------------------------------------------------------------------ UTM (WGS84)

const A = 6378137, F = 1 / 298.257223563, K0 = 0.9996
const N_ = F / (2 - F)
const AA = (A / (1 + N_)) * (1 + N_ ** 2 / 4 + N_ ** 4 / 64)
const ALPHA = [N_ / 2 - (2 / 3) * N_ ** 2 + (5 / 16) * N_ ** 3, (13 / 48) * N_ ** 2 - (3 / 5) * N_ ** 3, (61 / 240) * N_ ** 3]
const BETA = [N_ / 2 - (2 / 3) * N_ ** 2 + (37 / 96) * N_ ** 3, (1 / 48) * N_ ** 2 + (1 / 15) * N_ ** 3, (17 / 480) * N_ ** 3]
const DELTA = [2 * N_ - (2 / 3) * N_ ** 2 - 2 * N_ ** 3, (7 / 3) * N_ ** 2 - (8 / 5) * N_ ** 3, (56 / 15) * N_ ** 3]
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI

/** WGS84 lon/lat → UTM easting/northing in metres (northern hemisphere) */
export function toUtm(lon: number, lat: number, zone: number): [number, number] {
  const lam0 = rad(zone * 6 - 183)
  const phi = rad(lat), lam = rad(lon) - lam0
  const e = Math.sqrt(F * (2 - F))
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e * Math.atanh(e * Math.sin(phi)))
  const xi = Math.atan2(t, Math.cos(lam)), eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t))
  let E = eta, N = xi
  for (let j = 1; j <= 3; j++) { E += ALPHA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); N += ALPHA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta) }
  return [500000 + K0 * AA * E, K0 * AA * N]
}

/** UTM easting/northing (northern hemisphere, WGS84) → lon/lat */
export function fromUtm(easting: number, northing: number, zone: number): [number, number] {
  const xi = northing / (K0 * AA), eta = (easting - 500000) / (K0 * AA)
  let xi1 = xi, eta1 = eta
  for (let j = 1; j <= 3; j++) { xi1 -= BETA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); eta1 -= BETA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta) }
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1))
  let phi = chi
  for (let j = 1; j <= 3; j++) phi += DELTA[j - 1] * Math.sin(2 * j * chi)
  const lam = Math.atan2(Math.sinh(eta1), Math.cos(xi1))
  return [deg(lam) + zone * 6 - 183, deg(phi)]
}

export type Crs = { kind: 'wgs84' } | { kind: 'utm'; zone: number }
export const crsLabel = (c: Crs) => (c.kind === 'wgs84' ? 'EPSG:4326' : `EPSG:${32600 + c.zone}`)

/** the coordinate system of a shapefile's .prj (WKT). Only WGS84 geographic and WGS84 / UTM north are accepted. */
export function crsFromPrj(wkt: string | null): Crs {
  if (!wkt || !wkt.trim()) throw new Error('فایل ‎.prj‎ (سیستم مختصات) در شیپ‌فایل نیست؛ بدون آن تبدیل مختصات قابل اعتماد نیست. فایل را با ‎.prj‎ فشرده کنید.')
  const s = wkt.replace(/\s+/g, ' ')
  const datumOk = /WGS[ _]?(19)?84/i.test(s)
  if (/^\s*GEOGCS/i.test(s) && datumOk) return { kind: 'wgs84' }
  const utm = s.match(/UTM[ _]zone[ _](\d{1,2})\s*([NS])?/i) ?? s.match(/WGS[ _]84[ _/]+UTM[ _]zone[ _](\d{1,2})([NS])/i)
  if (/^\s*PROJCS/i.test(s) && datumOk && utm) {
    if ((utm[2] ?? 'N').toUpperCase() !== 'N') throw new Error('سیستم UTM نیم‌کرهٔ جنوبی پشتیبانی نمی‌شود.')
    const zone = Number(utm[1])
    if (zone < 1 || zone > 60) throw new Error('شمارهٔ ناحیهٔ UTM معتبر نیست.')
    return { kind: 'utm', zone }
  }
  throw new Error('سیستم مختصات این شیپ‌فایل پشتیبانی نمی‌شود (فقط WGS84 جغرافیایی یا WGS84 / UTM شمالی). آن را در نرم‌افزار GIS به WGS84 تبدیل کنید.')
}

// ------------------------------------------------------------------------------------------------ shapefile

/** ESRI shapefile (.shp + .dbf + .prj) inside a zip: points, lines and polygons (with holes) and their attributes */
export async function parseShapefileZip(bytes: ArrayBuffer | Uint8Array): Promise<{ crs: Crs; features: LayerFeature[] }[]> {
  const { default: JSZip } = await import('jszip')
  let zip
  try { zip = await JSZip.loadAsync(bytes) } catch { throw new Error('فایل ZIP شیپ‌فایل خوانده نشد.') }
  const names = Object.keys(zip.files)
  const shps = names.filter((n) => n.toLowerCase().endsWith('.shp') && !n.startsWith('__MACOSX'))
  if (!shps.length) throw new Error('در فایل ZIP هیچ ‎.shp‎ پیدا نشد.')
  const out: { crs: Crs; features: LayerFeature[] }[] = []
  for (const shp of shps) {
    const base = shp.slice(0, -4).toLowerCase()
    const find = (ext: string) => names.find((n) => n.toLowerCase() === base + ext)
    const prjName = find('.prj'), dbfName = find('.dbf')
    const crs = crsFromPrj(prjName ? await zip.files[prjName].async('string') : null)
    const shpBytes = new Uint8Array(await zip.files[shp].async('uint8array'))
    const dbf = dbfName ? parseDbf(new Uint8Array(await zip.files[dbfName].async('uint8array'))) : []
    const geoms = parseShp(shpBytes)
    const toWgs = (c: number[]) => (crs.kind === 'utm' ? fromUtm(c[0], c[1], crs.zone) : [c[0], c[1]])
    const features: LayerFeature[] = []
    geoms.forEach((g, i) => {
      if (!g) return
      const props = dbf[i] ?? {}
      const name = String(props.NAME ?? props.name ?? props.Name ?? props.NAME_FA ?? props.NAM ?? '')
      features.push({ name, props, geometry: mapCoords(g, toWgs) })
    })
    out.push({ crs, features })
  }
  return out
}

function mapCoords(g: Geometry, f: (c: number[]) => number[]): Geometry {
  switch (g.type) {
    case 'Point': return { type: 'Point', coordinates: f(g.coordinates) }
    case 'MultiPoint': return { type: 'MultiPoint', coordinates: g.coordinates.map(f) }
    case 'LineString': return { type: 'LineString', coordinates: g.coordinates.map(f) }
    case 'MultiLineString': return { type: 'MultiLineString', coordinates: g.coordinates.map((l) => l.map(f)) }
    case 'Polygon': return { type: 'Polygon', coordinates: g.coordinates.map((r) => r.map(f)) }
    case 'MultiPolygon': return { type: 'MultiPolygon', coordinates: g.coordinates.map((p) => p.map((r) => r.map(f))) }
  }
}

/** signed area of a ring (shoelace): shapefile outer rings are clockwise (negative), holes counter-clockwise */
const ringArea = (r: number[][]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (p[0] * q[1] - q[0] * p[1]) }, 0) / 2
function pointInRing(p: number[], r: number[][]): boolean {
  let inside = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside
  }
  return inside
}

/** the geometries of a .shp, in file order (null for a null shape) */
export function parseShp(bytes: Uint8Array): (Geometry | null)[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (dv.getInt32(0, false) !== 9994) throw new Error('فایل ‎.shp‎ معتبر نیست.')
  const fileLen = dv.getInt32(24, false) * 2
  const out: (Geometry | null)[] = []
  let o = 100
  while (o + 8 <= Math.min(fileLen, bytes.byteLength)) {
    const len = dv.getInt32(o + 4, false) * 2
    const r = o + 8
    const type = dv.getInt32(r, true)
    const base = type % 10 // 1 point, 3 line, 5 polygon, 8 multipoint (Z = +10, M = +20)
    if (type === 0) out.push(null)
    else if (base === 1) out.push({ type: 'Point', coordinates: [dv.getFloat64(r + 4, true), dv.getFloat64(r + 12, true)] })
    else if (base === 8) {
      const n = dv.getInt32(r + 36, true)
      const pts: number[][] = []
      for (let i = 0; i < n; i++) pts.push([dv.getFloat64(r + 40 + i * 16, true), dv.getFloat64(r + 48 + i * 16, true)])
      out.push({ type: 'MultiPoint', coordinates: pts })
    } else if (base === 3 || base === 5) {
      const np = dv.getInt32(r + 36, true), n = dv.getInt32(r + 40, true)
      const parts: number[] = []
      for (let i = 0; i < np; i++) parts.push(dv.getInt32(r + 44 + i * 4, true))
      const p0 = r + 44 + np * 4
      const rings: number[][][] = []
      for (let k = 0; k < np; k++) {
        const s = parts[k], e = k + 1 < np ? parts[k + 1] : n
        const ring: number[][] = []
        for (let i = s; i < e; i++) ring.push([dv.getFloat64(p0 + i * 16, true), dv.getFloat64(p0 + i * 16 + 8, true)])
        rings.push(ring)
      }
      if (base === 3) out.push(rings.length === 1 ? { type: 'LineString', coordinates: rings[0] } : { type: 'MultiLineString', coordinates: rings })
      else {
        // clockwise rings are outer boundaries; every hole goes into the outer ring that contains it
        const polys: number[][][][] = []
        const holes: number[][][] = []
        for (const ring of rings) (ringArea(ring) <= 0 ? polys.push([ring]) : holes.push(ring))
        for (const h of holes) {
          const owner = polys.find((p) => pointInRing(h[0], p[0]))
          if (owner) owner.push(h); else polys.push([h.slice().reverse()])
        }
        // GeoJSON wants outer rings counter-clockwise
        const fixed = polys.map((p) => p.map((ring, i) => ((i === 0) === (ringArea(ring) < 0) ? ring.slice().reverse() : ring)))
        out.push(fixed.length === 1 ? { type: 'Polygon', coordinates: fixed[0] } : { type: 'MultiPolygon', coordinates: fixed })
      }
    } else throw new Error(`نوع هندسهٔ ${type} در شیپ‌فایل پشتیبانی نمی‌شود.`)
    o = r + len
  }
  return out
}

/** dBASE III attributes (code page: UTF-8 when it decodes cleanly, otherwise Windows-1256 for Persian files) */
export function parseDbf(bytes: Uint8Array): Record<string, unknown>[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const n = dv.getUint32(4, true), headLen = dv.getUint16(8, true), recLen = dv.getUint16(10, true)
  const fields: { name: string; type: string; len: number; dec: number }[] = []
  for (let o = 32; o < headLen - 1 && bytes[o] !== 0x0d; o += 32) {
    const name = new TextDecoder('ascii').decode(bytes.subarray(o, o + 11)).replace(/\0.*$/, '').trim()
    fields.push({ name, type: String.fromCharCode(bytes[o + 11]), len: bytes[o + 16], dec: bytes[o + 17] })
  }
  let dec: TextDecoder
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(headLen)); dec = new TextDecoder('utf-8') } catch { dec = new TextDecoder('windows-1256') }
  const rows: Record<string, unknown>[] = []
  for (let i = 0; i < n; i++) {
    let o = headLen + i * recLen
    if (bytes[o] === 0x2a) { rows.push({}); continue } // deleted record
    o += 1
    const row: Record<string, unknown> = {}
    for (const f of fields) {
      const raw = dec.decode(bytes.subarray(o, o + f.len)).trim()
      row[f.name] = f.type === 'N' || f.type === 'F' ? (raw === '' ? null : Number(raw)) : f.type === 'L' ? /^[YTyt]/.test(raw) : raw
      o += f.len
    }
    rows.push(row)
  }
  return rows
}

// ------------------------------------------------------------------------------------------------ GeoJSON, KML, GPX

function geojsonGeometries(g: unknown): Geometry[] {
  const x = g as { type?: string; coordinates?: unknown; geometries?: unknown[] } | null
  if (!x?.type) return []
  if (x.type === 'GeometryCollection') return (x.geometries ?? []).flatMap(geojsonGeometries)
  if (['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon'].includes(x.type)) {
    const strip = (c: unknown): unknown => (Array.isArray(c) && typeof c[0] === 'number' ? [Number(c[0]), Number(c[1])] : Array.isArray(c) ? c.map(strip) : c)
    return [{ type: x.type, coordinates: strip(x.coordinates) } as Geometry]
  }
  return []
}

export function parseGeoJsonLayer(text: string): LayerFeature[] {
  let j: { type?: string; features?: unknown[]; geometry?: unknown; properties?: Record<string, unknown>; crs?: { properties?: { name?: string } } }
  try { j = JSON.parse(text) } catch { throw new Error('فایل GeoJSON معتبر نیست.') }
  const crsName = j.crs?.properties?.name ?? ''
  if (crsName && !/4326|CRS84/i.test(crsName)) throw new Error(`سیستم مختصات GeoJSON («${crsName}») پشتیبانی نمی‌شود؛ GeoJSON باید در WGS84 باشد.`)
  const feats = j.type === 'FeatureCollection' ? (j.features ?? []) : j.type === 'Feature' ? [j] : [{ type: 'Feature', geometry: j, properties: {} }]
  const out: LayerFeature[] = []
  for (const f of feats as { geometry?: unknown; properties?: Record<string, unknown> }[]) {
    const props = f.properties ?? {}
    for (const geometry of geojsonGeometries(f.geometry)) out.push({ name: String(props.name ?? props.NAME ?? props.title ?? ''), props, geometry })
  }
  return out
}

/** any supported layer file → features in WGS84, plus the coordinate system it was in */
export async function parseLayerFile(fileName: string, bytes: Uint8Array): Promise<{ format: LayerFormat; crs: string; features: LayerFeature[] }> {
  const format = layerFormatOf(fileName)
  if (!format) throw new Error('قالب فایل لایه پشتیبانی نمی‌شود. قالب‌های قابل قبول: GeoJSON، KML، KMZ، GPX و شیپ‌فایل فشرده (ZIP).')
  let features: LayerFeature[]
  let crs = 'EPSG:4326'
  if (format === 'shp') {
    const sets = await parseShapefileZip(bytes)
    features = sets.flatMap((s) => s.features)
    crs = [...new Set(sets.map((s) => crsLabel(s.crs)))].join('، ')
  } else if (format === 'geojson') features = parseGeoJsonLayer(new TextDecoder().decode(bytes))
  else {
    const r = await parseRouteFile(fileName, bytes)
    const xy = (c: Coord) => [c[0], c[1]]
    features = r.features.map((f) => ({
      name: f.name, props: {},
      geometry: f.kind === 'point' ? { type: 'Point', coordinates: xy(f.coords[0]) } : f.kind === 'line' ? { type: 'LineString', coordinates: f.coords.map(xy) } : { type: 'Polygon', coordinates: [f.coords.map(xy)] },
    }))
  }
  features = features.filter(validGeometry)
  if (!features.length) throw new Error('در این فایل هیچ عارضهٔ معتبری پیدا نشد.')
  return { format, crs, features }
}

/** lon/lat inside the world and enough points for the geometry kind */
export function validGeometry(f: LayerFeature): boolean {
  const ok = (c: number[]) => Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90
  const g = f.geometry
  switch (g.type) {
    case 'Point': return ok(g.coordinates)
    case 'MultiPoint': return g.coordinates.length > 0 && g.coordinates.every(ok)
    case 'LineString': return g.coordinates.length >= 2 && g.coordinates.every(ok)
    case 'MultiLineString': return g.coordinates.length > 0 && g.coordinates.every((l) => l.length >= 2 && l.every(ok))
    case 'Polygon': return g.coordinates.length > 0 && g.coordinates[0].length >= 4 && g.coordinates.every((r) => r.every(ok))
    case 'MultiPolygon': return g.coordinates.length > 0 && g.coordinates.every((p) => p[0]?.length >= 4 && p.every((r) => r.every(ok)))
  }
}

/** the bounding box [lonMin, latMin, lonMax, latMax] of features */
export function bboxOf(features: { geometry: Geometry }[]): [number, number, number, number] | null {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity
  const walk = (x: unknown) => {
    if (Array.isArray(x) && typeof x[0] === 'number') { a = Math.min(a, x[0]); b = Math.min(b, x[1] as number); c = Math.max(c, x[0]); d = Math.max(d, x[1] as number) }
    else if (Array.isArray(x)) x.forEach(walk)
  }
  features.forEach((f) => walk(f.geometry.coordinates))
  return Number.isFinite(a) ? [a, b, c, d] : null
}
