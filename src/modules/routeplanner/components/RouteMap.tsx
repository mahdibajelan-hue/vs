import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, LngLatBoundsLike, Map as MlMap, MapMouseEvent, StyleSpecification } from 'maplibre-gl'
import type * as GeoJSON from 'geojson'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre finds its worker next to its own file, which a bundle breaks: the worker is copied as an asset and named here
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { Protocol } from 'pmtiles'
import { layers as protoLayers, namedFlavor } from '@protomaps/basemaps'
import { Crosshair, Eye, EyeOff, Layers, Ruler, X } from 'lucide-react'
import { dist, sample, type Coord, type TurnPoint } from '../lib/routeCore'
import { fa } from '../../../lib/faNum'

/**
 * The route planner's map. The base map is the Iran PMTiles file hosted on this server (/tiles/, written by
 * deploy/server/basemap-iran.sh); without it the map still works on a plain background and says so — no outside
 * map service is called. Routes, turning points, km marks, origin / destination and constraints are drawn as GeoJSON.
 */

export interface MapRoute { id: string; label: string; color: string; coords: Coord[]; turns: TurnPoint[]; dashed?: boolean }
export interface MapConstraint { id: string; kind: 'waypoint' | 'no_go'; name: string; geometry: { type: string; coordinates: unknown } }
export interface MapPoint { id: string; label: string; lon: number; lat: number; color: string }
/** a feature of a project layer drawn under the routes (zones filled, lines, points) */
export interface MapOverlay { id: string; label: string; color: string; geometry: { type: string; coordinates: unknown } }

let protocolAdded = false
maplibregl.setWorkerUrl(workerUrl)
type BaseInfo = { ok: boolean; built?: string; maxzoom?: number }
let baseInfo: Promise<BaseInfo> | null = null
const tilesRoot = () => new URL('/tiles/', window.location.origin).href
function loadBaseInfo(): Promise<BaseInfo> {
  baseInfo ??= fetch(tilesRoot() + 'meta.json', { cache: 'no-cache' })
    .then(async (r) => (r.ok && /json/.test(r.headers.get('content-type') ?? '') ? { ok: true, ...(await r.json()) } : { ok: false }))
    .catch(() => ({ ok: false }))
  return baseInfo
}

const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark'

function styleFor(base: BaseInfo): StyleSpecification {
  if (!base.ok) {
    return { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': isDark() ? '#0f172a' : '#eef2f6' } }] }
  }
  if (!protocolAdded) { maplibregl.addProtocol('pmtiles', new Protocol().tile); protocolAdded = true }
  const flavor = isDark() ? 'dark' : 'light'
  return {
    version: 8,
    glyphs: tilesRoot() + 'fonts/{fontstack}/{range}.pbf',
    sprite: tilesRoot() + 'sprites/v4/' + flavor,
    sources: { protomaps: { type: 'vector', url: 'pmtiles://' + tilesRoot() + 'iran.pmtiles', attribution: '© OpenStreetMap contributors · Protomaps' } },
    layers: protoLayers('protomaps', namedFlavor(flavor), { lang: 'fa' }),
  }
}

const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features })

export function RouteMap({ routes, constraints = [], points = [], overlays = [], height = 520, onPick, pickLabel, fitKey }: {
  routes: MapRoute[]
  overlays?: MapOverlay[]
  constraints?: MapConstraint[]
  points?: MapPoint[]
  height?: number
  /** when set, a click on the map gives its coordinates (e.g. origin / destination) */
  onPick?: (lon: number, lat: number) => void
  pickLabel?: string
  /** the map refits to the data when this changes */
  fitKey?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MlMap | null>(null)
  const [ready, setReady] = useState(false)
  const [base, setBase] = useState<BaseInfo | null>(null)
  const [cursor, setCursor] = useState<[number, number] | null>(null)
  const [measure, setMeasure] = useState<[number, number][] | null>(null)
  const [show, setShow] = useState({ routes: true, turns: true, km: true, constraints: true, overlays: true })
  const [panel, setPanel] = useState(false)
  const pickRef = useRef(onPick); pickRef.current = onPick
  const measureRef = useRef(measure); measureRef.current = measure

  // ── the data as GeoJSON
  const data = useMemo(() => {
    const lines = routes.filter((r) => r.coords.length >= 2).map((r) => ({ type: 'Feature', properties: { id: r.id, label: r.label, color: r.color, dashed: r.dashed ? 1 : 0 }, geometry: { type: 'LineString', coordinates: r.coords.map((c) => [c[0], c[1]]) } }) as GeoJSON.Feature)
    const turns = routes.flatMap((r) => r.turns.map((t, k) => ({ type: 'Feature', properties: { kind: 'turn', label: `IP-${k + 1}`, info: `${r.label} · کیلومتر ${fa(t.km, 3)} · ${fa(Math.abs(t.angle), 1)}° ${t.angle < 0 ? 'چپ' : 'راست'}`, color: r.color }, geometry: { type: 'Point', coordinates: [t.lon, t.lat] } }) as GeoJSON.Feature))
    const ends = routes.filter((r) => r.coords.length >= 2).flatMap((r) => [
      { type: 'Feature', properties: { kind: 'start', label: 'شروع', info: `${r.label} · شروع`, color: '#16a34a' }, geometry: { type: 'Point', coordinates: [r.coords[0][0], r.coords[0][1]] } },
      { type: 'Feature', properties: { kind: 'end', label: 'پایان', info: `${r.label} · پایان`, color: '#dc2626' }, geometry: { type: 'Point', coordinates: [r.coords.at(-1)![0], r.coords.at(-1)![1]] } },
    ] as GeoJSON.Feature[])
    // a km mark every whole kilometre (every 5 / 10 km on long routes)
    const km = routes.flatMap((r) => {
      if (r.coords.length < 2) return []
      const s = sample(r.coords, 1000, 5000)
      const total = s.at(-1)!.d / 1000
      const every = total > 300 ? 10 : total > 60 ? 5 : 1
      return s.filter((p) => p.d > 0 && Math.round(p.d / 1000) % every === 0 && Math.abs(p.d / 1000 - Math.round(p.d / 1000)) < 1e-6)
        .map((p) => ({ type: 'Feature', properties: { label: `${fa(Math.round(p.d / 1000))}`, color: r.color }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } }) as GeoJSON.Feature)
    })
    const cons = constraints.map((c) => ({ type: 'Feature', properties: { kind: c.kind, label: c.name || (c.kind === 'waypoint' ? 'نقطهٔ اجباری' : 'محدودهٔ ممنوعه'), info: (c.kind === 'waypoint' ? 'نقطهٔ میانی اجباری' : 'محدودهٔ ممنوعه') + (c.name ? ` · ${c.name}` : '') }, geometry: c.geometry }) as GeoJSON.Feature)
    const pts = points.map((p) => ({ type: 'Feature', properties: { kind: 'od', label: p.label, info: `${p.label} · ${p.lat.toFixed(6)}، ${p.lon.toFixed(6)}`, color: p.color }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } }) as GeoJSON.Feature)
    const ov = overlays.map((o) => ({ type: 'Feature', properties: { label: o.label, info: o.label, color: o.color }, geometry: o.geometry }) as GeoJSON.Feature)
    return { lines: fc(lines), turns: fc([...turns, ...ends, ...pts]), km: fc(km), cons: fc(cons), ov: fc(ov) }
  }, [routes, constraints, points, overlays])

  // ── create the map once
  useEffect(() => {
    let alive = true
    loadBaseInfo().then((b) => {
      if (!alive || !box.current) return
      setBase(b)
      const m = new maplibregl.Map({ container: box.current, style: styleFor(b), center: [53.7, 32.4], zoom: 4.3, maxZoom: b.ok ? (b.maxzoom ?? 14) + 3 : 18, attributionControl: { compact: true } })
      m.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-left')
      m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
      m.on('load', () => {
        const add = (id: string, d: GeoJSON.FeatureCollection) => m.addSource(id, { type: 'geojson', data: d })
        add('rpl-ov', fc([])); add('rpl-cons', fc([])); add('rpl-lines', fc([])); add('rpl-km', fc([])); add('rpl-pts', fc([])); add('rpl-measure', fc([]))
        m.addLayer({ id: 'ov-fill', type: 'fill', source: 'rpl-ov', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.2 } })
        m.addLayer({ id: 'ov-edge', type: 'line', source: 'rpl-ov', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': ['get', 'color'], 'line-width': 1 } })
        m.addLayer({ id: 'ov-line', type: 'line', source: 'rpl-ov', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-opacity': 0.9 } })
        m.addLayer({ id: 'ov-pt', type: 'circle', source: 'rpl-ov', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } })
        m.addLayer({ id: 'cons-fill', type: 'fill', source: 'rpl-cons', filter: ['==', ['get', 'kind'], 'no_go'], paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.18 } })
        m.addLayer({ id: 'cons-edge', type: 'line', source: 'rpl-cons', filter: ['==', ['get', 'kind'], 'no_go'], paint: { 'line-color': '#ef4444', 'line-width': 1.5, 'line-dasharray': [3, 2] } })
        m.addLayer({ id: 'cons-wp', type: 'circle', source: 'rpl-cons', filter: ['==', ['get', 'kind'], 'waypoint'], paint: { 'circle-radius': 7, 'circle-color': '#a855f7', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
        m.addLayer({ id: 'route-casing', type: 'line', source: 'rpl-lines', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.85 } })
        m.addLayer({ id: 'route', type: 'line', source: 'rpl-lines', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3.5 } })
        m.addLayer({ id: 'route-dash', type: 'line', source: 'rpl-lines', filter: ['==', ['get', 'dashed'], 1], paint: { 'line-color': '#ffffff', 'line-width': 1.5, 'line-dasharray': [2, 3] } })
        m.addLayer({ id: 'km', type: 'circle', source: 'rpl-km', paint: { 'circle-radius': 3, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 1.5 } })
        if (b.ok) m.addLayer({ id: 'km-label', type: 'symbol', source: 'rpl-km', minzoom: 8, layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-offset': [0, -1.1] }, paint: { 'text-color': '#0f172a', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
        m.addLayer({ id: 'pts', type: 'circle', source: 'rpl-pts', paint: { 'circle-radius': ['match', ['get', 'kind'], 'turn', 4.5, 7], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
        if (b.ok) m.addLayer({ id: 'pts-label', type: 'symbol', source: 'rpl-pts', minzoom: 9, filter: ['==', ['get', 'kind'], 'turn'], layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 10.5, 'text-offset': [0, 1.2] }, paint: { 'text-color': '#334155', 'text-halo-color': '#fff', 'text-halo-width': 1.2 } })
        m.addLayer({ id: 'measure-line', type: 'line', source: 'rpl-measure', paint: { 'line-color': '#0ea5e9', 'line-width': 2, 'line-dasharray': [2, 1] } })
        m.addLayer({ id: 'measure-pt', type: 'circle', source: 'rpl-measure', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': '#0ea5e9' } })
        setReady(true)
      })
      m.on('mousemove', (e: MapMouseEvent) => setCursor([e.lngLat.lng, e.lngLat.lat]))
      m.on('mouseout', () => setCursor(null))
      m.on('click', (e: MapMouseEvent) => {
        if (measureRef.current) { setMeasure([...measureRef.current, [e.lngLat.lng, e.lngLat.lat]]); return }
        if (pickRef.current) { pickRef.current(e.lngLat.lng, e.lngLat.lat); return }
        const f = m.queryRenderedFeatures(e.point, { layers: ['pts', 'cons-wp', 'cons-fill', 'route', 'ov-pt', 'ov-line', 'ov-fill'].filter((l) => m.getLayer(l)) })[0]
        if (!f) return
        const p = f.properties as Record<string, string>
        const html = document.createElement('div')
        html.dir = 'rtl'; html.className = 'rpl-pop'
        html.textContent = p.info ?? p.label ?? ''
        const sub = document.createElement('small'); sub.textContent = `${e.lngLat.lat.toFixed(6)}، ${e.lngLat.lng.toFixed(6)}`; html.appendChild(sub)
        new maplibregl.Popup({ closeButton: true, maxWidth: '280px' }).setLngLat(e.lngLat).setDOMContent(html).addTo(m)
      })
      map.current = m
    })
    return () => { alive = false; map.current?.remove(); map.current = null }
  }, [])

  // ── push the data in, fit once per fitKey
  const fitted = useRef<string | null>(null)
  useEffect(() => {
    const m = map.current
    if (!ready || !m) return
    ;(m.getSource('rpl-lines') as GeoJSONSource).setData(data.lines)
    ;(m.getSource('rpl-pts') as GeoJSONSource).setData(data.turns)
    ;(m.getSource('rpl-km') as GeoJSONSource).setData(data.km)
    ;(m.getSource('rpl-cons') as GeoJSONSource).setData(data.cons)
    ;(m.getSource('rpl-ov') as GeoJSONSource).setData(data.ov)
    const key = fitKey ?? 'x'
    if (fitted.current === key) return
    const all: number[][] = [...routes.flatMap((r) => r.coords), ...points.map((p) => [p.lon, p.lat])]
    if (!all.length) return
    fitted.current = key
    const lons = all.map((c) => c[0]), lats = all.map((c) => c[1])
    const b: LngLatBoundsLike = [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]]
    m.fitBounds(b, { padding: 50, maxZoom: 13, duration: 0 })
  }, [ready, data, fitKey, routes, points])

  // ── layer switches
  useEffect(() => {
    const m = map.current
    if (!ready || !m) return
    const vis = (ids: string[], on: boolean) => ids.forEach((id) => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'))
    vis(['route-casing', 'route', 'route-dash'], show.routes)
    vis(['pts', 'pts-label'], show.turns)
    vis(['km', 'km-label'], show.km)
    vis(['cons-fill', 'cons-edge', 'cons-wp'], show.constraints)
    vis(['ov-fill', 'ov-edge', 'ov-line', 'ov-pt'], show.overlays)
  }, [ready, show])

  // ── the measuring line
  useEffect(() => {
    const m = map.current
    if (!ready || !m) return
    const pts = measure ?? []
    ;(m.getSource('rpl-measure') as GeoJSONSource).setData(fc([
      ...(pts.length >= 2 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } } as GeoJSON.Feature] : []),
      ...pts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }) as GeoJSON.Feature),
    ]))
    m.getCanvas().style.cursor = measure || onPick ? 'crosshair' : ''
  }, [ready, measure, onPick])
  const measured = (measure ?? []).reduce((s, p, i, a) => (i ? s + dist(a[i - 1], p) : 0), 0)

  return (
    <div className="rpl-map" style={{ height }}>
      <div ref={box} className="rpl-map-canvas" />
      {base && !base.ok && <div className="rpl-map-note">نقشهٔ پایهٔ ایران هنوز روی سرور نصب نشده است؛ مسیرها روی زمینهٔ ساده نمایش داده می‌شوند (deploy/server/basemap-iran.sh).</div>}
      <div className="rpl-map-tools">
        <button type="button" className={`rpl-tool ${measure ? 'is-on' : ''}`} onClick={() => setMeasure(measure ? null : [])} title="اندازه‌گیری فاصلهٔ ژئودزیک: روی نقشه کلیک کنید"><Ruler size={15} /></button>
        <button type="button" className={`rpl-tool ${panel ? 'is-on' : ''}`} onClick={() => setPanel((v) => !v)} title="لایه‌ها"><Layers size={15} /></button>
      </div>
      {panel && (
        <div className="rpl-map-panel">
          {([['routes', 'مسیرها'], ['turns', 'نقاط شروع، پایان و تغییر جهت'], ['km', 'نشانهٔ کیلومتر'], ['constraints', 'قیود (نقاط اجباری، محدوده‌های ممنوعه)'], ['overlays', 'لایه‌های مکانی پروژه']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))}>{show[k] ? <Eye size={14} /> : <EyeOff size={14} />}{l}</button>
          ))}
          {routes.map((r) => <span key={r.id} className="rpl-legend"><i style={{ background: r.color }} />{r.label}</span>)}
        </div>
      )}
      {measure && (
        <div className="rpl-map-measure">
          <b>{measure.length < 2 ? 'روی نقشه کلیک کنید…' : `${fa(measured / 1000, 3)} کیلومتر`}</b>
          <small>فاصلهٔ ژئودزیک روی بیضوی WGS84</small>
          <button type="button" onClick={() => setMeasure(null)} aria-label="پایان اندازه‌گیری"><X size={14} /></button>
        </div>
      )}
      {onPick && <div className="rpl-map-pick"><Crosshair size={14} /> {pickLabel ?? 'برای انتخاب نقطه روی نقشه کلیک کنید'}</div>}
      <div className="rpl-map-cursor">{cursor ? `${cursor[1].toFixed(6)}، ${cursor[0].toFixed(6)}` : '—'}{base?.ok && base.built ? ` · نقشهٔ پایه ${base.built}` : ''}</div>
    </div>
  )
}
