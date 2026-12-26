import { create } from 'zustand'
import { useMemo } from 'react'
import { useAuthStore, useProjectContextStore } from '../platform'
import type { Activity, Crossing, PlanParams, DocMeta, LandProjectData, LandRole, Owner, Parcel, Person, Plot, ProjectOption, ReviewAction, RoleSuggestion, RouteInfo, Stage, StageKey, TransferTarget } from '../types'
import { DEFAULT_SETTINGS } from '../types'
import type { ActivityInput, DocInput, LandRepo, OwnerInput, ParcelDraft, ParcelFields, PlotInput, CrossingInput, PaymentInput } from '../repo/types'
import { canEditData, canWorkSteps } from '../lib/approval'
import { buildDemo } from '../repo/demoSeed'
import { addDays, todayIso } from '../lib/dates'
import { isStarted, makeStages, orderOf, setStageWeightOverrides, setStepDayOverrides } from '../lib/workflow'
import { applyPlan, buildSchedule, candidatesOf, startOf } from '../lib/autoplan'
import { nextDeadline } from '../lib/legal'
import { withLedger } from '../lib/ledger'
import { heirOf } from '../lib/extent'
import { faNum } from '../lib/fa'
import { crossingState } from '../lib/facilities'
import { benchmarkFor, priceAllowed } from '../lib/pricing'
import { analyze, buildActions, computeKpis, criticalConstraints, lengthByStatus, type Analysis } from '../lib/kpis'

export type ColorMode = 'status' | 'criticality' | 'ownership' | 'stage'
export type TabKey = 'mytasks' | 'tower' | 'map' | 'parcels' | 'stations' | 'crossings' | 'plan' | 'schedule' | 'fronts' | 'reports' | 'finance' | 'actions' | 'settings'

interface LandState {
  repo: LandRepo | null
  projects: ProjectOption[]
  projectId: string | null
  data: LandProjectData | null
  loading: boolean
  /** Last operation error (Persian), shown as a toast/banner. */
  error: string | null
  tab: TabKey
  selectedId: string | null
  selectedCrossingId: string | null
  colorMode: ColorMode
  today: string

  init: (repo: LandRepo) => Promise<void>
  selectProject: (id: string) => Promise<void>
  reload: () => Promise<void>
  setTab: (t: TabKey) => void
  selectParcel: (id: string | null) => void
  selectCrossing: (id: string | null) => void
  saveCrossing: (c: CrossingInput) => Promise<void>
  deleteCrossing: (id: string) => Promise<void>
  transferCrossing: (id: string, target: 'issue' | 'risk', params?: Record<string, unknown>) => Promise<boolean>
  savePayment: (p: PaymentInput) => Promise<void>
  /** Gives payments that lost their parcel (or never had one) to a parcel. */
  linkPayments: (ids: string[], parcelId: string) => Promise<boolean>
  /** Voids a recorded payment with a written reason (project manager / executive); payments are never deleted. */
  voidPayment: (id: string, reason: string) => Promise<boolean>
  /** Land roles the project team's positions suggest, and applying them to people without a role. */
  roleSuggestions: () => Promise<RoleSuggestion[]>
  applyRoleSuggestions: () => Promise<number>
  /** The project's land-acquisition budget (rial); asked for at the start of the project. */
  saveBudget: (amount: number | null, note: string) => Promise<void>
  /**
   * Records area and unit price. An unusual price (outside half..double of the expected one) is refused unless the project
   * manager approved exactly that price as an exception — the result tells the screen to ask for one.
   */
  setLandPrice: (parcelId: string, areaM2: number | null, unit: number | null) => Promise<'saved' | 'needs_exception' | 'refused'>
  requestPriceException: (parcelId: string, unit: number, reason: string) => Promise<boolean>
  decidePriceException: (parcelId: string, approve: boolean, note: string) => Promise<void>
  setColorMode: (m: ColorMode) => void
  clearError: () => void
  /** Approval chain (contractor -> consultant -> employer legal -> project manager). */
  review: (parcelId: string, action: ReviewAction, comment?: string) => Promise<boolean>
  savePlot: (parcelId: string, plot: PlotInput) => Promise<void>
  deletePlot: (parcelId: string, plotId: string) => Promise<void>
  people: Person[]
  loadPeople: () => Promise<void>
  setRole: (userId: string, role: LandRole | null) => Promise<void>

  saveRoute: (route: RouteInfo) => Promise<void>
  /** Cut the route into equal parcels of about `segmentKm`. */
  generateParcels: (segmentKm: number, replace: boolean) => Promise<void>
  /** Creates route parcels from explicit km ranges (manual mode); `replace` first removes the existing route parcels. */
  buildParcels: (ranges: { kmStart: number; kmEnd: number; title?: string }[], replace: boolean) => Promise<void>
  addParcel: (draft: ParcelDraft) => Promise<Parcel | null>
  updateParcel: (id: string, patch: Partial<ParcelFields>) => Promise<void>
  deleteParcel: (id: string) => Promise<void>
  /** Split one parcel at a km into two (stages and owners stay with the first part). */
  splitParcel: (id: string, atKm: number) => Promise<void>
  /**
   * Sets the planned start of a parcel (and optionally a hand-set duration) and writes a planned date for every remaining step
   * after it, one step after another at their typical durations.
   */
  planParcel: (parcelId: string, start: string | null, estDays?: number | null) => Promise<void>
  /** Generates the plan of every unreleased route parcel from one project start date. */
  planAll: (params: PlanParams) => Promise<number>
  setStage: (parcelId: string, key: StageKey, patch: Partial<Stage>) => Promise<void>
  /** Finish the current step (today) and start the next one. */
  advanceStage: (parcelId: string) => Promise<void>
  saveOwner: (parcelId: string, owner: OwnerInput) => Promise<void>
  deleteOwner: (parcelId: string, ownerId: string) => Promise<void>
  saveDoc: (parcelId: string, doc: DocInput) => Promise<void>
  deleteDoc: (parcelId: string, docId: string) => Promise<void>
  saveActivity: (a: ActivityInput) => Promise<void>
  deleteActivity: (id: string) => Promise<void>
  transfer: (parcelId: string, target: TransferTarget, params?: Record<string, unknown>) => Promise<boolean>
  loadDemo: () => Promise<void>
  clearDemo: () => Promise<void>
}

const msg = (e: unknown) => (e instanceof Error ? e.message : 'خطای ناشناخته')

/** The module may be mounted twice while its page settles; both ask for the same project, which is read once. */
let inFlight: { id: string; repo: LandRepo; p: Promise<LandProjectData> } | null = null
const loadOnce = (r: LandRepo, id: string) => {
  if (inFlight?.id === id && inFlight.repo === r) return inFlight.p
  const p = r.load(id).finally(() => { if (inFlight?.p === p) inFlight = null })
  inFlight = { id, repo: r, p }
  return p
}

export const useLandStore = create<LandState>()((set, get) => {
  const repo = () => {
    const r = get().repo
    if (!r) throw new Error('مخزن داده آماده نیست')
    return r
  }
  const patchData = (f: (d: LandProjectData) => LandProjectData) => set((s) => (s.data ? { data: f(s.data) } : s))
  /** Keeps parcels.next_deadline (what the header bell reads) equal to the nearest open legal deadline. */
  const syncDeadline = async (id: string) => {
    const raw = get().data?.parcels.find((x) => x.id === id)
    if (!raw) return
    const p = withLedger([raw], get().data?.payments ?? [])[0]
    const nd = nextDeadline(p, get().today)
    const date = nd?.date ?? null
    const label = nd?.label ?? ''
    if (p.nextDeadline === date && p.nextDeadlineLabel === label) return
    patchParcel(id, (x) => ({ ...x, nextDeadline: date, nextDeadlineLabel: label }))
    try {
      await get().repo?.updateParcel(id, { nextDeadline: date, nextDeadlineLabel: label })
    } catch {
      /* read-only users cannot persist the derived value; the screen is still right */
    }
  }
  const syncCrossing = async (id: string) => {
    const c = get().data?.crossings.find((x) => x.id === id)
    if (!c) return
    const nd = crossingState(c, get().data?.activities ?? [], get().today).next
    const date = nd?.date ?? null
    const label = nd?.label ?? ''
    if (c.nextDeadline === date && c.nextDeadlineLabel === label) return
    patchData((d) => ({ ...d, crossings: d.crossings.map((x) => (x.id === id ? { ...x, nextDeadline: date, nextDeadlineLabel: label } : x)) }))
    try {
      await get().repo?.saveCrossing(c.masterProjectId, { ...c, nextDeadline: date, nextDeadlineLabel: label })
    } catch {
      /* read-only users cannot persist the derived value */
    }
  }
  /**
   * Puts a new cut of the route in place of the old one: the new parcels are made first, the payments of each old parcel follow its
   * chainage to a new one, and only then do the old parcels go — so no recorded payment is ever left without its land.
   */
  const cutAgain = async (projectId: string, old: Parcel[], drafts: ParcelDraft[]) => {
    const paid = (get().data?.payments ?? []).filter((x) => old.some((p) => p.id === x.parcelId))
    if (paid.length && get().data?.caps && !get().data?.caps?.payments) throw new Error('برای قطعه‌های فعلی پرداخت ثبت شده است؛ ساخت دوباره و جابه‌جایی پرداخت‌ها با مدیر پروژه یا مجری طرح است.')
    const made = await repo().addParcels(projectId, drafts)
    const moves = new Map<string, string[]>()
    for (const x of paid) { const h = heirOf(old.find((p) => p.id === x.parcelId)!, made); if (h) moves.set(h.id, [...(moves.get(h.id) ?? []), x.id]) }
    for (const [to, ids] of moves) await repo().linkPayments(ids, to)
    for (const p of old) await repo().deleteParcel(p.id)
  }
  const crossingAllowed = (): boolean => {
    const st = get()
    const role = st.data?.myRole ?? null
    const isAdmin = !!useAuthStore.getState().profile?.isAdmin
    const ok = isAdmin || role === 'executive' || role === 'contractor' || !role
    if (!ok) set({ error: 'ورود و ویرایش اطلاعات عبورها فقط برای پیمانکار ممکن است؛ نقش شما بررسی و تأیید است.' })
    return ok
  }
  const patchParcel = (id: string, f: (p: Parcel) => Parcel) => patchData((d) => ({ ...d, parcels: d.parcels.map((p) => (p.id === id ? f(p) : p)) }))
  /** Data entry belongs to the contractor while a parcel is a draft (users without a project role keep the permission-based rule). */
  const allowed = (parcelId: string, onlyLegal = false): boolean => {
    const st = get()
    const p = st.data?.parcels.find((x) => x.id === parcelId)
    if (!p) return false
    const role = st.data?.myRole ?? null
    const isAdmin = !!useAuthStore.getState().profile?.isAdmin
    const ok = canEditData(p, role, isAdmin, st.data?.caps?.edit ?? true) || (onlyLegal && role === 'employer_legal')
    if (!ok) set({ error: p.approvalStatus !== 'draft' && !isReviewerRole(role) ? 'این قطعه برای بررسی ارسال یا تأیید شده و اطلاعاتش قفل است؛ برای اصلاح باید «برگشت برای اصلاح» یا «بازگشایی» شود.' : 'ورود و ویرایش اطلاعات با پیمانکار است و فقط پیش از ارسال برای بررسی ممکن است.' })
    return ok
  }
  /** Workflow steps, planning and payments keep moving after approval; reviewers stay out of them. */
  const stepsAllowed = (): boolean => {
    const st = get()
    const ok = canWorkSteps(st.data?.myRole ?? null, !!useAuthStore.getState().profile?.isAdmin, st.data?.caps?.edit ?? true)
    if (!ok) set({ error: 'نقش شما بررسی و تأیید است؛ پیشبرد مراحل و ثبت پرداخت با پیمانکار است.' })
    return ok
  }
  const isReviewerRole = (r: LandRole | null) => r === 'consultant' || r === 'employer_legal' || r === 'project_manager'
  /** Run a repo operation; on failure show the error and re-sync from the server so the screen never lies. */
  const run = async <T>(op: () => Promise<T>, fallback?: T): Promise<T | undefined> => {
    try {
      return await op()
    } catch (e) {
      set({ error: msg(e) })
      await get().reload().catch(() => undefined)
      return fallback
    }
  }

  return {
    repo: null,
    projects: [],
    projectId: null,
    data: null,
    loading: false,
    error: null,
    tab: 'tower',
    people: [],
    selectedId: null,
    selectedCrossingId: null,
    colorMode: 'status',
    today: todayIso(),

    init: async (r) => {
      set({ repo: r, loading: true, error: null })
      try {
        const projects = await r.listProjects()
        const ctx = useProjectContextStore.getState().projectId
        const pick = projects.find((p) => p.id === ctx)?.id ?? projects[0]?.id ?? null
        set({ projects, projectId: pick })
        if (pick) await get().selectProject(pick)
        else set({ loading: false })
      } catch (e) {
        set({ loading: false, error: msg(e) })
      }
    },

    selectProject: async (id) => {
      set({ projectId: id, loading: true, selectedId: null, error: null, today: todayIso() })
      useProjectContextStore.getState().setProject(id)
      try {
        const data = await loadOnce(repo(), id)
        if (get().projectId !== id) return // another project was chosen meanwhile
        set({ data, loading: false })
        void Promise.all(data.parcels.map((p) => syncDeadline(p.id)))
        void Promise.all(data.crossings.map((c) => syncCrossing(c.id)))
      } catch (e) {
        set({ loading: false, data: null, error: msg(e) })
      }
    },

    reload: async () => {
      const id = get().projectId
      if (!id) return
      const data = await repo().load(id)
      set({ data, today: todayIso() })
    },

    setTab: (tab) => set({ tab }),
    selectParcel: (selectedId) => set({ selectedId, selectedCrossingId: null }),
    selectCrossing: (selectedCrossingId) => set({ selectedCrossingId, selectedId: null }),
    setColorMode: (colorMode) => set({ colorMode }),

    savePayment: async (x) => {
      const pid = get().projectId
      if (!pid || (!x.isDemo && !stepsAllowed())) return
      await run(async () => {
        const saved = await repo().savePayment(pid, x)
        patchData((d) => ({ ...d, payments: (x.id ? d.payments.map((q) => (q.id === saved.id ? saved : q)) : [...d.payments, saved]).sort((a, b) => a.paidDate.localeCompare(b.paidDate)) }))
        if (saved.parcelId) void syncDeadline(saved.parcelId) // an owner paid in full may close the Article 9 clock
      })
    },
    linkPayments: async (ids, parcelId) => {
      const ok = await run(async () => {
        await repo().linkPayments(ids, parcelId)
        patchData((d) => ({ ...d, payments: d.payments.map((q) => (ids.includes(q.id) ? { ...q, parcelId } : q)) }))
        void syncDeadline(parcelId)
        return true
      })
      return !!ok
    },
    voidPayment: async (id, reason) => {
      const ok = await run(async () => {
        const pid = get().data?.payments.find((q) => q.id === id)?.parcelId
        await repo().voidPayment(id, reason.trim())
        patchData((d) => ({ ...d, payments: d.payments.filter((q) => q.id !== id) }))
        if (pid) void syncDeadline(pid)
        return true
      })
      return !!ok
    },
    roleSuggestions: async () => {
      const pid = get().projectId
      if (!pid) return []
      return (await run(() => repo().roleSuggestions(pid))) ?? []
    },
    applyRoleSuggestions: async () => {
      const pid = get().projectId
      if (!pid) return 0
      const n = await run(async () => {
        const k = await repo().applyRoleSuggestions(pid)
        await get().reload()
        return k
      })
      return n ?? 0
    },
    saveBudget: async (amount, note) => {
      const route = get().data?.route
      if (!route) return
      await get().saveRoute({ ...route, settings: { ...route.settings, budgetAmount: amount, budgetNote: note } })
    },

    setLandPrice: async (parcelId, areaM2, unit) => {
      const st = get()
      const p = st.data?.parcels.find((x) => x.id === parcelId)
      if (!p || !allowed(parcelId)) return 'refused'
      const area = areaM2 != null && areaM2 > 0 ? areaM2 : null
      const patch: Partial<ParcelFields> = { areaM2: area }
      if (unit != null && unit > 0 && area) {
        const bm = benchmarkFor(p, st.data!.parcels)
        if (!priceAllowed(unit, bm, p.priceException)) return 'needs_exception'
        patch.estCost = Math.round(unit * area)
      } else if (unit == null) {
        patch.estCost = null
      }
      patchParcel(parcelId, (x) => ({ ...x, ...patch }))
      await run(() => repo().updateParcel(parcelId, patch))
      return 'saved'
    },
    requestPriceException: async (parcelId, unit, reason) => {
      const p = get().data?.parcels.find((x) => x.id === parcelId)
      if (!p || !allowed(parcelId)) return false
      if (reason.trim().length < 15) {
        set({ error: 'برای درخواست استثنا، دلیل را با توضیح کافی (دست‌کم یک جمله) بنویسید.' })
        return false
      }
      const ex = { status: 'requested' as const, price: Math.round(unit), reason: reason.trim(), requestedBy: useAuthStore.getState().profile?.fullName ?? '', requestedAt: new Date().toISOString() }
      patchParcel(parcelId, (x) => ({ ...x, priceException: ex }))
      return (await run(async () => { await repo().updateParcel(parcelId, { priceException: ex }); return true })) ?? false
    },
    decidePriceException: async (parcelId, approve, note) => {
      const st = get()
      const p = st.data?.parcels.find((x) => x.id === parcelId)
      const role = st.data?.myRole ?? null
      const isAdmin = !!useAuthStore.getState().profile?.isAdmin
      if (!p?.priceException || p.priceException.status !== 'requested') return
      if (!(isAdmin || role === 'project_manager' || role === 'executive')) {
        set({ error: 'تصمیم دربارهٔ قیمت استثنایی با مدیر پروژه یا مجری طرح است.' })
        return
      }
      const ex = { ...p.priceException, status: approve ? ('approved' as const) : ('rejected' as const), decidedBy: useAuthStore.getState().profile?.fullName ?? '', decidedAt: new Date().toISOString(), decisionNote: note.trim() }
      const patch: Partial<ParcelFields> = { priceException: ex }
      if (approve && p.areaM2) patch.estCost = Math.round(ex.price * p.areaM2)
      patchParcel(parcelId, (x) => ({ ...x, ...patch }))
      await run(() => repo().updateParcel(parcelId, patch))
    },
    clearError: () => set({ error: null }),

    saveRoute: async (route) => {
      await run(async () => {
        await repo().saveRoute(route)
        patchData((d) => ({ ...d, route }))
      })
    },

    generateParcels: async (segmentKm, replace) => {
      const { data, projectId } = get()
      if (!data?.route || !projectId) return
      const route = data.route
      await run(async () => {
        const routeParcels = data.parcels.filter((p) => p.kind !== 'station')
        if (!replace && routeParcels.length) throw new Error('قطعه‌ای از قبل وجود دارد؛ برای ساخت دوباره گزینهٔ جایگزینی را بزنید')
        const drafts: ParcelDraft[] = []
        const end = route.startKm + route.totalKm
        let km = route.startKm
        let i = 1
        while (km < end - 1e-6) {
          const next = Math.min(+(km + segmentKm).toFixed(3), end)
          drafts.push({ code: `LP-${String(i).padStart(3, '0')}`, title: '', kmStart: +km.toFixed(3), kmEnd: next, landType: 'unknown', ownershipClass: 'unknown', landUse: '', ownerCountEst: 0, ownerKnown: false, custodian: '', disputeProbability: 0, complexity: 1, estDurationDays: null, flags: {}, acquisitionRoute: 'normal', areaM2: null, estCost: null, notes: '', stages: makeStages() })
          km = next
          i++
        }
        await cutAgain(projectId, replace ? routeParcels : [], drafts)
        await get().reload()
      })
    },

    buildParcels: async (ranges, replace) => {
      const { data, projectId } = get()
      if (!data?.route || !projectId) return
      await run(async () => {
        const routeParcels = data.parcels.filter((p) => p.kind !== 'station')
        const used = new Set(replace ? [] : routeParcels.map((p) => p.code))
        let i = 1
        const code = () => { let c: string; do c = `LP-${String(i++).padStart(3, '0')}` ; while (used.has(c)); used.add(c); return c }
        const drafts: ParcelDraft[] = [...ranges].sort((a, b) => a.kmStart - b.kmStart).map((r) => ({ code: code(), title: r.title ?? '', kmStart: +r.kmStart.toFixed(3), kmEnd: +r.kmEnd.toFixed(3), landType: 'unknown', ownershipClass: 'unknown', landUse: '', ownerCountEst: 0, ownerKnown: false, custodian: '', disputeProbability: 0, complexity: 1, estDurationDays: null, flags: {}, acquisitionRoute: 'normal', areaM2: null, estCost: null, notes: '', stages: makeStages() }))
        await cutAgain(projectId, replace ? routeParcels : [], drafts)
        await get().reload()
      })
    },

    addParcel: async (draft) => {
      const pid = get().projectId
      if (!pid) return null
      const made = await run(async () => {
        const [p] = await repo().addParcels(pid, [draft])
        patchData((d) => ({ ...d, parcels: [...d.parcels, p].sort((a, b) => a.kmStart - b.kmStart) }))
        return p
      })
      return made ?? null
    },

    updateParcel: async (id, patch) => {
      const keys = Object.keys(patch)
      const planning = keys.every((k) => k === 'planStart' || k === 'estDurationDays')
      if (planning ? !stepsAllowed() : !allowed(id, keys.every((k) => k === 'legal'))) return
      patchParcel(id, (p) => ({ ...p, ...patch }))
      await run(() => repo().updateParcel(id, patch))
      await syncDeadline(id)
    },

    deleteParcel: async (id) => {
      const caps = get().data?.caps
      if (caps && !caps.delete && !get().data?.parcels.find((x) => x.id === id)?.isDemo) {
        set({ error: 'حذف قطعه به مجوز «حذف» در ماژول تملک نیاز دارد.' })
        return
      }
      if (!allowed(id)) return
      const paid = (get().data?.payments ?? []).filter((x) => x.parcelId === id).length
      if (paid) {
        set({ error: `برای این قطعه ${faNum(paid)} پرداخت ثبت شده است. پیش از حذف، پرداخت‌ها را در «مالی و بودجه» ابطال کنید.` })
        return
      }
      await run(async () => {
        await repo().deleteParcel(id)
        patchData((d) => ({ ...d, parcels: d.parcels.filter((p) => p.id !== id) }))
        if (get().selectedId === id) set({ selectedId: null })
      })
    },

    splitParcel: async (id, atKm) => {
      if (!allowed(id)) return
      const p = get().data?.parcels.find((x) => x.id === id)
      if (!p || atKm <= p.kmStart + 0.01 || atKm >= p.kmEnd - 0.01) {
        set({ error: 'نقطهٔ برش باید داخل بازهٔ قطعه باشد' })
        return
      }
      await run(async () => {
        const { id: _i, stages: _s, owners: _o, docs: _d, plots: _pl, approvalStatus: _a, approvalNote: _an, riskId: _r, issueId: _is, scheduleWarningId: _w, masterProjectId: _m, isDemo, ...fields } = p
        void _i; void _s; void _o; void _d; void _pl; void _a; void _an; void _r; void _is; void _w; void _m
        await repo().updateParcel(id, { kmEnd: atKm })
        await repo().addParcels(p.masterProjectId, [{ ...fields, code: `${p.code}-B`, kmStart: atKm, kmEnd: p.kmEnd, isDemo, stages: makeStages() }])
        await get().reload()
      })
    },

    planParcel: async (parcelId, start, estDays) => {
      const p = get().data?.parcels.find((x) => x.id === parcelId)
      if (!p || !stepsAllowed()) return
      setStepDayOverrides(get().data?.route?.settings.stepDays); setStageWeightOverrides(get().data?.route?.settings.stageWeights)
      const patch: Partial<ParcelFields> = { planStart: start }
      if (estDays !== undefined) patch.estDurationDays = estDays
      const base: Parcel = { ...p, ...patch } as Parcel
      const stages = start ? applyPlan(base, start, isStarted(p) ? get().today : undefined) : p.stages
      const changed = stages.filter((s, i) => s.plannedDate !== p.stages[i].plannedDate)
      patchParcel(parcelId, (x) => ({ ...x, ...patch, stages }))
      await run(async () => {
        await repo().updateParcel(parcelId, patch)
        if (changed.length) await repo().saveStages(changed.map((stage) => ({ parcelId, stage })))
      })
      await syncDeadline(parcelId)
    },

    planAll: async (params) => {
      const st = get()
      const data = st.data
      if (!data?.route) return 0
      setStepDayOverrides(data.route.settings.stepDays); setStageWeightOverrides(data.route.settings.stageWeights)
      const settings = { ...DEFAULT_SETTINGS, ...data.route.settings }
      const routeParcels = data.parcels.filter((p) => p.kind !== 'station')
      const rows = analyze(routeParcels, data.activities, st.today, settings).filter((a) => !a.released && !(params.onlyNew && a.parcel.planStart))
      const plan = buildSchedule(params, candidatesOf(rows))
      const edits: { p: Parcel; start: string; est: number | null; stages: Stage[] }[] = []
      for (const a of rows) {
        const p = a.parcel
        const started = isStarted(p)
        const start = started ? (p.planStart ?? startOf(p) ?? params.start) : (plan.starts.get(p.id) ?? params.start)
        const est = started ? p.estDurationDays : (plan.days.get(p.id) ?? p.estDurationDays)
        edits.push({ p, start, est, stages: applyPlan({ ...p, estDurationDays: est }, start, started ? st.today : undefined) })
      }
      if (edits.length === 0) return 0
      const byId = new Map(edits.map((e) => [e.p.id, e]))
      patchData((d) => ({ ...d, route: d.route ? { ...d.route, settings: { ...d.route.settings, planParams: params } } : d.route, parcels: d.parcels.map((x) => (byId.has(x.id) ? { ...x, planStart: byId.get(x.id)!.start, estDurationDays: byId.get(x.id)!.est, stages: byId.get(x.id)!.stages } : x)) }))
      await run(async () => {
        for (const e of edits) await repo().updateParcel(e.p.id, { planStart: e.start, estDurationDays: e.est })
        await repo().saveStages(edits.flatMap((e) => e.stages.filter((s, i) => s.plannedDate !== e.p.stages[i].plannedDate).map((stage) => ({ parcelId: e.p.id, stage }))))
        const route = get().data?.route
        if (route) await repo().saveRoute(route)
      })
      for (const e of edits) await syncDeadline(e.p.id)
      return edits.length
    },

    setStage: async (parcelId, key, patch) => {
      if (!stepsAllowed()) return
      const p = get().data?.parcels.find((x) => x.id === parcelId)
      const cur = p?.stages.find((s) => s.key === key)
      if (!p || !cur) return
      const next: Stage = { ...cur, ...patch }
      // finishing a step stamps today as its actual date unless one was typed
      if (next.status === 'done' && !next.actualDate) next.actualDate = get().today
      if (next.status !== 'done') next.actualDate = patch.actualDate ?? (patch.status ? null : next.actualDate)
      patchParcel(parcelId, (x) => ({ ...x, stages: x.stages.map((s) => (s.key === key ? next : s)) }))
      await run(() => repo().saveStage(parcelId, next))
      // a generated plan follows reality: when a step really ends, the dates of the remaining steps move with it
      const after = get().data?.parcels.find((x) => x.id === parcelId)
      if (after?.planStart && next.status === 'done') {
        setStepDayOverrides(get().data?.route?.settings.stepDays); setStageWeightOverrides(get().data?.route?.settings.stageWeights)
        const stages = applyPlan(after, after.planStart, get().today)
        const changed = stages.filter((s, i) => s.plannedDate !== after.stages[i].plannedDate)
        if (changed.length) {
          patchParcel(parcelId, (x) => ({ ...x, stages }))
          await run(() => repo().saveStages(changed.map((stage) => ({ parcelId, stage }))))
        }
      }
      await syncDeadline(parcelId)
    },

    advanceStage: async (parcelId) => {
      const p = get().data?.parcels.find((x) => x.id === parcelId)
      if (!p) return
      const order = orderOf(p)
      const idx = order.findIndex((k) => {
        const s = p.stages.find((x) => x.key === k)
        return s && s.status !== 'done' && s.status !== 'skipped'
      })
      if (idx < 0) return
      await get().setStage(parcelId, order[idx], { status: 'done' })
      const nextKey = order[idx + 1]
      if (nextKey) {
        const days = 14
        await get().setStage(parcelId, nextKey, { status: 'in_progress', plannedDate: p.stages.find((s) => s.key === nextKey)?.plannedDate ?? addDays(get().today, days) })
      }
    },

    saveOwner: async (parcelId, owner) => {
      if (!allowed(parcelId)) return
      await run(async () => {
        const saved: Owner = await repo().saveOwner(parcelId, owner)
        patchParcel(parcelId, (p) => ({ ...p, owners: owner.id ? p.owners.map((o) => (o.id === saved.id ? saved : o)) : [...p.owners, saved] }))
      })
    },
    deleteOwner: async (parcelId, ownerId) => {
      if (!allowed(parcelId)) return
      patchParcel(parcelId, (p) => ({ ...p, owners: p.owners.filter((o) => o.id !== ownerId) }))
      await run(() => repo().deleteOwner(ownerId))
    },
    saveDoc: async (parcelId, doc) => {
      if (!allowed(parcelId)) return
      await run(async () => {
        const saved: DocMeta = await repo().saveDoc(parcelId, doc)
        patchParcel(parcelId, (p) => ({ ...p, docs: doc.id ? p.docs.map((d) => (d.id === saved.id ? saved : d)) : [...p.docs, saved] }))
      })
    },
    deleteDoc: async (parcelId, docId) => {
      if (!allowed(parcelId)) return
      patchParcel(parcelId, (p) => ({ ...p, docs: p.docs.filter((d) => d.id !== docId) }))
      await run(() => repo().deleteDoc(docId))
    },

    saveCrossing: async (c) => {
      const pid = get().projectId
      if (!pid || !crossingAllowed()) return
      await run(async () => {
        const saved: Crossing = await repo().saveCrossing(pid, c)
        patchData((d) => ({ ...d, crossings: (c.id ? d.crossings.map((x) => (x.id === saved.id ? saved : x)) : [...d.crossings, saved]).sort((a, b) => a.km - b.km) }))
        await syncCrossing(saved.id)
      })
    },
    deleteCrossing: async (id) => {
      if (!crossingAllowed()) return
      patchData((d) => ({ ...d, crossings: d.crossings.filter((x) => x.id !== id) }))
      if (get().selectedCrossingId === id) set({ selectedCrossingId: null })
      await run(() => repo().deleteCrossing(id))
    },
    transferCrossing: async (id, target, params) => {
      const ok = await run(async () => {
        await repo().transferCrossing(id, target, params)
        await get().reload()
        return true
      })
      return !!ok
    },
    savePlot: async (parcelId, plot) => {
      if (!allowed(parcelId)) return
      await run(async () => {
        const saved: Plot = await repo().savePlot(parcelId, plot)
        patchParcel(parcelId, (p) => ({ ...p, plots: plot.id ? p.plots.map((x) => (x.id === saved.id ? saved : x)) : [...p.plots, saved] }))
      })
    },
    deletePlot: async (parcelId, plotId) => {
      if (!allowed(parcelId)) return
      patchParcel(parcelId, (p) => ({ ...p, plots: p.plots.filter((x) => x.id !== plotId) }))
      await run(() => repo().deletePlot(plotId))
    },
    review: async (parcelId, action, comment = '') => {
      const ok = await run(async () => {
        await repo().review(parcelId, action, comment)
        await get().reload()
        return true
      })
      return !!ok
    },
    loadPeople: async () => {
      const people = await run(() => repo().listPeople())
      if (people) set({ people })
    },
    setRole: async (userId, role) => {
      const pid = get().projectId
      if (!pid) return
      await run(async () => {
        await repo().setRole(pid, userId, role)
        await get().reload()
      })
    },
    saveActivity: async (a) => {
      const pid = get().projectId
      if (!pid) return
      await run(async () => {
        const saved: Activity = await repo().saveActivity(pid, a)
        patchData((d) => ({ ...d, activities: (a.id ? d.activities.map((x) => (x.id === saved.id ? saved : x)) : [...d.activities, saved]).sort((x, y) => x.sequence - y.sequence) }))
      })
    },
    deleteActivity: async (id) => {
      patchData((d) => ({ ...d, activities: d.activities.filter((a) => a.id !== id) }))
      await run(() => repo().deleteActivity(id))
    },

    transfer: async (parcelId, target, params) => {
      const ok = await run(async () => {
        await repo().transfer(parcelId, target, params)
        await get().reload()
        return true
      })
      return !!ok
    },

    loadDemo: async () => {
      const pid = get().projectId
      if (!pid) return
      set({ loading: true })
      await run(async () => {
        await repo().replaceDemo(pid, buildDemo(pid, todayIso()))
        await get().reload()
      })
      set({ loading: false })
    },
    clearDemo: async () => {
      const pid = get().projectId
      if (!pid) return
      await run(async () => {
        await repo().clearDemo(pid)
        await get().reload()
      })
    },
  }
})

// ------------------------------------------------------------------------------------------------ derived data

export interface LandAnalysis {
  /** Route parcels only (km stretches). Stations are in `stations`; `byId` has both. */
  rows: Analysis[]
  stations: Analysis[]
  crossings: { c: Crossing; st: ReturnType<typeof crossingState> }[]
  byId: Map<string, Analysis>
  kpis: ReturnType<typeof computeKpis>
  lengths: ReturnType<typeof lengthByStatus>
  constraints: Analysis[]
  actions: ReturnType<typeof buildActions>
}

/** Every derived figure the screens need, recomputed only when the project data or the day changes. */
export function useLandAnalysis(): LandAnalysis & { settings: typeof DEFAULT_SETTINGS; today: string } {
  const data = useLandStore((s) => s.data)
  const today = useLandStore((s) => s.today)
  return useMemo(() => {
    const settings = { ...DEFAULT_SETTINGS, ...(data?.route?.settings ?? {}) }
    setStepDayOverrides(settings.stepDays); setStageWeightOverrides(settings.stageWeights)
    const all = analyze(withLedger(data?.parcels ?? [], data?.payments ?? []), data?.activities ?? [], today, settings)
    const rows = all.filter((r) => r.parcel.kind !== 'station')
    const stations = all.filter((r) => r.parcel.kind === 'station')
    const crossings = (data?.crossings ?? []).map((c) => ({ c, st: crossingState(c, data?.activities ?? [], today) }))
    return {
      rows,
      stations,
      crossings,
      byId: new Map(all.map((r) => [r.parcel.id, r])),
      kpis: computeKpis(rows, data?.route?.totalKm ?? 0, today, settings),
      lengths: lengthByStatus(rows),
      constraints: criticalConstraints(all),
      actions: buildActions(all, today, settings),
      settings,
      today,
    }
  }, [data, today])
}
