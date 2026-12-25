import { useEffect, useMemo, useState } from 'react'
import { STEP_FA, skips, type TrackStep } from '../../lib/control/orderTrack'
import { ClipboardCheck, Plus } from 'lucide-react'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { useMaterialModel, type MaterialModel } from '../../lib/control/useMaterialModel'
import { useLookupOptions } from '../../lib/control/lookups'
import { openQuantities, overReceipt } from '../../lib/control/receiving'
import { Chip, DataTable, KpiCard, fmtD, type Col } from '../../../finance/components/fn'
import { FormModal } from '../../../finance/components/FormModal'
import { DocFiles, DocLinks, type DocFile } from '../../components/control/DocFiles'
import { SOURCE_FA, type EmployerRow } from '../../lib/control/employer'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { todayTehran } from '../../../../lib/today'
import { fa, qtyText } from '../../components/control/common'
import { DecInput } from '../../components/control/DecInput'
import { MrsSection } from '../../components/control/MrsSection'
import { INSPECTION_STATUS_LABEL_FA, WAREHOUSE_LINE_CONDITION_LABEL_FA, type Material, type WarehouseLine, type WarehouseLineCondition } from '../../types'

/** Goods coming in, in the order the work goes: the receipt, the entry inspection of each line, then the four signatures of the MRS. */
export function ReceivingPage({ projectId }: { projectId: string }) {
  const m = useMaterialModel(projectId)
  const ms = useMaterialStore()
  const cs = useMaterialControlStore()
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const [form, setForm] = useState(false)
  const [inspect, setInspect] = useState<WarehouseLine | null>(null)
  const receipts = ms.warehouseReceipts.filter((r) => r.masterProjectId === projectId).sort((a, b) => (a.receiptDate < b.receiptDate ? 1 : -1))
  const recById = new Map(receipts.map((r) => [r.id, r]))
  const lines = m.data.warehouseLines
  const waits = (l: WarehouseLine) => l.condition === 'ok' && (l.inspectionStatus === 'pending' || l.inspectionStatus === 'quarantine')
  const pending = lines.filter(waits)
  const canPost = cs.can(projectId, 'post_txn'), canInspect = cs.can(projectId, 'inspect')
  const soon = new Date(Date.parse(m.today) + 30 * 86400000).toISOString().slice(0, 10)
  const expiring = lines.filter((l) => l.expiresOn && l.expiresOn <= soon && l.inspectionStatus !== 'rejected' && (m.positions.get(l.materialId)?.onHand ?? 0) > 0)
  const cols: Col<WarehouseLine>[] = [
    { key: 'd', label: 'رسید', render: (l) => { const r = recById.get(l.receiptId); const po = r?.poId && ms.purchaseOrders.find((p) => p.id === r.poId)?.poNumber, sh = r?.shipmentId && ms.shipments.find((s) => s.id === r.shipmentId)?.shipmentNumber; return <>{r?.receiptNumber}<span className="sub">{fmtD(r?.receiptDate)}{r?.warehouseLocation ? ` · ${r.warehouseLocation}` : ''}</span>{(po || sh) && <span className="sub">{sh ? `محموله ${sh}` : `سفارش ${po}`}</span>}</> } },
    { key: 'm', label: 'قلم', render: (l) => <><span className="strong">{byId.get(l.materialId)?.description ?? '—'}</span>{l.employerItemId && <span className="sub">کالای کارفرما؛ مشمول پرداخت به پیمانکار نیست</span>}{(l.heatNo || l.certNo) && <span className="sub fn-code">{[l.heatNo && `Heat ${l.heatNo}`, l.certNo && `Cert ${l.certNo}`].filter(Boolean).join(' · ')}</span>}{l.expiresOn && <span className="sub" style={{ color: l.expiresOn <= soon ? 'var(--im-coral)' : undefined }}>{l.expiresOn < m.today ? 'منقضی‌شده در' : 'انقضا'} {fmtD(l.expiresOn)}</span>}</> },
    { key: 'q', label: 'مقدار', num: true, render: (l) => qtyText(l.quantityReceived, byId.get(l.materialId)?.unit ?? '') },
    { key: 'c', label: 'وضعیت کالا', render: (l) => WAREHOUSE_LINE_CONDITION_LABEL_FA[l.condition] },
    { key: 'i', label: 'بازرسی ورودی', render: (l) => l.condition !== 'ok' ? '—' : <><Chip tone={l.inspectionStatus === 'accepted' ? 'good' : l.inspectionStatus === 'rejected' ? 'bad' : 'warn'}>{INSPECTION_STATUS_LABEL_FA[l.inspectionStatus]}</Chip>{l.inspectNote && <span className="sub">{l.inspectNote}</span>}{l.inspectReport && <DocLinks files={[{ path: l.inspectReport, name: 'گزارش بازرسی' }]} />}</> },
    { key: 'a', label: '', render: (l) => canInspect && waits(l) ? <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setInspect(l)}><ClipboardCheck size={13} /> ثبت بازرسی</button> : null },
  ]
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="fn-kpis">
        <KpiCard i={0} label="رسیدها" value={fa(receipts.length)} />
        <KpiCard i={1} label="در انتظار بازرسی یا قرنطینه" value={fa(pending.length)} tone={pending.length ? 'warn' : 'good'} />
        <KpiCard i={2} label="آسیب‌دیده یا مردود" value={fa(lines.filter((l) => l.inspectionStatus === 'rejected' || l.condition === 'damaged').length)} tone="bad" />
        <KpiCard i={3} label="منقضی یا نزدیک به انقضا" value={fa(expiring.length)} tone={expiring.length ? 'bad' : 'good'} hint="ردیف‌هایی که تاریخ انقضای آن‌ها گذشته یا کمتر از ۳۰ روز مانده و از آن قلم موجودی هست" />
      </div>
      <div className="mt-filters no-print"><p className="im-helper" style={{ margin: 0 }}>رسید ← بازرسی ورودی ← امضای MRS. کالای «پذیرفته‌شده» به موجودی اضافه می‌شود و پس از امضای MRS قابل پرداخت است.</p>{canPost && <button className="im-btn im-btn-primary im-btn-sm" style={{ marginInlineStart: 'auto' }} onClick={() => setForm(true)}><Plus size={14} /> ثبت رسید کالا</button>}</div>
      <DataTable cols={cols} rows={[...pending, ...lines.filter((l) => !waits(l))]} rowKey={(l) => l.id} empty="رسیدی ثبت نشده است." />
      <MrsSection projectId={projectId} receipts={receipts} lines={lines} byId={byId} />
      {form && <ReceiptForm model={m} byId={byId} projectId={projectId} onClose={() => setForm(false)} />}
      {inspect && <InspectForm projectId={projectId} line={inspect} material={byId.get(inspect.materialId)} onClose={() => setInspect(null)} />}
    </div>
  )
}

export function InspectForm({ projectId, line: l, material: x, onClose }: { projectId: string; line: WarehouseLine; material?: Material; onClose: () => void }) {
  const inspect = useMaterialControlStore((s) => s.inspect)
  const [files, setFiles] = useState<DocFile[]>([])
  const needsWhy = (v: Record<string, unknown>) => v.status !== 'accepted' || Number(v.qty) < l.quantityReceived
  return (
    <FormModal title="بازرسی ورودی" subtitle={`${x?.description ?? ''} · ${qtyText(l.quantityReceived, x?.unit ?? '')}`} submitLabel="ثبت نتیجه" onClose={onClose}
      fields={[
        { key: 'status', label: 'نتیجه', kind: 'select', required: true, options: [{ value: 'accepted', label: 'پذیرفته' }, { value: 'quarantine', label: 'قرنطینه (تا تکمیل مدرک یا آزمایش)' }, { value: 'rejected', label: 'مردود' }] },
        { key: 'qty', label: `مقدار سالم (${x?.unit ?? ''})`, kind: 'num', show: (v) => v.status === 'accepted', hint: 'اگر کمتر از کل باشد، باقی‌مانده جداگانه «مردود» ثبت می‌شود' },
        { key: 'why', label: 'علت', kind: 'area', required: true, span: 2, show: needsWhy },
        { key: 'note', label: 'توضیح', kind: 'text', span: 2, show: (v) => !needsWhy(v) },
      ]}
      extra={<div className="im-field"><label>گزارش یا عکس بازرسی</label><DocFiles projectId={projectId} files={files} onChange={setFiles} single /></div>}
      initial={{ status: 'accepted', qty: l.quantityReceived, why: '', note: '' }}
      onSubmit={async (v) => {
        const status = v.status as 'accepted' | 'quarantine' | 'rejected', qty = Number(v.qty)
        if (!await inspect(l.id, { status, accepted: status === 'accepted' && qty !== l.quantityReceived ? qty : undefined, note: String((needsWhy(v) ? v.why : v.note) ?? ''), report: files[0]?.path ?? '' })) return false
      }} />
  )
}

interface FormLine { id: string; /** row of the employer's list; empty: bought by the contractor */ emp: string; qty: number; cond: WarehouseLineCondition; heat: string; cert: string; exp: string }
const blank = (id = '', qty = 0, emp = ''): FormLine => ({ id, emp, qty, cond: 'ok', heat: '', cert: '', exp: '' })

export function ReceiptForm({ model: m, byId, projectId, source, onClose }: { model: MaterialModel; byId: Map<string, Material>; projectId: string; /** `po:id` or `ship:id` */ source?: string; onClose: () => void }) {
  const ms = useMaterialStore()
  const [lines, setLines] = useState<FormLine[]>([blank()])
  const [num, setNum] = useState(`R-${String(ms.warehouseReceipts.filter((r) => r.masterProjectId === projectId).length + 1).padStart(3, '0')}`)
  const [date, setDate] = useState(todayTehran())
  const [loc, setLoc] = useState('')
  const [src, setSrc] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const whOpts = useLookupOptions(projectId, 'warehouse')
  const orders = m.data.purchaseOrders.filter((p) => ['issued', 'active', 'completed'].includes(p.status))
  const ships = ms.shipments.filter((s) => s.masterProjectId === projectId)
  const employerOf = useMemo(() => { const out = new Map<string, EmployerRow[]>(); for (const r of m.employer) out.set(r.item.materialId, [...(out.get(r.item.materialId) ?? []), r]); return out }, [m.employer])
  const giving = m.employer.filter((r) => r.onWay + r.shippable > 0)
  const pickSource = (v: string) => {
    setSrc(v)
    const [kind, id] = v.split(':')
    if (v === 'employer') return setLines(giving.length ? giving.map((r) => blank(r.item.materialId, r.onWay || r.shippable, r.item.id)) : [blank()])
    if (!id) return
    const mine = new Set(ms.warehouseReceipts.filter((r) => (kind === 'po' ? r.poId : r.shipmentId) === id).map((r) => r.id))
    const planned = kind === 'po' ? m.data.poLines.filter((l) => l.poId === id).map((l) => ({ materialId: l.materialId, qty: l.quantityOrdered })) : m.data.shipmentLines.filter((l) => l.shipmentId === id && !l.employerItemId).map((l) => ({ materialId: l.materialId, qty: l.quantityShipped }))
    const rows = openQuantities(planned, m.data.warehouseLines.filter((l) => mine.has(l.receiptId) && !l.employerItemId), m.positions).map((r) => blank(r.materialId, r.qty))
    // goods of the employer in the same shipment keep their own line
    if (kind === 'ship') for (const e of m.employer) {
      const sent = m.data.shipmentLines.filter((l) => l.shipmentId === id && l.employerItemId === e.item.id).reduce((a, l) => a + l.quantityShipped, 0)
      const got = m.data.warehouseLines.filter((l) => mine.has(l.receiptId) && l.employerItemId === e.item.id && l.condition !== 'shortage').reduce((a, l) => a + l.quantityReceived, 0)
      if (sent - got > 1e-6) rows.push(blank(e.item.materialId, Math.round((sent - got) * 1e6) / 1e6, e.item.id))
    }
    setLines(rows.length ? rows : [blank()])
  }
  useEffect(() => { if (source) pickSource(source) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const good = lines.filter((l) => l.id && l.qty > 0)
  const over = overReceipt(good.filter((l) => !l.emp).map((l) => ({ materialId: l.id, qty: l.qty, condition: l.cond })), m.positions)
  // straight from the order, ahead of its shipment: allowed, with a reason
  const order = src.startsWith('po:') ? m.track.byPo.get(src.slice(3)) : undefined, sums = new Map<string, number>()
  for (const l of good) if (!l.emp && l.cond !== 'shortage') sums.set(l.id, (sums.get(l.id) ?? 0) + l.qty)
  const jumped = order ? [...new Set([...sums].map(([id, q]) => skips(order.lines.find((x) => x.materialId === id), 'site_receipt', q)).filter((x): x is TrackStep => !!x))] : []
  const valid = good.length > 0 && num.trim() && loc.trim() && ((!over.length && !jumped.length) || notes.trim())
  const set = (i: number, p: Partial<FormLine>) => setLines(lines.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const save = async () => {
    setBusy(true)
    try {
      const [kind, id] = src.split(':')
      const rid = await ms.createWarehouseReceipt(projectId, { receiptNumber: num.trim(), receiptDate: date, warehouseLocation: loc, shipmentId: kind === 'ship' ? id : null, poId: kind === 'po' ? id : null, notes: notes.trim(), skipReason: jumped.length ? notes.trim() : '' })
      if (!rid) return
      if (await ms.addWarehouseLines(rid, good.map((l) => ({ materialId: l.id, quantityReceived: l.qty, condition: l.cond, heatNo: l.heat.trim(), certNo: l.cert.trim(), expiresOn: l.exp || null, employerItemId: l.emp || null })))) onClose()
      // no receipt without its goods
      else await ms.deleteWarehouseReceipt(rid)
    } finally { setBusy(false) }
  }
  return (
    <ModalPortal>
      <div className="im-overlay"><div className="im-modal fn-form" style={{ maxWidth: 980 }} role="dialog" aria-modal="true" aria-label="ثبت رسید">
        <div className="im-modal-head"><div className="im-modal-title">ثبت رسید کالا</div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
        <div className="fn-form-grid">
          <div className="im-field" style={{ gridColumn: '1 / -1' }}><label htmlFor="rf-src">این کالا از کدام محموله یا سفارش رسیده است؟</label><select id="rf-src" value={src} onChange={(e) => pickSource(e.target.value)}><option value="">بدون سند (ورود دستی اقلام)</option>
            {giving.length > 0 && <option value="employer">کالای در تعهد کارفرما ({fa(giving.length)} ردیف)</option>}
            {ships.length > 0 && <optgroup label="محموله‌ها">{ships.map((s) => <option key={s.id} value={`ship:${s.id}`}>{s.shipmentNumber}</option>)}</optgroup>}
            {orders.length > 0 && <optgroup label="سفارش‌های خرید">{orders.map((p) => <option key={p.id} value={`po:${p.id}`}>{p.poNumber}</option>)}</optgroup>}</select><p className="im-helper">با انتخاب آن، اقلام و مانده‌ای که هنوز نرسیده خودکار پر می‌شود.</p></div>
          <div className="im-field"><label htmlFor="rf-num">شمارهٔ رسید *</label><input id="rf-num" value={num} onChange={(e) => setNum(e.target.value)} /></div>
          <div className="im-field"><label>تاریخ</label><JalaliDateInput value={date} onChange={setDate} /></div>
          <div className="im-field" style={{ gridColumn: '1 / -1' }}><label htmlFor="rf-loc">محل نگهداری (انبار / محوطه) *</label><select id="rf-loc" value={loc} onChange={(e) => setLoc(e.target.value)}><option value="">انتخاب کنید…</option>{whOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select><p className="im-helper">فهرست انبارها از «تنظیمات ← فهرست‌های پایه» می‌آید.</p></div>
        </div>
        <div className="fn-tbl-wrap" style={{ marginTop: 10, maxHeight: 320 }}>
          <table className="fn-tbl"><thead><tr><th>قلم</th><th>مقدار</th><th>وضعیت کالا</th><th>شمارهٔ ذوب (Heat)</th><th>شمارهٔ گواهی</th><th>تاریخ انقضا</th><th /></tr></thead>
            <tbody>{lines.map((l, i) => (
              <tr key={i}>
                <td style={{ minWidth: 230 }}><select value={l.id} onChange={(e) => set(i, { id: e.target.value, emp: '' })} aria-label="قلم"><option value="">قلم…</option>{m.materials.map((x) => <option key={x.id} value={x.id}>{x.materialCode} · {x.description}</option>)}</select>
                  {(employerOf.get(l.id) ?? []).length > 0 && <select value={l.emp} onChange={(e) => set(i, { emp: e.target.value })} aria-label="تأمین‌کننده" style={{ marginTop: 4 }}><option value="">خرید پیمانکار</option>{employerOf.get(l.id)!.map((r) => <option key={r.item.id} value={r.item.id}>کالای کارفرما · {r.item.place || SOURCE_FA[r.item.source]} ({fa(r.onWay || r.shippable, 2)})</option>)}</select>}</td>
                <td style={{ minWidth: 90 }}><DecInput placeholder="مقدار" value={l.qty} onValue={(n) => set(i, { qty: n })} label="مقدار" /><span className="sub">{byId.get(l.id)?.unit}</span></td>
                <td style={{ minWidth: 110 }}><select value={l.cond} onChange={(e) => set(i, { cond: e.target.value as WarehouseLineCondition })} aria-label="وضعیت">{Object.entries(WAREHOUSE_LINE_CONDITION_LABEL_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                <td><input dir="ltr" value={l.heat} onChange={(e) => set(i, { heat: e.target.value })} aria-label="شمارهٔ ذوب" /></td>
                <td><input dir="ltr" value={l.cert} onChange={(e) => set(i, { cert: e.target.value })} aria-label="شمارهٔ گواهی" /></td>
                <td style={{ minWidth: 130 }}><JalaliDateInput value={l.exp} onChange={(d) => set(i, { exp: d })} /></td>
                <td><button className="im-btn im-btn-sm" aria-label="حذف ردیف" onClick={() => setLines(lines.filter((_, j) => j !== i))} disabled={lines.length === 1}>✕</button></td>
              </tr>))}</tbody></table>
        </div>
        <button className="im-btn im-btn-sm" style={{ marginTop: 6 }} onClick={() => setLines([...lines, blank()])}><Plus size={13} /> ردیف</button>
        {over.length > 0 && <div className="mt-warn" role="alert" style={{ marginTop: 10 }}><div>{over.map((o) => <div key={o.materialId}>{byId.get(o.materialId)?.description}: {o.ordered > 0 ? `با این رسید ${fa(o.over, 2)} ${byId.get(o.materialId)?.unit ?? ''} بیش از سفارش می‌رسد` : 'سفارش خرید ندارد'}</div>)}علت را در توضیح رسید بنویسید.</div></div>}
        {jumped.length > 0 && <div className="mt-warn" role="alert" style={{ marginTop: 10 }}><div>«{jumped.map((s) => STEP_FA[s]).join('، ')}» برای این مقدار ثبت نشده است. می‌توانید رسید را ثبت کنید، ولی علت را در توضیح رسید بنویسید.</div></div>}
        <div className="im-field" style={{ marginTop: 10 }}><label htmlFor="rf-note">توضیح رسید{over.length || jumped.length ? ' *' : ''}</label><input id="rf-note" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        <div className="fn-form-foot"><button className="im-btn im-btn-ghost" onClick={onClose}>انصراف</button><button className="im-btn im-btn-primary" disabled={!valid || busy} onClick={() => void save()}>{busy ? 'در حال ثبت…' : 'ثبت رسید (در انتظار بازرسی)'}</button></div>
      </div></div>
    </ModalPortal>
  )
}
