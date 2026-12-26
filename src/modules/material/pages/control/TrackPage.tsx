import { useMemo, useState } from 'react'
import { ArrowRight, Check, ClipboardCheck, Pencil, Plus } from 'lucide-react'
import { useRemembered } from '../../../../lib/navMemory'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { useMaterialModel, type MaterialModel } from '../../lib/control/useMaterialModel'
import { STEP_FA, TRACK_STEPS, receiptOrder, type OrderTrack, type StepView, type TrackStep } from '../../lib/control/orderTrack'
import { EMPLOYER_STAGE_FA } from '../../lib/control/employer'
import { INSPECTION_POINT_FA, INSPECTION_STAGE_FA, VERDICT_FA } from '../../lib/control/thirdParty'
import { Chip, DataTable, KpiCard, Section, fmtD, type Col } from '../../../finance/components/fn'
import { fa, qtyText } from '../../components/control/common'
import { DocLinks } from '../../components/control/DocFiles'
import { MakingForm, ReleaseForm, ShipForm, ShipmentHead } from '../../components/control/TrackForms'
import { MrsSection } from '../../components/control/MrsSection'
import { RequestForm } from './InspectionPage'
import { InspectForm, ReceiptForm } from './ReceivingPage'
import { INSPECTION_STATUS_LABEL_FA, MANUFACTURING_STATUS_LABEL_FA, SHIPMENT_STATUS_LABEL_FA, WAREHOUSE_LINE_CONDITION_LABEL_FA, type PoLine, type Shipment, type WarehouseLine } from '../../types'
import type { MatTab } from '../../MaterialApp'

type Go = (t: MatTab, sub?: string) => void
type Filter = 'open' | 'late' | 'done' | 'all'
const FILTER_FA: Record<Filter, string> = { open: 'باز', late: 'عقب‌افتاده', done: 'تکمیل', all: 'همه' }
const fits = (o: OrderTrack, f: Filter) => (f === 'all' ? true : f === 'done' ? o.closed : f === 'late' ? o.late > 0 : !o.closed)
const pc = (n: number) => `${fa(Math.floor(n * 100 + 1e-6))}٪`
const stateFa = (s: StepView) => (s.state === 'na' ? 'لازم نیست' : s.state === 'done' ? (s.skipped ? 'رد شده' : 'انجام شد') : s.share > 0 ? pc(s.share) : 'انجام نشده')

/** the seven steps as one narrow bar; the text says the same for those who do not see the colours */
function MiniSteps({ o }: { o: OrderTrack }) {
  return <span className="mt-ministeps" role="img" aria-label={o.steps.map((s) => `${STEP_FA[s.key]}: ${stateFa(s)}`).join('، ')}>{o.steps.map((s) => <i key={s.key} className={`${s.state}${s.skipped ? ' skipped' : ''}`} title={`${STEP_FA[s.key]}: ${stateFa(s)}`}><b style={{ width: `${s.state === 'na' ? 0 : s.share * 100}%` }} /></i>)}</span>
}

/** From the order to the signed MRS: every purchase order with the step it stands at, and its file. */
export function TrackPage({ projectId, onGo, openId = null }: { projectId: string; onGo: Go; openId?: string | null }) {
  const m = useMaterialModel(projectId)
  const orgs = useMasterDataStore((s) => s.organizations)
  const [open, setOpen] = useRemembered<string | null>('po', openId, (v) => v === null || typeof v === 'string', 'r')
  const [flt, setFlt] = useState<Filter>('open')
  const [pkg, setPkg] = useState('')
  const { orders, byPo } = m.track
  const cur = open ? byPo.get(open) : undefined
  if (cur) return <OrderFile key={cur.po.id} projectId={projectId} model={m} o={cur} onBack={() => setOpen(null)} onGo={onGo} />
  const pkgOf = (id: string | null) => m.packages.find((p) => p.id === id)
  const rows = orders.filter((o) => fits(o, flt) && (!pkg || o.po.packageId === pkg)).sort((a, b) => b.late - a.late || (a.po.poDate < b.po.poDate ? 1 : -1))
  const waiting = m.employer.filter((r) => r.stage !== 'arrived'), late = orders.filter((o) => o.late > 0).length
  const cols: Col<OrderTrack>[] = [
    { key: 'n', label: 'سفارش خرید', render: (o) => <><span className="strong">{o.po.poNumber}</span><span className="sub">{[pkgOf(o.po.packageId)?.code, orgs.find((x) => x.id === o.po.supplierOrgId)?.name].filter(Boolean).join(' · ') || 'بدون بسته'}</span></>, sort: (o) => o.po.poNumber },
    { key: 'i', label: 'اقلام', num: true, render: (o) => fa(o.lines.length) },
    { key: 's', label: 'مراحل', render: (o) => <><MiniSteps o={o} /><span className="sub">{o.po.status === 'draft' ? 'پیش‌نویس' : o.step ? <>الان: {STEP_FA[o.step]}{o.steps.find((s) => s.key === o.step)!.share > 0 && ` (${pc(o.steps.find((s) => s.key === o.step)!.share)})`}</> : 'همهٔ مراحل انجام شد'}</span></>, sort: (o) => (o.step ? TRACK_STEPS.indexOf(o.step) : 9) },
    { key: 'l', label: 'تأخیر', num: true, render: (o) => (o.late ? <><b style={{ color: 'var(--im-coral)' }}>{fa(o.late)} روز</b><span className="sub">{o.lateWhat}</span></> : '—'), sort: (o) => o.late },
    { key: 'x', label: 'کار بعدی', render: (o) => o.next || '—' },
  ]
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="fn-kpis">
        <KpiCard i={0} label="سفارش‌های باز" value={fa(orders.filter((o) => !o.closed).length)} sub={`از ${fa(orders.length)} سفارش`} />
        <KpiCard i={1} label="عقب‌افتاده" value={fa(late)} tone={late ? 'bad' : 'good'} />
        <KpiCard i={2} label="منتظر رسید کارگاه" value={fa(orders.filter((o) => o.step === 'site_receipt').length)} />
        <KpiCard i={3} label="منتظر بازرسی ورودی یا امضای MRS" value={fa(orders.filter((o) => o.step === 'entry_inspection' || o.step === 'mrs').length)} />
      </div>
      <div className="mt-filters no-print" style={{ margin: 0 }}>
        <div className="mt-pills">{(Object.keys(FILTER_FA) as Filter[]).map((k) => <button key={k} type="button" aria-pressed={flt === k} className={`mt-pill${flt === k ? ' on' : ''}`} onClick={() => setFlt(k)}>{FILTER_FA[k]}<em>{fa(orders.filter((o) => fits(o, k)).length)}</em></button>)}</div>
        {m.packages.length > 1 && <select value={pkg} onChange={(e) => setPkg(e.target.value)} aria-label="بستهٔ خرید" style={{ marginInlineStart: 'auto' }}><option value="">همهٔ بسته‌ها</option>{m.packages.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.title}</option>)}</select>}
      </div>
      <DataTable cols={cols} rows={rows} rowKey={(o) => o.po.id} onRow={(o) => setOpen(o.po.id)} empty={orders.length ? 'سفارشی با این شرط نیست.' : 'هنوز سفارشی ثبت نشده است؛ آن را در «خرید ← سفارش‌های خرید» ثبت کنید.'} />
      <Unlinked model={m} projectId={projectId} />
      {waiting.length > 0 && (
        <Section title="کالای کارفرما" hint="سفارش خرید ندارد؛ مسیر آن از تست و حمل شروع می‌شود و در رسید، بازرسی و MRS مثل بقیه است." flush action={<button className="im-btn im-btn-sm" onClick={() => onGo('mto', 'employer')}>فهرست کالای کارفرما</button>}>
          <DataTable rows={waiting} rowKey={(r) => r.item.id} empty="" cols={[{ key: 'n', label: 'کالا', render: (r) => <span className="strong">{m.materials.find((x) => x.id === r.item.materialId)?.description ?? '—'}</span> }, { key: 'q', label: 'رسیده از تعهد', num: true, render: (r) => `${fa(r.arrived, 2)} از ${fa(r.item.qty, 2)}` }, { key: 's', label: 'مرحله', render: (r) => <Chip tone={EMPLOYER_STAGE_FA[r.stage].tone}>{EMPLOYER_STAGE_FA[r.stage].label}</Chip> }, { key: 'd', label: 'تحویل کارفرما', render: (r) => fmtD(r.item.deliveryDate) }]} />
        </Section>
      )}
    </div>
  )
}

/** Shipment lines and receipts that name no order: they count for none until someone links them. */
export function Unlinked({ model: m, projectId }: { model: MaterialModel; projectId: string }) {
  const ms = useMaterialStore(), can = useMaterialControlStore((s) => s.can)(projectId, 'edit_packages')
  const name = (id: string) => m.materials.find((x) => x.id === id)
  const rows = [
    ...m.track.unlinked.map((l) => ({ id: l.id, no: `محموله ${ms.shipments.find((s) => s.id === l.shipmentId)?.shipmentNumber ?? ''}`, goods: [{ id: l.materialId, qty: l.quantityShipped }], link: (po: string) => ms.linkShipmentLine(l.id, po) })),
    ...m.track.looseReceipts.map((r) => ({ id: r.receipt.id, no: `رسید ${r.receipt.receiptNumber}`, goods: r.lines.map((l) => ({ id: l.materialId, qty: l.quantityReceived })), link: (po: string) => ms.linkReceipt(r.receipt.id, po) })),
  ]
  if (!rows.length) return null
  return (
    <Section title="محموله و رسید بدون سفارش" hint="تا به سفارش وصل نشوند، در پروندهٔ هیچ سفارشی حساب نمی‌شوند." flush>
      <DataTable rows={rows} rowKey={(r) => r.id} empty="" cols={[
        { key: 'n', label: 'سند', render: (r) => <span className="strong">{r.no}</span> },
        { key: 'm', label: 'کالا', render: (r) => r.goods.map((g) => `${name(g.id)?.description ?? '—'} (${qtyText(g.qty, name(g.id)?.unit ?? '')})`).join('، ') },
        { key: 'p', label: 'سفارش', render: (r) => { const fit = m.track.orders.filter((o) => o.po.status !== 'draft' && o.lines.some((x) => r.goods.some((g) => g.id === x.materialId))); return !fit.length ? 'سفارشی برای این کالا نیست' : can ? <select value="" aria-label={`اتصال ${r.no} به سفارش`} onChange={(e) => void r.link(e.target.value)}><option value="">اتصال به…</option>{fit.map((o) => <option key={o.po.id} value={o.po.id}>{o.po.poNumber}</option>)}</select> : 'وصل نشده' } },
      ]} />
    </Section>
  )
}

type Form = { k: 'making'; line: PoLine } | { k: 'request' | 'release' | 'ship' | 'receipt' } | { k: 'inspect'; line: WarehouseLine } | { k: 'move'; s: Shipment } | null

/** The file of one order: package ← order ← items ← steps, with everything recorded for the chosen step and what can be recorded next. */
function OrderFile({ projectId, model: m, o, onBack, onGo }: { projectId: string; model: MaterialModel; o: OrderTrack; onBack: () => void; onGo: Go }) {
  const ms = useMaterialStore(), cs = useMaterialControlStore()
  const orgs = useMasterDataStore((s) => s.organizations)
  const [pick, setPick] = useState<TrackStep | null>(null)
  const [form, setForm] = useState<Form>(null)
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const step = pick ?? o.step ?? 'mrs', po = o.po, pkg = m.packages.find((p) => p.id === po.packageId)
  const edit = cs.can(projectId, 'edit_packages'), post = cs.can(projectId, 'post_txn'), live = po.status !== 'draft' && o.lines.length > 0
  const name = (id: string) => byId.get(id)?.description || byId.get(id)?.materialCode || '—', q = (id: string, n: number) => qtyText(n, byId.get(id)?.unit ?? '')
  const poLines = m.data.poLines.filter((l) => l.poId === po.id)
  const receipts = ms.warehouseReceipts.filter((r) => r.masterProjectId === projectId), recById = new Map(receipts.map((r) => [r.id, r]))
  const wh = m.data.warehouseLines.filter((l) => !l.employerItemId && receiptOrder(l, recById.get(l.receiptId), m.data.shipmentLines) === po.id)
  const shipLines = m.data.shipmentLines.filter((l) => l.poId === po.id)
  const btn = (label: string, f: Form, show: boolean) => (show && live ? <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setForm(f)}><Plus size={14} /> {label}</button> : undefined)
  const why = (s?: string) => (s ? <span className="sub" style={{ color: 'var(--im-amber)' }}>رد شدن از مرحلهٔ قبل: {s}</span> : null)
  const doc = (path?: string) => (path ? <DocLinks files={[{ path, name: 'سند' }]} /> : null)
  const waits = (l: WarehouseLine) => l.condition === 'ok' && (l.inspectionStatus === 'pending' || l.inspectionStatus === 'quarantine')

  const body = () => {
    switch (step) {
      case 'manufacturing': return (
        <DataTable rows={poLines} rowKey={(l) => l.id} empty="سفارش قلمی ندارد." cols={[
          { key: 'm', label: 'قلم', render: (l) => <span className="strong">{name(l.materialId)}</span> },
          { key: 's', label: 'وضعیت', render: (l) => { const f = ms.manufacturing.find((x) => x.poLineId === l.id); return <><Chip tone={f?.status === 'fat_passed' || f?.status === 'ready_for_shipment' ? 'good' : f?.status === 'fat_failed' ? 'bad' : f && f.status !== 'not_started' ? 'warn' : 'neutral'}>{MANUFACTURING_STATUS_LABEL_FA[f?.status ?? 'not_started']}</Chip>{f?.readyQty != null && <span className="sub">آماده {fa(f.readyQty, 2)} از {q(l.materialId, l.quantityOrdered)}</span>}{doc(f?.doc)}</> } },
          { key: 'p', label: 'آمادگی', render: (l) => { const f = ms.manufacturing.find((x) => x.poLineId === l.id); return <>{fmtD(f?.actualReadyDate ?? f?.plannedReadyDate)}{f && <span className="sub">{f.actualReadyDate ? 'واقعی' : 'برنامه‌ای'}{f.isLongLead ? ' · زمان تأمین طولانی' : ''}</span>}</> } },
          { key: 'a', label: '', render: (l) => (edit && live ? <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setForm({ k: 'making', line: l })}><Pencil size={13} /> ثبت وضعیت</button> : null) }]} />)
      case 'inspection': return (
        <DataTable rows={cs.inspections.filter((i) => i.poId === po.id)} rowKey={(i) => i.id} onRow={() => onGo('track', 'inspections')} empty="برای این سفارش درخواست بازرسی شخص ثالث ثبت نشده است." cols={[
          { key: 'n', label: 'درخواست', render: (i) => <><span className="strong">{i.reqNo}</span><span className="sub">{INSPECTION_POINT_FA[i.point]}</span></> }, { key: 'g', label: 'کالا', render: (i) => i.items.map((g) => `${g.title} (${fa(g.qty, 2)})`).join('، ') },
          { key: 'd', label: 'زمان', render: (i) => fmtD(i.visitedOn ?? i.agreedOn ?? i.wantedOn) }, { key: 's', label: 'وضعیت', render: (i) => <><Chip tone={INSPECTION_STAGE_FA[i.status].tone}>{INSPECTION_STAGE_FA[i.status].label}</Chip>{i.decision && <span className="sub">{VERDICT_FA[i.decision].label}</span>}</> }]} />)
      case 'release': return (
        <DataTable rows={ms.releaseNotes.filter((r) => r.poId === po.id)} rowKey={(r) => r.id} empty="گواهی ترخیصی ثبت نشده است." cols={[
          { key: 'n', label: 'گواهی', render: (r) => <><span className="strong">{r.releaseNumber}</span>{doc(r.doc)}{why(r.skipReason)}</> }, { key: 'd', label: 'تاریخ', render: (r) => fmtD(r.releaseDate) },
          { key: 'g', label: 'کالا', render: (r) => ms.releaseLines.filter((l) => l.releaseId === r.id).map((l) => `${name(l.materialId)} (${q(l.materialId, l.quantityReleased)})`).join('، ') || 'بدون قلم' }]} />)
      case 'shipping': { const ids = new Set(shipLines.map((l) => l.shipmentId)); return (
        <DataTable rows={ms.shipments.filter((s) => ids.has(s.id))} rowKey={(s) => s.id} empty="محموله‌ای ثبت نشده است." cols={[
          { key: 'n', label: 'محموله', render: (s) => <><span className="strong">{s.shipmentNumber}</span><span className="sub">{s.carrier}</span>{doc(s.doc)}{why(s.skipReason)}</> }, { key: 's', label: 'وضعیت', render: (s) => <Chip tone={s.status === 'delivered' ? 'good' : s.status === 'planned' ? 'neutral' : 'warn'}>{SHIPMENT_STATUS_LABEL_FA[s.status]}</Chip> },
          { key: 'd', label: 'ارسال / ورود', render: (s) => <>{fmtD(s.shipmentDate)}<span className="sub">{s.ata ? `رسید ${fmtD(s.ata)}` : s.eta ? `ورود برنامه‌ای ${fmtD(s.eta)}` : ''}</span></> }, { key: 'g', label: 'کالا', render: (s) => shipLines.filter((l) => l.shipmentId === s.id).map((l) => `${name(l.materialId)} (${q(l.materialId, l.quantityShipped)})`).join('، ') },
          { key: 'a', label: '', render: (s) => (edit ? <button className="im-btn im-btn-sm" onClick={() => setForm({ k: 'move', s })}><Pencil size={13} /> وضعیت</button> : null) }]} />) }
      case 'site_receipt': case 'entry_inspection': return (
        <DataTable rows={wh} rowKey={(l) => l.id} empty="هنوز کالایی از این سفارش به کارگاه نرسیده است." cols={[
          { key: 'r', label: 'رسید', render: (l) => { const r = recById.get(l.receiptId); return <><span className="strong">{r?.receiptNumber}</span><span className="sub">{fmtD(r?.receiptDate)} · {r?.warehouseLocation}</span>{why(r?.skipReason)}</> } }, { key: 'm', label: 'قلم', render: (l) => name(l.materialId) }, { key: 'q', label: 'مقدار', num: true, render: (l) => q(l.materialId, l.quantityReceived) },
          { key: 's', label: 'وضعیت', render: (l) => (l.condition !== 'ok' ? <Chip tone="bad">{WAREHOUSE_LINE_CONDITION_LABEL_FA[l.condition]}</Chip> : <><Chip tone={l.inspectionStatus === 'accepted' ? 'good' : l.inspectionStatus === 'rejected' ? 'bad' : 'warn'}>{INSPECTION_STATUS_LABEL_FA[l.inspectionStatus]}</Chip>{doc(l.inspectReport)}</>) },
          { key: 'a', label: '', render: (l) => (cs.can(projectId, 'inspect') && waits(l) ? <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setForm({ k: 'inspect', line: l })}><ClipboardCheck size={13} /> ثبت بازرسی</button> : null) }]} />)
      case 'mrs': { const ids = new Set(wh.map((l) => l.receiptId)); return ids.size ? <MrsSection projectId={projectId} receipts={receipts.filter((r) => ids.has(r.id))} lines={m.data.warehouseLines.filter((l) => ids.has(l.receiptId))} byId={byId} /> : <p className="im-helper" style={{ padding: 14, margin: 0 }}>پس از رسید و بازرسی ورودی، MRS این سفارش این‌جا امضا می‌شود.</p> }
    }
  }
  const action = step === 'inspection' ? btn('درخواست بازرسی', { k: 'request' }, edit || cs.can(projectId, 'submit_stage')) : step === 'release' ? btn('گواهی ترخیص', { k: 'release' }, edit) : step === 'shipping' ? btn('محموله', { k: 'ship' }, edit) : step === 'site_receipt' ? btn('رسید کالا', { k: 'receipt' }, post) : undefined
  // the shipment that is on its way is what arrives; without one, the order itself
  const coming = ms.shipments.find((s) => s.status !== 'planned' && shipLines.some((l) => l.shipmentId === s.id) && !receipts.some((r) => r.shipmentId === s.id))
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="mt-filters" style={{ margin: 0 }}>
        <button className="im-btn im-btn-sm" onClick={onBack}><ArrowRight size={14} /> همهٔ سفارش‌ها</button>
        <div style={{ minWidth: 0 }}><h2 style={{ margin: 0, fontSize: 17 }}>سفارش {po.poNumber}</h2><p className="im-helper" style={{ margin: 0 }}>{[pkg ? `بستهٔ ${pkg.code} · ${pkg.title}` : 'بدون بسته', orgs.find((x) => x.id === po.supplierOrgId)?.name, fmtD(po.poDate)].filter(Boolean).join(' · ')}</p></div>
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>{o.late > 0 && <Chip tone="bad">{`${fa(o.late)} روز تأخیر در ${o.lateWhat}`}</Chip>}{o.next ? <Chip tone="warn">{`کار بعدی: ${o.next}`}</Chip> : <Chip tone="good">همهٔ مراحل انجام شد</Chip>}</span>
      </div>
      <div className="mt-ways" role="tablist" aria-label="مراحل سفارش">{o.steps.map((s, i) => (
        <button key={s.key} type="button" role="tab" aria-selected={step === s.key} disabled={s.state === 'na'} className={`mt-way ${s.state}${s.skipped ? ' skipped' : ''}${step === s.key ? ' on' : ''}`} onClick={() => setPick(s.key)}>
          <span className="mt-way-n">{s.state === 'done' && !s.skipped ? <Check size={13} /> : fa(i + 1)}</span><b>{STEP_FA[s.key]}</b><small>{stateFa(s)}</small>
        </button>))}</div>
      <Section title={STEP_FA[step]} flush action={action}>{body()}</Section>
      <Section title="اقلام سفارش و مقدار هر مرحله" hint="هر عدد از سند همان مرحله می‌آید و پیشرفت وزنی همان قلم خودکار برای تأیید ارسال می‌شود. عدد نارنجی یعنی کالا جلو رفته ولی این مرحله ثبت نشده است." flush>
        <DataTable rows={o.lines} rowKey={(l) => l.materialId} empty="سفارش قلمی ندارد." cols={[
          { key: 'm', label: 'قلم', render: (l) => <><span className="strong">{name(l.materialId)}</span><span className="sub fn-code">{byId.get(l.materialId)?.materialCode}</span></> }, { key: 'o', label: 'سفارش', num: true, render: (l) => q(l.materialId, l.ordered) },
          ...TRACK_STEPS.map((k, i): Col<(typeof o.lines)[number]> => ({ key: k, label: STEP_FA[k], num: true, render: (l) => { if (!l.need[k]) return <span style={{ opacity: .45 }}>لازم نیست</span>; const d = l.done[k], later = Math.max(0, ...TRACK_STEPS.slice(i + 1).map((x) => l.done[x])); return <span style={{ color: d + 1e-6 < Math.min(later, l.ordered) ? 'var(--im-amber)' : d >= l.ordered - 1e-6 ? 'var(--im-mint)' : d ? undefined : 'var(--im-muted)' }}>{fa(d, 2)}</span> } }))]} />
      </Section>
      {form?.k === 'making' && <MakingForm projectId={projectId} model={m} line={form.line} onClose={() => setForm(null)} />}
      {form?.k === 'request' && <RequestForm projectId={projectId} model={m} po={po.id} used={cs.inspections.filter((i) => i.masterProjectId === projectId).map((i) => i.reqNo)} onClose={() => setForm(null)} />}
      {form?.k === 'release' && <ReleaseForm projectId={projectId} model={m} po={po.id} onClose={() => setForm(null)} />}
      {form?.k === 'ship' && <ShipForm projectId={projectId} model={m} po={po.id} onClose={() => setForm(null)} />}
      {form?.k === 'move' && <ShipmentHead s={form.s} onClose={() => setForm(null)} />}
      {form?.k === 'receipt' && <ReceiptForm projectId={projectId} model={m} byId={byId} source={coming ? `ship:${coming.id}` : `po:${po.id}`} onClose={() => setForm(null)} />}
      {form?.k === 'inspect' && <InspectForm projectId={projectId} line={form.line} material={byId.get(form.line.materialId)} onClose={() => setForm(null)} />}
    </div>
  )
}
