import assert from 'node:assert/strict'
import {
  cleanCoords, cumulative, dist, formatOf, hasRealHeights, joinLines, openMeteoHeights, parseGeoJson, parseGpx, parseKml,
  parseRouteFile, profileStats, qcRoute, routeLength, sample, sha256Hex, toGeoJson, toKml, toKmz, turningPoints,
} from './routeCore.ts'

// ── geodesy: GeographicLib's published example (Wellington → Salamanca), WGS84: s12 = 19959679.267 m
assert.ok(Math.abs(dist([174.81, -41.32], [-5.50, 40.96]) - 19959679.267) < 0.001, 'reference geodesic')
// Tehran → Isfahan: the same value PostGIS gave for ST_Length(geography, true) on the cloud database
assert.ok(Math.abs(dist([51.389, 35.689], [51.668, 32.654]) - 337639.913) < 0.001)
const L3 = [[51.0, 35.0], [51.1, 35.0], [51.1, 35.1]]
assert.equal(cumulative(L3).length, 3)
assert.ok(Math.abs(routeLength(L3) - (dist(L3[0], L3[1]) + dist(L3[1], L3[2]))) < 1e-9)

// ── formats
assert.equal(formatOf('Route.KMZ'), 'kmz'); assert.equal(formatOf('a.json'), 'geojson'); assert.equal(formatOf('a.shp'), null)

// ── KML: several placemarks, heights, a name inside the description is not taken, CDATA, gx:Track
const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><name>doc</name>
<Placemark><name><![CDATA[مسیر A & B]]></name><description><name>not this</name></description>
<LineString><coordinates>
 51.0,35.0,1200 51.1,35.0,1210
 51.1,35.1,1250
</coordinates></LineString></Placemark>
<Placemark><name>Start</name><Point><coordinates>51.0,35.0,0</coordinates></Point></Placemark>
<Placemark><name>Zone</name><Polygon><outerBoundaryIs><LinearRing><coordinates>51,35 51.2,35 51.2,35.2 51,35</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
<Placemark><name>GPS</name><gx:Track><gx:coord>51.3 35.3 900</gx:coord><gx:coord>51.4 35.3 910</gx:coord></gx:Track></Placemark>
</Document></kml>`
const f = parseKml(kml)
assert.deepEqual(f.map((x) => [x.name, x.kind, x.coords.length]), [['مسیر A & B', 'line', 3], ['Start', 'point', 1], ['Zone', 'polygon', 4], ['GPS', 'line', 2]])
assert.deepEqual(f[0].coords[2], [51.1, 35.1, 1250])

// ── GPX: tracks (with segments), routes, waypoints
const gpx = `<?xml version="1.0"?><gpx version="1.1"><wpt lat="35.5" lon="51.5"><name>WP1</name></wpt>
<trk><name>T1</name><trkseg><trkpt lat="35.0" lon="51.0"><ele>1200.5</ele></trkpt><trkpt lat="35.0" lon="51.1"><ele>1201</ele></trkpt></trkseg></trk>
<rte><name>R1</name><rtept lat="35.2" lon="51.2"/><rtept lat="35.3" lon="51.2"/></rte></gpx>`
const g = parseGpx(gpx)
assert.deepEqual(g.map((x) => [x.name, x.kind, x.coords.length]), [['T1', 'line', 2], ['R1', 'line', 2], ['WP1', 'point', 1]])
assert.deepEqual(g[0].coords[0], [51.0, 35.0, 1200.5]); assert.deepEqual(g[1].coords[0], [51.2, 35.2])

// ── GeoJSON
const gj = parseGeoJson(JSON.stringify({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: 'L' }, geometry: { type: 'LineString', coordinates: [[51, 35], [51.1, 35]] } },
  { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: [[[51, 35], [51, 35.1]], [[52, 35], [52, 35.1]]] } },
  { type: 'Feature', properties: { name: 'P' }, geometry: { type: 'Point', coordinates: [51, 35, 10] } },
] }))
assert.deepEqual(gj.map((x) => [x.name, x.kind]), [['L', 'line'], ['عارضهٔ 2 — بخش 1', 'line'], ['عارضهٔ 2 — بخش 2', 'line'], ['P', 'point']])
assert.throws(() => parseGeoJson('{bad'), /GeoJSON/)

// ── KMZ round trip: export → read back gives the same line (7 decimals) and the same length
const route = [[51.0, 35.0, 1200], [51.05, 35.02, 1215], [51.1, 35.0, 1230], [51.1, 35.1, 1280]]
const turns = turningPoints(route)
const kmz = await toKmz('مسیر آزمایشی', route, turns, '#22c55e')
const back = await parseRouteFile('x.kmz', kmz)
assert.equal(back.format, 'kmz')
const line = back.features.find((x) => x.kind === 'line')
assert.equal(line.name, 'مسیر آزمایشی')
assert.equal(line.coords.length, route.length)
assert.ok(Math.abs(routeLength(line.coords) - routeLength(route)) < 0.01)
assert.equal(back.features.filter((x) => x.kind === 'point').length, turns.length)
assert.match(toKml('a<b', route), /<name>a&lt;b<\/name>/)
const gjBack = parseGeoJson(toGeoJson('r', route, { v: 1 }, turns))
assert.deepEqual(gjBack[0].coords, route)
await assert.rejects(parseRouteFile('x.kmz', new Uint8Array([1, 2, 3])), /KMZ/)
await assert.rejects(parseRouteFile('x.shp', new Uint8Array()), /قالب/)

// ── turning points: east, then north → one left turn of ~90° at the corner; a straight line → none
const tp = turningPoints(L3)
assert.equal(tp.length, 1); assert.equal(tp[0].i, 1)
assert.ok(tp[0].angle < -85 && tp[0].angle > -95, `angle ${tp[0].angle}`)
assert.ok(Math.abs(tp[0].km - dist(L3[0], L3[1]) / 1000) < 1e-9)
assert.equal(turningPoints([[51, 35], [51.05, 35], [51.1, 35]]).length, 0)
// a 5° kink is below the 10° default, above a 3° threshold
const kink = [[51, 35], [51.1, 35], [51.2, 35 + 0.1 * Math.tan(5 * Math.PI / 180) * Math.cos(35 * Math.PI / 180)]]
assert.equal(turningPoints(kink).length, 0); assert.equal(turningPoints(kink, 3).length, 1)

// ── import check
const qcOk = qcRoute(route)
assert.equal(qcOk.filter((q) => q.level !== 'info').length, 0)
assert.ok(qcRoute([[35, 51], [35.1, 51]]).some((q) => q.code === 'outside_iran' && q.level === 'error'), 'lat/lon swapped')
assert.ok(qcRoute([[51, 35], [51, 35], [51.1, 35]]).some((q) => q.code === 'duplicate'))
const withJump = [[51, 35], [51.01, 35], [51.02, 35], [51.03, 35], [51.04, 35], [52.5, 35]]
assert.ok(qcRoute(withJump).some((q) => q.code === 'jump' && q.at[0] === 5))
assert.ok(qcRoute([[51, 35], [51.1, 35]]).some((q) => q.code === 'no_heights'))
assert.ok(qcRoute([[51, 35, 0], [51.1, 35, 0]]).some((q) => q.code === 'flat_heights'))
assert.deepEqual(cleanCoords([[51, 35], [51, 35], [51.1, 35]]), [[51, 35], [51.1, 35]])
assert.equal(hasRealHeights(route), true); assert.equal(hasRealHeights([[51, 35, 0], [51.1, 35, 0]]), false)

// ── joining lines: the second is reversed when its end meets the first
const joined = joinLines([[[51, 35], [51.1, 35]], [[51.2, 35], [51.1, 35]]])
assert.deepEqual(joined, [[51, 35], [51.1, 35], [51.2, 35]])

// ── sampling along the geodesic: even spacing, the last vertex kept, heights interpolated
const s = sample(route, 250)
assert.equal(s[0].d, 0); assert.ok(Math.abs(s.at(-1).d - routeLength(route)) < 1e-6)
for (let i = 1; i < s.length; i++) assert.ok(s[i].d - s[i - 1].d <= 250 + 1e-6)
// each sample lies at its stated distance from the start (within a few mm)
const s5 = s[5]; let seg = 0; const cum = cumulative(route); while (cum[seg + 1] < s5.d) seg++
assert.ok(Math.abs(cum[seg] + dist(route[seg], [s5.lon, s5.lat]) - s5.d) < 0.01)
assert.ok(s.every((p) => typeof p.z === 'number' && p.z >= 1200 && p.z <= 1280))
assert.ok(sample([[51, 35], [53, 35]], 10, 500).length <= 501)

// ── profile statistics: a 1 km climb of 150 m (15 %) between flat stretches
const pts = [[0, 1000, 0, 0], [1000, 1000, 0, 0], [2000, 1150, 0, 0], [3000, 1150, 0, 0], [4000, 1100, 0, 0]]
const st = profileStats(pts, 10)
assert.equal(st.minM, 1000); assert.equal(st.maxM, 1150); assert.equal(st.maxAtKm, 2)
assert.equal(st.maxGradePct, 15); assert.equal(st.maxGradeAtKm, 1)
assert.deepEqual(st.steep, [{ fromKm: 1, toKm: 2, maxPct: 15 }])

// ── Open-Meteo: batches of 100, in order
const urls = []
const fake = async (u) => { urls.push(u); const n = new URL(u).searchParams.get('latitude').split(',').length; return { ok: true, status: 200, json: async () => ({ elevation: Array.from({ length: n }, (_, k) => 1000 + k) }) } }
const hs = await openMeteoHeights(Array.from({ length: 250 }, (_, k) => ({ lon: 51 + k * 1e-3, lat: 35 })), fake)
assert.equal(urls.length, 3); assert.equal(hs.length, 250); assert.equal(hs[100], 1000)
await assert.rejects(openMeteoHeights([{ lon: 51, lat: 35 }], async () => ({ ok: false, status: 429, json: async () => ({}) })), /429/)

// ── SHA-256 (known value of «abc»)
assert.equal(await sha256Hex(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')

console.log('routeCore: all assertions passed')
