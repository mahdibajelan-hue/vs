import { useMemo, useState } from 'react'
import { DecInput } from '../../components/control/DecInput'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { askNewFile } from '../../lib/itp/place'
import type { MatTab } from '../../lib/control/nav'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { reservations, reservedTotal } from '../../lib/control/reserve'
import { useMaterialModel } from '../../lib/control/useMaterialModel'
import { Chip, DataTable, KpiCard, fmtD, type Col } from '../../../finance/components/fn'
import { FormModal } from '../../../finance/components/FormModal'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { bn, fa, qtyText } from '../../components/control/common'
import { OrderForm } from '../../components/control/OrderForm'
import { DocLinks } from '../../components/control/DocFiles'
import { ReleaseForm, ShipForm, ShipmentHead } from '../../components/control/TrackForms'
import { Unlinked } from './TrackPage'
import { RemoveRecord } from '../../components/control/RemoveRecord'
import { orderAllowance } from '../../lib/control/allowance'
import { useLookupOptions } from '../../lib/control/lookups'
import {
  MANUFACTURING_STATUS_LABEL_FA, PO_STATUSES, PO_STATUS_LABEL_FA, SHIPMENT_STATUS_LABEL_FA,
  type Allocation, type Material, type PoLine, type PoStatus, type PurchaseOrder, type Shipment,
} from '../../types'
import { todayTehran } from '../../../../lib/today'

const Close = ({ onClose, title, sub, children, wide }: { onClose: () => void; title: string; sub?: string; children: React.ReactNode; wide?: boolean }) => (
  <ModalPortal>
  <div className="im-overlay"><div className="im-modal fn-form" style={{ maxWidth: wide ? 900 : 700 }} role="dialog" aria-modal="true" aria-label={title}>
    <div className="im-modal-head"><div><div className="im-modal-title">{title}</div>{sub && <p className="im-helper" style={{ margin: 0 }}>{sub}</p>}</div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
    {children}
  </div></div>
  </ModalPortal>
)
function useCtx(projectId: string) {
  const m = useMaterialModel(projectId)
  const ms = useMaterialStore()
  const cs = useMaterialControlStore()
  const orgs = useMasterDataStore((s) => s.organizations)
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const matOptions = m.materials.map((x) => ({ value: x.id, label: `${x.materialCode} · ${x.description}` }))
  const orgOptions = orgs.map((o) => ({ value: o.id, label: o.name }))
  const orgName = (id: string | null) => orgs.find((o) => o.id === id)?.name ?? '—'
  const pkgOptions = m.packages.map((p) => ({ value: p.id, label: `${p.code} · ${p.title}` }))
  return { m, ms, cs, byId, matOptions, orgOptions, orgName, pkgOptions, can: cs.can(projectId, 'edit_packages') }
}

/** The orders placed with suppliers and their lines. A package can be bought with several orders; what is ordered, on its way and late is read from here. */
export function OrdersPage({ projectId, onGo }: { projectId: string; onGo: (t: MatTab, s?: string) => void }) {
  const c = useCtx(projectId)
  const { m, ms, byId } = c
  const [form, setForm] = useState<PurchaseOrder | 'new' | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const [rm, setRm] = useState<{ id: string; label: string; conseq: string[] } | null>(null)
  const pos = m.data.purchaseOrders
  const poValue = (id: string) => ms.poLines.filter((l) => l.poId === id).reduce((a, l) => a + l.quantityOrdered * l.unitPrice, 0)
  const pkgName = (id: string | null) => m.packages.find((p) => p.id === id)?.code ?? '—'

  const poCols: Col<PurchaseOrder>[] = [
    { key: 'n', label: 'سفارش خرید', render: (r) => <><span className="strong">{r.poNumber} {r.isDemo && <span className="mt-demo">آزمایشی</span>}</span><span className="sub">{fmtD(r.poDate)}</span></> },
    { key: 's', label: 'وضعیت', render: (r) => <Chip tone={r.status === 'completed' ? 'good' : r.status === 'cancelled' ? 'neutral' : r.status === 'draft' ? 'neutral' : 'warn'}>{PO_STATUS_LABEL_FA[r.status]}</Chip> },
    { key: 'p', label: 'بسته', render: (r) => pkgName(r.packageId) }, { key: 'o', label: 'تأمین‌کننده', render: (r) => c.orgName(r.supplierOrgId) },
    { key: 'l', label: 'اقلام', num: true, render: (r) => fa(ms.poLines.filter((l) => l.poId === r.id).length) },
    { key: 'v', label: 'ارزش (میلیارد)', num: true, render: (r) => bn(poValue(r.id)), sort: (r) => poValue(r.id) },
    { key: 'a', label: '', render: (r) => c.can ? <span className="fn-row-actions"><button aria-label="ویرایش" onClick={(e) => { e.stopPropagation(); setForm(r) }}><Pencil size={14} /></button><button className="danger" aria-label="حذف" onClick={(e) => { e.stopPropagation(); setRm({ id: r.id, label: `${r.poNumber} · ${c.orgName(r.supplierOrgId)}`, conseq: [`${fa(ms.poLines.filter((l) => l.poId === r.id).length)} قلم سفارش و وضعیت ساخت و بازرسی آن‌ها حذف می‌شود`, 'پس از حذف، مقدار «سفارش‌شده» این اقلام کم می‌شود و مرحله‌های وابسته به سفارش دیگر پشتوانه ندارند', 'رسیدهای انبار و حمل‌های ثبت‌شده حذف نمی‌شوند'] }) }}><Trash2 size={14} /></button></span> : null },
  ]
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="fn-kpis"><KpiCard i={0} label="بستهٔ بدون سفارش" value={fa(m.packages.filter((p) => p.status === 'active' && !pos.some((o) => o.packageId === p.id && o.status !== 'cancelled')).length)} /><KpiCard i={1} label="سفارش‌های فعال" value={fa(pos.filter((p) => p.status === 'issued' || p.status === 'active').length)} /><KpiCard i={2} label="ارزش سفارش‌ها" value={bn(pos.filter((p) => p.status !== 'cancelled' && p.status !== 'draft').reduce((a, p) => a + poValue(p.id), 0))} unit="میلیارد ریال" /><KpiCard i={3} label="قلم بدون سفارش" value={fa(m.materials.filter((x) => (m.positions.get(x.id)?.contractorRequired ?? 0) > 0 && (m.positions.get(x.id)?.ordered ?? 0) === 0).length)} tone="warn" /></div>
      <div className="mt-filters"><p className="im-helper" style={{ margin: 0 }}>بسته را انتخاب کنید تا اقلام، مقدار باقی‌مانده، قیمت و تأمین‌کننده خودکار بیاید؛ سفارش در همان یک فرم کامل ثبت می‌شود.</p>{c.can && <button className="im-btn im-btn-primary im-btn-sm" style={{ marginInlineStart: 'auto' }} onClick={() => setForm('new')}><Plus size={14} /> سفارش جدید</button>}</div>
      <DataTable cols={poCols} rows={pos} rowKey={(r) => r.id} onRow={(r) => setDetail(r.id)} empty="سفارشی ثبت نشده است." />

      {form === 'new' && <OrderForm projectId={projectId} model={m} onClose={() => setForm(null)} />}
      {form && form !== 'new' && <FormModal title={`ویرایش ${form.poNumber}`} submitLabel="ذخیره" onClose={() => setForm(null)}
        fields={[{ key: 'n', label: 'شمارهٔ سفارش', kind: 'text', required: true }, { key: 'd', label: 'تاریخ', kind: 'date', required: true }, { key: 's', label: 'وضعیت', kind: 'select', required: true, options: PO_STATUSES.map((s) => ({ value: s, label: PO_STATUS_LABEL_FA[s] })) }, { key: 'o', label: 'تأمین‌کننده / سازنده', kind: 'select', options: c.orgOptions }, { key: 'p', label: 'بستهٔ خرید', kind: 'select', options: c.pkgOptions }, { key: 'c', label: 'ارز', kind: 'text' }, { key: 'x', label: 'یادداشت', kind: 'text', span: 2 }]}
        initial={{ n: form.poNumber, d: form.poDate, s: form.status, o: form.supplierOrgId ?? '', p: form.packageId ?? '', c: form.currency, x: form.notes }}
        onSubmit={async (v) => { await ms.updatePurchaseOrder(form.id, { poNumber: String(v.n), poDate: String(v.d), status: v.s as PoStatus, supplierOrgId: (v.o as string) || null, packageId: (v.p as string) || null, currency: String(v.c || 'IRR'), notes: String(v.x ?? '') }) }} />}
      {rm && <RemoveRecord kind="po" id={rm.id} label={rm.label} consequences={rm.conseq} onClose={() => setRm(null)} />}
      {detail && <PoDetail id={detail} c={c} byId={byId} onClose={() => setDetail(null)} onFile={(mat) => { askNewFile({ po: detail, mat }); onGo('make', 'dossiers') }} />}
    </div>
  )
}

type Ctx = ReturnType<typeof useCtx>
function PoDetail({ id, c, byId, onClose, onFile }: { id: string; c: Ctx; byId: Map<string, Material>; onClose: () => void; onFile: (mat: string) => void }) {
  const ms = useMaterialStore()
  const po = ms.purchaseOrders.find((x) => x.id === id)
  const lines = ms.poLines.filter((l) => l.poId === id)
  const [f, setF] = useState<{ mat: string; qty: number; price: number; date: string; reason: string }>({ mat: '', qty: 0, price: 0, date: '', reason: '' })
  const model = useMaterialModel(po?.masterProjectId ?? null)
  const allow = f.mat ? orderAllowance(model.positions.get(f.mat)!, 'order') : null
  const over = !!allow && f.qty > allow.remaining + 1e-9
  const reasonNeeded = !!allow && (allow.state === 'locked' || over)
  if (!po) return null
  const mf = (l: PoLine) => ms.manufacturing.find((x) => x.poLineId === l.id)
  return (
    <Close wide title={`سفارش ${po.poNumber}`} sub={`${PO_STATUS_LABEL_FA[po.status]} · ${c.orgName(po.supplierOrgId)}`} onClose={onClose}>
      <DataTable rows={lines} rowKey={(l) => l.id} empty="هنوز قلمی در سفارش نیست." foot cols={[
        { key: 'm', label: 'قلم', render: (l) => <span className="strong">{byId.get(l.materialId)?.description ?? '—'}</span> }, { key: 'q', label: 'مقدار', num: true, render: (l) => `${fa(l.quantityOrdered, 2)} ${byId.get(l.materialId)?.unit ?? ''}` },
        { key: 'p', label: 'قیمت واحد', num: true, render: (l) => fa(l.unitPrice) }, { key: 'v', label: 'ارزش (میلیارد)', num: true, render: (l) => bn(l.quantityOrdered * l.unitPrice, 2), foot: <b>{bn(lines.reduce((a, l) => a + l.quantityOrdered * l.unitPrice, 0), 2)}</b> },
        { key: 'd', label: 'تحویل برنامه‌ای', render: (l) => fmtD(l.plannedDeliveryDate) }, { key: 's', label: 'ساخت', render: (l) => { const x = mf(l); return <Chip tone={x?.status === 'ready_for_shipment' || x?.status === 'fat_passed' ? 'good' : x?.status === 'fat_failed' ? 'bad' : 'neutral'}>{MANUFACTURING_STATUS_LABEL_FA[x?.status ?? 'not_started']}</Chip> } },
        { key: 'g', label: 'پروندهٔ کالا', render: (l) => (po.status === 'cancelled' ? '—' : <button className="im-btn im-btn-sm" onClick={() => onFile(l.materialId)} title="ITP، بازرسی و Final Book این قلم">پرونده</button>) },
        { key: 'x', label: '', render: (l) => c.can ? <button className="im-btn im-btn-sm" aria-label="حذف" onClick={() => void ms.deletePoLine(l.id)}><Trash2 size={13} /></button> : null }]} />
      {c.can && (
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr auto', gap: 6, marginTop: 10, alignItems: 'start' }}>
          <select value={f.mat} onChange={(e) => { const x = byId.get(e.target.value); const a = x ? orderAllowance(model.positions.get(x.id)!, 'order') : null; setF({ ...f, mat: e.target.value, price: x?.unitPrice ?? 0, qty: a?.remaining ?? 0, reason: a?.state === 'shortage' ? a.reasonAuto : '' }) }} aria-label="قلم"><option value="">قلم…</option>{c.matOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
          <DecInput placeholder="مقدار" value={f.qty} onValue={(n) => setF({ ...f, qty: n })} label="مقدار" />
          <DecInput placeholder="قیمت واحد" value={f.price} onValue={(n) => setF({ ...f, price: n })} label="قیمت واحد" />
          <JalaliDateInput value={f.date} onChange={(x) => setF({ ...f, date: x })} />
          <button className="im-btn im-btn-primary im-btn-sm" disabled={!f.mat || f.qty <= 0 || (reasonNeeded && !f.reason.trim())} onClick={async () => { await ms.addPoLine(id, { materialId: f.mat, quantityOrdered: f.qty, unitPrice: f.price, plannedDeliveryDate: f.date || null, exceptionReason: f.reason.trim() }); setF({ mat: '', qty: 0, price: 0, date: '', reason: '' }) }}><Plus size={13} /> افزودن</button>
          {allow && <p className={`mt-allow ${allow.state}`} style={{ gridColumn: '1 / -1' }}>{allow.state === 'open' ? `باقی‌مانده برای سفارش: ${qtyText(allow.remaining, byId.get(f.mat)?.unit ?? '')}.` : allow.state === 'shortage' ? `این قلم قبلاً به‌اندازهٔ نیاز سفارش شده ولی کسری دارد (${qtyText(allow.remaining, byId.get(f.mat)?.unit ?? '')} بدون پوشش).` : 'این قلم قبلاً به‌اندازهٔ نیاز سفارش شده است؛ سفارش مجدد فقط با ثبت استثنا و علت ممکن است.'}{over && allow.state === 'open' ? ' مقدار واردشده از باقی‌مانده بیشتر است.' : ''}</p>}
          {reasonNeeded && <div style={{ gridColumn: '1 / -1' }}><input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="علت استثنا (لازم است) — مثلاً ضایعات، رد بازرسی ورودی، تغییر طراحی با مجوز" aria-label="علت استثنا" /></div>}
        </div>
      )}
    </Close>
  )
}

/** All shipments of the project, whatever order they belong to. The way of one order is its file («پروندهٔ سفارش‌ها»). */
export function ShippingPage({ projectId }: { projectId: string }) {
  const c = useCtx(projectId)
  const { m, ms, byId } = c
  const [form, setForm] = useState<'ship' | null>(null)
  const [edit, setEdit] = useState<Shipment | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const ships = ms.shipments.filter((s) => s.masterProjectId === projectId)
  const releases = ms.releaseNotes.filter((r) => r.masterProjectId === projectId)
  const sh = ships.find((s) => s.id === open)
  const poNo = (id: string | null | undefined) => ms.purchaseOrders.find((p) => p.id === id)?.poNumber
  const cols: Col<Shipment>[] = [
    { key: 'n', label: 'محموله', render: (s) => <><span className="strong">{s.shipmentNumber}</span><span className="sub">{fmtD(s.shipmentDate)} · {s.carrier}</span></> },
    { key: 'p', label: 'سفارش', render: (s) => { const ls = ms.shipmentLines.filter((l) => l.shipmentId === s.id); return [...new Set(ls.map((l) => (l.employerItemId ? 'کالای کارفرما' : poNo(l.poId) ?? 'بدون سفارش')))].join('، ') || 'بدون قلم' } },
    { key: 'r', label: 'مسیر', render: (s) => `${s.origin || '—'} ← ${s.destination || '—'}` },
    { key: 's', label: 'وضعیت', render: (s) => <Chip tone={s.status === 'delivered' ? 'good' : s.status === 'planned' ? 'neutral' : 'warn'}>{SHIPMENT_STATUS_LABEL_FA[s.status]}</Chip> },
    { key: 'e', label: 'ورود برنامه‌ای', render: (s) => <>{fmtD(s.eta)}{s.ata && <span className="sub">واقعی {fmtD(s.ata)}</span>}{!s.ata && s.eta && s.eta < m.today && s.status !== 'delivered' && <span className="sub" style={{ color: 'var(--im-coral)' }}>{fa(Math.round((Date.parse(m.today) - Date.parse(s.eta)) / 86400000))} روز تأخیر</span>}</> },
    { key: 'a', label: '', render: (s) => c.can ? <span className="fn-row-actions"><button aria-label="ویرایش" onClick={(e) => { e.stopPropagation(); setEdit(s) }}><Pencil size={14} /></button><button className="danger" aria-label="حذف" onClick={(e) => { e.stopPropagation(); if (window.confirm('محموله حذف شود؟')) void ms.deleteShipment(s.id) }}><Trash2 size={14} /></button></span> : null },
  ]
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="fn-kpis"><KpiCard i={0} label="محموله‌های در راه" value={fa(ships.filter((s) => s.status === 'in_transit' || s.status === 'customs').length)} /><KpiCard i={1} label="تحویل‌شده" value={fa(ships.filter((s) => s.status === 'delivered').length)} tone="good" /><KpiCard i={2} label="گواهی‌های ترخیص" value={fa(releases.length)} /><KpiCard i={3} label="اقلام بدون سفارش" value={fa(m.track.unlinked.length)} tone={m.track.unlinked.length ? 'warn' : 'good'} /></div>
      <div className="mt-filters"><b>محموله‌ها</b>{c.can && <button className="im-btn im-btn-primary im-btn-sm" style={{ marginInlineStart: 'auto' }} onClick={() => setForm('ship')}><Plus size={14} /> محمولهٔ جدید</button>}</div>
      <DataTable cols={cols} rows={ships} rowKey={(s) => s.id} onRow={(s) => setOpen(s.id)} empty="محموله‌ای ثبت نشده است." />
      <Unlinked model={m} projectId={projectId} />
      {form === 'ship' && <ShipForm projectId={projectId} model={m} onClose={() => setForm(null)} />}
      {edit && <ShipmentHead s={edit} onClose={() => setEdit(null)} />}
      {sh && (
        <Close wide title={`اقلام محمولهٔ ${sh.shipmentNumber}`} onClose={() => setOpen(null)}>
          <DataTable rows={ms.shipmentLines.filter((l) => l.shipmentId === sh.id)} rowKey={(l) => l.id} empty="قلمی در محموله نیست؛ با «محمولهٔ جدید» به محمولهٔ برنامه‌ریزی‌شده اضافه کنید." cols={[{ key: 'm', label: 'قلم', render: (l) => <><span className="strong">{byId.get(l.materialId)?.description ?? '—'}</span><span className="sub">{l.employerItemId ? 'کالای کارفرما' : poNo(l.poId) ?? 'بدون سفارش'}</span></> }, { key: 'q', label: 'مقدار', num: true, render: (l) => `${fa(l.quantityShipped, 2)} ${byId.get(l.materialId)?.unit ?? ''}` }, { key: 'x', label: '', render: (l) => c.can ? <button className="im-btn im-btn-sm" aria-label="حذف" onClick={() => void ms.deleteShipmentLine(l.id)}><Trash2 size={13} /></button> : null }]} />
        </Close>
      )}
    </div>
  )
}

/** Allocation of accepted stock to a station or work front. Use is recorded as issue vouchers in the ledger («انتقال، مصرف و ضایعات»). */
/** Every release note of the project: what may leave the maker, by which order. */
export function ReleasePage({ projectId }: { projectId: string }) {
  const c = useCtx(projectId)
  const { m, ms } = c
  const [form, setForm] = useState(false)
  const releases = ms.releaseNotes.filter((r) => r.masterProjectId === projectId)
  const poNo = (id: string | null | undefined) => ms.purchaseOrders.find((p) => p.id === id)?.poNumber
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="mt-filters"><b>گواهی ترخیص (مجوز حمل)</b>{c.can && <button className="im-btn im-btn-sm" style={{ marginInlineStart: 'auto' }} onClick={() => setForm(true)}><Plus size={14} /> گواهی جدید</button>}</div>
      <DataTable rows={releases} rowKey={(r) => r.id} empty="گواهی ترخیصی ثبت نشده است." cols={[{ key: 'n', label: 'گواهی', render: (r) => <><span className="strong">{r.releaseNumber}</span>{r.doc && <DocLinks files={[{ path: r.doc, name: 'سند' }]} />}</> }, { key: 'd', label: 'تاریخ', render: (r) => fmtD(r.releaseDate) }, { key: 'p', label: 'سفارش', render: (r) => poNo(r.poId) ?? '—' }, { key: 'l', label: 'اقلام', num: true, render: (r) => fa(ms.releaseLines.filter((l) => l.releaseId === r.id).length) }, { key: 'x', label: '', render: (r) => c.can ? <button className="im-btn im-btn-sm" aria-label="حذف" onClick={() => { if (window.confirm('گواهی ترخیص حذف شود؟')) void ms.deleteReleaseNote(r.id) }}><Trash2 size={13} /></button> : null }]} />
      {form && <ReleaseForm projectId={projectId} model={m} onClose={() => setForm(false)} />}
    </div>
  )
}

export function AllocationsPage({ projectId }: { projectId: string }) {
  const c = useCtx(projectId)
  const facOpts = useLookupOptions(projectId, 'facility'), frontOpts = useLookupOptions(projectId, 'front')
  const { m, ms, byId } = c
  const [form, setForm] = useState<Allocation | 'new' | null>(null)
  const allocs = m.data.allocations
  const canPost = c.cs.can(projectId, 'post_txn')
  const txnsOf = (id: string) => m.data.txns.filter((t) => t.materialId === id)
  /** how much of the reservations of the item would have no goods behind them, with this allocation in place */
  const beyond = (id: string, next: Pick<Allocation, 'facility' | 'front' | 'quantityAllocated'>) => {
    const own = form && form !== 'new' ? form.id : ''
    return reservedTotal(reservations([...allocs.filter((x) => x.materialId === id && x.id !== own), { ...next, status: 'allocated' as const }], txnsOf(id))) - (m.positions.get(id)?.onHand ?? 0)
  }
  const nextOf = (v: Record<string, unknown>) => ({ facility: String(v.f ?? ''), front: String(v.fr ?? ''), quantityAllocated: Number(v.q) || 0 })
  const cols: Col<Allocation>[] = [
    { key: 'm', label: 'قلم', render: (a) => <><span className="strong">{byId.get(a.materialId)?.description ?? '—'}</span><span className="sub fn-code">{byId.get(a.materialId)?.materialCode}</span></> },
    { key: 'w', label: 'برنامهٔ کاری / جبهه', render: (a) => <>{a.workPackageName || a.workPackageCode || '—'}<span className="sub">{[a.facility, a.front].filter(Boolean).join(' · ')}</span></> },
    { key: 'q', label: 'تخصیص', num: true, render: (a) => `${fa(a.quantityAllocated, 2)} ${byId.get(a.materialId)?.unit ?? ''}` },
    { key: 'u', label: 'هنوز برداشت نشده', num: true, render: (a) => fa(a.status === 'returned' ? 0 : reservations([a], txnsOf(a.materialId))[0].open, 2) },
    { key: 'd', label: 'تاریخ', render: (a) => fmtD(a.allocationDate) }, { key: 's', label: 'وضعیت', render: (a) => <Chip tone={a.status === 'returned' ? 'neutral' : 'good'}>{a.status === 'allocated' ? 'تخصیص‌یافته' : a.status === 'consumed' ? 'مصرف‌شده' : 'برگشت‌شده'}</Chip> },
    { key: 'a', label: '', render: (a) => canPost ? <span className="fn-row-actions"><button aria-label="ویرایش" onClick={() => setForm(a)}><Pencil size={14} /></button><button className="danger" aria-label="حذف" onClick={() => { if (window.confirm('تخصیص حذف شود؟')) void ms.deleteAllocation(a.id) }}><Trash2 size={14} /></button></span> : null },
  ]
  const unalloc = m.materials.filter((x) => (m.positions.get(x.id)?.onHand ?? 0) > 0 && (m.positions.get(x.id)?.allocated ?? 0) === 0)
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="fn-kpis"><KpiCard i={0} label="تخصیص‌ها" value={fa(allocs.length)} /><KpiCard i={1} label="موجودی بدون تخصیص" value={fa(unalloc.length)} unit="قلم" tone={unalloc.length ? 'warn' : 'good'} hint="کالای پذیرفته‌شده که برای محل مصرفی تخصیص نیافته" /></div>
      <div className="mt-filters"><p className="im-helper" style={{ margin: 0 }}>تخصیص یعنی رزرو کالای پذیرفته‌شده برای یک ایستگاه یا جبهه؛ برداشت آن با حواله‌ای انجام می‌شود که همان ایستگاه و جبهه در آن نوشته شده باشد و حوالهٔ جبهه‌های دیگر به آن نمی‌رسد.</p>{canPost && <button className="im-btn im-btn-primary im-btn-sm" style={{ marginInlineStart: 'auto' }} onClick={() => setForm('new')}><Plus size={14} /> تخصیص جدید</button>}</div>
      <DataTable cols={cols} rows={allocs} rowKey={(a) => a.id} empty="تخصیصی ثبت نشده است." />
      {form && <FormModal title={form === 'new' ? 'تخصیص جدید' : 'ویرایش تخصیص'} submitLabel="ذخیره" onClose={() => setForm(null)}
        fields={[{ key: 'm', label: 'قلم', kind: 'select', required: true, options: c.matOptions, span: 2, disabled: form !== 'new' }, { key: 'q', label: 'مقدار تخصیص', kind: 'num', required: true }, { key: 'd', label: 'تاریخ', kind: 'date', required: true }, { key: 'wc', label: 'کد برنامهٔ کاری', kind: 'text' }, { key: 'wn', label: 'نام برنامهٔ کاری', kind: 'text' }, { key: 'f', label: 'ایستگاه', kind: 'select', options: facOpts }, { key: 'fr', label: 'جبهه کاری', kind: 'select', options: frontOpts }]}
        initial={{ m: form === 'new' ? '' : form.materialId, q: form === 'new' ? 0 : form.quantityAllocated, d: form === 'new' ? todayTehran() : form.allocationDate, wc: form === 'new' ? '' : form.workPackageCode, wn: form === 'new' ? '' : form.workPackageName, f: form === 'new' ? '' : form.facility, fr: form === 'new' ? '' : form.front }}
        preview={(v) => { const p = m.positions.get(String(v.m)); const short = p ? beyond(String(v.m), nextOf(v)) : 0; return p ? <span>{short > 1e-6 && <b style={{ color: 'var(--im-coral)' }}>{fa(short, 2)} {p.unit} بیش از موجودی آزاد است و ثبت نمی‌شود. </b>}موجودی آزاد (رزرونشده): <b>{fa(p.available, 2)} {p.unit}</b> · موجودی قابل‌مصرف {fa(p.onHand, 2)}</span> : null }}
        onSubmit={async (v) => { if (beyond(String(v.m), nextOf(v)) > 1e-6) return false; const d = { materialId: String(v.m), quantityAllocated: Number(v.q) || 0, allocationDate: String(v.d), workPackageCode: String(v.wc ?? ''), workPackageName: String(v.wn ?? ''), facility: String(v.f ?? ''), front: String(v.fr ?? ''), status: 'allocated' as const }; if (form === 'new') await ms.createAllocation(projectId, d); else await ms.updateAllocation(form.id, { quantityAllocated: d.quantityAllocated, allocationDate: d.allocationDate, workPackageCode: d.workPackageCode, workPackageName: d.workPackageName, facility: d.facility, front: d.front }) }} />}
    </div>
  )
}
