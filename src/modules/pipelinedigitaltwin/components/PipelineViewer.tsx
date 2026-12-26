import { useEffect, useRef, useState } from 'react'
// The engine alone, never the 'cesium' package: that one also brings Cesium's own buttons and panels (@cesium/widgets), whose
// knockout library calls eval() as it loads. The server's Content-Security-Policy (deploy/server/harden.sh) refuses eval, so
// with it this whole module would stop before its first line. None of those widgets is used here.
import * as Cesium from '@cesium/engine'
import '@cesium/engine/Source/Widget/CesiumWidget.css'
import { Home, Layers, Loader2, LocateFixed } from 'lucide-react'
import type { Joint, JointFinalStatus, Pipe, Route } from '../types'
import { cumulativeDistances, pointAtChainage, sliceRoutePoints } from '../lib/chainage'
import { computeProgressSpans, paintSpans, type ProgressSpan } from '../lib/routeSegments'
import { FINAL_STATUS_COLOR } from '../lib/progressEngine'

// No Cesium ion account for this MVP (per spec: mock/offline terrain, no token dependency) — so
// terrain is a flat WGS84 ellipsoid rather than a real elevation mesh (an imported KMZ/KML's own
// per-point elevation still draws correctly; what's missing is the ground surface itself bulging
// to match — that needs a real terrain dataset, a later phase once ion/DEM access is available).
// Imagery comes from two free, token-free public tile services instead of Cesium ion: OpenStreetMap
// streets, and Esri's public World Imagery REST endpoint for satellite view (the older MapServer
// REST API, not the newer ion-gated ArcGIS Basemap Styles service).
Cesium.Ion.defaultAccessToken = ''

const OSM_URL = 'https://tile.openstreetmap.org/'
const ESRI_SATELLITE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer'

type ImageryStyle = 'satellite' | 'street'

const INCH_TO_METER = 0.0254
const CROSS_SECTION_SIDES = 16

function pipeCrossSection(radiusMeters: number): Cesium.Cartesian2[] {
  const shape: Cesium.Cartesian2[] = []
  for (let i = 0; i < CROSS_SECTION_SIDES; i++) {
    const angle = (i / CROSS_SECTION_SIDES) * Cesium.Math.TWO_PI
    shape.push(new Cesium.Cartesian2(radiusMeters * Math.cos(angle), radiusMeters * Math.sin(angle)))
  }
  return shape
}

interface PipelineViewerProps {
  route: Route
  pipe: Pipe
  joints: Joint[]
  selectedJointId: string | null
  statusFilter: JointFinalStatus | 'all'
  onSelectJoint: (id: string | null) => void
  onViewerReady?: (viewer: Cesium.CesiumWidget) => void
  /** A data layer (land acquisition, PSSR readiness…): when set, the pipe is painted by it instead of construction progress. */
  layerSpans?: ProgressSpan[] | null
  /** colour of the route the layer does not cover; null leaves those stretches undrawn */
  layerGapColor?: string | null
  /** physical assets (valves, stations, crossings…) drawn on the route; picking one reports its id like a joint */
  markers?: TwinMarker[]
  /** chainage (m) to fly the camera to — the selected joint / asset */
  focusMeters?: number | null
}

export interface TwinMarker { id: string; meters: number; color: string; label: string; size?: number }

/**
 * Raw Cesium widget — hand-rolled the same way ThreeViewer.tsx hand-rolls three.js, rather than
 * pulling in a React wrapper library, to keep full control over a viewer this central to the app.
 *
 * The pipe itself is a real extruded tube (PolylineVolumeGraphics, one entity per contiguous
 * progress "front" so status color shows on the pipe body) and joints are a PointPrimitiveCollection
 * (cheap for the thousands of joints a real multi-km route generates at one per pipe-stock-length) —
 * both rebuilt whenever the route or joint statuses change.
 */
function imageryProviderPromise(style: ImageryStyle): Promise<Cesium.ImageryProvider> {
  return style === 'satellite'
    ? Cesium.ArcGisMapServerImageryProvider.fromUrl(ESRI_SATELLITE_URL)
    : Promise.resolve(new Cesium.OpenStreetMapImageryProvider({ url: OSM_URL }))
}

/**
 * Height to draw a route point at. The globe here is a flat ellipsoid (no terrain), so a line surveyed at 500–2000 m would
 * float kilometres above the ground and wheel-zoom would fly past it: points are drawn relative to the route's lowest
 * elevation, keeping the shape of the profile while sitting on the surface. The real elevations stay in the data (profile,
 * hydrotest sectioning).
 */
const baseOf = new WeakMap<object, number>()
function heightFn(points: { elevation: number | null }[]) {
  let base = baseOf.get(points)
  if (base == null) { base = Math.min(...points.map((p) => p.elevation ?? Infinity)); if (!Number.isFinite(base)) base = 0; baseOf.set(points, base) }
  const b = base
  return (p: { elevation: number | null }) => (p.elevation ?? b) - b
}

export function PipelineViewer({ route, pipe, joints, selectedJointId, statusFilter, onSelectJoint, onViewerReady, layerSpans, layerGapColor = null, markers = [], focusMeters = null }: PipelineViewerProps) {
  const hOf = heightFn(route.points)
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Cesium.CesiumWidget | null>(null)
  const pointsRef = useRef<Cesium.PointPrimitiveCollection | null>(null)
  const markerPtsRef = useRef<Cesium.PointPrimitiveCollection | null>(null)
  const markerLabelsRef = useRef<Cesium.LabelCollection | null>(null)
  const hasFlownRef = useRef(false)
  const [loading, setLoading] = useState(true)
  const [imageryStyle, setImageryStyle] = useState<ImageryStyle>('satellite')
  const [headingDeg, setHeadingDeg] = useState(0)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const viewer = new Cesium.CesiumWidget(container, {
      baseLayer: Cesium.ImageryLayer.fromProviderAsync(imageryProviderPromise('satellite')),
      terrainProvider: new Cesium.EllipsoidTerrainProvider(),
      creditContainer: document.createElement('div'), // keep the imagery attribution out of the viewport; still required to exist somewhere per OSM/Esri's tile usage policy — see the small credit line rendered in the panel below instead.
    })
    viewer.scene.globe.enableLighting = false
    viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#11151c')
    viewer.scene.screenSpaceCameraController.minimumZoomDistance = 3
    viewer.scene.screenSpaceCameraController.maximumZoomDistance = 400000
    viewerRef.current = viewer
    pointsRef.current = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection())
    markerPtsRef.current = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection())
    markerLabelsRef.current = viewer.scene.primitives.add(new Cesium.LabelCollection())

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas)
    handler.setInputAction((movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      const picked = viewer.scene.pick(movement.position)
      const id = picked?.id
      onSelectJoint(typeof id === 'string' ? id : null)
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK)

    // Real compass — reflects the camera's actual bearing every frame, not a decorative fixed icon.
    const updateHeading = () => setHeadingDeg(Cesium.Math.toDegrees(viewer.camera.heading))
    viewer.scene.postRender.addEventListener(updateHeading)

    onViewerReady?.(viewer)
    setLoading(false)

    return () => {
      viewer.scene.postRender.removeEventListener(updateHeading)
      handler.destroy()
      viewer.destroy()
      viewerRef.current = null
      pointsRef.current = null
      markerPtsRef.current = null
      markerLabelsRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const flyHome = () => {
    const viewer = viewerRef.current
    if (viewer) viewer.flyTo(viewer.entities, { duration: 1 })
  }

  const toggleImagery = async () => {
    const viewer = viewerRef.current
    if (!viewer) return
    const next: ImageryStyle = imageryStyle === 'satellite' ? 'street' : 'satellite'
    setImageryStyle(next)
    const layer = Cesium.ImageryLayer.fromProviderAsync(imageryProviderPromise(next))
    viewer.imageryLayers.removeAll(true)
    viewer.imageryLayers.add(layer)
  }

  const locateSelected = () => {
    const viewer = viewerRef.current
    if (!viewer || !selectedJointId) return
    const cumulative = cumulativeDistances(route.points)
    const joint = joints.find((j) => j.id === selectedJointId)
    if (!joint) return
    const p = pointAtChainage(route.points, cumulative, joint.chainageMeters)
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, hOf(p) + 400), duration: 1 })
  }

  // A genuinely new route (e.g. a fresh KMZ import) should re-fly the camera once; a joint-status
  // edit on the same route should not yank the view away from what the user is looking at.
  useEffect(() => {
    hasFlownRef.current = false
  }, [route])

  // Pipe tube: one polylineVolume span per contiguous progress-status color.
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || route.points.length < 2) return

    viewer.entities.removeAll()
    const cumulative = cumulativeDistances(route.points)
    const radiusMeters = (pipe.diameterInch * INCH_TO_METER) / 2
    const shape = pipeCrossSection(radiusMeters)
    const spans = layerSpans ? paintSpans(layerSpans, route.lengthMeters, layerGapColor) : computeProgressSpans(joints, route.lengthMeters)

    for (const span of spans) {
      const slice = sliceRoutePoints(route.points, cumulative, span.startMeters, span.endMeters)
      if (slice.length < 2) continue
      const positions = Cesium.Cartesian3.fromDegreesArrayHeights(slice.flatMap((p) => [p.lon, p.lat, hOf(p)]))
      // a 48" tube is under a pixel wide when the whole route is in view and a layer hides the joint dots, so a data layer
      // is drawn as a screen-width line (readable at every zoom); construction progress keeps the real tube
      viewer.entities.add(layerSpans
        ? { polyline: { positions, width: 6, material: Cesium.Color.fromCssColorString(span.color) } }
        : { polylineVolume: { positions, shape, cornerType: Cesium.CornerType.ROUNDED, material: Cesium.Color.fromCssColorString(span.color) } })
    }

    // flyTo only on the very first geometry for a given route — re-running it every time a joint
    // status changes (which also touches this effect via `spans`) would yank the camera back mid-edit.
    if (!hasFlownRef.current) {
      viewer.flyTo(viewer.entities, { duration: 1.2 })
      hasFlownRef.current = true
    }
  }, [route, joints, pipe, layerSpans, layerGapColor])

  // Joint markers — rebuilt whenever joint statuses change (e.g. an edit, or the Timeline scrub date moving).
  useEffect(() => {
    const points = pointsRef.current
    const viewer = viewerRef.current
    if (!points || !viewer) return

    points.removeAll()
    // a data layer paints the pipe itself; thousands of progress-coloured joint dots would cover it, so they step back
    // (only the selected joint stays visible)
    const layerOn = !!layerSpans
    const cumulative = cumulativeDistances(route.points)
    for (const joint of joints) {
      if (layerOn && joint.id !== selectedJointId) continue
      const p = pointAtChainage(route.points, cumulative, joint.chainageMeters)
      const selected = joint.id === selectedJointId
      const dimmed = statusFilter !== 'all' && joint.finalStatus !== statusFilter
      const baseColor = Cesium.Color.fromCssColorString(FINAL_STATUS_COLOR[joint.finalStatus])
      points.add({
        position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, hOf(p)),
        pixelSize: selected ? 14 : dimmed ? 5 : 8,
        color: dimmed ? baseColor.withAlpha(0.25) : baseColor,
        outlineColor: selected ? Cesium.Color.WHITE : Cesium.Color.BLACK.withAlpha(dimmed ? 0.15 : 0.6),
        outlineWidth: selected ? 2.5 : 1,
        id: joint.id,
      })
    }
  }, [joints, route, selectedJointId, statusFilter, layerSpans])

  // asset markers — on top of the pipe and the joints, labelled by tag once the camera is close enough to read them
  useEffect(() => {
    const pts = markerPtsRef.current, labels = markerLabelsRef.current
    if (!pts || !labels || route.points.length < 2) return
    pts.removeAll(); labels.removeAll()
    const cumulative = cumulativeDistances(route.points)
    for (const m of markers) {
      if (m.meters < 0 || m.meters > route.lengthMeters) continue
      const p = pointAtChainage(route.points, cumulative, m.meters)
      const position = Cesium.Cartesian3.fromDegrees(p.lon, p.lat, hOf(p) + 2)
      pts.add({ position, pixelSize: m.size ?? 13, color: Cesium.Color.fromCssColorString(m.color), outlineColor: Cesium.Color.WHITE, outlineWidth: 2, id: m.id, disableDepthTestDistance: Number.POSITIVE_INFINITY })
      labels.add({ position, text: m.label, font: '600 12px Vazirmatn, Tahoma, sans-serif', fillColor: Cesium.Color.WHITE, outlineColor: Cesium.Color.BLACK, outlineWidth: 3, style: Cesium.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cesium.Cartesian2(0, -18), distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 60000), disableDepthTestDistance: Number.POSITIVE_INFINITY, id: m.id })
    }
  }, [markers, route])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || focusMeters == null || route.points.length < 2) return
    const p = pointAtChainage(route.points, cumulativeDistances(route.points), focusMeters)
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, hOf(p) + 1500), duration: 1 })
  }, [focusMeters, route])

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden rounded-2xl">
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/30">
          <Loader2 size={26} className="animate-spin text-brand-400" />
        </div>
      )}

      <div
        style={{ right: 'var(--tw-ctrl-right, 0.75rem)' }}
        className="pointer-events-none absolute top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[rgba(10,14,20,0.75)] text-[11px] font-bold text-white/80 backdrop-blur-md"
        title="جهت شمال"
      >
        <span style={{ transform: `rotate(${-headingDeg}deg)`, transition: 'transform 0.1s linear' }}>N</span>
      </div>

      <div style={{ right: 'var(--tw-ctrl-right, 0.75rem)' }} className="absolute top-14 z-10 flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[rgba(10,14,20,0.75)] backdrop-blur-md">
        <button onClick={flyHome} title="بازگشت به نمای کامل مسیر" className="border-b border-white/10 p-2 text-white/80 hover:bg-white/10">
          <Home size={14} />
        </button>
        <button onClick={toggleImagery} title="تغییر نوع تصویر (ماهواره‌ای/خیابانی)" className="border-b border-white/10 p-2 text-white/80 hover:bg-white/10">
          <Layers size={14} />
        </button>
        <button onClick={locateSelected} disabled={!selectedJointId} title="پرواز به سرجوش انتخاب‌شده" className="p-2 text-white/80 hover:bg-white/10 disabled:opacity-30">
          <LocateFixed size={14} />
        </button>
      </div>

      <span className="pointer-events-none absolute bottom-1.5 left-2 z-10 text-[11px] text-white/40">
        {imageryStyle === 'satellite' ? '© Esri, Maxar, Earthstar Geographics' : '© OpenStreetMap contributors'}
      </span>
    </div>
  )
}
