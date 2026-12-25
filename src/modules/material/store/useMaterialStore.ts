import { keepReads } from '../../../lib/keepReads'
import { explainMaterialError } from '../lib/control/errors'
import { create } from 'zustand'
import { addCoverage, covers, EMPTY_COVERAGE, mergePatch, onScopeChange, resolveScope, scopedSelect, type Coverage, type ScopeRequest, type TableScope } from '../../../lib/projectScope'
import { supabase } from '../../../lib/supabaseClient'
import { useSystemStore } from '../../../store/useSystemStore'
import type {
  Allocation,
  Manufacturing,
  Material,
  MtoRevision,
  PoLine,
  PurchaseOrder,
  ReleaseLine,
  ReleaseNote,
  Shipment,
  ShipmentLine,
  WarehouseLine,
  WarehouseReceipt,
} from '../types'
import {
  allocationFromRow,
  allocationToRow,
  manufacturingFromRow,
  manufacturingToRow,
  materialFromRow,
  materialToRow,
  mtoRevisionFromRow,
  mtoRevisionToRow,
  poLineFromRow,
  poLineToRow,
  purchaseOrderFromRow,
  purchaseOrderToRow,
  releaseLineFromRow,
  releaseLineToRow,
  releaseNoteFromRow,
  releaseNoteToRow,
  shipmentFromRow,
  shipmentLineFromRow,
  shipmentLineToRow,
  type NewShipmentLine,
  shipmentToRow,
  warehouseLineFromRow,
  warehouseLineToRow,
  type NewWarehouseLine,
  warehouseReceiptFromRow,
  warehouseReceiptToRow,
} from '../lib/materialData'

function reportError(action: string, error: { message: string } | null): boolean {
  if (!error) return false
  useSystemStore.getState().setStorageError(`خطا در ${action}: ${explainMaterialError(error)}`)
  return true
}

/** the database submits the weighted stages from these records (material/023): read them again */
const stagesFollow = async () => { await (await import('./useMaterialControlStore')).useMaterialControlStore.getState().fetchAll() }

/**
 * Fetch-all-then-filter, same pattern as Master Data/Finance — the whole material chain for
 * every project is fetched once and filtered/aggregated client-side, since the Dashboard and
 * the shortage/readiness calculations need the full picture of every stage anyway.
 */
interface MaterialState {
  mtoRevisions: MtoRevision[]
  materials: Material[]
  purchaseOrders: PurchaseOrder[]
  poLines: PoLine[]
  manufacturing: Manufacturing[]
  releaseNotes: ReleaseNote[]
  releaseLines: ReleaseLine[]
  shipments: Shipment[]
  shipmentLines: ShipmentLine[]
  warehouseReceipts: WarehouseReceipt[]
  warehouseLines: WarehouseLine[]
  allocations: Allocation[]
  loading: boolean
  loaded: boolean

  fetchAll: (opts?: { scope?: ScopeRequest }) => Promise<void>
  /** which projects are in memory (lib/projectScope) */
  coverage: Coverage

  createMtoRevision: (masterProjectId: string, data: Partial<MtoRevision>) => Promise<string | null>
  updateMtoRevision: (id: string, data: Partial<MtoRevision>) => Promise<void>
  deleteMtoRevision: (id: string) => Promise<void>

  createMaterial: (masterProjectId: string, data: Partial<Material>) => Promise<string | null>
  bulkCreateMaterials: (masterProjectId: string, rows: Partial<Material>[]) => Promise<boolean>
  updateMaterial: (id: string, data: Partial<Material>) => Promise<void>
  deleteMaterial: (id: string) => Promise<void>

  createPurchaseOrder: (masterProjectId: string, data: Partial<PurchaseOrder>) => Promise<string | null>
  /** an order with its lines in one go; nothing is kept when the lines are refused */
  placeOrder: (masterProjectId: string, data: Partial<PurchaseOrder>, lines: Partial<PoLine>[]) => Promise<string | null>
  updatePurchaseOrder: (id: string, data: Partial<PurchaseOrder>) => Promise<void>
  deletePurchaseOrder: (id: string) => Promise<void>
  addPoLine: (poId: string, data: Partial<PoLine>) => Promise<void>
  deletePoLine: (id: string) => Promise<void>

  upsertManufacturing: (poLineId: string, data: Partial<Manufacturing>) => Promise<void>

  createReleaseNote: (masterProjectId: string, data: Partial<ReleaseNote>) => Promise<string | null>
  deleteReleaseNote: (id: string) => Promise<void>
  addReleaseLines: (releaseId: string, lines: { materialId: string; qty: number }[]) => Promise<boolean>

  createShipment: (masterProjectId: string, data: Partial<Shipment>) => Promise<string | null>
  updateShipment: (id: string, data: Partial<Shipment>) => Promise<void>
  deleteShipment: (id: string) => Promise<void>
  addShipmentLines: (shipmentId: string, lines: NewShipmentLine[]) => Promise<boolean>
  /** the order a line belongs to, when it was written without one */
  linkShipmentLine: (id: string, poId: string) => Promise<void>
  /** the order of a receipt that was written without one (pipes, goods entered by hand) */
  linkReceipt: (id: string, poId: string) => Promise<void>
  deleteShipmentLine: (id: string) => Promise<void>

  createWarehouseReceipt: (masterProjectId: string, data: Partial<WarehouseReceipt>) => Promise<string | null>
  deleteWarehouseReceipt: (id: string) => Promise<void>
  addWarehouseLines: (receiptId: string, lines: NewWarehouseLine[]) => Promise<boolean>
  deleteWarehouseLine: (id: string) => Promise<void>

  createAllocation: (masterProjectId: string, data: Partial<Allocation>) => Promise<void>
  updateAllocation: (id: string, data: Partial<Allocation>) => Promise<void>
  deleteAllocation: (id: string) => Promise<void>
  recordConsumption: (id: string, additionalQuantity: number) => Promise<void>
}

/** how each table reaches its project (lib/projectScope); tables not listed are shared */
const TABLES: Record<string, TableScope> = {
  mtl_mto_revisions: { col: 'master_project_id' }, mtl_materials: { col: 'master_project_id' },
  mtl_purchase_orders: { col: 'master_project_id' }, mtl_po_lines: { col: 'master_project_id', path: [['mtl_purchase_orders', 'mtl_po_lines_po_id_fkey']] },
  mtl_manufacturing: { col: 'master_project_id', path: [['mtl_po_lines', 'mtl_manufacturing_po_line_id_fkey'], ['mtl_purchase_orders', 'mtl_po_lines_po_id_fkey']] },
  mtl_release_notes: { col: 'master_project_id' }, mtl_release_lines: { col: 'master_project_id', path: [['mtl_release_notes', 'mtl_release_lines_release_id_fkey']] },
  mtl_shipments: { col: 'master_project_id' }, mtl_shipment_lines: { col: 'master_project_id', path: [['mtl_shipments', 'mtl_shipment_lines_shipment_id_fkey']] },
  mtl_warehouse_receipts: { col: 'master_project_id' }, mtl_warehouse_lines: { col: 'master_project_id', path: [['mtl_warehouse_receipts', 'mtl_warehouse_lines_receipt_id_fkey']] },
  mtl_allocations: { col: 'master_project_id' },
}
/** store lists that belong to a project through a parent list: [field, parent list] */
const CHILDREN: Record<string, [string, string]> = {
  poLines: ['poId', 'purchaseOrders'], manufacturing: ['poLineId', 'poLines'],
  releaseLines: ['releaseId', 'releaseNotes'], shipmentLines: ['shipmentId', 'shipments'], warehouseLines: ['receiptId', 'warehouseReceipts'],
}

export const useMaterialStore = create<MaterialState>()((set, get) => ({
  mtoRevisions: [],
  materials: [],
  purchaseOrders: [],
  poLines: [],
  manufacturing: [],
  releaseNotes: [],
  releaseLines: [],
  shipments: [],
  shipmentLines: [],
  warehouseReceipts: [],
  warehouseLines: [],
  allocations: [],
  loading: false,
  loaded: false,
  coverage: EMPTY_COVERAGE,

  fetchAll: async (opts) => {
    const db = keepReads('mat') // kept in the browser for an instant repeat visit (lib/keepReads)
    // inside a project only that project is read; other projects already in memory stay
    const sc = resolveScope(opts?.scope)
    const S = (name: string) => { const r = scopedSelect('*', TABLES[name], sc); const q = db.from(name).select(r.select as '*'); return r.key ? q.eq(r.key, sc as string) : q }
    set({ loading: true })
    const [
      { data: revisions, error: e1 },
      { data: materials, error: e2 },
      { data: pos, error: e5 },
      { data: poLines, error: e6 },
      { data: manufacturing, error: e7 },
      { data: releaseNotes, error: e8 },
      { data: releaseLines, error: e9 },
      { data: shipments, error: e10 },
      { data: shipmentLines, error: e11 },
      { data: receipts, error: e12 },
      { data: whLines, error: e13 },
      { data: allocations, error: e14 },
    ] = await Promise.all([
      S('mtl_mto_revisions').order('revision_date', { ascending: false }),
      S('mtl_materials').order('line_no'),
      S('mtl_purchase_orders').order('po_date', { ascending: false }),
      S('mtl_po_lines'),
      S('mtl_manufacturing'),
      S('mtl_release_notes').order('release_date', { ascending: false }),
      S('mtl_release_lines'),
      S('mtl_shipments').order('shipment_date', { ascending: false }),
      S('mtl_shipment_lines'),
      S('mtl_warehouse_receipts').order('receipt_date', { ascending: false }),
      S('mtl_warehouse_lines'),
      S('mtl_allocations').order('allocation_date', { ascending: false }),
    ])
    const firstError = e1 ?? e2 ?? e5 ?? e6 ?? e7 ?? e8 ?? e9 ?? e10 ?? e11 ?? e12 ?? e13 ?? e14
    if (reportError('بارگذاری داده‌های تامین کالا', firstError)) {
      set({ loading: false })
      return
    }
    set(mergePatch(get(), {
      mtoRevisions: (revisions ?? []).map(mtoRevisionFromRow),
      materials: (materials ?? []).map(materialFromRow),
      purchaseOrders: (pos ?? []).map(purchaseOrderFromRow),
      poLines: (poLines ?? []).map(poLineFromRow),
      manufacturing: (manufacturing ?? []).map(manufacturingFromRow),
      releaseNotes: (releaseNotes ?? []).map(releaseNoteFromRow),
      releaseLines: (releaseLines ?? []).map(releaseLineFromRow),
      shipments: (shipments ?? []).map(shipmentFromRow),
      shipmentLines: (shipmentLines ?? []).map(shipmentLineFromRow),
      warehouseReceipts: (receipts ?? []).map(warehouseReceiptFromRow),
      warehouseLines: (whLines ?? []).map(warehouseLineFromRow),
      allocations: (allocations ?? []).map(allocationFromRow),
    }, sc, CHILDREN))
    const coverage = addCoverage(get().coverage, sc)
    set({ coverage, loading: false, loaded: covers(coverage, resolveScope(undefined)) })
  },

  createMtoRevision: async (masterProjectId, data) => {
    const { data: row, error } = await supabase.from('mtl_mto_revisions').insert(mtoRevisionToRow(masterProjectId, data)).select('id').single()
    if (reportError('ایجاد ریویژن MTO', error)) return null
    await get().fetchAll()
    return (row as { id: string } | null)?.id ?? null
  },
  updateMtoRevision: async (id, data) => {
    const { error } = await supabase.from('mtl_mto_revisions').update(mtoRevisionToRow('', data)).eq('id', id)
    if (reportError('ویرایش ریویژن MTO', error)) return
    await get().fetchAll()
  },
  deleteMtoRevision: async (id) => {
    const { error } = await supabase.from('mtl_mto_revisions').delete().eq('id', id)
    if (reportError('حذف ریویژن MTO', error)) return
    set((s) => ({ mtoRevisions: s.mtoRevisions.filter((r) => r.id !== id) }))
  },

  createMaterial: async (masterProjectId, data) => {
    const { data: row, error } = await supabase.from('mtl_materials').insert(materialToRow(masterProjectId, data)).select('id').single()
    if (reportError('ایجاد کالا', error)) return null
    await get().fetchAll()
    return (row as { id: string } | null)?.id ?? null
  },
  bulkCreateMaterials: async (masterProjectId, rows) => {
    const { error } = await supabase.from('mtl_materials').insert(rows.map((r) => materialToRow(masterProjectId, r)))
    if (reportError('وارد کردن فهرست کالا', error)) return false
    await get().fetchAll()
    return true
  },
  updateMaterial: async (id, data) => {
    const { error } = await supabase.from('mtl_materials').update(materialToRow(null, data)).eq('id', id)
    if (reportError('ویرایش کالا', error)) return
    await get().fetchAll()
  },
  deleteMaterial: async (id) => {
    const { error } = await supabase.from('mtl_materials').delete().eq('id', id)
    if (reportError('حذف کالا', error)) return
    set((s) => ({ materials: s.materials.filter((m) => m.id !== id) }))
  },

  createPurchaseOrder: async (masterProjectId, data) => {
    const { data: row, error } = await supabase.from('mtl_purchase_orders').insert(purchaseOrderToRow(masterProjectId, data)).select('id').single()
    if (reportError('ایجاد سفارش خرید', error)) return null
    await get().fetchAll()
    return (row as { id: string } | null)?.id ?? null
  },
  placeOrder: async (masterProjectId, data, lines) => {
    const { data: row, error } = await supabase.from('mtl_purchase_orders').insert(purchaseOrderToRow(masterProjectId, data)).select('id').single()
    if (reportError('ثبت سفارش خرید', error) || !row) return null
    const id = (row as { id: string }).id
    if (lines.length) {
      const { error: e } = await supabase.from('mtl_po_lines').insert(lines.map((l) => poLineToRow(id, l)))
      if (reportError('ثبت اقلام سفارش', e)) { await supabase.from('mtl_purchase_orders').delete().eq('id', id); return null }
    }
    await Promise.all([get().fetchAll(), stagesFollow()])
    return id
  },
  updatePurchaseOrder: async (id, data) => {
    const { error } = await supabase.from('mtl_purchase_orders').update(purchaseOrderToRow(null, data)).eq('id', id)
    if (reportError('ویرایش سفارش خرید', error)) return
    await Promise.all([get().fetchAll(), stagesFollow()])
  },
  deletePurchaseOrder: async (id) => {
    const { error } = await supabase.from('mtl_purchase_orders').delete().eq('id', id)
    if (reportError('حذف سفارش خرید', error)) return
    set((s) => ({ purchaseOrders: s.purchaseOrders.filter((p) => p.id !== id) }))
    await stagesFollow()
  },
  addPoLine: async (poId, data) => {
    const { error } = await supabase.from('mtl_po_lines').insert(poLineToRow(poId, data))
    if (reportError('افزودن قلم سفارش خرید', error)) return
    await Promise.all([get().fetchAll(), stagesFollow()])
  },
  deletePoLine: async (id) => {
    const { error } = await supabase.from('mtl_po_lines').delete().eq('id', id)
    if (reportError('حذف قلم سفارش خرید', error)) return
    set((s) => ({ poLines: s.poLines.filter((l) => l.id !== id) }))
    await stagesFollow()
  },

  upsertManufacturing: async (poLineId, data) => {
    const existing = get().manufacturing.find((m) => m.poLineId === poLineId)
    const { error } = existing
      ? await supabase.from('mtl_manufacturing').update(manufacturingToRow(null, data)).eq('id', existing.id)
      : await supabase.from('mtl_manufacturing').insert(manufacturingToRow(poLineId, data))
    if (reportError('ثبت وضعیت ساخت', error)) return
    await Promise.all([get().fetchAll(), stagesFollow()])
  },

  createReleaseNote: async (masterProjectId, data) => {
    const { data: row, error } = await supabase.from('mtl_release_notes').insert(releaseNoteToRow(masterProjectId, data)).select('id').single()
    if (reportError('ایجاد گواهی ترخیص', error)) return null
    await get().fetchAll()
    return (row as { id: string } | null)?.id ?? null
  },
  deleteReleaseNote: async (id) => {
    const { error } = await supabase.from('mtl_release_notes').delete().eq('id', id)
    if (reportError('حذف گواهی ترخیص', error)) return
    set((s) => ({ releaseNotes: s.releaseNotes.filter((r) => r.id !== id) }))
    await stagesFollow()
  },
  addReleaseLines: async (releaseId, lines) => {
    const { error } = await supabase.from('mtl_release_lines').insert(lines.map((l) => releaseLineToRow(releaseId, l.materialId, l.qty)))
    if (reportError('ثبت اقلام گواهی ترخیص', error)) return false
    await Promise.all([get().fetchAll(), stagesFollow()])
    return true
  },

  createShipment: async (masterProjectId, data) => {
    const { data: row, error } = await supabase.from('mtl_shipments').insert(shipmentToRow(masterProjectId, data)).select('id').single()
    if (reportError('ایجاد محموله', error)) return null
    await get().fetchAll()
    return (row as { id: string } | null)?.id ?? null
  },
  updateShipment: async (id, data) => {
    const { error } = await supabase.from('mtl_shipments').update(shipmentToRow(null, data)).eq('id', id)
    if (reportError('ویرایش محموله', error)) return
    await Promise.all([get().fetchAll(), stagesFollow()])
  },
  deleteShipment: async (id) => {
    const { error } = await supabase.from('mtl_shipments').delete().eq('id', id)
    if (reportError('حذف محموله', error)) return
    set((s) => ({ shipments: s.shipments.filter((sh) => sh.id !== id) }))
    await stagesFollow()
  },
  addShipmentLines: async (shipmentId, lines) => {
    const { error } = await supabase.from('mtl_shipment_lines').insert(lines.map((l) => shipmentLineToRow(shipmentId, l)))
    if (reportError('ثبت اقلام محموله', error)) return false
    await Promise.all([get().fetchAll(), stagesFollow()])
    return true
  },
  linkReceipt: async (id, poId) => {
    const { error } = await supabase.from('mtl_warehouse_receipts').update({ po_id: poId }).eq('id', id)
    if (reportError('اتصال به سفارش', error)) return
    await Promise.all([get().fetchAll(), stagesFollow()])
  },
  linkShipmentLine: async (id, poId) => {
    const { error } = await supabase.from('mtl_shipment_lines').update({ po_id: poId }).eq('id', id)
    if (reportError('اتصال به سفارش', error)) return
    await Promise.all([get().fetchAll(), stagesFollow()])
  },
  deleteShipmentLine: async (id) => {
    const { error } = await supabase.from('mtl_shipment_lines').delete().eq('id', id)
    if (reportError('حذف قلم محموله', error)) return
    set((s) => ({ shipmentLines: s.shipmentLines.filter((l) => l.id !== id) }))
    await stagesFollow()
  },

  createWarehouseReceipt: async (masterProjectId, data) => {
    const { data: row, error } = await supabase.from('mtl_warehouse_receipts').insert(warehouseReceiptToRow(masterProjectId, data)).select('id').single()
    if (reportError('ایجاد رسید انبار', error)) return null
    await get().fetchAll()
    return (row as { id: string } | null)?.id ?? null
  },
  deleteWarehouseReceipt: async (id) => {
    const { error } = await supabase.from('mtl_warehouse_receipts').delete().eq('id', id)
    if (reportError('حذف رسید انبار', error)) return
    set((s) => ({ warehouseReceipts: s.warehouseReceipts.filter((r) => r.id !== id) }))
    await stagesFollow()
  },
  addWarehouseLines: async (receiptId, lines) => {
    const { error } = await supabase.from('mtl_warehouse_lines').insert(lines.map((l) => warehouseLineToRow(receiptId, l)))
    if (reportError('افزودن اقلام رسید انبار', error)) return false
    await Promise.all([get().fetchAll(), stagesFollow()])
    return true
  },
  deleteWarehouseLine: async (id) => {
    const { error } = await supabase.from('mtl_warehouse_lines').delete().eq('id', id)
    if (reportError('حذف قلم رسید انبار', error)) return
    set((s) => ({ warehouseLines: s.warehouseLines.filter((l) => l.id !== id) }))
    await stagesFollow()
  },

  createAllocation: async (masterProjectId, data) => {
    const { error } = await supabase.from('mtl_allocations').insert(allocationToRow(masterProjectId, data))
    if (reportError('ایجاد تخصیص کالا', error)) return
    await get().fetchAll()
  },
  updateAllocation: async (id, data) => {
    const { error } = await supabase.from('mtl_allocations').update(allocationToRow(null, data)).eq('id', id)
    if (reportError('ویرایش تخصیص کالا', error)) return
    await get().fetchAll()
  },
  deleteAllocation: async (id) => {
    const { error } = await supabase.from('mtl_allocations').delete().eq('id', id)
    if (reportError('حذف تخصیص کالا', error)) return
    set((s) => ({ allocations: s.allocations.filter((a) => a.id !== id) }))
  },
  recordConsumption: async (id, additionalQuantity) => {
    const existing = get().allocations.find((a) => a.id === id)
    if (!existing) return
    const quantityConsumed = existing.quantityConsumed + additionalQuantity
    const status = quantityConsumed >= existing.quantityAllocated ? 'consumed' : existing.status
    const { error } = await supabase.from('mtl_allocations').update(allocationToRow(null, { quantityConsumed, status })).eq('id', id)
    if (reportError('ثبت مصرف کالا', error)) return
    await get().fetchAll()
  },
}))

// entering another project (or leaving for the hub/portfolio): read again unless that scope is already in memory
onScopeChange((sc) => { useMaterialStore.setState({ loaded: covers(useMaterialStore.getState().coverage, sc) }) })
