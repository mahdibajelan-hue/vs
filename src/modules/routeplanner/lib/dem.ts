import { openMeteoHeights } from './routeCore.ts'
import { fromUtm, toUtm } from './layers.ts'

/**
 * Ground heights for the analyses, from the best source available, always named in the result:
 *   1. a GeoTIFF elevation model uploaded for the project (WGS84 or WGS84 / UTM north), read with geotiff.js;
 *   2. the Copernicus GLO-90 tiles hosted on the Farin server (/tiles/dem/, terrarium PNG, deploy/server/dem-iran.sh);
 *   3. the Open-Meteo elevation service (Copernicus GLO-90), 100 points per request.
 * A point the source has no value for stays NaN; nothing is filled in silently.
 */

export interface HeightSource {
  kind: 'geotiff' | 'tiles' | 'open-meteo'
  label: string
  resolutionM: number | null
  heights: (pts: { lon: number; lat: number }[], onProgress?: (done: number, total: number) => void) => Promise<number[]>
}

// ------------------------------------------------------------------------------------------------ terrarium tiles

/** terrarium encoding: height = R·256 + G + B/256 − 32768 */
export const terrarium = (r: number, g: number, b: number) => r * 256 + g + b / 256 - 32768
export function encodeTerrarium(h: number): [number, number, number] {
  const v = h + 32768
  const r = Math.floor(v / 256), g = Math.floor(v) - r * 256, b = Math.floor((v - Math.floor(v)) * 256)
  return [r, g, b]
}
/** Web-Mercator tile coordinates (fractional) of a point at zoom z */
export function tileXY(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z, rad = (lat * Math.PI) / 180
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n]
}

type TileMeta = { maxzoom: number; encoding?: string; source?: string; built?: string }
let tileMeta: Promise<TileMeta | null> | null = null
export function serverDemMeta(): Promise<TileMeta | null> {
  tileMeta ??= fetch(new URL('/tiles/dem/meta.json', window.location.origin).href, { cache: 'no-cache' })
    .then(async (r) => (r.ok && /json/.test(r.headers.get('content-type') ?? '') ? ((await r.json()) as TileMeta) : null))
    .catch(() => null)
  return tileMeta
}

function tileSource(meta: TileMeta): HeightSource {
  const z = meta.maxzoom
  const cache = new Map<string, Promise<Uint8ClampedArray | null>>()
  const tile = (x: number, y: number) => {
    const k = `${x}/${y}`
    if (!cache.has(k)) cache.set(k, fetch(new URL(`/tiles/dem/${z}/${x}/${y}.png`, window.location.origin).href).then(async (r) => {
      if (!r.ok) return null
      const bmp = await createImageBitmap(await r.blob())
      const c = new OffscreenCanvas(bmp.width, bmp.height), ctx = c.getContext('2d')!
      ctx.drawImage(bmp, 0, 0)
      return ctx.getImageData(0, 0, bmp.width, bmp.height).data
    }).catch(() => null))
    return cache.get(k)!
  }
  return {
    kind: 'tiles', label: `Copernicus GLO-90 (میزبانی روی سرور فرین${meta.built ? `، ساخت ${meta.built}` : ''})`, resolutionM: 90,
    heights: async (pts, onProgress) => {
      const out: number[] = []
      for (let i = 0; i < pts.length; i++) {
        const [fx, fy] = tileXY(pts[i].lon, pts[i].lat, z)
        const px = (fx - Math.floor(fx)) * 256, py = (fy - Math.floor(fy)) * 256
        const d = await tile(Math.floor(fx), Math.floor(fy))
        if (!d) { out.push(NaN); continue }
        const at = (x: number, y: number) => { const k = (Math.min(255, Math.max(0, y)) * 256 + Math.min(255, Math.max(0, x))) * 4; return terrarium(d[k], d[k + 1], d[k + 2]) }
        const x0 = Math.floor(px - 0.5), y0 = Math.floor(py - 0.5), tx = px - 0.5 - x0, ty = py - 0.5 - y0
        out.push(at(x0, y0) * (1 - tx) * (1 - ty) + at(x0 + 1, y0) * tx * (1 - ty) + at(x0, y0 + 1) * (1 - tx) * ty + at(x0 + 1, y0 + 1) * tx * ty)
        if (i % 200 === 0) onProgress?.(i, pts.length)
      }
      onProgress?.(pts.length, pts.length)
      return out
    },
  }
}

// ------------------------------------------------------------------------------------------------ GeoTIFF

export interface DemInfo { crs: string; zone: number | null; bbox: [number, number, number, number]; width: number; height: number; resolutionM: number; nodata: number | null }

/** what a GeoTIFF elevation model is (checked before it is accepted) */
export async function readDemInfo(bytes: ArrayBuffer): Promise<DemInfo> {
  const { fromArrayBuffer } = await import('geotiff')
  const tiff = await fromArrayBuffer(bytes)
  const img = await tiff.getImage()
  const keys = (img.getGeoKeys?.() ?? {}) as Record<string, number>
  const epsg = keys.ProjectedCSTypeGeoKey ?? keys.GeographicTypeGeoKey
  let zone: number | null = null, crs: string
  if (epsg === 4326 || (!keys.ProjectedCSTypeGeoKey && keys.GeographicTypeGeoKey === 4326)) crs = 'EPSG:4326'
  else if (epsg && epsg > 32600 && epsg <= 32660) { zone = epsg - 32600; crs = `EPSG:${epsg}` }
  else throw new Error(`سیستم مختصات مدل ارتفاعی (${epsg ? `EPSG:${epsg}` : 'نامشخص'}) پشتیبانی نمی‌شود؛ فقط WGS84 یا WGS84 / UTM شمالی.`)
  if (img.getSamplesPerPixel() !== 1) throw new Error('مدل ارتفاعی باید یک باند داشته باشد.')
  const [x0, y0, x1, y1] = img.getBoundingBox()
  const corners = zone ? [fromUtm(x0, y0, zone), fromUtm(x1, y1, zone), fromUtm(x0, y1, zone), fromUtm(x1, y0, zone)] : [[x0, y0], [x1, y1]]
  const lons = corners.map((c) => c[0]), lats = corners.map((c) => c[1])
  const [rx] = img.getResolution()
  const nd = img.getGDALNoData()
  return {
    crs, zone, bbox: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], width: img.getWidth(), height: img.getHeight(),
    resolutionM: Math.round((zone ? Math.abs(rx) : Math.abs(rx) * 111320 * Math.cos((((y0 + y1) / 2) * Math.PI) / 180)) * 10) / 10, nodata: nd ?? null,
  }
}

/** bilinear heights from an uploaded GeoTIFF (read once, whole raster: keep uploads to the project's area) */
export async function geotiffSource(bytes: ArrayBuffer, label: string): Promise<HeightSource> {
  const { fromArrayBuffer } = await import('geotiff')
  const info = await readDemInfo(bytes)
  if (info.width * info.height > 60_000_000) throw new Error('مدل ارتفاعی بزرگ‌تر از حد مجاز است (۶۰ میلیون پیکسل)؛ آن را به محدودهٔ پروژه برش دهید.')
  const img = await (await fromArrayBuffer(bytes)).getImage()
  const ras = (await img.readRasters({ interleave: true })) as unknown as ArrayLike<number>
  const [ox, oy] = img.getOrigin(), [rx, ry] = img.getResolution()
  const W = img.getWidth(), H = img.getHeight()
  return {
    kind: 'geotiff', label, resolutionM: info.resolutionM,
    heights: async (pts) => pts.map(({ lon, lat }) => {
      const [x, y] = info.zone ? toUtm(lon, lat, info.zone) : [lon, lat]
      const px = (x - ox) / rx - 0.5, py = (y - oy) / ry - 0.5
      const i0 = Math.floor(px), j0 = Math.floor(py), tx = px - i0, ty = py - j0
      if (i0 < 0 || j0 < 0 || i0 + 1 >= W || j0 + 1 >= H) return NaN
      const v = (i: number, j: number) => { const z = ras[j * W + i]; return info.nodata != null && z === info.nodata ? NaN : z }
      return v(i0, j0) * (1 - tx) * (1 - ty) + v(i0 + 1, j0) * tx * (1 - ty) + v(i0, j0 + 1) * (1 - tx) * ty + v(i0 + 1, j0 + 1) * tx * ty
    }),
  }
}

export const openMeteoSource: HeightSource = {
  kind: 'open-meteo', label: 'Copernicus GLO-90 از طریق Open-Meteo', resolutionM: 90,
  heights: (pts, onProgress) => openMeteoHeights(pts, undefined, onProgress),
}

/** the best source covering the box: an uploaded model that covers it, then the server tiles, then Open-Meteo */
export async function pickSource(box: [number, number, number, number], uploaded: { bbox: [number, number, number, number]; load: () => Promise<HeightSource> }[]): Promise<HeightSource> {
  const cover = uploaded.find((d) => d.bbox[0] <= box[0] && d.bbox[1] <= box[1] && d.bbox[2] >= box[2] && d.bbox[3] >= box[3])
  if (cover) return cover.load()
  const meta = await serverDemMeta()
  if (meta) return tileSource(meta)
  return openMeteoSource
}
