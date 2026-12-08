import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { cleanCoords, routeLength, sha256Hex, turningPoints, type Coord, type QcFinding, type RouteFormat, type TurnPoint } from '../lib/routeCore'
import type { Geometry, LayerCategory, LayerFeature } from '../lib/layers'
import { DEFAULT_PROFILES, type CostProfile, type ProfileKey } from '../lib/lcp'
import { DEFAULT_RATES, type Rates } from '../lib/cost'
import { DEFAULT_WEIGHTS, type Weights } from '../lib/mcda'
import { DEFAULT_TERRAIN, type TerrainSettings } from '../lib/gis'
import { DEFAULT_THRESHOLDS } from '../lib/risk'

export interface RplProject {
  id: string; code: string; name: string; master_project_id: string | null
  client: string; consultant: string; contractor: string; province: string
  start_date: string | null; end_date: string | null; description: string
  diameter_in: number | null; wall_thickness_mm: number | null; material_grade: string
  design_pressure_bar: number | null; maop_bar: number | null; design_temp_c: number | null
  fluid: string; coating: string; design_code: string
  origin_name: string; origin_lon: number | null; origin_lat: number | null
  dest_name: string; dest_lon: number | null; dest_lat: number | null
  is_demo: boolean; created_at: string; updated_at: string
}
export type RouteKind = 'initial' | 'economic' | 'low_risk' | 'balanced' | 'manual'
export type RouteStatus = 'draft' | 'in_review' | 'proposed'
export interface RplRoute { id: string; project_id: string; name: string; kind: RouteKind; status: RouteStatus; color: string; created_at: string }
export interface RplVersion {
  id: string; route_id: string; version: number
  geometry: { type: 'LineString'; coordinates: Coord[] }
  length_m: number; point_count: number; turn_points: TurnPoint[]; qc: QcFinding[]
  params: Record<string, unknown>; source_file_id: string | null; note: string; created_at: string
}
export interface RplFile { id: string; project_id: string; storage_path: string; file_name: string; format: RouteFormat | 'shp' | 'tif'; sha256: string; size_bytes: number; uploaded_at: string }
export interface RplConstraint { id: string; project_id: string; kind: 'waypoint' | 'no_go'; name: string; geometry: { type: string; coordinates: unknown }; note: string; removed_at: string | null }
export interface RplProfile {
  id: string; version_id: string; source: 'file' | 'open-meteo' | 'copernicus' | 'dem'; source_label: string
  resolution_m: number | null; step_m: number; points: [number, number, number, number][]
  stats: Record<string, unknown>; created_at: string
}

export interface RplLayer {
  id: string; project_id: string; category: LayerCategory; name: string; source_org: string; source_date: string | null
  accuracy_m: number | null; reliability: 'high' | 'medium' | 'low'; legal_hard: boolean; file_id: string | null; crs: string
  feature_count: number; note: string; created_at: string; removed_at: string | null
}
export interface RplFeature { id: string; layer_id: string; project_id: string; name: string; geometry: Geometry; props: Record<string, unknown> }
export interface RplDem { id: string; project_id: string; file_id: string; label: string; crs: string; resolution_m: number | null; bbox: [number, number, number, number]; width: number; height: number; nodata: number | null; created_at: string; removed_at: string | null }
export type AnalysisKind = 'gis' | 'risk' | 'cost' | 'alternatives' | 'mcda'
export interface RplAnalysis { id: string; project_id: string; version_id: string | null; kind: AnalysisKind; params: Record<string, unknown>; result: Record<string, unknown>; created_by: string | null; created_at: string }
export interface RplReview { id: string; version_id: string; segment: number; category: string; computed: number | null; adjusted: number; reason: string; created_at: string; removed_at: string | null }
export interface RplScenario { id: string; project_id: string; name: string; settings: ProjectSettings; result: Record<string, unknown>; note: string; created_at: string; removed_at: string | null }
export interface ProjectSettings {
  thresholds: [number, number, number, number]
  segmentM: number
  bufferM: number
  terrain: TerrainSettings
  rates: Rates
  ratesCustom: boolean
  weights: Weights
  profiles: Record<ProfileKey, CostProfile>
  gridMax: number
}
export const DEFAULT_SETTINGS: ProjectSettings = { thresholds: DEFAULT_THRESHOLDS, segmentM: 1000, bufferM: 500, terrain: DEFAULT_TERRAIN, rates: DEFAULT_RATES, ratesCustom: false, weights: DEFAULT_WEIGHTS, profiles: DEFAULT_PROFILES, gridMax: 120 }
/** stored settings merged over the defaults (a missing or broken part falls back) */
export function readSettings(raw: unknown): ProjectSettings {
  const r = (raw ?? {}) as Partial<ProjectSettings>
  const th = Array.isArray(r.thresholds) && r.thresholds.length === 4 && r.thresholds.every((x, i, a) => Number.isFinite(x) && (i === 0 || x > a[i - 1])) ? r.thresholds as ProjectSettings['thresholds'] : DEFAULT_SETTINGS.thresholds
  return {
    thresholds: th,
    segmentM: Number(r.segmentM) >= 100 ? Number(r.segmentM) : 1000,
    bufferM: Number(r.bufferM) > 0 ? Number(r.bufferM) : 500,
    terrain: { ...DEFAULT_TERRAIN, ...(r.terrain ?? {}) },
    rates: { ...DEFAULT_RATES, ...(r.rates ?? {}), landPerHa: { ...DEFAULT_RATES.landPerHa, ...(r.rates?.landPerHa ?? {}) } },
    ratesCustom: !!r.ratesCustom,
    weights: { ...DEFAULT_WEIGHTS, ...(r.weights ?? {}) },
    profiles: {
      economic: { ...DEFAULT_PROFILES.economic, ...(r.profiles?.economic ?? {}) },
      low_risk: { ...DEFAULT_PROFILES.low_risk, ...(r.profiles?.low_risk ?? {}) },
      balanced: { ...DEFAULT_PROFILES.balanced, ...(r.profiles?.balanced ?? {}) },
    },
    gridMax: Math.min(250, Math.max(40, Number(r.gridMax) || 120)),
  }
}

export const KIND_FA: Record<RouteKind, string> = { initial: 'مسیر اولیه', economic: 'اقتصادی', low_risk: 'کم‌ریسک', balanced: 'متوازن', manual: 'دستی' }
export const STATUS_FA: Record<RouteStatus, string> = { draft: 'پیش‌نویس', in_review: 'در بررسی', proposed: 'پیشنهادی' }
export const ROUTE_COLORS = ['#38bdf8', '#f59e0b', '#22c55e', '#a855f7', '#ef4444', '#14b8a6', '#eab308', '#ec4899']

// the PostGIS columns (geom) stay in the database: the browser works with the GeoJSON next to them
const VERSION_COLS = 'id, route_id, version, geometry, length_m, point_count, turn_points, qc, params, source_file_id, note, created_at'
const CONSTRAINT_COLS = 'id, project_id, kind, name, geometry, note, removed_at, created_at'

type Perm = { view: boolean; create: boolean; edit: boolean; export: boolean }
interface St {
  loading: boolean; error: string | null; loaded: boolean
  perm: Perm
  projects: RplProject[]; routes: RplRoute[]; versions: RplVersion[]; files: RplFile[]; constraints: RplConstraint[]; profiles: RplProfile[]
  layers: RplLayer[]; dems: RplDem[]; analyses: RplAnalysis[]; reviews: RplReview[]; scenarios: RplScenario[]; settings: Record<string, ProjectSettings>
  /** layer features are loaded per project, when a screen needs them */
  features: Record<string, RplFeature[]>
  load: () => Promise<void>
  loadFeatures: (projectId: string, force?: boolean) => Promise<RplFeature[]>
  addLayer: (a: { projectId: string; category: LayerCategory; name: string; sourceOrg: string; sourceDate: string | null; accuracyM: number | null; reliability: RplLayer['reliability']; legalHard: boolean; note: string; crs: string; file: { name: string; bytes: Uint8Array; format: 'geojson' | 'kml' | 'kmz' | 'gpx' | 'shp' }; features: LayerFeature[]; onProgress?: (done: number, total: number) => void }) => Promise<RplLayer>
  removeLayer: (id: string) => Promise<void>
  addDem: (a: { projectId: string; label: string; file: { name: string; bytes: Uint8Array }; info: { crs: string; resolutionM: number; bbox: [number, number, number, number]; width: number; height: number; nodata: number | null } }) => Promise<void>
  removeDem: (id: string) => Promise<void>
  fileBytes: (fileId: string) => Promise<ArrayBuffer>
  saveAnalysis: (a: { projectId: string; versionId: string | null; kind: AnalysisKind; params: Record<string, unknown>; result: Record<string, unknown> }) => Promise<RplAnalysis>
  saveSettings: (projectId: string, s: ProjectSettings) => Promise<void>
  addReview: (r: { versionId: string; segment: number; category: string; computed: number | null; adjusted: number; reason: string }) => Promise<void>
  removeReview: (id: string) => Promise<void>
  saveScenario: (s: { projectId: string; name: string; settings: ProjectSettings; result: Record<string, unknown>; note: string }) => Promise<void>
  removeScenario: (id: string) => Promise<void>
  addGeneratedRoute: (a: { projectId: string; name: string; kind: RouteKind; color: string; coords: Coord[]; note: string; params: Record<string, unknown> }) => Promise<RplVersion>
  saveProject: (p: Partial<RplProject>) => Promise<string>
  importRoute: (a: { projectId: string; routeId?: string; name: string; kind: RouteKind; file: { name: string; bytes: Uint8Array; format: RouteFormat }; coords: Coord[]; qc: QcFinding[]; turnDeg: number; placemarks: string[]; note: string }) => Promise<RplVersion>
  updateRoute: (id: string, patch: Partial<Pick<RplRoute, 'name' | 'kind' | 'status' | 'color'>>) => Promise<void>
  addConstraint: (c: { projectId: string; kind: 'waypoint' | 'no_go'; name: string; geometry: { type: string; coordinates: unknown }; note: string }) => Promise<void>
  removeConstraint: (id: string) => Promise<void>
  saveProfile: (p: Omit<RplProfile, 'id' | 'created_at'>) => Promise<RplProfile>
  fileUrl: (f: RplFile) => Promise<string>
}

const fail = (e: { message: string } | null) => { if (e) throw new Error(friendly(e.message)) }
export function friendly(m: string): string {
  if (/rpl_length_mismatch/.test(m)) return 'طول محاسبه‌شده با محاسبهٔ پایگاه داده (PostGIS) یکی نبود؛ نسخه ذخیره نشد.'
  if (/row-level security|not_allowed|42501|permission/i.test(m)) return 'برای این کار دسترسی ندارید (مدیریت کاربران ← ماژول «مسیریابی هوشمند خطوط لوله»).'
  if (/rpl_|relation .* does not exist|schema cache/i.test(m)) return 'جدول‌های ماژول مسیریابی در پایگاه داده نیستند (supabase/routeplanner/001_routeplanner.sql).'
  return m
}

export const useRplStore = create<St>((set, get) => ({
  loading: false, error: null, loaded: false,
  perm: { view: false, create: false, edit: false, export: false },
  projects: [], routes: [], versions: [], files: [], constraints: [], profiles: [],
  layers: [], dems: [], analyses: [], reviews: [], scenarios: [], settings: {}, features: {},

  load: async () => {
    set({ loading: true, error: null })
    try {
      const can = async (a: string) => { const { data } = await supabase.rpc('rpl_access', { p_master: null, p_action: a }); return data === true }
      const [view, cr, ed, ex] = await Promise.all([can('view'), can('create'), can('edit'), can('export')])
      const q = <T,>(t: string, order = 'created_at', cols = '*') => supabase.from(t).select(cols).order(order).then(({ data, error }) => { fail(error); return (data ?? []) as T[] })
      const [projects, routes, versions, files, constraints, profiles] = await Promise.all([
        q<RplProject>('rpl_projects'), q<RplRoute>('rpl_routes'), q<RplVersion>('rpl_route_versions', 'created_at', VERSION_COLS), q<RplFile>('rpl_files', 'uploaded_at'),
        q<RplConstraint>('rpl_constraints', 'created_at', CONSTRAINT_COLS), q<RplProfile>('rpl_profiles'),
      ])
      // phase 2–4 tables: an older database without them still opens phase 1
      const opt = <T,>(t: string, order = 'created_at', cols = '*') => supabase.from(t).select(cols).order(order).then(({ data, error }) => (error ? [] : (data ?? []) as T[]))
      const [layers, dems, analyses, reviews, scenarios, settingsRows] = await Promise.all([
        opt<RplLayer>('rpl_layers', 'created_at', 'id, project_id, category, name, source_org, source_date, accuracy_m, reliability, legal_hard, file_id, crs, feature_count, note, created_at, removed_at'),
        opt<RplDem>('rpl_dems'), opt<RplAnalysis>('rpl_analyses'), opt<RplReview>('rpl_risk_reviews'), opt<RplScenario>('rpl_scenarios'),
        opt<{ project_id: string; settings: unknown }>('rpl_settings', 'project_id'),
      ])
      const settings = Object.fromEntries(settingsRows.map((r) => [r.project_id, readSettings(r.settings)]))
      set({ perm: { view, create: cr, edit: ed, export: ex }, projects, routes, versions, files, constraints, profiles, layers, dems, analyses, reviews, scenarios, settings, loaded: true })
    } catch (e) { set({ error: e instanceof Error ? e.message : String(e) }) } finally { set({ loading: false }) }
  },

  saveProject: async (p) => {
    const { id, created_at: _c, updated_at: _u, ...rest } = p
    void _c; void _u
    if (id) {
      const { data, error } = await supabase.from('rpl_projects').update(rest).eq('id', id).select().single(); fail(error)
      set((s) => ({ projects: s.projects.map((x) => (x.id === id ? (data as RplProject) : x)) }))
      return id
    }
    const { data, error } = await supabase.from('rpl_projects').insert(rest).select().single(); fail(error)
    set((s) => ({ projects: [...s.projects, data as RplProject] }))
    return (data as RplProject).id
  },

  importRoute: async (a) => {
    // 1. the original file, unchanged, with its SHA-256 (a new name every time: nothing is overwritten)
    const sha = await sha256Hex(a.file.bytes)
    const fileId = crypto.randomUUID()
    const path = `${a.projectId}/${fileId}.${a.file.format}`
    const up = await supabase.storage.from('rpl-files').upload(path, new Blob([new Uint8Array(a.file.bytes)]), { upsert: false, contentType: 'application/octet-stream' })
    fail(up.error)
    const { data: f, error: fe } = await supabase.from('rpl_files').insert({ id: fileId, project_id: a.projectId, storage_path: path, file_name: a.file.name, format: a.file.format, sha256: sha, size_bytes: a.file.bytes.byteLength }).select().single()
    fail(fe)
    // 2. the route (new or existing) and its next immutable version
    let routeId = a.routeId
    if (!routeId) {
      const used = new Set(get().routes.filter((r) => r.project_id === a.projectId).map((r) => r.color))
      const { data: r, error } = await supabase.from('rpl_routes').insert({ project_id: a.projectId, name: a.name, kind: a.kind, color: ROUTE_COLORS.find((c) => !used.has(c)) ?? ROUTE_COLORS[0] }).select().single()
      fail(error)
      routeId = (r as RplRoute).id
      set((s) => ({ routes: [...s.routes, r as RplRoute] }))
    }
    const coords = cleanCoords(a.coords)
    const version = Math.max(0, ...get().versions.filter((v) => v.route_id === routeId).map((v) => v.version)) + 1
    const row = {
      route_id: routeId, version, geometry: { type: 'LineString', coordinates: coords },
      length_m: Math.round(routeLength(coords) * 1000) / 1000, point_count: coords.length,
      turn_points: turningPoints(coords, a.turnDeg), qc: a.qc,
      params: { turn_threshold_deg: a.turnDeg, placemarks: a.placemarks, crs: 'EPSG:4326', ellipsoid: 'WGS84 (GeographicLib)' },
      source_file_id: fileId, note: a.note,
    }
    const { data: v, error: ve } = await supabase.from('rpl_route_versions').insert(row).select(VERSION_COLS).single()
    fail(ve)
    set((s) => ({ files: [...s.files, f as RplFile], versions: [...s.versions, v as RplVersion] }))
    return v as RplVersion
  },

  updateRoute: async (id, patch) => {
    const { data, error } = await supabase.from('rpl_routes').update(patch).eq('id', id).select().single(); fail(error)
    set((s) => ({ routes: s.routes.map((r) => (r.id === id ? (data as RplRoute) : r)) }))
  },

  addConstraint: async (c) => {
    const { data, error } = await supabase.from('rpl_constraints').insert({ project_id: c.projectId, kind: c.kind, name: c.name, geometry: c.geometry, note: c.note }).select(CONSTRAINT_COLS).single()
    fail(error)
    set((s) => ({ constraints: [...s.constraints, data as RplConstraint] }))
  },
  removeConstraint: async (id) => {
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('rpl_constraints').update({ removed_at: new Date().toISOString(), removed_by: u.user?.id ?? null }).eq('id', id); fail(error)
    set((s) => ({ constraints: s.constraints.map((c) => (c.id === id ? { ...c, removed_at: new Date().toISOString() } : c)) }))
  },

  saveProfile: async (p) => {
    const { data, error } = await supabase.from('rpl_profiles').insert(p).select().single(); fail(error)
    set((s) => ({ profiles: [...s.profiles, data as RplProfile] }))
    return data as RplProfile
  },

  loadFeatures: async (projectId, force) => {
    if (!force && get().features[projectId]) return get().features[projectId]
    const all: RplFeature[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('rpl_layer_features').select('id, layer_id, project_id, name, geometry, props').eq('project_id', projectId).order('id').range(from, from + 999)
      fail(error)
      all.push(...((data ?? []) as RplFeature[]))
      if ((data ?? []).length < 1000) break
    }
    set((s) => ({ features: { ...s.features, [projectId]: all } }))
    return all
  },

  addLayer: async (a) => {
    const sha = await sha256Hex(a.file.bytes)
    const fileId = crypto.randomUUID()
    const path = `${a.projectId}/${fileId}.${a.file.format === 'shp' ? 'zip' : a.file.format}`
    const up = await supabase.storage.from('rpl-files').upload(path, new Blob([new Uint8Array(a.file.bytes)]), { upsert: false, contentType: 'application/octet-stream' })
    fail(up.error)
    const { data: f, error: fe } = await supabase.from('rpl_files').insert({ id: fileId, project_id: a.projectId, storage_path: path, file_name: a.file.name, format: a.file.format, sha256: sha, size_bytes: a.file.bytes.byteLength, crs: a.crs }).select().single()
    fail(fe)
    const { data: l, error: le } = await supabase.from('rpl_layers').insert({
      project_id: a.projectId, category: a.category, name: a.name, source_org: a.sourceOrg, source_date: a.sourceDate, accuracy_m: a.accuracyM,
      reliability: a.reliability, legal_hard: a.legalHard, note: a.note, crs: a.crs, file_id: fileId,
    }).select().single()
    fail(le)
    const layer = l as RplLayer
    for (let i = 0; i < a.features.length; i += 300) {
      const rows = a.features.slice(i, i + 300).map((x) => ({ layer_id: layer.id, project_id: a.projectId, name: x.name.slice(0, 300), geometry: x.geometry, props: x.props }))
      const { error } = await supabase.from('rpl_layer_features').insert(rows)
      fail(error)
      a.onProgress?.(Math.min(a.features.length, i + 300), a.features.length)
    }
    const fresh = { ...layer, feature_count: a.features.length }
    set((s) => ({ files: [...s.files, f as RplFile], layers: [...s.layers, fresh], features: Object.fromEntries(Object.entries(s.features).filter(([k]) => k !== a.projectId)) }))
    return fresh
  },
  removeLayer: async (id) => {
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('rpl_layers').update({ removed_at: new Date().toISOString(), removed_by: u.user?.id ?? null }).eq('id', id); fail(error)
    set((s) => ({ layers: s.layers.map((l) => (l.id === id ? { ...l, removed_at: new Date().toISOString() } : l)) }))
  },

  addDem: async (a) => {
    const sha = await sha256Hex(a.file.bytes)
    const fileId = crypto.randomUUID()
    const path = `${a.projectId}/${fileId}.tif`
    const up = await supabase.storage.from('rpl-files').upload(path, new Blob([new Uint8Array(a.file.bytes)]), { upsert: false, contentType: 'image/tiff' })
    fail(up.error)
    const { data: f, error: fe } = await supabase.from('rpl_files').insert({ id: fileId, project_id: a.projectId, storage_path: path, file_name: a.file.name, format: 'tif', sha256: sha, size_bytes: a.file.bytes.byteLength, crs: a.info.crs }).select().single()
    fail(fe)
    const { data, error } = await supabase.from('rpl_dems').insert({ project_id: a.projectId, file_id: fileId, label: a.label, crs: a.info.crs, resolution_m: a.info.resolutionM, bbox: a.info.bbox, width: a.info.width, height: a.info.height, nodata: a.info.nodata }).select().single()
    fail(error)
    set((s) => ({ files: [...s.files, f as RplFile], dems: [...s.dems, data as RplDem] }))
  },
  removeDem: async (id) => {
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('rpl_dems').update({ removed_at: new Date().toISOString(), removed_by: u.user?.id ?? null }).eq('id', id); fail(error)
    set((s) => ({ dems: s.dems.map((d) => (d.id === id ? { ...d, removed_at: new Date().toISOString() } : d)) }))
  },
  fileBytes: async (fileId) => {
    const f = get().files.find((x) => x.id === fileId)
    if (!f) throw new Error('فایل پیدا نشد.')
    const { data, error } = await supabase.storage.from('rpl-files').download(f.storage_path)
    fail(error)
    return data!.arrayBuffer()
  },

  saveAnalysis: async (a) => {
    const { data, error } = await supabase.from('rpl_analyses').insert({ project_id: a.projectId, version_id: a.versionId, kind: a.kind, params: a.params, result: a.result }).select().single()
    fail(error)
    set((s) => ({ analyses: [...s.analyses, data as RplAnalysis] }))
    return data as RplAnalysis
  },
  saveSettings: async (projectId, st) => {
    const { error } = await supabase.from('rpl_settings').upsert({ project_id: projectId, settings: st }, { onConflict: 'project_id' })
    fail(error)
    set((s) => ({ settings: { ...s.settings, [projectId]: st } }))
  },
  addReview: async (r) => {
    const { data, error } = await supabase.from('rpl_risk_reviews').insert({ version_id: r.versionId, segment: r.segment, category: r.category, computed: r.computed, adjusted: r.adjusted, reason: r.reason.trim() }).select().single()
    fail(error)
    set((s) => ({ reviews: [...s.reviews, data as RplReview] }))
  },
  removeReview: async (id) => {
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('rpl_risk_reviews').update({ removed_at: new Date().toISOString(), removed_by: u.user?.id ?? null }).eq('id', id); fail(error)
    set((s) => ({ reviews: s.reviews.map((r) => (r.id === id ? { ...r, removed_at: new Date().toISOString() } : r)) }))
  },
  saveScenario: async (sc) => {
    const { data, error } = await supabase.from('rpl_scenarios').insert({ project_id: sc.projectId, name: sc.name, settings: sc.settings, result: sc.result, note: sc.note }).select().single()
    fail(error)
    set((s) => ({ scenarios: [...s.scenarios, data as RplScenario] }))
  },
  removeScenario: async (id) => {
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('rpl_scenarios').update({ removed_at: new Date().toISOString(), removed_by: u.user?.id ?? null }).eq('id', id); fail(error)
    set((s) => ({ scenarios: s.scenarios.map((x) => (x.id === id ? { ...x, removed_at: new Date().toISOString() } : x)) }))
  },
  addGeneratedRoute: async (a) => {
    const { data: r, error } = await supabase.from('rpl_routes').insert({ project_id: a.projectId, name: a.name, kind: a.kind, color: a.color }).select().single()
    fail(error)
    const coords = cleanCoords(a.coords)
    const row = {
      route_id: (r as RplRoute).id, version: 1, geometry: { type: 'LineString', coordinates: coords },
      length_m: Math.round(routeLength(coords) * 1000) / 1000, point_count: coords.length, turn_points: turningPoints(coords, 10), qc: [],
      params: { ...a.params, turn_threshold_deg: 10, crs: 'EPSG:4326', ellipsoid: 'WGS84 (GeographicLib)', generated: true }, source_file_id: null, note: a.note,
    }
    const { data: v, error: ve } = await supabase.from('rpl_route_versions').insert(row).select(VERSION_COLS).single()
    fail(ve)
    set((s) => ({ routes: [...s.routes, r as RplRoute], versions: [...s.versions, v as RplVersion] }))
    return v as RplVersion
  },

  fileUrl: async (f) => {
    const { data, error } = await supabase.storage.from('rpl-files').createSignedUrl(f.storage_path, 300, { download: f.file_name })
    fail(error)
    return data!.signedUrl
  },
}))
