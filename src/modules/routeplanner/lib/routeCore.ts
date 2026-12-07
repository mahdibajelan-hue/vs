import * as GeographicLib from 'geographiclib-geodesic'

// a CommonJS package: Node's ESM loader exposes it as `default`, the bundler as named exports
const Geodesic = ((GeographicLib as unknown as { default?: typeof GeographicLib }).default ?? GeographicLib).Geodesic

/**
 * The calculations of the route planner, without any screen or network: reading route files, geodesic lengths on the
 * WGS84 ellipsoid (GeographicLib, the reference implementation), the import check, turning points, even sampling
 * along the route and the statistics of an elevation profile. Every number the module shows comes from here.
 *
 * Coordinates are always [lon, lat] or [lon, lat, z] in WGS84 (EPSG:4326) — what KML, KMZ, GPX and GeoJSON hold by
 * their own definition.
 */

export type Coord = [number, number] | [number, number, number]
export type RouteFormat = 'kmz' | 'kml' | 'geojson' | 'gpx'

export interface FileFeature {
  /** the placemark / track / feature name in the file ('' when it has none) */
  name: string
  kind: 'line' | 'point' | 'polygon'
  coords: Coord[]
}

const geod = Geodesic.WGS84

// ------------------------------------------------------------------------------------------------ reading files

export function formatOf(fileName: string): RouteFormat | null {
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  if (ext === 'kmz' || ext === 'kml' || ext === 'gpx') return ext
  if (ext === 'geojson' || ext === 'json') return 'geojson'
  return null
}

const decodeXml = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim()

/** the text of the first <tag> inside `xml` (namespace prefixes ignored) */
const firstText = (xml: string, tag: string): string => {
  const m = new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'i').exec(xml)
  return m ? decodeXml(m[1]) : ''
}
const allBlocks = (xml: string, tag: string): string[] => {
  const out: string[] = []
  const re = new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'gi')
  for (let m = re.exec(xml); m; m = re.exec(xml)) out.push(m[1])
  return out
}

/** «lon,lat[,z] lon,lat[,z] …» of a KML <coordinates> element */
export function parseKmlCoords(text: string): Coord[] {
  const out: Coord[] = []
  for (const tuple of decodeXml(text).split(/\s+/)) {
    if (!tuple) continue
    const n = tuple.split(',').map(Number)
    if (n.length < 2 || !Number.isFinite(n[0]) || !Number.isFinite(n[1])) continue
    out.push(n.length >= 3 && Number.isFinite(n[2]) ? [n[0], n[1], n[2]] : [n[0], n[1]])
  }
  return out
}

export function parseKml(kml: string): FileFeature[] {
  const out: FileFeature[] = []
  allBlocks(kml, 'Placemark').forEach((pm, i) => {
    const name = firstText(pm.replace(/<(?:\w+:)?(?:ExtendedData|description)\b[\s\S]*?<\/(?:\w+:)?(?:ExtendedData|description)>/gi, ''), 'name') || `عارضهٔ ${i + 1}`
    for (const ls of allBlocks(pm, 'LineString')) out.push({ name, kind: 'line', coords: parseKmlCoords(firstText(ls, 'coordinates')) })
    // gx:Track (GPS logs saved by Google Earth): <gx:coord>lon lat alt</gx:coord>
    for (const tr of allBlocks(pm, 'Track')) {
      const coords = allBlocks(tr, 'coord').map((c) => decodeXml(c).split(/\s+/).map(Number)).filter((n) => n.length >= 2 && n.every(Number.isFinite))
        .map((n) => (n.length >= 3 ? [n[0], n[1], n[2]] : [n[0], n[1]]) as Coord)
      if (coords.length) out.push({ name, kind: 'line', coords })
    }
    for (const pg of allBlocks(pm, 'Polygon')) out.push({ name, kind: 'polygon', coords: parseKmlCoords(firstText(firstText(pg, 'outerBoundaryIs'), 'coordinates') || firstText(pg, 'coordinates')) })
    for (const pt of allBlocks(pm, 'Point')) out.push({ name, kind: 'point', coords: parseKmlCoords(firstText(pt, 'coordinates')) })
  })
  return out.filter((f) => f.coords.length > 0)
}

const attr = (tag: string, a: string) => { const m = new RegExp(`\\b${a}\\s*=\\s*["']([^"']+)["']`).exec(tag); return m ? Number(m[1]) : NaN }
/** the <trkpt>/<rtept>/<wpt> points of a GPX block, with <ele> when present */
const gpxPoints = (xml: string, tag: string): Coord[] => {
  const out: Coord[] = []
  const re = new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'gi')
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const lat = attr(m[1], 'lat'), lon = attr(m[1], 'lon')
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const ele = m[2] ? Number(firstText(m[2], 'ele')) : NaN
    out.push(m[2] && firstText(m[2], 'ele') !== '' && Number.isFinite(ele) ? [lon, lat, ele] : [lon, lat])
  }
  return out
}

export function parseGpx(gpx: string): FileFeature[] {
  const out: FileFeature[] = []
  allBlocks(gpx, 'trk').forEach((trk, i) => {
    const name = firstText(trk.replace(/<trkseg\b[\s\S]*$/i, ''), 'name') || `مسیر ${i + 1}`
    const segs = allBlocks(trk, 'trkseg')
    segs.forEach((seg, k) => out.push({ name: segs.length > 1 ? `${name} — بخش ${k + 1}` : name, kind: 'line', coords: gpxPoints(seg, 'trkpt') }))
  })
  allBlocks(gpx, 'rte').forEach((rte, i) => out.push({ name: firstText(rte.replace(/<rtept\b[\s\S]*$/i, ''), 'name') || `مسیر ${i + 1}`, kind: 'line', coords: gpxPoints(rte, 'rtept') }))
  const wptRe = /<wpt\b[^>]*?(?:\/>|>[\s\S]*?<\/wpt>)/gi
  for (let m = wptRe.exec(gpx); m; m = wptRe.exec(gpx)) {
    const c = gpxPoints(m[0], 'wpt')
    if (c.length) out.push({ name: firstText(m[0], 'name') || 'نقطه', kind: 'point', coords: c })
  }
  return out.filter((f) => f.coords.length > 0)
}

type GJ = { type?: string; coordinates?: unknown; geometries?: GJ[]; geometry?: GJ | null; features?: GJ[]; properties?: Record<string, unknown> | null }
export function parseGeoJson(text: string): FileFeature[] {
  let root: GJ
  try { root = JSON.parse(text) } catch { throw new Error('فایل GeoJSON خوانا نیست (JSON نامعتبر).') }
  const out: FileFeature[] = []
  const pos = (c: unknown): Coord | null => Array.isArray(c) && c.length >= 2 && c.slice(0, 3).every((x) => typeof x === 'number' && Number.isFinite(x)) ? (c.length >= 3 ? [c[0], c[1], c[2]] : [c[0], c[1]]) as Coord : null
  const line = (c: unknown) => (Array.isArray(c) ? c.map(pos).filter((p): p is Coord => !!p) : [])
  const visit = (g: GJ | null | undefined, name: string) => {
    if (!g) return
    switch (g.type) {
      case 'FeatureCollection': (g.features ?? []).forEach((f, i) => visit(f, String(f.properties?.name ?? f.properties?.Name ?? `عارضهٔ ${i + 1}`))); break
      case 'Feature': visit(g.geometry, name); break
      case 'GeometryCollection': (g.geometries ?? []).forEach((x) => visit(x, name)); break
      case 'LineString': out.push({ name, kind: 'line', coords: line(g.coordinates) }); break
      case 'MultiLineString': (Array.isArray(g.coordinates) ? g.coordinates : []).forEach((l, k, all) => out.push({ name: all.length > 1 ? `${name} — بخش ${k + 1}` : name, kind: 'line', coords: line(l) })); break
      case 'Point': { const p = pos(g.coordinates); if (p) out.push({ name, kind: 'point', coords: [p] }); break }
      case 'MultiPoint': out.push(...line(g.coordinates).map((p) => ({ name, kind: 'point' as const, coords: [p] }))); break
      case 'Polygon': out.push({ name, kind: 'polygon', coords: line(Array.isArray(g.coordinates) ? g.coordinates[0] : []) }); break
      case 'MultiPolygon': (Array.isArray(g.coordinates) ? g.coordinates : []).forEach((pg) => out.push({ name, kind: 'polygon', coords: line(Array.isArray(pg) ? pg[0] : []) })); break
    }
  }
  visit(root, 'مسیر')
  return out.filter((f) => f.coords.length > 0)
}

/** the KML text of a KMZ (zip): its doc.kml, or the first .kml entry */
export async function kmlFromKmz(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const { default: JSZip } = await import('jszip')
  let zip
  try { zip = await JSZip.loadAsync(bytes) } catch { throw new Error('فایل KMZ معتبر نیست (فایل فشرده خوانده نشد).') }
  const names = Object.keys(zip.files).filter((n) => n.toLowerCase().endsWith('.kml'))
  const pick = names.find((n) => n.toLowerCase() === 'doc.kml') ?? names[0]
  if (!pick) throw new Error('در فایل KMZ هیچ فایل KML پیدا نشد.')
  return zip.files[pick].async('string')
}

export async function parseRouteFile(fileName: string, bytes: ArrayBuffer | Uint8Array): Promise<{ format: RouteFormat; features: FileFeature[] }> {
  const format = formatOf(fileName)
  if (!format) throw new Error('قالب فایل پشتیبانی نمی‌شود. قالب‌های قابل قبول: KMZ، KML، GeoJSON و GPX.')
  const text = format === 'kmz' ? await kmlFromKmz(bytes) : new TextDecoder().decode(bytes)
  const features = format === 'gpx' ? parseGpx(text) : format === 'geojson' ? parseGeoJson(text) : parseKml(text)
  if (!features.length) throw new Error('در این فایل هیچ خط، نقطه یا محدوده‌ای پیدا نشد.')
  return { format, features }
}

/** the lines of a file, joined end to end in the order chosen (each line reversed when that makes it continue the last) */
export function joinLines(lines: Coord[][]): Coord[] {
  const out: Coord[] = []
  for (const l of lines) {
    if (!l.length) continue
    if (!out.length) { out.push(...l); continue }
    const end = out[out.length - 1]
    const dHead = dist(end, l[0]), dTail = dist(end, l[l.length - 1])
    const seg = dTail < dHead ? [...l].reverse() : l
    out.push(...(dist(end, seg[0]) < 0.01 ? seg.slice(1) : seg))
  }
  return out
}

// ------------------------------------------------------------------------------------------------ geodesy (WGS84)

/** geodesic distance in metres between two points (lon/lat), on the WGS84 ellipsoid */
export function dist(a: Coord, b: Coord): number {
  return geod.Inverse(a[1], a[0], b[1], b[0], Geodesic.DISTANCE).s12 ?? 0
}

/** the distance from the start of every vertex (metres) */
export function cumulative(coords: Coord[]): number[] {
  const cum = [0]
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + dist(coords[i - 1], coords[i]))
  return cum
}
export const routeLength = (coords: Coord[]) => cumulative(coords).at(-1) ?? 0

/** a point `s` metres along the geodesic from a toward b */
function along(a: Coord, b: Coord, s: number): [number, number] {
  const line = geod.InverseLine(a[1], a[0], b[1], b[0])
  const p = line.Position(s, Geodesic.LATITUDE | Geodesic.LONGITUDE | Geodesic.LONG_UNROLL)
  return [p.lon2 ?? a[0], p.lat2 ?? a[1]]
}

/** forward azimuth (degrees, clockwise from north) leaving a toward b, and arriving at b */
function azimuths(a: Coord, b: Coord): { out: number; in: number } {
  const r = geod.Inverse(a[1], a[0], b[1], b[0], Geodesic.AZIMUTH)
  return { out: r.azi1 ?? 0, in: r.azi2 ?? 0 }
}

/** the change of direction from one azimuth to the next, -180…180 (positive = to the right) */
const turnOf = (inAz: number, outAz: number) => ((outAz - inAz + 540) % 360) - 180

export interface TurnPoint { i: number; lon: number; lat: number; angle: number; km: number }

/**
 * Turning points (نقاط تغییر جهت): vertices where the route changes direction by at least `minDeg` degrees.
 * Vertices closer than `mergeM` to the previous one are skipped as noise of a hand-drawn line.
 */
export function turningPoints(coords: Coord[], minDeg = 10, mergeM = 1): TurnPoint[] {
  const cum = cumulative(coords)
  const out: TurnPoint[] = []
  let prev = 0
  for (let i = 1; i < coords.length - 1; i++) {
    if (dist(coords[prev], coords[i]) < mergeM) continue
    let next = i + 1
    while (next < coords.length - 1 && dist(coords[i], coords[next]) < mergeM) next++
    const angle = turnOf(azimuths(coords[prev], coords[i]).in, azimuths(coords[i], coords[next]).out)
    if (Math.abs(angle) >= minDeg) out.push({ i, lon: coords[i][0], lat: coords[i][1], angle: Math.round(angle * 10) / 10, km: cum[i] / 1000 })
    prev = i
  }
  return out
}

/** points every `stepM` metres along the route (on the geodesic of each segment) plus the last vertex; at most `maxPts` */
export function sample(coords: Coord[], stepM = 100, maxPts = 2000): { lon: number; lat: number; d: number; z?: number }[] {
  if (coords.length < 2) return coords.map((c) => ({ lon: c[0], lat: c[1], d: 0, z: c[2] }))
  const cum = cumulative(coords)
  const total = cum[cum.length - 1]
  const step = Math.max(stepM, total / Math.max(1, maxPts - 1))
  const out: { lon: number; lat: number; d: number; z?: number }[] = []
  let seg = 1
  for (let d = 0; d < total - 1e-6; d += step) {
    while (seg < coords.length - 1 && cum[seg] < d) seg++
    const a = coords[seg - 1], b = coords[seg], L = cum[seg] - cum[seg - 1]
    const [lon, lat] = L > 0 ? along(a, b, d - cum[seg - 1]) : [a[0], a[1]]
    const z = a.length === 3 && b.length === 3 ? a[2] + (b[2] - a[2]) * (L > 0 ? (d - cum[seg - 1]) / L : 0) : undefined
    out.push({ lon, lat, d, z })
  }
  const last = coords[coords.length - 1]
  out.push({ lon: last[0], lat: last[1], d: total, z: last[2] })
  return out
}

// ------------------------------------------------------------------------------------------------ import check

/** a generous box around Iran (with its border waters) */
export const IRAN_BOX = { lonMin: 43.5, lonMax: 63.7, latMin: 24.5, latMax: 40.0 }

export interface QcFinding { code: 'few_points' | 'duplicate' | 'outside_iran' | 'jump' | 'no_heights' | 'flat_heights'; level: 'error' | 'warn' | 'info'; text: string; at?: number[] }

export function qcRoute(coords: Coord[]): QcFinding[] {
  const out: QcFinding[] = []
  if (coords.length < 2) out.push({ code: 'few_points', level: 'error', text: 'مسیر کمتر از دو نقطه دارد.' })
  const dup: number[] = []
  for (let i = 1; i < coords.length; i++) if (dist(coords[i - 1], coords[i]) < 0.01) dup.push(i)
  if (dup.length) out.push({ code: 'duplicate', level: 'warn', text: `${dup.length} نقطهٔ تکراری پشت سر هم (قطعهٔ با طول صفر) — هنگام ذخیره حذف می‌شود.`, at: dup })
  const outside = coords.map((c, i) => (c[0] < IRAN_BOX.lonMin || c[0] > IRAN_BOX.lonMax || c[1] < IRAN_BOX.latMin || c[1] > IRAN_BOX.latMax ? i : -1)).filter((i) => i >= 0)
  if (outside.length) out.push({ code: 'outside_iran', level: 'error', text: `${outside.length} نقطه خارج از محدودهٔ ایران است (شاید جای طول و عرض جغرافیایی عوض شده باشد).`, at: outside })
  const segs = coords.slice(1).map((c, i) => dist(coords[i], c)).filter((d) => d >= 0.01)
  if (segs.length >= 4) {
    const med = [...segs].sort((a, b) => a - b)[Math.floor(segs.length / 2)]
    const limit = Math.max(5000, med * 20)
    const jumps: number[] = []
    for (let i = 1; i < coords.length; i++) if (dist(coords[i - 1], coords[i]) > limit) jumps.push(i)
    if (jumps.length) out.push({ code: 'jump', level: 'warn', text: `${jumps.length} پرش غیرعادی (قطعهٔ بلندتر از ${Math.round(limit / 100) / 10} کیلومتر) — بررسی کنید که نقطه‌ای جا نیفتاده باشد.`, at: jumps })
  }
  const zs = coords.filter((c) => c.length === 3).map((c) => c[2] as number)
  if (zs.length < coords.length) out.push({ code: 'no_heights', level: 'info', text: 'فایل ارتفاع همهٔ نقاط را ندارد؛ پروفیل از مدل رقومی ارتفاع خوانده می‌شود.' })
  else if (zs.every((z) => z === zs[0])) out.push({ code: 'flat_heights', level: 'info', text: 'ارتفاع همهٔ نقاط فایل یکسان است (معمولاً «چسبیده به زمین» ذخیره شده)؛ پروفیل از مدل رقومی ارتفاع خوانده می‌شود.' })
  return out
}

/** the coordinates as they are saved: consecutive duplicates removed */
export function cleanCoords(coords: Coord[]): Coord[] {
  return coords.filter((c, i) => i === 0 || dist(coords[i - 1], c) >= 0.01)
}

/** whether the file's own heights can make the profile (all present and not all equal) */
export const hasRealHeights = (coords: Coord[]) => coords.every((c) => c.length === 3) && new Set(coords.map((c) => c[2])).size > 1

// ------------------------------------------------------------------------------------------------ profile

export interface ProfileStats {
  minM: number; maxM: number; minAtKm: number; maxAtKm: number
  /** steepest grade between two consecutive samples, % (sign: + uphill in the route direction) */
  maxGradePct: number; maxGradeAtKm: number
  /** stretches where |grade| stays above the threshold */
  steep: { fromKm: number; toKm: number; maxPct: number }[]
  thresholdPct: number
}

/** points: [distance_m, elevation_m, lon, lat] */
export function profileStats(points: [number, number, number, number][], thresholdPct = 10): ProfileStats {
  let minI = 0, maxI = 0, gMax = 0, gAt = 0
  points.forEach((p, i) => { if (p[1] < points[minI][1]) minI = i; if (p[1] > points[maxI][1]) maxI = i })
  const steep: ProfileStats['steep'] = []
  let open: { fromKm: number; toKm: number; maxPct: number } | null = null
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0]
    if (dx <= 0) continue
    const g = ((points[i][1] - points[i - 1][1]) / dx) * 100
    if (Math.abs(g) > Math.abs(gMax)) { gMax = g; gAt = points[i - 1][0] }
    if (Math.abs(g) >= thresholdPct) {
      if (open && Math.abs(open.toKm * 1000 - points[i - 1][0]) < 1e-6) { open.toKm = points[i][0] / 1000; open.maxPct = Math.max(open.maxPct, Math.abs(g)) }
      else { open = { fromKm: points[i - 1][0] / 1000, toKm: points[i][0] / 1000, maxPct: Math.abs(g) }; steep.push(open) }
    } else open = null
  }
  const r1 = (x: number) => Math.round(x * 10) / 10
  return {
    minM: r1(points[minI]?.[1] ?? 0), maxM: r1(points[maxI]?.[1] ?? 0), minAtKm: (points[minI]?.[0] ?? 0) / 1000, maxAtKm: (points[maxI]?.[0] ?? 0) / 1000,
    maxGradePct: r1(gMax), maxGradeAtKm: gAt / 1000, steep: steep.map((s) => ({ ...s, maxPct: r1(s.maxPct) })), thresholdPct,
  }
}

export const OPEN_METEO_LABEL = 'Copernicus GLO-90 (شبکهٔ ۹۰ متری) از طریق Open-Meteo'
type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>

/** ground heights of the samples from the Open-Meteo elevation service (Copernicus GLO-90), 100 per request */
export async function openMeteoHeights(samples: { lon: number; lat: number }[], fetcher: Fetcher = (u) => fetch(u), onProgress?: (done: number, total: number) => void): Promise<number[]> {
  const out: number[] = []
  for (let i = 0; i < samples.length; i += 100) {
    const chunk = samples.slice(i, i + 100)
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${chunk.map((s) => s.lat.toFixed(6)).join(',')}&longitude=${chunk.map((s) => s.lon.toFixed(6)).join(',')}`
    let res
    try { res = await fetcher(url) } catch { throw new Error('ارتباط با سرویس ارتفاع (Open-Meteo) برقرار نشد. اینترنت یا فایروال را بررسی کنید.') }
    if (!res.ok) throw new Error(`سرویس ارتفاع پاسخ نداد (کد ${res.status}). کمی بعد دوباره امتحان کنید.`)
    const el = ((await res.json()) as { elevation?: unknown }).elevation
    if (!Array.isArray(el) || el.length !== chunk.length || !el.every((e) => Number.isFinite(Number(e)))) throw new Error('پاسخ سرویس ارتفاع ناقص بود.')
    out.push(...el.map(Number))
    onProgress?.(Math.min(samples.length, i + 100), samples.length)
  }
  return out
}

// ------------------------------------------------------------------------------------------------ exports

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const fmtC = (c: Coord) => c.map((x, k) => (k < 2 ? x.toFixed(7) : x.toFixed(2))).join(',')

export function toGeoJson(name: string, coords: Coord[], props: Record<string, unknown> = {}, turns: TurnPoint[] = []): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { name, ...props }, geometry: { type: 'LineString', coordinates: coords } },
      ...turns.map((t, k) => ({ type: 'Feature', properties: { name: `IP-${k + 1}`, km: Math.round(t.km * 1000) / 1000, angle_deg: t.angle }, geometry: { type: 'Point', coordinates: [t.lon, t.lat] } })),
    ],
  }, null, 1)
}

export function toKml(name: string, coords: Coord[], turns: TurnPoint[] = [], color = '#38bdf8'): string {
  const hex = color.replace('#', '').padEnd(6, '0')
  const abgr = `ff${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`
  const has3d = coords.every((c) => c.length === 3)
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
<name>${esc(name)}</name>
<Style id="route"><LineStyle><color>${abgr}</color><width>3</width></LineStyle></Style>
<Placemark><name>${esc(name)}</name><styleUrl>#route</styleUrl><LineString><tessellate>1</tessellate>${has3d ? '<altitudeMode>absolute</altitudeMode>' : ''}<coordinates>${coords.map(fmtC).join(' ')}</coordinates></LineString></Placemark>
${turns.map((t, k) => `<Placemark><name>IP-${k + 1}</name><description>km ${t.km.toFixed(3)} · ${t.angle}°</description><Point><coordinates>${t.lon.toFixed(7)},${t.lat.toFixed(7)}</coordinates></Point></Placemark>`).join('\n')}
</Document>
</kml>
`
}

export async function toKmz(name: string, coords: Coord[], turns: TurnPoint[] = [], color?: string): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  zip.file('doc.kml', toKml(name, coords, turns, color))
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

/** SHA-256 of the original file, hex */
export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const buf = new Uint8Array(bytes)  // a copy backed by a plain ArrayBuffer, as SubtleCrypto wants
  const h = await globalThis.crypto.subtle.digest('SHA-256', buf)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
