import { useMemo, useState } from 'react'
import { useMaterialStore } from '../../store/useMaterialStore'
import type { MaterialModel } from '../../lib/control/useMaterialModel'
import { STEP_FA, free, left, skips, type OrderTrack, type TrackStep } from '../../lib/control/orderTrack'
import { nextNo } from '../../lib/control/thirdParty'
import { FormModal, type FieldDef } from '../../../finance/components/FormModal'
import { todayTehran } from '../../../../lib/today'
import { MANUFACTURING_STATUSES, MANUFACTURING_STATUS_LABEL_FA, SHIPMENT_STATUSES, SHIPMENT_STATUS_LABEL_FA, type ManufacturingStatus, type PoLine, type Shipment, type ShipmentStatus } from '../../types'
import { DecInput } from './DecInput'
import { DocFiles, type DocFile } from './DocFiles'
import { fa, qtyText } from './common'

/** What goes into a release note or a shipment: goods of an order, or goods of the employer. */
interface Row { key: string; materialId: string; emp: string | null; title: string; unit: string; qty: number; max: number; hint: string }
const COMMON = { doc: 'سند (گواهی، بارنامه یا فهرست بسته‌بندی)' }

function rowsOf(t: OrderTrack, k: TrackStep, m: MaterialModel, prefill: boolean): Row[] {
  return t.lines.filter((l) => left(l, k) > 0).map((l) => {
    const x = m.materials.find((y) => y.id === l.materialId), ready = Math.min(free(l, k), left(l, k))
    return { key: l.materialId, materialId: l.materialId, emp: null, title: x?.description || x?.materialCode || '—', unit: x?.unit ?? '', qty: prefill ? ready : 0, max: left(l, k), hint: `آماده برای این مرحله ${fa(ready, 2)} از ${fa(l.ordered, 2)}` }
  })
}

/** The quantities of one step, filled with what the step before it has passed; asks for a reason when more is entered. */
function useLines(first: Row[], t: OrderTrack | undefined, k: TrackStep) {
  const [rows, setRows] = useState(first)
  const chosen = rows.filter((r) => r.qty > 0)
  const over = chosen.filter((r) => r.qty > r.max + 1e-6)
  const jumped = t ? [...new Set(chosen.filter((r) => !r.emp).map((r) => skips(t.lines.find((l) => l.materialId === r.materialId), k, r.qty)).filter((x): x is TrackStep => !!x))] : []
  const table = (
    <div className="im-field"><label>اقلام و مقدار</label>
      {rows.length === 0 ? <p className="im-helper" style={{ margin: 0 }}>قلمی برای این مرحله باقی نمانده است.</p> : (
        <div className="fn-tbl-wrap" style={{ maxHeight: 260 }}><table className="fn-tbl"><tbody>{rows.map((r) => (
          <tr key={r.key}><td><span className="strong">{r.title}</span><span className="sub">{r.hint}</span></td>
            <td style={{ width: 130 }}><DecInput label={`مقدار ${r.title}`} value={r.qty} onValue={(q) => setRows(rows.map((x) => (x.key === r.key ? { ...x, qty: q } : x)))} />{r.qty > r.max + 1e-6 && <span className="sub" style={{ color: 'var(--im-coral)' }}>حداکثر {fa(r.max, 2)}</span>}</td><td>{r.unit}</td></tr>))}</tbody></table></div>)}
      {jumped.length > 0 && <p className="mt-allow shortage" role="alert" style={{ marginTop: 6 }}>«{jumped.map((s) => STEP_FA[s]).join('، ')}» برای این مقدار ثبت نشده است. می‌توانید ادامه دهید، ولی علت را بنویسید.</p>}
    </div>
  )
  return { rows, setRows, chosen, over, jumped, table }
}
const reasonField = (jumped: TrackStep[]): FieldDef[] => (jumped.length ? [{ key: 'why', label: 'علت رد شدن از مرحلهٔ قبل', kind: 'text', required: true, span: 2 }] : [])

/** One line of an order at the maker: how much of it is ready, and the factory test. */
export function MakingForm({ projectId, model: m, line, onClose }: { projectId: string; model: MaterialModel; line: PoLine; onClose: () => void }) {
  const ms = useMaterialStore()
  const f = ms.manufacturing.find((x) => x.poLineId === line.id), x = m.materials.find((y) => y.id === line.materialId)
  const [files, setFiles] = useState<DocFile[]>(f?.doc ? [{ path: f.doc, name: 'گزارش FAT' }] : [])
  const whole = (s: unknown) => s === 'fat_passed' || s === 'ready_for_shipment'
  return (
    <FormModal title={`ساخت و FAT · ${x?.description ?? ''}`} subtitle={`سفارش ${qtyText(line.quantityOrdered, x?.unit ?? '')}`} submitLabel="ثبت" onClose={onClose}
      fields={[{ key: 's', label: 'وضعیت', kind: 'select', required: true, options: MANUFACTURING_STATUSES.map((s) => ({ value: s, label: MANUFACTURING_STATUS_LABEL_FA[s] })) },
        { key: 'q', label: `مقدار آماده و تست‌شده (${x?.unit ?? ''})`, kind: 'num', hint: 'برای آمادگی بخشی از سفارش؛ با «FAT موفق» خالی بماند یعنی همهٔ مقدار', show: (v) => v.s !== 'fat_failed' },
        { key: 'p', label: 'آمادگی برنامه‌ای', kind: 'date' }, { key: 'a', label: 'آمادگی واقعی', kind: 'date' }, { key: 'f', label: 'تاریخ FAT', kind: 'date' },
        { key: 'l', label: 'زمان تأمین طولانی', kind: 'select', options: [{ value: '0', label: 'خیر' }, { value: '1', label: 'بله' }] }, { key: 'n', label: 'یادداشت', kind: 'text', span: 2 }]}
      initial={{ s: f?.status ?? 'in_progress', q: f?.readyQty ?? null, l: f?.isLongLead ? '1' : '0', p: f?.plannedReadyDate ?? line.plannedDeliveryDate ?? null, a: f?.actualReadyDate ?? null, f: f?.fatDate ?? null, n: f?.notes ?? '' }}
      extra={<div className="im-field"><label>گزارش FAT یا گواهی سازنده</label><DocFiles projectId={projectId} files={files} onChange={setFiles} single /></div>}
      preview={(v) => (Number(v.q) > line.quantityOrdered + 1e-6 ? <b style={{ color: 'var(--im-coral)' }}>مقدار آماده از سفارش بیشتر است.</b> : null)}
      onSubmit={async (v) => {
        const q = v.q == null || v.q === '' || (Number(v.q) === 0 && whole(v.s)) ? null : Number(v.q)
        if (q != null && q > line.quantityOrdered + 1e-6) return false
        await ms.upsertManufacturing(line.id, { status: v.s as ManufacturingStatus, readyQty: q, doc: files[0]?.path ?? '', isLongLead: v.l === '1', plannedReadyDate: (v.p as string) || null, actualReadyDate: (v.a as string) || null, fatDate: (v.f as string) || null, notes: String(v.n ?? '') })
      }} />
  )
}

/** Permission to ship, for the goods of one order. */
export function ReleaseForm({ projectId, model: m, po, onClose }: { projectId: string; model: MaterialModel; po?: string; onClose: () => void }) {
  const ms = useMaterialStore()
  const orders = m.track.orders.filter((o) => o.lines.some((l) => left(l, 'release') > 0) && o.po.status !== 'draft')
  const [id, setId] = useState(po ?? ''), t = m.track.byPo.get(id)
  return <ReleaseBody key={id} projectId={projectId} model={m} t={t} onClose={onClose} used={ms.releaseNotes.filter((r) => r.masterProjectId === projectId).map((r) => r.releaseNumber)}
    source={<div className="im-field"><label htmlFor="rl-po">سفارش خرید *</label><select id="rl-po" value={id} onChange={(e) => setId(e.target.value)}><option value="">انتخاب کنید…</option>{orders.map((o) => <option key={o.po.id} value={o.po.id}>{o.po.poNumber}</option>)}</select></div>} />
}
function ReleaseBody({ projectId, model, t, used, source, onClose }: { projectId: string; model: MaterialModel; t?: OrderTrack; used: string[]; source: React.ReactNode; onClose: () => void }) {
  const ms = useMaterialStore()
  const g = useLines(t ? rowsOf(t, 'release', model, true) : [], t, 'release')
  const [files, setFiles] = useState<DocFile[]>([])
  return (
    <FormModal title="گواهی ترخیص (مجوز حمل)" submitLabel="ثبت گواهی" onClose={onClose}
      fields={[{ key: 'n', label: 'شمارهٔ گواهی', kind: 'text', required: true }, { key: 'd', label: 'تاریخ', kind: 'date', required: true }, ...reasonField(g.jumped), { key: 'note', label: 'توضیح', kind: 'text', span: 2 }]}
      initial={{ n: nextNo('REL', used), d: todayTehran(), why: '', note: '' }}
      extra={<div style={{ display: 'grid', gap: 10 }}>{source}{t && g.table}<div className="im-field"><label>{COMMON.doc}</label><DocFiles projectId={projectId} files={files} onChange={setFiles} single /></div></div>}
      onSubmit={async (v) => {
        if (!t || !g.chosen.length || g.over.length) return false
        const id = await ms.createReleaseNote(projectId, { releaseNumber: String(v.n), releaseDate: String(v.d), poId: t.po.id, notes: String(v.note ?? ''), doc: files[0]?.path ?? '', skipReason: g.jumped.length ? String(v.why) : '' })
        if (!id) return false
        if (await ms.addReleaseLines(id, g.chosen.map((r) => ({ materialId: r.materialId, qty: r.qty })))) return true
        await ms.deleteReleaseNote(id) // no note without its goods
        return false
      }} />
  )
}

/** A shipment, with its goods: of an order, or of the employer. An open shipment can take more goods. */
export function ShipForm({ projectId, model: m, po, employerItem, onClose }: { projectId: string; model: MaterialModel; po?: string; employerItem?: string; onClose: () => void }) {
  const orders = m.track.orders.filter((o) => o.lines.some((l) => left(l, 'shipping') > 0) && o.po.status !== 'draft'), giving = m.employer.filter((r) => r.shippable > 0)
  const [src, setSrc] = useState(po ?? (employerItem ? 'employer' : ''))
  return <ShipBody key={src} projectId={projectId} model={m} src={src} employerItem={employerItem} onClose={onClose}
    source={<div className="im-field"><label htmlFor="sh-src">کالای کدام سفارش؟ *</label><select id="sh-src" value={src} onChange={(e) => setSrc(e.target.value)}><option value="">انتخاب کنید…</option>{giving.length > 0 && <option value="employer">کالای کارفرما، آمادهٔ ارسال ({fa(giving.length)} ردیف)</option>}{orders.map((o) => <option key={o.po.id} value={o.po.id}>{o.po.poNumber}</option>)}</select></div>} />
}
function ShipBody({ projectId, model: m, src, employerItem, source, onClose }: { projectId: string; model: MaterialModel; src: string; employerItem?: string; source: React.ReactNode; onClose: () => void }) {
  const ms = useMaterialStore()
  const t = m.track.byPo.get(src)
  const all = ms.shipments.filter((s) => s.masterProjectId === projectId), open = all.filter((s) => s.status === 'planned')
  const first = useMemo<Row[]>(() => {
    if (t) return rowsOf(t, 'shipping', m, true)
    if (src !== 'employer') return []
    return m.employer.filter((r) => r.shippable > 0).map((r) => { const x = m.materials.find((y) => y.id === r.item.materialId); return { key: r.item.id, materialId: r.item.materialId, emp: r.item.id, title: x?.description ?? '—', unit: x?.unit ?? '', qty: !employerItem || employerItem === r.item.id ? r.shippable : 0, max: r.shippable, hint: `آمادهٔ ارسال ${fa(r.shippable, 2)}` } })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const g = useLines(first, t, 'shipping')
  const [files, setFiles] = useState<DocFile[]>([])
  const isNew = (v: Record<string, unknown>) => v.ship === 'new'
  return (
    <FormModal title="ثبت محموله" submitLabel="ثبت محموله" onClose={onClose}
      fields={[...(open.length ? [{ key: 'ship', label: 'محموله', kind: 'select', required: true, span: 2, options: [{ value: 'new', label: 'محمولهٔ جدید' }, ...open.map((s) => ({ value: s.id, label: `افزودن به ${s.shipmentNumber} (برنامه‌ریزی‌شده)` }))] } as FieldDef] : []),
        { key: 'n', label: 'شمارهٔ محموله', kind: 'text', required: true, show: isNew }, { key: 'd', label: 'تاریخ ارسال', kind: 'date', required: true, show: isNew },
        { key: 's', label: 'وضعیت', kind: 'select', required: true, options: SHIPMENT_STATUSES.map((s) => ({ value: s, label: SHIPMENT_STATUS_LABEL_FA[s] })), hint: 'مرحلهٔ حمل با حرکت محموله ثبت می‌شود، نه با برنامه‌ریزی آن', show: isNew }, { key: 'e', label: 'ورود برنامه‌ای (ETA)', kind: 'date', show: isNew },
        { key: 'c', label: 'حمل‌کننده', kind: 'text', show: isNew }, { key: 't', label: 'کد رهگیری', kind: 'text', show: isNew }, { key: 'o', label: 'مبدأ', kind: 'text', show: isNew }, { key: 'x', label: 'مقصد', kind: 'text', show: isNew }, ...reasonField(g.jumped)]}
      initial={{ ship: 'new', n: nextNo('SH', all.map((s) => s.shipmentNumber)), d: todayTehran(), s: 'in_transit', e: null, c: '', t: '', o: employerItem ? m.employer.find((r) => r.item.id === employerItem)?.item.place ?? '' : '', x: 'کارگاه', why: '' }}
      extra={<div style={{ display: 'grid', gap: 10 }}>{source}{src && g.table}<div className="im-field"><label>{COMMON.doc}</label><DocFiles projectId={projectId} files={files} onChange={setFiles} single /></div></div>}
      onSubmit={async (v) => {
        if (!g.chosen.length || g.over.length) return false
        const why = g.jumped.length ? String(v.why) : '', fresh = v.ship === 'new'
        const old = open.find((s) => s.id === v.ship)
        const id = fresh ? await ms.createShipment(projectId, { shipmentNumber: String(v.n), shipmentDate: String(v.d), carrier: String(v.c ?? ''), trackingRef: String(v.t ?? ''), origin: String(v.o ?? ''), destination: String(v.x ?? ''), status: v.s as ShipmentStatus, eta: (v.e as string) || null, ata: null, doc: files[0]?.path ?? '', skipReason: why }) : String(v.ship)
        if (!id) return false
        if (old && (why || files.length)) await ms.updateShipment(id, { ...(why ? { skipReason: why } : {}), ...(files.length ? { doc: files[0].path } : {}) })
        if (await ms.addShipmentLines(id, g.chosen.map((r) => ({ materialId: r.materialId, qty: r.qty, employerItemId: r.emp, poId: r.emp ? null : src })))) return true
        if (fresh) await ms.deleteShipment(id)
        return false
      }} />
  )
}

/** The head of a shipment: when it left, when it is expected and where it is. */
export function ShipmentHead({ s, onClose }: { s: Shipment; onClose: () => void }) {
  const ms = useMaterialStore()
  return (
    <FormModal title={`ویرایش ${s.shipmentNumber}`} submitLabel="ذخیره" onClose={onClose}
      fields={[{ key: 's', label: 'وضعیت', kind: 'select', required: true, options: SHIPMENT_STATUSES.map((x) => ({ value: x, label: SHIPMENT_STATUS_LABEL_FA[x] })) }, { key: 'n', label: 'شمارهٔ محموله', kind: 'text', required: true }, { key: 'd', label: 'تاریخ ارسال', kind: 'date', required: true }, { key: 'e', label: 'ورود برنامه‌ای (ETA)', kind: 'date' }, { key: 'a', label: 'ورود واقعی (ATA)', kind: 'date' }, { key: 'c', label: 'حمل‌کننده', kind: 'text' }, { key: 't', label: 'کد رهگیری', kind: 'text' }, { key: 'o', label: 'مبدأ', kind: 'text' }, { key: 'x', label: 'مقصد', kind: 'text' }]}
      initial={{ s: s.status, n: s.shipmentNumber, d: s.shipmentDate, e: s.eta, a: s.ata, c: s.carrier, t: s.trackingRef, o: s.origin, x: s.destination }}
      onSubmit={async (v) => { await ms.updateShipment(s.id, { status: v.s as ShipmentStatus, shipmentNumber: String(v.n), shipmentDate: String(v.d), eta: (v.e as string) || null, ata: (v.a as string) || null, carrier: String(v.c ?? ''), trackingRef: String(v.t ?? ''), origin: String(v.o ?? ''), destination: String(v.x ?? '') }) }} />
  )
}
