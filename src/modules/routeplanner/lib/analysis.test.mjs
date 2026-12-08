import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { crsFromPrj, fromUtm, parseDbf, parseGeoJsonLayer, parseLayerFile, parseShp, toUtm, validGeometry, bboxOf } from './layers.ts'
import { classify, coverage, criticalPoints, crossSlopes, earthworksPerM, sidePoints, terrainSegments } from './gis.ts'
import { levelOf, routeRisk, segmentRisks } from './risk.ts'
import { astar, cellOf, costOfLine, DEFAULT_PROFILES, gridFor, lineCost, rasterize, route, slopes, supercover, surface } from './lcp.ts'
import { DEFAULT_RATES, estimate, pipeTonPerM } from './cost.ts'
import { ahp, pareto, sensitivity, topsis, usable, weightedSum, why } from './mcda.ts'
import { dist } from './routeCore.ts'

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} ≠ ${b} (±${tol})`)

// ── UTM: on the central meridian easting is 500 000 and northing is k0 × the meridian arc (independent series)
{
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), e4 = e2 * e2, e6 = e4 * e2, phi = (35 * Math.PI) / 180
  const M = a * ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi - ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) + ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) - ((35 * e6) / 3072) * Math.sin(6 * phi))
  const [E, N] = toUtm(51, 35, 39)
  near(E, 500000, 1e-6, 'CM easting'); near(N, 0.9996 * M, 0.002, 'meridian arc')
  // round trip anywhere in Iran, zones 38–41
  for (const [lon, lat, z] of [[44.1, 38.2, 38], [51.389, 35.689, 39], [56.3, 27.2, 40], [61.2, 29.5, 41], [48.67, 31.32, 39]]) {
    const [x, y] = toUtm(lon, lat, z); const [lo, la] = fromUtm(x, y, z)
    near(lo, lon, 1e-8, 'lon round trip (≈1 mm)'); near(la, lat, 1e-8, 'lat round trip (≈1 mm)')
  }
  // the same points projected by PostGIS (ST_Transform to EPSG:32639 / 32640, PROJ) on the cloud database: agree to 1 mm
  for (const [lon, lat, z, e, n] of [[51.338, 35.6997, 39, 530578.2668, 3950694.2602], [48.2, 31.3, 39, 233486.336, 3466235.1079], [56.3, 27.2, 40, 430671.6454, 3008780.9859]]) {
    const [x, y] = toUtm(lon, lat, z)
    near(x, e, 0.001, 'PostGIS E'); near(y, n, 0.001, 'PostGIS N')
  }
}
// ── .prj detection
assert.deepEqual(crsFromPrj('GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]]]'), { kind: 'wgs84' })
assert.deepEqual(crsFromPrj('PROJCS["WGS_1984_UTM_Zone_39N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"]]]'), { kind: 'utm', zone: 39 })
assert.deepEqual(crsFromPrj('PROJCS["WGS 84 / UTM zone 40N",GEOGCS["WGS 84"]]'), { kind: 'utm', zone: 40 })
assert.throws(() => crsFromPrj('PROJCS["Lambert",GEOGCS["ED50"]]'), /پشتیبانی نمی‌شود/)
assert.throws(() => crsFromPrj(null), /prj/)

// ── a shapefile written by hand: one polyline and one polygon with a hole, attributes in UTF-8, in UTM 39N
function shpFile(records) {
  const bodies = records.map(({ type, parts }) => {
    const pts = parts.flat(), np = parts.length
    const b = new DataView(new ArrayBuffer(44 + np * 4 + pts.length * 16))
    b.setInt32(0, type, true); b.setInt32(36, np, true); b.setInt32(40, pts.length, true)
    let k = 0; parts.forEach((p, i) => { b.setInt32(44 + i * 4, k, true); k += p.length })
    pts.forEach((p, i) => { b.setFloat64(44 + np * 4 + i * 16, p[0], true); b.setFloat64(52 + np * 4 + i * 16, p[1], true) })
    return new Uint8Array(b.buffer)
  })
  const len = 100 + bodies.reduce((t, b) => t + 8 + b.length, 0)
  const out = new Uint8Array(len), dv = new DataView(out.buffer)
  dv.setInt32(0, 9994, false); dv.setInt32(24, len / 2, false); dv.setInt32(28, 1000, true); dv.setInt32(32, records[0].type, true)
  let o = 100
  bodies.forEach((b, i) => { dv.setInt32(o, i + 1, false); dv.setInt32(o + 4, b.length / 2, false); out.set(b, o + 8); o += 8 + b.length })
  return out
}
function dbfFile(rows, field) {
  const enc = new TextEncoder(), flen = 30, head = 32 + 32 + 1, rec = 1 + flen
  const out = new Uint8Array(head + rows.length * rec + 1), dv = new DataView(out.buffer)
  out[0] = 3; dv.setUint32(4, rows.length, true); dv.setUint16(8, head, true); dv.setUint16(10, rec, true)
  out.set(enc.encode(field), 32); out[32 + 11] = 'C'.charCodeAt(0); out[32 + 16] = flen; out[head - 1] = 0x0d
  rows.forEach((r, i) => { const o = head + i * rec; out[o] = 0x20; const b = enc.encode(r); out.fill(0x20, o + 1, o + 1 + flen); out.set(b.slice(0, flen), o + 1) })
  out[out.length - 1] = 0x1a
  return out
}
{
  const u = (lon, lat) => toUtm(lon, lat, 39)
  const line = { type: 3, parts: [[u(51, 35), u(51.1, 35), u(51.1, 35.1)]] }
  // outer ring clockwise, hole counter-clockwise (shapefile convention)
  const outer = [u(51, 35), u(51, 35.2), u(51.2, 35.2), u(51.2, 35), u(51, 35)]
  const hole = [u(51.05, 35.05), u(51.15, 35.05), u(51.15, 35.15), u(51.05, 35.15), u(51.05, 35.05)]
  const g = parseShp(shpFile([line]))
  assert.equal(g[0].type, 'LineString'); assert.equal(g[0].coordinates.length, 3)
  const gp = parseShp(shpFile([{ type: 5, parts: [outer, hole] }]))
  assert.equal(gp[0].type, 'Polygon'); assert.equal(gp[0].coordinates.length, 2, 'hole kept')
  const rows = parseDbf(dbfFile(['رودخانهٔ کرج', 'B'], 'NAME'))
  assert.deepEqual(rows.map((r) => r.NAME), ['رودخانهٔ کرج', 'B'])
  const zip = new JSZip()
  zip.file('rivers.shp', shpFile([line, { type: 3, parts: [[u(51.2, 35), u(51.3, 35)]] }]))
  zip.file('rivers.dbf', dbfFile(['رودخانهٔ کرج', 'B'], 'NAME'))
  zip.file('rivers.prj', 'PROJCS["WGS_1984_UTM_Zone_39N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"]]]')
  const bytes = await zip.generateAsync({ type: 'uint8array' })
  const parsed = await parseLayerFile('rivers.zip', bytes)
  assert.equal(parsed.crs, 'EPSG:32639'); assert.equal(parsed.features.length, 2)
  assert.equal(parsed.features[0].name, 'رودخانهٔ کرج')
  near(parsed.features[0].geometry.coordinates[1][0], 51.1, 1e-8); near(parsed.features[0].geometry.coordinates[1][1], 35, 1e-8)
  const zp = new JSZip(); zp.file('p.shp', shpFile([{ type: 5, parts: [outer, hole] }])); zp.file('p.prj', 'PROJCS["WGS_1984_UTM_Zone_39N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"]]]')
  const poly = (await parseLayerFile('p.zip', await zp.generateAsync({ type: 'uint8array' }))).features[0].geometry
  // GeoJSON orientation: outer counter-clockwise
  const area = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (p[0] * q[1] - q[0] * p[1]) }, 0)
  assert.ok(area(poly.coordinates[0]) > 0 && area(poly.coordinates[1]) < 0)
  const nozip = new JSZip(); nozip.file('x.shp', shpFile([line]))
  await assert.rejects(parseLayerFile('x.zip', await nozip.generateAsync({ type: 'uint8array' })), /prj/)
}
// ── GeoJSON layers keep every geometry kind and the attributes; other CRS are refused
{
  const fs = parseGeoJsonLayer(JSON.stringify({ type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { name: 'A', class: 2 }, geometry: { type: 'MultiPolygon', coordinates: [[[[51, 35], [51.1, 35], [51.1, 35.1], [51, 35]]]] } },
    { type: 'Feature', properties: {}, geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [51, 35, 100] }, { type: 'LineString', coordinates: [[51, 35], [52, 35]] }] } },
  ] }))
  assert.deepEqual(fs.map((f) => f.geometry.type), ['MultiPolygon', 'Point', 'LineString'])
  assert.deepEqual(fs[1].geometry.coordinates, [51, 35]); assert.equal(fs[0].props.class, 2)
  assert.throws(() => parseGeoJsonLayer(JSON.stringify({ type: 'FeatureCollection', crs: { properties: { name: 'EPSG:32639' } }, features: [] })), /WGS84/)
  assert.ok(!validGeometry({ geometry: { type: 'LineString', coordinates: [[51, 35]] } }))
  assert.deepEqual(bboxOf(fs), [51, 35, 52, 35.1])
}

// ── terrain: a 3 km profile, flat → 8 % → 20 % with a 30 % cross slope in the last km
{
  const prof = []
  for (let d = 0; d <= 3000; d += 100) prof.push([d, d <= 1000 ? 1000 : d <= 2000 ? 1000 + (d - 1000) * 0.08 : 1080 + (d - 2000) * 0.2, 51 + d / 100000, 35])
  const cross = prof.map((p) => (p[0] > 2000 ? 30 : 2))
  const seg = terrainSegments({ profile: prof, crossPct: cross }, 1000, 0.9144)
  assert.equal(seg.length, 3)
  assert.equal(seg[0].cls, 'flat'); assert.equal(seg[1].cls, 'rolling'); assert.equal(seg[2].cls, 'mountainous')
  near(seg[1].meanGradePct, 8, 1e-9); near(seg[2].maxGradePct, 20, 1e-9); near(seg[2].climbM, 200, 1e-9)
  assert.ok(!seg[0].heavy && seg[2].heavy)
  // earthworks: trench (0.9144 + 0.6) × (0.9144 + 1.0) = 2.89917 m³/m; on 30 % cross slope + 20² × 0.3 / 8 = 15 → 17.89917
  near(earthworksPerM(0.9144, null), 2.89916736, 1e-6); near(earthworksPerM(0.9144, 30), 17.89916736, 1e-6)
  near(seg[2].earthM3, Math.round(17.89916736 * 900 + (2.89916736 + 8) * 100), 1, 'first 100 m averages 2 % and 30 % cross slope')
  assert.equal(classify(3, null), 'flat'); assert.equal(classify(3, 26), 'mountainous')
  assert.deepEqual(crossSlopes([100, 100], [110, 90], 50), [10, -10])
  const sp = sidePoints([[0, 0, 51, 35], [100, 0, 51.001, 35]], 50)
  near(dist([51, 35], [sp.left[0].lon, sp.left[0].lat]), 50, 0.5, 'side offset'); assert.ok(sp.left[0].lat > 35 && sp.right[0].lat < 35, 'left of eastward travel is north')

  // critical points
  const spatial = { length_m: 3000, buffer_m: 500, layers: [{ id: 'f', category: 'fault', name: 'گسل', features: 1, legal_hard: false, source_org: 'GSI', source_date: null, accuracy_m: null, reliability: 'medium' }], has_roads: false, access: [], near: [],
    crossings: [{ layer_id: 'f', category: 'fault', layer: 'گسل', feature_id: 'x', name: 'F1', legal_hard: false, chainage_m: 1500, lon: 51.015, lat: 35, angle_deg: 40 }],
    zones: [{ layer_id: 'z', category: 'military', layer: 'نظامی', feature_id: 'y', name: '', legal_hard: true, from_m: 2500, to_m: 2700, length_m: 200 }] }
  const cp = criticalPoints({ spatial, terrain: seg, profile: prof, turns: [{ km: 0.5, lon: 51.005, lat: 35, angle: 60 }] })
  assert.deepEqual(cp.map((c) => c.kind), ['bend', 'crossing:fault', 'steep', 'side_slope', 'zone:military'])
  assert.equal(cp.find((c) => c.kind === 'zone:military').severity, 'critical')
  const cov = coverage(spatial.layers, true, true)
  assert.ok(cov.geology.analysed && !cov.hydrology.analysed && /تحلیل انجام نشد/.test(cov.hydrology.text))

  // ── risk: categories without data stay null; the fault crossing and hard zone are found
  const risks = segmentRisks({ spatial, terrain: seg, lengthM: 3000 })
  assert.equal(risks.length, 3)
  assert.equal(risks[1].scores.geology, 85); assert.equal(risks[0].scores.geology, 10)
  assert.equal(risks[0].scores.flood, null, 'no hydrology layer → not assessed'); assert.equal(risks[0].scores.residential, null)
  assert.ok(risks[2].scores.geotech >= 60, 'steep, cross slope'); assert.deepEqual(risks[2].hard, ['عبور از نظامی'])
  const rv = segmentRisks({ spatial, terrain: seg, lengthM: 3000, reviews: [{ segment: 1, category: 'geology', adjusted: 40, reason: 'گسل غیرفعال طبق گزارش' }] })
  assert.equal(rv[1].scores.geology, 40); assert.equal(rv[1].overridden.geology.computed, 85)
  const rr = routeRisk(risks)
  assert.equal(rr.geology.max, 85); assert.equal(rr.flood.mean, null); assert.equal(rr.hardCount, 1)
  assert.equal(levelOf(20), 'low'); assert.equal(levelOf(21), 'moderate'); assert.equal(levelOf(81), 'critical'); assert.equal(levelOf(50, [10, 20, 30, 40]), 'critical')

  // ── cost: steel mass of 36″ × 12.7 mm pipe = π (0.9144 − 0.0127) 0.0127 × 7.85 = 0.282413 t/m
  near(pipeTonPerM(36, 12.7), 0.282413, 1e-5)
  const c = estimate({ lengthM: 3000, diameterIn: 36, wallMm: 12.7, spatial, terrain: seg, rates: DEFAULT_RATES, ratesAreDefault: true })
  const pipe = c.items.find((i) => i.key === 'pipe')
  near(pipe.qty, 0.282413 * 3000 * 1.02, 0.01)
  assert.equal(c.perKm.length, 3)
  near(c.perKm.reduce((a, b) => a + b, 0), c.total, 5, 'per-km sums to total')
  assert.ok(c.assumptions.some((a) => /پیش‌فرض/.test(a)) && c.assumptions.some((a) => /جاده/.test(a)))
  const mob = c.items.find((i) => i.key === 'mobilisation'), cont = c.items.find((i) => i.key === 'contingency')
  const direct = c.items.filter((i) => i.key !== 'mobilisation' && i.key !== 'contingency').reduce((t, i) => t + i.amount, 0)
  near(mob.amount, direct * 0.05, 1); near(cont.amount, (direct + mob.amount) * 0.15, 1)
}

// ── MCDA: Saaty's classic 3×3 example (weights ≈ 0.637 / 0.258 / 0.105, CR ≈ 0.033)
{
  const r = ahp([[1, 3, 5], [1 / 3, 1, 3], [1 / 5, 1 / 3, 1]])
  near(r.weights[0], 0.637, 0.001); near(r.weights[1], 0.258, 0.001); near(r.weights[2], 0.105, 0.001); near(r.cr, 0.033, 0.002)
  const inconsistent = ahp([[1, 9, 1 / 9], [1 / 9, 1, 9], [9, 1 / 9, 1]]); assert.ok(inconsistent.cr > 0.1)
  const alts = [
    { id: 'A', name: 'اقتصادی', values: { cost: 100, geology: 60, length: 50 } },
    { id: 'B', name: 'کم‌ریسک', values: { cost: 130, geology: 20, length: 55 } },
    { id: 'C', name: 'بد', values: { cost: 140, geology: 70, length: 60 } },
    { id: 'D', name: 'ناقص', values: { cost: 90, geology: null, length: 40 } },
  ]
  const w = { cost: 0.5, geology: 0.5, length: 0 }
  assert.deepEqual(usable(alts, w), { keys: ['cost'], dropped: ['geology'] }, 'a missing value drops the criterion')
  const three = alts.slice(0, 3)
  const ws = weightedSum(three, w)
  assert.equal(ws.find((x) => x.id === 'C').score, 0 + 50 * 0)
  assert.ok(ws.find((x) => x.id === 'B').score > ws.find((x) => x.id === 'A').score)
  const t = topsis(three, w)
  assert.ok(t.find((x) => x.id === 'C').closeness < t.find((x) => x.id === 'A').closeness)
  assert.deepEqual(pareto(three, ['cost', 'geology']), ['A', 'B'])
  const sens = sensitivity(three, w)
  const costS = sens.find((s) => s.key === 'cost')
  assert.equal(costS.points.find((p) => p.factor === 0).winner, 'B'); assert.equal(costS.points.find((p) => p.factor === 3).winner, 'A')
  assert.ok(costS.flips.length >= 1)
  const y = why(three, w); assert.equal(y.winner, 'B'); assert.equal(y.runnerUp, 'A'); assert.equal(y.gains[0].key, 'geology'); assert.equal(y.losses[0].key, 'cost')
}

// ── least-cost path
{
  const g = gridFor([[51, 35], [51.5, 35]], 60)
  assert.ok(g.nx <= 61 && g.ny <= 61 && g.nx > 40)
  const flat = new Float32Array(g.nx * g.ny).fill(1000)
  assert.ok(slopes(g, flat).every((s) => s === 0))
  // a 10 % plane rising to the north
  const ramp = new Float32Array(g.nx * g.ny)
  for (let y = 0; y < g.ny; y++) for (let x = 0; x < g.nx; x++) ramp[y * g.nx + x] = y * g.dLat * 110574 * 0.1
  near(slopes(g, ramp)[5 * g.nx + 5], 10, 0.05, 'plane slope')
  // supercover is 4-connected
  const sc = supercover(0.5, 0.5, 5.5, 3.5)
  for (let i = 1; i < sc.length; i++) assert.equal(Math.abs(sc[i][0] - sc[i - 1][0]) + Math.abs(sc[i][1] - sc[i - 1][1]), 1)
  assert.deepEqual(sc.at(-1), [5, 3])

  const stops = [[51, 35], [51.5, 35]]
  // no layers: the straightened path is the straight line
  const r0 = rasterize(g, flat, [])
  const p0 = route(r0, DEFAULT_PROFILES.economic, 'economic', stops)
  assert.equal(p0.coords.length, 2, 'straight line kept'); assert.deepEqual(p0.coords[0], [51, 35])
  // a no-go box in the middle is avoided
  const box = [[[51.2, 34.97], [51.3, 34.97], [51.3, 35.03], [51.2, 35.03], [51.2, 34.97]]]
  const r1 = rasterize(g, flat, [], [box])
  const p1 = route(r1, DEFAULT_PROFILES.economic, 'economic', stops)
  assert.ok(p1.coords.length > 2)
  const s1 = surface(r1, DEFAULT_PROFILES.economic)
  for (let k = 1; k < p1.coords.length; k++) assert.notEqual(lineCost(g, s1, cellOf(g, ...p1.coords[k - 1]), cellOf(g, ...p1.coords[k])), null, 'never enters the no-go box')
  assert.equal(costOfLine(r1, DEFAULT_PROFILES.economic, stops), null, 'the straight line crosses the box')
  // a river across the way with a weak spot: the low-risk profile accepts a detour to cross where … it must cross anyway;
  // with a river crossing penalty, both profiles cross exactly once
  const river = { category: 'river', hard: false, geometry: { type: 'LineString', coordinates: [[51.25, 34.8], [51.25, 35.2]] } }
  const r2 = rasterize(g, flat, [river])
  const s2 = surface(r2, DEFAULT_PROFILES.low_risk)
  const a2 = astar(g, s2, cellOf(g, 51, 35), cellOf(g, 51.5, 35))
  const rk = r2.cats.indexOf('river')
  const crossings = a2.path.filter(([x, y]) => r2.lines[rk][y * g.nx + x]).length
  assert.equal(crossings, 1, 'one river cell entered')
  // an impassable legal zone around the destination → explained failure
  const r3 = rasterize(g, flat, [{ category: 'military', hard: true, geometry: { type: 'Polygon', coordinates: [[[51.45, 34.95], [51.55, 34.95], [51.55, 35.05], [51.45, 35.05], [51.45, 34.95]]] } }])
  assert.match(route(r3, DEFAULT_PROFILES.balanced, 'balanced', stops).error, /ممنوعه/)
  // steep ground: the economic path avoids a ridge when going around is cheaper
  const ridge = new Float32Array(g.nx * g.ny)
  for (let y = 0; y < g.ny; y++) for (let x = 0; x < g.nx; x++) { const [lon, lat] = [g.lon0 + (x + 0.5) * g.dLon, g.lat0 + (y + 0.5) * g.dLat]; ridge[y * g.nx + x] = Math.abs(lat - 35) < 0.06 ? Math.max(0, 1 - Math.abs(lon - 51.25) / 0.05) * 1500 : 0 }
  const pr = route(rasterize(g, ridge, []), DEFAULT_PROFILES.low_risk, 'low_risk', stops)
  assert.ok(pr.coords.some((c) => Math.abs(c[1] - 35) >= 0.05), 'goes around the ridge')
}
console.log('routeplanner analysis: ok')

// ── elevation: terrarium encoding round trip and tile maths; a GeoTIFF written with geotiff.js is read back
{
  const { encodeTerrarium, terrarium, tileXY, readDemInfo, geotiffSource } = await import('./dem.ts')
  for (const h of [-120.5, 0, 1234.25, 5610.75]) { const [r, g, b] = encodeTerrarium(h); near(terrarium(r, g, b), h, 1 / 256) }
  const [x, y] = tileXY(0, 0, 1); near(x, 1, 1e-12); near(y, 1, 1e-12)
  const { writeArrayBuffer } = await import('geotiff')
  // 4 × 3 grid, 0.01° cells from (51.00, 35.03) down to (51.04, 35.00): height = 100·col + 10·row
  const values = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) values.push(100 * c + 10 * r)
  const buf = await writeArrayBuffer(values, { width: 4, height: 3, ModelPixelScale: [0.01, 0.01, 0], ModelTiepoint: [0, 0, 0, 51.0, 35.03, 0], GeographicTypeGeoKey: 4326, GTModelTypeGeoKey: 2, GTRasterTypeGeoKey: 1 })
  const info = await readDemInfo(buf)
  assert.equal(info.crs, 'EPSG:4326'); assert.deepEqual([info.width, info.height], [4, 3])
  near(info.bbox[0], 51, 1e-9); near(info.bbox[3], 35.03, 1e-9)
  const src = await geotiffSource(buf, 'test')
  // the centre of pixel (col 1, row 1) is (51.015, 35.015): 110; halfway to (col 2, row 1): 160
  const h = await src.heights([{ lon: 51.015, lat: 35.015 }, { lon: 51.02, lat: 35.015 }, { lon: 50, lat: 35 }])
  near(h[0], 110, 1e-6); near(h[1], 160, 1e-6); assert.ok(Number.isNaN(h[2]), 'outside the model → NaN')
}
console.log('routeplanner elevation: ok')

// ── the assistant answers from the computed data and names the gaps
{
  const { answer } = await import('./assistant.ts')
  const mk = (id, name, kind, geo, land, total) => ({
    id, name, kind, lengthM: 10000, critical: [{ km: 3, lon: 51, lat: 35, kind: 'crossing:fault', severity: 'critical', text: 'تقاطع با گسل' }],
    spatial: { crossings: [{ category: 'river', name: 'کرج', chainage_m: 2500, angle_deg: 80 }, { category: 'river', name: 'جاجرود', chainage_m: 6000, angle_deg: 45 }, { category: 'road', name: '', chainage_m: 7000, angle_deg: 90 }], zones: [], near: [], layers: [], access: [], has_roads: false },
    terrain: [{ i: 0, fromM: 0, toM: 1000, maxGradePct: 4, crossPct: 2, heavy: false, earthM3: 3000 }, { i: 1, fromM: 1000, toM: 2000, maxGradePct: 18, crossPct: 25, heavy: true, earthM3: 9000 }],
    risks: [{ i: 0, fromM: 0, toM: 5000, scores: { geotech: geo, geology: 10, access: 20 }, why: { geotech: 'شیب' }, max: geo, mean: geo, hard: [], overridden: {} }],
    cost: { total, currency: 'USD', assumptions: ['نرخ‌ها پیش‌فرض‌اند'], perKm: [], items: [{ key: 'land', qty: 20, unit: 'هکتار', rate: 1, amount: land, basis: 'حریم ۲۰ متری' }, { key: 'pipe', qty: 1, unit: 't', rate: 1, amount: total - land, basis: '' }] },
    coverage: { hydrology: { analysed: true, layers: [], text: '' }, landuse: { analysed: false, layers: [], text: 'کاربری اراضی: تحلیل انجام نشد — لایه‌ای بارگذاری نشده است.' }, geotech: { analysed: true, layers: [], text: '' }, geology: { analysed: true, layers: [], text: '' }, infra: { analysed: true, layers: [], text: '' }, access: { analysed: false, layers: [], text: 'دسترسی: تحلیل انجام نشد' }, topography: { analysed: true, layers: [], text: '' } },
  })
  const ctx = {
    routes: [mk('a', 'مسیر اولیه', 'initial', 60, 50000, 9e6), mk('b', 'کم‌ریسک', 'low_risk', 25, 80000, 9.5e6)],
    ranking: [{ id: 'b', score: 71.5 }, { id: 'a', score: 40 }],
    why: { winner: 'b', runnerUp: 'a', gains: [{ key: 'geotech', delta: 20 }], losses: [{ key: 'cost', delta: -5 }] },
    sensitivity: [{ key: 'cost', flips: [2] }], rates: { riverCrossing: 250000, streamCrossing: 1, roadCrossing: 1, railCrossing: 1, pipelineCrossing: 1, powerlineCrossing: 1, mobilisationPct: 5, contingencyPct: 15, currency: 'USD' }, focus: 'a',
  }
  const a1 = answer('کدام بخش مسیر از نظر شیب بیشترین ریسک را دارد؟', ctx)
  assert.match(a1.text, /۱۸٪/); assert.match(a1.text, /مسیر اولیه/)
  const a2 = answer('کدام مسیر کمترین هزینه تملک را خواهد داشت؟', ctx)
  assert.match(a2.text, /«مسیر اولیه» با ۵۰٬۰۰۰ دلار/); assert.ok(a2.uncertainty.some((u) => /کاربری اراضی/.test(u)))
  const a3 = answer('با حذف تقاطع رودخانه شماره ۲، چه تغییری در هزینه ایجاد می‌شود؟', ctx)
  assert.match(a3.text, /جاجرود/); assert.match(a3.text, /۲۵۰٬۰۰۰ دلار/); assert.match(a3.text, /۳۰۱٬۸۷۵ دلار/)
  assert.match(answer('با حذف تقاطع رودخانه شماره ۹', ctx).text, /وجود ندارد/)
  const a4 = answer('آیا مسیر کم‌ریسک از نظر ریسک ژئوتکنیکی مناسب‌تر است؟', ctx)
  assert.match(a4.text, /«کم‌ریسک» مناسب‌تر است/)
  const a5 = answer('کدام مسیر برای اجرای EPC مناسب‌تر است؟', ctx)
  assert.match(a5.text, /«کم‌ریسک» اول است/); assert.match(a5.text, /مصوب نیست/); assert.match(a5.text, /حساس/)
  assert.match(answer('هوا فردا چطور است؟', ctx).text, /نمی‌توانم/)
  assert.match(answer('شیب', { ...ctx, routes: [] }).text, /هنوز مسیری/)
}
console.log('routeplanner assistant: ok')
