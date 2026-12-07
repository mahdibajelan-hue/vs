import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { cleanCoords, routeLength, sha256Hex, turningPoints, type Coord, type QcFinding, type RouteFormat, type TurnPoint } from '../lib/routeCore'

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
export interface RplFile { id: string; project_id: string; storage_path: string; file_name: string; format: RouteFormat; sha256: string; size_bytes: number; uploaded_at: string }
export interface RplConstraint { id: string; project_id: string; kind: 'waypoint' | 'no_go'; name: string; geometry: { type: string; coordinates: unknown }; note: string; removed_at: string | null }
export interface RplProfile {
  id: string; version_id: string; source: 'file' | 'open-meteo' | 'copernicus'; source_label: string
  resolution_m: number | null; step_m: number; points: [number, number, number, number][]
  stats: Record<string, unknown>; created_at: string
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
  load: () => Promise<void>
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
      set({ perm: { view, create: cr, edit: ed, export: ex }, projects, routes, versions, files, constraints, profiles, loaded: true })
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

  fileUrl: async (f) => {
    const { data, error } = await supabase.storage.from('rpl-files').createSignedUrl(f.storage_path, 300, { download: f.file_name })
    fail(error)
    return data!.signedUrl
  },
}))
