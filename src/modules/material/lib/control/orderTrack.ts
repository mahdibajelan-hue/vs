import type { Inspection, ItemStage, Manufacturing, PackageItem, PoLine, PurchaseOrder, ReleaseLine, ReleaseNote, Shipment, ShipmentLine, WarehouseLine, WarehouseReceipt } from '../../types'

/** The way of an order after it is placed, in the order it is walked. The last step is no weighted stage: it is the four signatures. */
export type TrackStep = 'manufacturing' | 'inspection' | 'release' | 'shipping' | 'site_receipt' | 'entry_inspection' | 'mrs'
export const TRACK_STEPS: TrackStep[] = ['manufacturing', 'inspection', 'release', 'shipping', 'site_receipt', 'entry_inspection', 'mrs']
export const STEP_FA: Record<TrackStep, string> = { manufacturing: 'ساخت و FAT', inspection: 'بازرسی شخص ثالث', release: 'گواهی ترخیص', shipping: 'حمل', site_receipt: 'رسید کارگاه', entry_inspection: 'بازرسی ورودی', mrs: 'امضای MRS' }
/** the weighted stages that the database submits by itself from the records (material/023) */
export const RECORDED_STAGES = new Set<string>(['po_issue', 'manufacturing', 'inspection', 'release', 'shipping', 'site_receipt', 'entry_inspection'])

const ACTIVE_PO = new Set(['issued', 'active', 'completed'])
const EPS = 1e-6
const r6 = (n: number) => Math.round(n * 1e6) / 1e6

export interface TrackInput {
  purchaseOrders: PurchaseOrder[]
  poLines: PoLine[]
  manufacturing: Manufacturing[]
  inspections: Pick<Inspection, 'id' | 'poId' | 'items' | 'point' | 'status' | 'decision' | 'dossierId'>[]
  releaseNotes: ReleaseNote[]
  releaseLines: ReleaseLine[]
  shipments: Shipment[]
  shipmentLines: ShipmentLine[]
  warehouseReceipts: WarehouseReceipt[]
  warehouseLines: WarehouseLine[]
  items: PackageItem[]
  stages: ItemStage[]
  today: string
}
interface Rec { poId: string | null; materialId: string; step: TrackStep | 'po_issue'; qty: number; grp: string }

/** the order a receipt line came for: named on the receipt, or by the shipment it arrived with */
export function receiptOrder(l: Pick<WarehouseLine, 'materialId'>, r: Pick<WarehouseReceipt, 'poId' | 'shipmentId'> | undefined, shipmentLines: ShipmentLine[]): string | null {
  return r?.poId ?? (r?.shipmentId ? shipmentLines.filter((s) => s.shipmentId === r.shipmentId && s.materialId === l.materialId && s.poId).sort((a, b) => a.id.localeCompare(b.id))[0]?.poId ?? null : null)
}

/** Everything done for every item, one row per record — the same rules as mtl_track_records in the database. Goods of the employer belong to no order. */
function records(a: TrackInput): Rec[] {
  const out: Rec[] = []
  const active = new Set(a.purchaseOrders.filter((p) => ACTIVE_PO.has(p.status)).map((p) => p.id))
  const mfg = new Map(a.manufacturing.map((m) => [m.poLineId, m]))
  const add = (poId: string | null, materialId: string, step: Rec['step'], qty: number, grp = '') => { if (qty > 0) out.push({ poId, materialId, step, qty, grp }) }
  for (const l of a.poLines) if (active.has(l.poId)) {
    add(l.poId, l.materialId, 'po_issue', l.quantityOrdered)
    const m = mfg.get(l.id)
    if (m && m.status !== 'fat_failed') add(l.poId, l.materialId, 'manufacturing', Math.min(l.quantityOrdered, m.readyQty ?? (m.status === 'fat_passed' || m.status === 'ready_for_shipment' ? l.quantityOrdered : 0)))
  }
  // two kinds of visit to the same goods (a witness test, then the final one) are not twice the goods
  // and the many visits of a goods' file count once, with its release
  for (const i of a.inspections) if (!i.dossierId && i.status === 'closed' && (i.decision === 'release' || i.decision === 'conditional')) for (const g of i.items) if (g.materialId) add(i.poId, g.materialId, 'inspection', g.qty, i.point)
  const rel = new Map(a.releaseNotes.map((r) => [r.id, r]))
  for (const l of a.releaseLines) { const r = rel.get(l.releaseId); add(r?.poId ?? null, l.materialId, 'release', l.quantityReleased); if (r?.dossierId) add(r.poId, l.materialId, 'inspection', l.quantityReleased, 'dossier') }
  const left = new Set(a.shipments.filter((s) => s.status !== 'planned').map((s) => s.id))
  for (const l of a.shipmentLines) if (!l.employerItemId && left.has(l.shipmentId)) add(l.poId ?? null, l.materialId, 'shipping', l.quantityShipped)
  const rec = new Map(a.warehouseReceipts.map((r) => [r.id, r]))
  for (const l of a.warehouseLines) {
    if (l.employerItemId || l.condition === 'shortage') continue
    const r = rec.get(l.receiptId), po = receiptOrder(l, r, a.shipmentLines)
    add(po, l.materialId, 'site_receipt', l.quantityReceived)
    if (l.condition !== 'ok' || l.inspectionStatus !== 'accepted') continue
    add(po, l.materialId, 'entry_inspection', l.quantityReceived)
    if (r?.mrsDate) add(po, l.materialId, 'mrs', l.quantityReceived)
  }
  return out
}

export interface TrackLine {
  materialId: string
  ordered: number
  /** what each step has done for the line */
  done: Record<TrackStep, number>
  /** steps that apply to these goods: not switched off, or without weight, in their package */
  need: Record<TrackStep, boolean>
  delivery: string | null
}
export type StepState = 'done' | 'now' | 'part' | 'todo' | 'na'
export interface StepView {
  key: TrackStep
  state: StepState
  /** 0..1 of the order, over its lines */
  share: number
  linesDone: number
  lines: number
  /** goods went on without this step being recorded */
  skipped: boolean
}
export interface OrderTrack {
  po: PurchaseOrder
  lines: TrackLine[]
  steps: StepView[]
  /** where the order stands; null = nothing is left to do */
  step: TrackStep | null
  /** days behind the promised date (ready at the maker, or at the site) */
  late: number
  lateWhat: '' | 'ساخت' | 'ورود به کارگاه' | 'تحویل'
  next: string
  closed: boolean
}

const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000)
/** a line that went on is past the earlier steps, recorded or not */
export const reached = (l: TrackLine, k: TrackStep) => Math.max(...TRACK_STEPS.slice(TRACK_STEPS.indexOf(k)).map((x) => l.done[x]))
/** the nearest step ahead of `k` that applies to the goods */
export const stepBefore = (l: Pick<TrackLine, 'need'>, k: TrackStep): TrackStep | null => TRACK_STEPS.slice(0, TRACK_STEPS.indexOf(k)).reverse().find((x) => l.need[x]) ?? null
/** how much may take step `k` now without going ahead of the step before it */
export function free(l: TrackLine, k: TrackStep): number {
  const b = stepBefore(l, k)
  return Math.max(0, r6((b ? l.done[b] : l.ordered) - l.done[k]))
}
/** what is left of the line for step `k`, whatever the step before it says */
export const left = (l: TrackLine, k: TrackStep) => Math.max(0, r6(l.ordered - l.done[k]))
/** the step that is jumped over when `qty` more takes step `k` now, or null (the check of mtl_track_skip_guard) */
export function skips(l: TrackLine | undefined, k: TrackStep, qty: number): TrackStep | null {
  const b = l && stepBefore(l, k)
  return b && qty > l.done[b] - l.done[k] + EPS ? b : null
}

const NEXT: Record<TrackStep, string> = {
  manufacturing: 'ثبت وضعیت ساخت و FAT', inspection: 'درخواست بازرسی شخص ثالث', release: 'ثبت گواهی ترخیص', shipping: 'ثبت محموله', site_receipt: 'ثبت رسید کارگاه', entry_inspection: 'ثبت بازرسی ورودی', mrs: 'امضای MRS',
}

export interface Track {
  orders: OrderTrack[]
  byPo: Map<string, OrderTrack>
  /** shipment lines that name neither an order nor goods of the employer */
  unlinked: ShipmentLine[]
  /** receipts of bought goods that name neither an order nor a shipment (pipes, entries by hand) */
  looseReceipts: { receipt: WarehouseReceipt; lines: WarehouseLine[] }[]
  /** what the records say of a weighted stage of one package item; null for a stage people report themselves */
  stageReal: (item: Pick<PackageItem, 'id' | 'materialId'>, stageKey: string) => number | null
}

export function buildTrack(a: TrackInput): Track {
  const rows = records(a)
  const sums = new Map<string, Map<string, number>>()
  const key = (po: string | null, mat: string, step: string) => `${po ?? ''}|${mat}|${step}`
  for (const r of rows) { const k = key(r.poId, r.materialId, r.step), g = sums.get(k) ?? new Map<string, number>(); g.set(r.grp, (g.get(r.grp) ?? 0) + r.qty); sums.set(k, g) }
  const done = (po: string | null, mat: string, step: string) => r6(Math.max(0, ...(sums.get(key(po, mat, step))?.values() ?? [])))

  const pkgOf = new Map(a.purchaseOrders.map((p) => [p.id, p.packageId])), itemsOf = new Map<string, PackageItem[]>()
  for (const i of a.items) itemsOf.set(i.materialId, [...(itemsOf.get(i.materialId) ?? []), i])
  // an order buys for the item of its own package; without one, for the first item of these goods
  const itemOf = (po: string | null, mat: string) => { const xs = itemsOf.get(mat) ?? []; return xs.find((i) => po != null && i.packageId === pkgOf.get(po)) ?? xs[0] }
  const stageOf = new Map(a.stages.map((s) => [`${s.itemId}|${s.stageKey}`, s]))
  const mfg = new Map(a.manufacturing.map((m) => [m.poLineId, m]))
  const asked = new Set(a.inspections.filter((i) => !['closed', 'cancelled'].includes(i.status)).map((i) => i.poId))
  const planned = new Set(a.shipments.filter((s) => s.status === 'planned').map((s) => s.id))
  const waiting = new Set(a.shipmentLines.filter((l) => planned.has(l.shipmentId)).map((l) => l.poId))

  const orders = a.purchaseOrders.filter((p) => p.status !== 'cancelled').map((po): OrderTrack => {
    const mine = a.poLines.filter((l) => l.poId === po.id), mats = [...new Set(mine.map((l) => l.materialId))]
    const lines = mats.map((materialId): TrackLine => {
      const own = mine.filter((l) => l.materialId === materialId), item = itemOf(po.id, materialId)
      const need = Object.fromEntries(TRACK_STEPS.map((k) => { const s = item && stageOf.get(`${item.id}|${k}`); return [k, !s || (s.applicable && s.weight > 0)] })) as Record<TrackStep, boolean>
      return { materialId, ordered: own.reduce((n, l) => n + l.quantityOrdered, 0), need, delivery: own.map((l) => l.plannedDeliveryDate).filter((d): d is string => !!d).sort()[0] ?? null, done: Object.fromEntries(TRACK_STEPS.map((k) => [k, done(po.id, materialId, k)])) as Record<TrackStep, number> }
    })
    const full = (l: TrackLine, k: TrackStep) => reached(l, k) >= l.ordered - EPS
    const views = TRACK_STEPS.map((k): StepView => {
      const own = lines.filter((l) => l.need[k] && l.ordered > 0)
      const share = own.length ? own.reduce((n, l) => n + Math.min(1, reached(l, k) / l.ordered), 0) / own.length : 1
      return { key: k, share, lines: own.length, linesDone: own.filter((l) => full(l, k)).length, state: !own.length ? 'na' : share >= 1 - EPS ? 'done' : share > 0 ? 'part' : 'todo', skipped: own.some((l) => l.done[k] < Math.min(l.ordered, reached(l, k)) - EPS) }
    })
    const closed = po.status === 'completed', live = lines.length > 0 && !closed && po.status !== 'draft'
    const cur = live ? views.find((v) => v.state === 'todo' || v.state === 'part') : undefined
    if (cur) cur.state = 'now'
    // the promise that is broken first: ready at the maker, then the arrival of the shipment, then the delivery date of the order
    const behind = (d: string | null | undefined) => (d && d < a.today ? days(a.today, d) : 0)
    const making = live ? Math.max(0, ...mine.filter((l) => { const x = lines.find((y) => y.materialId === l.materialId)!; return !full(x, 'manufacturing') }).map((l) => behind(mfg.get(l.id)?.plannedReadyDate))) : 0
    const own = new Set(a.shipmentLines.filter((l) => l.poId === po.id).map((l) => l.shipmentId)), got = new Set(a.warehouseReceipts.map((r) => r.shipmentId))
    const coming = live ? Math.max(0, ...a.shipments.filter((s) => own.has(s.id) && !s.ata && s.status !== 'delivered' && !got.has(s.id)).map((s) => behind(s.eta))) : 0
    const delivery = live ? Math.max(0, ...lines.filter((l) => !full(l, 'site_receipt')).map((l) => behind(l.delivery))) : 0
    const late = Math.max(making, coming, delivery)
    const step = cur?.key ?? null
    const next = po.status === 'draft' ? 'سفارش را صادر کنید' : !lines.length ? 'اقلام سفارش را وارد کنید' : !step ? '' : step === 'inspection' && asked.has(po.id) ? 'نتیجهٔ بازرسی در جریان' : step === 'shipping' && waiting.has(po.id) ? 'ثبت حرکت محموله' : NEXT[step]
    return { po, lines, steps: views, step, late, lateWhat: !late ? '' : late === delivery ? 'تحویل' : late === coming ? 'ورود به کارگاه' : 'ساخت', next, closed: closed || (live && !step) }
  })

  const real = new Map<string, number>()
  for (const [k] of sums) {
    const [po, mat, step] = k.split('|'), it = itemOf(po || null, mat)
    if (it) real.set(`${it.id}|${step}`, r6((real.get(`${it.id}|${step}`) ?? 0) + done(po || null, mat, step)))
  }
  return { orders, byPo: new Map(orders.map((o) => [o.po.id, o])), unlinked: a.shipmentLines.filter((l) => !l.poId && !l.employerItemId),
    looseReceipts: a.warehouseReceipts.filter((r) => !r.poId && !r.shipmentId).map((receipt) => ({ receipt, lines: a.warehouseLines.filter((l) => l.receiptId === receipt.id && !l.employerItemId) })).filter((x) => x.lines.length > 0), stageReal: (item, stageKey) => (RECORDED_STAGES.has(stageKey) ? real.get(`${item.id}|${stageKey}`) ?? 0 : null) }
}
