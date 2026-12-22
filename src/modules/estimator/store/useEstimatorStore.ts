import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { friendlyErrorMessage } from '../../../lib/friendlyError'
import { useSystemStore } from '../../../store/useSystemStore'
import type { EstAssumptions, EstBenchmark, EstBenchmarkDraft, EstEstimateRecord, EstFullInputs, EstProject, EstProjectDraft, EstResults } from '../types'
import {
  estAssumptionsFromRow, estBenchmarkFromRow, estEstimateFromRow, estProjectFromRow,
  type EstAssumptionsRow, type EstBenchmarkRow, type EstEstimateRow, type EstProjectRow,
} from '../lib/estimatorData'

export interface EstProjectSummary { latestEur: number; latestRial: number; latestAt: string; versions: number }

function reportError(action: string, error: { message: string } | null): boolean {
  if (!error) return false
  useSystemStore.getState().setStorageError(`خطا در ${action}: ${friendlyErrorMessage(error)}`)
  return true
}

interface EstimatorStoreState {
  projects: EstProject[]
  currentProjectId: string | null
  currentProject: EstProject | null
  estimates: EstEstimateRecord[]
  /** latest saved total and version count per project, for the project list */
  summaries: Record<string, EstProjectSummary>
  benchmarks: EstBenchmark[]
  loadingBenchmarks: boolean
  fetchBenchmarks: () => Promise<void>
  saveBenchmark: (draft: EstBenchmarkDraft & { costEur: number }, id?: string) => Promise<boolean>
  deleteBenchmark: (id: string) => Promise<void>
  assumptions: EstAssumptions | null
  loadingProjects: boolean
  loadingEstimates: boolean
  loadingAssumptions: boolean
  saving: boolean
  savingAssumptions: boolean

  fetchAssumptions: () => Promise<void>
  saveAssumptions: (a: EstAssumptions) => Promise<boolean>
  fetchProjects: () => Promise<void>
  fetchSummaries: () => Promise<void>
  createProject: (draft: EstProjectDraft) => Promise<string | null>
  selectProject: (id: string | null) => Promise<void>
  deleteProject: (id: string) => Promise<void>
  /** change a project in place (scope, composition, basis, feasibility); the screen updates at once, the row is saved after */
  updateProject: (id: string, patch: Partial<EstProject>) => Promise<boolean>
  fetchEstimates: (projectId: string) => Promise<void>
  saveEstimate: (args: {
    projectId: string
    label: string
    inputs: EstFullInputs
    results: EstResults
    fxEurPerUsd: number
    fxRialPerUsd: number
    grandTotalEur: number
    grandTotalRial: number
  }) => Promise<void>
  deleteEstimate: (id: string, projectId: string) => Promise<void>
}

const pending = new Map<string, Record<string, unknown>>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

export const useEstimatorStore = create<EstimatorStoreState>()((set, get) => ({
  projects: [],
  currentProjectId: null,
  currentProject: null,
  estimates: [],
  summaries: {},
  benchmarks: [],
  loadingBenchmarks: false,

  fetchBenchmarks: async () => {
    set({ loadingBenchmarks: true })
    const { data, error } = await supabase.from('est_benchmarks').select('*').order('cost_year', { ascending: false })
    set({ loadingBenchmarks: false })
    if (reportError('بارگذاری کتابخانهٔ پروژه‌های مرجع', error)) return
    set({ benchmarks: ((data ?? []) as EstBenchmarkRow[]).map(estBenchmarkFromRow) })
  },

  saveBenchmark: async (d, id) => {
    const row = {
      name: d.name, location: d.location, kind: d.kind, setting: d.setting, terrain: d.terrain,
      length_km: d.lengthKm, diameter_in: d.diameterIn, has_compressor: d.hasCompressor, cost_year: d.costYear,
      amount: d.amount, currency: d.currency, fx_rial_per_eur: d.fxRialPerEur, fx_eur_per_usd: d.fxEurPerUsd,
      cost_eur: d.costEur, notes: d.notes, use_in_estimates: d.useInEstimates,
    }
    const { error } = id ? await supabase.from('est_benchmarks').update(row).eq('id', id) : await supabase.from('est_benchmarks').insert(row)
    if (reportError('ذخیرهٔ پروژهٔ مرجع', error)) return false
    await get().fetchBenchmarks()
    return true
  },

  deleteBenchmark: async (id) => {
    const { error } = await supabase.from('est_benchmarks').delete().eq('id', id)
    if (reportError('حذف پروژهٔ مرجع', error)) return
    set({ benchmarks: get().benchmarks.filter((b) => b.id !== id) })
  },
  assumptions: null,
  loadingProjects: true,
  loadingEstimates: false,
  loadingAssumptions: true,
  saving: false,
  savingAssumptions: false,

  fetchAssumptions: async () => {
    set({ loadingAssumptions: true })
    const { data, error } = await supabase.from('est_assumptions').select('overhead, lifecycle, specs').eq('id', true).maybeSingle()
    if (reportError('بارگذاری مبانی محاسبات', error)) {
      set({ loadingAssumptions: false })
      return
    }
    set({ assumptions: data ? estAssumptionsFromRow(data as EstAssumptionsRow) : null, loadingAssumptions: false })
  },

  saveAssumptions: async (a) => {
    set({ savingAssumptions: true })
    const { error } = await supabase.from('est_assumptions').upsert({ id: true, overhead: a.overhead, lifecycle: a.lifecycle, specs: a.specs })
    set({ savingAssumptions: false })
    if (reportError('ذخیره مبانی محاسبات', error)) return false
    set({ assumptions: a })
    return true
  },

  fetchSummaries: async () => {
    const { data, error } = await supabase.from('est_estimates').select('project_id, grand_total_eur, grand_total_rial, created_at').order('created_at', { ascending: false })
    if (reportError('بارگذاری خلاصهٔ برآوردها', error)) return
    const out: Record<string, EstProjectSummary> = {}
    for (const r of (data ?? []) as { project_id: string; grand_total_eur: number; grand_total_rial: number; created_at: string }[]) {
      const cur = out[r.project_id]
      if (cur) cur.versions++
      else out[r.project_id] = { latestEur: Number(r.grand_total_eur), latestRial: Number(r.grand_total_rial), latestAt: r.created_at, versions: 1 }
    }
    set({ summaries: out })
  },

  fetchProjects: async () => {
    set({ loadingProjects: true })
    const { data, error } = await supabase.from('est_projects').select('*').order('created_at', { ascending: false })
    if (reportError('بارگذاری پروژه‌ها', error)) {
      set({ loadingProjects: false })
      return
    }
    set({ projects: ((data ?? []) as EstProjectRow[]).map(estProjectFromRow), loadingProjects: false })
  },

  createProject: async (draft) => {
    const { data, error } = await supabase
      .from('est_projects')
      .insert({
        name: draft.name,
        has_onshore: draft.hasOnshore,
        has_offshore: draft.hasOffshore,
        has_compressor_station: draft.hasCompressorStation,
        tie_in_count: draft.tieInCount,
        has_telecom_scada: draft.hasTelecomScada,
        has_pipeline: draft.hasPipeline ?? true,
        description: draft.description ?? null,
        components: draft.components ?? [],
        plan_inputs: draft.planInputs ?? null,
        fin: draft.fin ?? null,
      })
      .select('*')
      .single()
    if (error || !data) {
      reportError('ایجاد پروژه', error ?? { message: 'خطای نامشخص' })
      return null
    }
    await get().fetchProjects()
    const project = estProjectFromRow(data as EstProjectRow)
    await get().selectProject(project.id)
    return project.id
  },

  selectProject: async (id) => {
    if (!id) {
      set({ currentProjectId: null, currentProject: null, estimates: [] })
      return
    }
    const project = get().projects.find((p) => p.id === id) ?? null
    set({ currentProjectId: id, currentProject: project })
    await get().fetchEstimates(id)
  },

  updateProject: async (id, patch) => {
    const apply = (p: EstProject) => (p.id === id ? { ...p, ...patch } : p)
    set((st) => ({ projects: st.projects.map(apply), currentProject: st.currentProject ? apply(st.currentProject) : st.currentProject }))
    const row: Record<string, unknown> = {}
    const map: [keyof EstProject, string][] = [['name', 'name'], ['hasOnshore', 'has_onshore'], ['hasOffshore', 'has_offshore'],
      ['hasCompressorStation', 'has_compressor_station'], ['tieInCount', 'tie_in_count'], ['hasTelecomScada', 'has_telecom_scada'],
      ['hasPipeline', 'has_pipeline'], ['description', 'description'], ['components', 'components'], ['planInputs', 'plan_inputs'],
      ['fin', 'fin'], ['planTotalUsd', 'plan_total_usd']]
    for (const [k, col] of map) if (k in patch) row[col] = patch[k]
    if (!Object.keys(row).length) return true
    // typing in a plan changes it many times a second: gather the changes and write once after a short pause
    pending.set(id, { ...(pending.get(id) ?? {}), ...row })
    clearTimeout(timers.get(id))
    return new Promise<boolean>((resolve) => {
      timers.set(id, setTimeout(async () => {
        const body = pending.get(id); pending.delete(id); timers.delete(id)
        if (!body) return resolve(true)
        const { error } = await supabase.from('est_projects').update(body).eq('id', id)
        if (error) { reportError('ذخیرهٔ پروژه', error); return resolve(false) }
        resolve(true)
      }, 700))
    })
  },

  deleteProject: async (id) => {
    const { error } = await supabase.from('est_projects').delete().eq('id', id)
    if (reportError('حذف پروژه', error)) return
    if (get().currentProjectId === id) set({ currentProjectId: null, currentProject: null, estimates: [] })
    await get().fetchProjects()
  },

  fetchEstimates: async (projectId) => {
    set({ loadingEstimates: true })
    const { data, error } = await supabase
      .from('est_estimates')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
    if (reportError('بارگذاری تاریخچه محاسبات', error)) {
      set({ loadingEstimates: false })
      return
    }
    set({ estimates: ((data ?? []) as EstEstimateRow[]).map(estEstimateFromRow), loadingEstimates: false })
  },

  saveEstimate: async ({ projectId, label, inputs, results, fxRialPerUsd, grandTotalEur, grandTotalRial }) => {
    set({ saving: true })
    const { error } = await supabase.from('est_estimates').insert({
      project_id: projectId,
      label,
      inputs,
      results,
      fx_rial_per_usd: fxRialPerUsd,
      grand_total_eur: grandTotalEur,
      grand_total_rial: grandTotalRial,
    })
    set({ saving: false })
    if (reportError('ذخیره محاسبه در تاریخچه', error)) return
    await get().fetchEstimates(projectId)
    void get().fetchSummaries()
  },

  deleteEstimate: async (id, projectId) => {
    const { error } = await supabase.from('est_estimates').delete().eq('id', id)
    if (reportError('حذف رکورد تاریخچه', error)) return
    await get().fetchEstimates(projectId)
    void get().fetchSummaries()
  },
}))
