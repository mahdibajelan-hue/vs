import { supabase } from '../platform'
import type { Activity, ApprovalEntry, ApprovalStatus, Crossing, DocMeta, Payment, LandCaps, LandEvent, LandProjectData, LinkedStatus, Owner, Parcel, Plot, RouteInfo, Stage, TransferTarget } from '../types'
import { DEFAULT_SETTINGS } from '../types'
import { makeStages, STAGE_ORDER } from '../lib/workflow'
import type { ActivityInput, DemoBundle, DocInput, LandRepo, OwnerInput, ParcelDraft, ParcelFields, PlotInput, CrossingInput, PaymentInput } from './types'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function fail(e: { message?: string; code?: string }): never {
  const m = e.message ?? ''
  const map: Record<string, string> = {
    already_transferred: 'این قطعه قبلاً منتقل شده است',
    no_risk_mapping: 'برای این پروژه نگاشت تأییدشدهٔ مدیریت ریسک تعریف نشده است',
    no_issue_mapping: 'برای این پروژه نگاشت تأییدشدهٔ مدیریت موانع و اقدامات تعریف نشده است',
    not_allowed: 'شما اجازهٔ این عملیات را ندارید',
    comment_required: 'برای برگشت‌دادن، توضیح لازم است',
    parcel_locked: 'این قطعه برای بررسی ارسال یا تأیید شده و قفل است؛ برای اصلاح باید «برگشت برای اصلاح» یا «بازگشایی» شود',
    reviewer_read_only: 'نقش شما بررسی و تأیید است؛ ورود و اصلاح اطلاعات با پیمانکار است',
    delete_not_allowed: 'حذف به مجوز «حذف» در ماژول تملک نیاز دارد',
    price_decision_not_allowed: 'تصمیم دربارهٔ قیمت استثنایی با مدیر پروژه یا مجری طرح است',
    reason_required: 'دلیل ابطال را بنویسید (دست‌کم چند کلمه)',
    not_found_or_already_voided: 'این پرداخت قبلاً ابطال شده است',
  }
  const key = Object.keys(map).find((k) => m.includes(k))
  throw new Error(key ? map[key] : e.code === '42501' ? 'شما اجازهٔ این عملیات را ندارید' : m || 'خطای ناشناخته')
}
const chk = <T extends { error: { message?: string; code?: string } | null }>(r: T): T => {
  if (r.error) fail(r.error)
  return r
}
const uid = () => crypto.randomUUID()
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

// ------------------------------------------------------------------------------------------------ mappers
const parcelRow = (f: Partial<ParcelFields>): Row => {
  const m: Record<string, string> = { code: 'code', title: 'title', kmStart: 'km_start', kmEnd: 'km_end', landType: 'land_type', ownershipClass: 'ownership_class', landUse: 'land_use', ownerCountEst: 'owner_count_est', ownerKnown: 'owner_known', custodian: 'custodian', disputeProbability: 'dispute_probability', complexity: 'complexity', estDurationDays: 'est_duration_days', flags: 'flags', acquisitionRoute: 'acquisition_route', areaM2: 'area_m2', estCost: 'est_cost', notes: 'notes', kind: 'kind', stationType: 'station_type', siteLon: 'site_lon', siteLat: 'site_lat', legal: 'legal', nextDeadline: 'next_deadline', nextDeadlineLabel: 'next_deadline_label', priceException: 'price_exception', planStart: 'plan_start' }
  const out: Row = {}
  // undefined must never become an explicit NULL (PostgREST bulk inserts fill keys missing from some rows with NULL)
  for (const [k, v] of Object.entries(f)) if (m[k] && v !== undefined) out[m[k]] = k === 'priceException' && v === null ? {} : v
  return out
}
const stageFromRow = (r: Row): Stage => ({ key: r.stage_key, status: r.status, responsible: r.responsible ?? '', plannedDate: r.planned_date, actualDate: r.actual_date, note: r.note ?? '' })
const stageRow = (parcelId: string, s: Stage): Row => ({ parcel_id: parcelId, stage_key: s.key, status: s.status, responsible: s.responsible, planned_date: s.plannedDate, actual_date: s.actualDate, note: s.note })
const ownerFromRow = (r: Row): Owner => ({ id: r.id, parcelId: r.parcel_id, name: r.name, contact: r.contact ?? '', sharePct: num(r.share_pct), agreement: r.agreement, estAmount: num(r.est_amount), finalAmount: num(r.final_amount), payment: r.payment, released: r.release_status === 'released', notes: r.notes ?? '' })
const ownerRow = (parcelId: string, o: OwnerInput): Row => ({ ...(o.id ? { id: o.id } : {}), parcel_id: parcelId, name: o.name, contact: o.contact, share_pct: o.sharePct, agreement: o.agreement, est_amount: o.estAmount, final_amount: o.finalAmount, payment: o.payment, release_status: o.released ? 'released' : 'pending', notes: o.notes })
const docFromRow = (r: Row): DocMeta => ({ id: r.id, parcelId: r.parcel_id, docType: r.doc_type ?? '', docNumber: r.doc_number ?? '', docDate: r.doc_date, issuer: r.issuer ?? '', status: r.status, note: r.note ?? '', ref: r.ref ?? '' })
const docRow = (parcelId: string, d: DocInput): Row => ({ ...(d.id ? { id: d.id } : {}), parcel_id: parcelId, doc_type: d.docType, doc_number: d.docNumber, doc_date: d.docDate, issuer: d.issuer, status: d.status, note: d.note, ref: d.ref })
const plotFromRow = (r: Row): Plot => ({ id: r.id, parcelId: r.parcel_id, plotNo: r.plot_no ?? '', ownerName: r.owner_name ?? '', zone: r.utm_zone ?? 39, north: r.utm_north !== false, corners: (r.corners ?? []) as [number, number][], notes: r.notes ?? '', isDemo: !!r.is_demo })
const plotRow = (parcelId: string, p: PlotInput): Row => ({ ...(p.id ? { id: p.id } : {}), parcel_id: parcelId, plot_no: p.plotNo, owner_name: p.ownerName, utm_zone: p.zone, utm_north: p.north, corners: p.corners, notes: p.notes, is_demo: p.isDemo })
const crossingFromRow = (r: Row): Crossing => ({ id: r.id, masterProjectId: r.master_project_id, code: r.code ?? '', crossingType: r.crossing_type, name: r.name ?? '', km: Number(r.km), custodian: r.custodian ?? '', permitStatus: r.permit_status, permitRequestedDate: r.permit_requested_date, permitIssuedDate: r.permit_issued_date, permitNumber: r.permit_number ?? '', undertakingRequired: r.undertaking_required !== false, undertakingStatus: r.undertaking_status, undertakingDate: r.undertaking_date, undertakingNote: r.undertaking_note ?? '', feeRequired: !!r.fee_required, feeAmount: Number(r.fee_amount ?? 0), feePaidAmount: Number(r.fee_paid_amount ?? 0), feePaidDate: r.fee_paid_date, legalNotes: r.legal_notes ?? '', conditions: r.conditions ?? '', responsible: r.responsible ?? '', riskId: r.risk_id, issueId: r.issue_id, nextDeadline: r.next_deadline, nextDeadlineLabel: r.next_deadline_label ?? '', isDemo: !!r.is_demo })
const crossingRow = (masterProjectId: string, c: CrossingInput): Row => ({ ...(c.id ? { id: c.id } : {}), master_project_id: masterProjectId, code: c.code, crossing_type: c.crossingType, name: c.name, km: c.km, custodian: c.custodian, permit_status: c.permitStatus, permit_requested_date: c.permitRequestedDate, permit_issued_date: c.permitIssuedDate, permit_number: c.permitNumber, undertaking_required: c.undertakingRequired, undertaking_status: c.undertakingStatus, undertaking_date: c.undertakingDate, undertaking_note: c.undertakingNote, fee_required: c.feeRequired, fee_amount: c.feeAmount, fee_paid_amount: c.feePaidAmount, fee_paid_date: c.feePaidDate, legal_notes: c.legalNotes, conditions: c.conditions, responsible: c.responsible, next_deadline: c.nextDeadline, next_deadline_label: c.nextDeadlineLabel, is_demo: c.isDemo })
const priceExceptionOf = (v: unknown): Parcel['priceException'] => (v && typeof v === 'object' && (v as Row).status ? ({ status: (v as Row).status, price: Number((v as Row).price), reason: (v as Row).reason ?? '', requestedBy: (v as Row).requestedBy ?? '', requestedAt: (v as Row).requestedAt ?? '', decidedBy: (v as Row).decidedBy, decidedAt: (v as Row).decidedAt, decisionNote: (v as Row).decisionNote } as Parcel['priceException']) : null)
/** When Finance has approved a land budget, that figure replaces the one kept here (read-only in the land module). */
const withFinanceBudget = (r: RouteInfo, lines: Row[]): RouteInfo =>
  lines.length ? { ...r, settings: { ...r.settings, budgetAmount: lines.reduce((n, l) => n + Number(l.approved_amount), 0), budgetNote: `مرجع: مدیریت مالی — ${lines.map((l) => l.title).join('، ')}`, budgetFromFinance: true } } : r
const paymentFromRow = (r: Row): Payment => ({ id: r.id, masterProjectId: r.master_project_id, parcelId: r.parcel_id, category: r.category, payee: r.payee ?? '', amount: Number(r.amount), paidDate: r.paid_date, ref: r.ref ?? '', note: r.note ?? '', isDemo: !!r.is_demo })
const paymentRow = (masterProjectId: string, x: PaymentInput, parcelId: string | null): Row => ({ ...(x.id ? { id: x.id } : {}), master_project_id: masterProjectId, parcel_id: parcelId, category: x.category, payee: x.payee, amount: x.amount, paid_date: x.paidDate, ref: x.ref, note: x.note, is_demo: x.isDemo })
const activityFromRow = (r: Row): Activity => ({ id: r.id, masterProjectId: r.master_project_id, key: r.key, name: r.name, kmStart: Number(r.km_start), kmEnd: Number(r.km_end), startDate: r.start_date, endDate: r.end_date, sequence: r.sequence ?? 0, isDemo: !!r.is_demo })
const activityRow = (masterProjectId: string, a: ActivityInput): Row => ({ ...(a.id ? { id: a.id } : {}), master_project_id: masterProjectId, key: a.key, name: a.name, km_start: a.kmStart, km_end: a.kmEnd, start_date: a.startDate, end_date: a.endDate, sequence: a.sequence, is_demo: a.isDemo })
const routeFromRow = (r: Row): RouteInfo => ({ masterProjectId: r.master_project_id, name: r.name ?? '', totalKm: Number(r.total_km), startKm: Number(r.start_km), geometry: (r.geometry ?? []) as RouteInfo['geometry'], geometrySource: r.geometry_source, settings: { ...DEFAULT_SETTINGS, ...(r.settings ?? {}) }, isDemo: !!r.is_demo })

function parcelFromRow(r: Row, stages: Row[], owners: Row[], docs: Row[], plots: Row[]): Parcel {
  const st = makeStages().map((blank) => {
    const row = stages.find((s) => s.stage_key === blank.key)
    return row ? stageFromRow(row) : blank
  })
  return {
    id: r.id, masterProjectId: r.master_project_id, kind: r.kind ?? 'route', stationType: r.station_type ?? '', siteLon: r.site_lon ?? null, siteLat: r.site_lat ?? null, code: r.code ?? '', title: r.title ?? '', kmStart: Number(r.km_start), kmEnd: Number(r.km_end), landType: r.land_type, ownershipClass: r.ownership_class,
    landUse: r.land_use ?? '', ownerCountEst: r.owner_count_est ?? 0, ownerKnown: !!r.owner_known, custodian: r.custodian ?? '', disputeProbability: r.dispute_probability ?? 0, complexity: r.complexity ?? 1,
    estDurationDays: r.est_duration_days, flags: r.flags ?? {}, acquisitionRoute: r.acquisition_route, areaM2: num(r.area_m2), estCost: num(r.est_cost), notes: r.notes ?? '',
    legal: r.legal ?? {}, nextDeadline: r.next_deadline ?? null, nextDeadlineLabel: r.next_deadline_label ?? '', riskId: r.risk_id, issueId: r.issue_id, scheduleWarningId: r.schedule_warning_id, isDemo: !!r.is_demo, stages: st, owners: owners.map(ownerFromRow), docs: docs.map(docFromRow), plots: plots.map(plotFromRow),
    approvalStatus: r.approval_status ?? 'draft', approvalNote: r.approval_note ?? '', priceException: priceExceptionOf(r.price_exception), planStart: r.plan_start ?? null,
  }
}

async function insertChunks(table: string, rows: Row[], size = 400) {
  for (let i = 0; i < rows.length; i += size) chk(await supabase.from(table).insert(rows.slice(i, i + size)))
}

export function createSupabaseRepo(): LandRepo {
  return {
    async listProjects() {
      const { data, error } = await supabase.from('master_projects').select('id, short_name, official_name, project_code, project_id_code').order('official_name')
      if (error) fail(error)
      return ((data ?? []) as Row[]).map((r) => ({ id: r.id, name: r.short_name || r.official_name, code: r.project_code || r.project_id_code || '' }))
    },

    async load(masterProjectId): Promise<LandProjectData> {
      // what hangs on the parcels is asked for by their project, beside them: no second round, and no address with every parcel's id in it
      const of = (table: string) => supabase.from(table).select('*, la_parcels!inner(master_project_id)').eq('la_parcels.master_project_id', masterProjectId)
      const [route, parcels, activities, events, linked, approvals, roles, myRole, crossings, payments, finLines, caps, ...hanging] = await Promise.all([
        supabase.from('la_routes').select('*').eq('master_project_id', masterProjectId).maybeSingle(),
        supabase.from('la_parcels').select('*').eq('master_project_id', masterProjectId).order('km_start'),
        supabase.from('la_activities').select('*').eq('master_project_id', masterProjectId).order('sequence'),
        supabase.from('la_events').select('*').eq('master_project_id', masterProjectId).order('at', { ascending: false }).limit(300),
        supabase.rpc('la_linked_status', { p_master_project_id: masterProjectId }),
        supabase.from('la_approvals').select('*').eq('master_project_id', masterProjectId).order('at', { ascending: false }).limit(400),
        supabase.from('la_roles').select('user_id, role, source').eq('master_project_id', masterProjectId),
        supabase.rpc('la_my_role', { p_master_project_id: masterProjectId }),
        supabase.from('la_crossings').select('*').eq('master_project_id', masterProjectId).order('km'),
        supabase.from('la_payments').select('*').eq('master_project_id', masterProjectId).eq('status', 'posted').order('paid_date'),
        // the approved land budget is owned by Finance (budget lines of kind 'land'); the land module only shows it
        supabase.from('fin_budget_lines').select('approved_amount, title').eq('master_project_id', masterProjectId).eq('kind', 'land').eq('is_active', true),
        supabase.rpc('la_my_caps', { p_master_project_id: masterProjectId }),
        of('la_stages'), of('la_owners').order('created_at'), of('la_docs').order('created_at'), of('la_plots').order('created_at'),
      ])
      chk(route); chk(parcels); chk(activities); chk(events)
      // a question by project that the database could not finish in time is asked again in small groups of parcels
      const [stages, owners, docs, plots] = await Promise.all((['la_stages', 'la_owners', 'la_docs', 'la_plots'] as const).map(async (table, k) => {
        if (!hanging[k].error) return hanging[k]
        const ids = ((parcels.data ?? []) as Row[]).map((p) => p.id as string), data: Row[] = []
        for (let i = 0; i < ids.length; i += 40) {
          const q = supabase.from(table).select('*').in('parcel_id', ids.slice(i, i + 40)), part = await (table === 'la_stages' ? q : q.order('created_at'))
          if (part.error) return part
          data.push(...((part.data ?? []) as Row[]))
        }
        return { data, error: null }
      }))
      chk(stages); chk(owners); chk(docs); chk(plots)
      const group = (rows: Row[] | null) => { const m = new Map<string, Row[]>(); for (const r of rows ?? []) { const L = m.get(r.parcel_id); if (L) L.push(r); else m.set(r.parcel_id, [r]) } return (id: string) => m.get(id) ?? [] }
      const sOf = group(stages.data as Row[] | null), oOf = group(owners.data as Row[] | null), dOf = group(docs.data as Row[] | null), pOf = group(plots.data as Row[] | null)
      return {
        route: route.data ? withFinanceBudget(routeFromRow(route.data as Row), finLines.error ? [] : ((finLines.data ?? []) as Row[])) : null,
        parcels: ((parcels.data ?? []) as Row[]).map((p) => parcelFromRow(p, sOf(p.id), oOf(p.id), dOf(p.id), pOf(p.id))),
        activities: ((activities.data ?? []) as Row[]).map(activityFromRow),
        events: ((events.data ?? []) as Row[]).map((e): LandEvent => ({ id: e.id, at: e.at, parcelId: e.parcel_id, actorId: e.actor_id, kind: e.kind, detail: e.detail ?? {} })),
        linked: linked.error ? [] : ((linked.data ?? []) as Row[]).map((l): LinkedStatus => ({ parcelId: l.parcel_id, target: l.target, linkedId: l.linked_id, linkedCode: l.linked_code ?? '', linkedStatus: l.linked_status ?? '' })),
        approvals: approvals.error ? [] : ((approvals.data ?? []) as Row[]).map((a): ApprovalEntry => ({ id: a.id, parcelId: a.parcel_id, at: a.at, actorId: a.actor_id, role: a.role ?? '', action: a.action, comment: a.comment ?? '' })),
        roles: roles.error ? [] : ((roles.data ?? []) as Row[]).map((x) => ({ userId: x.user_id, role: x.role, source: x.source === 'team' ? 'team' : 'manual' })),
        payments: payments.error ? [] : ((payments.data ?? []) as Row[]).map(paymentFromRow),
        crossings: crossings.error ? [] : ((crossings.data ?? []) as Row[]).map(crossingFromRow),
        caps: caps.error || !caps.data ? undefined : (caps.data as LandCaps),
        myRole: myRole.error ? null : ((myRole.data as string | null) ?? null) as LandProjectData['myRole'],
      }
    },

    async saveRoute(route) {
      const { budgetFromFinance: _bf, ...settings } = route.settings
      chk(await supabase.from('la_routes').upsert({ master_project_id: route.masterProjectId, name: route.name, total_km: route.totalKm, start_km: route.startKm, geometry: route.geometry, geometry_source: route.geometrySource, settings, is_demo: route.isDemo }, { onConflict: 'master_project_id' }))
    },

    async addParcels(masterProjectId, drafts: ParcelDraft[]) {
      const withIds = drafts.map((d) => ({ ...d, id: d.id ?? uid() }))
      await insertChunks('la_parcels', withIds.map((d) => ({ id: d.id, master_project_id: masterProjectId, is_demo: !!d.isDemo, legal: {}, next_deadline_label: '', kind: 'route', station_type: '', price_exception: {}, ...parcelRow(d) })))
      // the database trigger created the ten blank stages; overwrite those that came with data
      const stageRows = withIds.flatMap((d) => (d.stages ?? []).filter((s) => s.status !== 'not_started' || s.plannedDate).map((s) => stageRow(d.id, s)))
      for (let i = 0; i < stageRows.length; i += 400) chk(await supabase.from('la_stages').upsert(stageRows.slice(i, i + 400), { onConflict: 'parcel_id,stage_key' }))
      await insertChunks('la_owners', withIds.flatMap((d) => (d.owners ?? []).map((o) => ownerRow(d.id, o as OwnerInput))))
      await insertChunks('la_docs', withIds.flatMap((d) => (d.docs ?? []).map((x) => docRow(d.id, x as DocInput))))
      await insertChunks('la_plots', withIds.flatMap((d) => (d.plots ?? []).map((x) => plotRow(d.id, x as PlotInput))))
      for (const d of withIds) if (d.approvalStatus && d.approvalStatus !== 'draft') chk(await supabase.from('la_parcels').update({ approval_status: d.approvalStatus }).eq('id', d.id))
      const loaded = await this.load(masterProjectId)
      return loaded.parcels.filter((p) => withIds.some((d) => d.id === p.id))
    },

    async updateParcel(id, patch) {
      chk(await supabase.from('la_parcels').update(parcelRow(patch)).eq('id', id))
    },
    async deleteParcel(id) {
      chk(await supabase.from('la_parcels').delete().eq('id', id))
    },
    async saveStages(items) {
      for (let i = 0; i < items.length; i += 400) chk(await supabase.from('la_stages').upsert(items.slice(i, i + 400).map((x) => stageRow(x.parcelId, x.stage)), { onConflict: 'parcel_id,stage_key' }))
    },
    async saveStage(parcelId, stage) {
      chk(await supabase.from('la_stages').upsert(stageRow(parcelId, stage), { onConflict: 'parcel_id,stage_key' }))
    },
    async saveOwner(parcelId, owner) {
      const { data, error } = await supabase.from('la_owners').upsert(ownerRow(parcelId, owner)).select('*').single()
      if (error) fail(error)
      return ownerFromRow(data as Row)
    },
    async deleteOwner(id) {
      chk(await supabase.from('la_owners').delete().eq('id', id))
    },
    async saveDoc(parcelId, doc) {
      const { data, error } = await supabase.from('la_docs').upsert(docRow(parcelId, doc)).select('*').single()
      if (error) fail(error)
      return docFromRow(data as Row)
    },
    async deleteDoc(id) {
      chk(await supabase.from('la_docs').delete().eq('id', id))
    },
    async savePayment(masterProjectId, x) {
      const { data, error } = await supabase.from('la_payments').upsert(paymentRow(masterProjectId, x, x.parcelId)).select('*').single()
      if (error) fail(error)
      return paymentFromRow(data as Row)
    },
    async linkPayments(ids, parcelId) {
      const { data, error } = await supabase.from('la_payments').update({ parcel_id: parcelId }).in('id', ids).select('id')
      if (error) fail(error)
      if ((data ?? []).length !== ids.length) throw new Error('جابه‌جایی پرداخت‌ها انجام نشد؛ این کار با مدیر پروژه یا مجری طرح است.')
    },
    async voidPayment(id, reason) {
      // never a hard delete: the payment is voided (kept with its reason and audit trail) and drops out of both modules' sums
      chk(await supabase.rpc('fin_void_land_payment', { p_id: id, p_reason: reason }))
    },
    async roleSuggestions(masterProjectId) {
      const { data, error } = await supabase.rpc('la_role_suggestions', { p_master_project_id: masterProjectId })
      if (error) fail(error)
      return ((data ?? []) as Row[]).map((r) => ({ userId: r.user_id, name: r.full_name ?? '', position: r.position_title ?? '', suggested: r.suggested, assigned: r.assigned ?? null }))
    },
    async applyRoleSuggestions(masterProjectId) {
      const { data, error } = await supabase.rpc('la_apply_role_suggestions', { p_master_project_id: masterProjectId })
      if (error) fail(error)
      return Number(data ?? 0)
    },
    async saveCrossing(masterProjectId, c) {
      const { data, error } = await supabase.from('la_crossings').upsert({ ...crossingRow(masterProjectId, c), updated_at: new Date().toISOString() }).select('*').single()
      if (error) fail(error)
      return crossingFromRow(data as Row)
    },
    async deleteCrossing(id) {
      chk(await supabase.from('la_crossings').delete().eq('id', id))
    },
    async transferCrossing(id, target, params = {}) {
      const { data, error } = await supabase.rpc('la_transfer_crossing', { p_crossing_id: id, p_target: target, p_params: params })
      if (error) fail(error)
      return { id: (data as { id: string }).id }
    },
    async savePlot(parcelId, plot) {
      const { data, error } = await supabase.from('la_plots').upsert(plotRow(parcelId, plot)).select('*').single()
      if (error) fail(error)
      return plotFromRow(data as Row)
    },
    async deletePlot(id) {
      chk(await supabase.from('la_plots').delete().eq('id', id))
    },
    async review(parcelId, action, comment) {
      const { data, error } = await supabase.rpc('la_review', { p_parcel_id: parcelId, p_action: action, p_comment: comment })
      if (error) fail(error)
      return data as ApprovalStatus
    },
    async listPeople() {
      const { data, error } = await supabase.rpc('la_people')
      if (error) fail(error)
      return ((data ?? []) as Row[]).map((r) => ({ id: r.id, name: r.full_name || 'بدون نام', position: r.position_title ?? '' }))
    },
    async setRole(masterProjectId, userId, role) {
      chk(await supabase.rpc('la_set_role', { p_master_project_id: masterProjectId, p_user: userId, p_role: role ?? '' }))
    },
    async saveActivity(masterProjectId, a) {
      const { data, error } = await supabase.from('la_activities').upsert(activityRow(masterProjectId, a)).select('*').single()
      if (error) fail(error)
      return activityFromRow(data as Row)
    },
    async deleteActivity(id) {
      chk(await supabase.from('la_activities').delete().eq('id', id))
    },
    async transfer(parcelId, target: TransferTarget, params = {}) {
      const { data, error } = await supabase.rpc('la_transfer', { p_parcel_id: parcelId, p_target: target, p_params: params })
      if (error) fail(error)
      const r = data as { target: TransferTarget; id: string }
      return { target: r.target, id: r.id }
    },

    async clearDemo(masterProjectId) {
      chk(await supabase.from('la_parcels').delete().eq('master_project_id', masterProjectId).eq('is_demo', true))
      chk(await supabase.from('la_activities').delete().eq('master_project_id', masterProjectId).eq('is_demo', true))
      chk(await supabase.from('la_crossings').delete().eq('master_project_id', masterProjectId).eq('is_demo', true))
      chk(await supabase.from('la_payments').delete().eq('master_project_id', masterProjectId).eq('is_demo', true))
      chk(await supabase.from('la_routes').delete().eq('master_project_id', masterProjectId).eq('is_demo', true))
    },
    async replaceDemo(masterProjectId, bundle: DemoBundle) {
      await this.clearDemo(masterProjectId)
      await this.saveRoute({ ...bundle.route, masterProjectId })
      const made = await this.addParcels(masterProjectId, bundle.parcels)
      await insertChunks('la_activities', bundle.activities.map((a) => activityRow(masterProjectId, a)))
      await insertChunks('la_crossings', (bundle.crossings ?? []).map((c) => crossingRow(masterProjectId, c)))
      await insertChunks('la_payments', (bundle.payments ?? []).map((x) => paymentRow(masterProjectId, x, x.parcelCode ? (made.find((q) => q.code === x.parcelCode)?.id ?? null) : x.parcelId)))
    },
  }
}

export { STAGE_ORDER }
