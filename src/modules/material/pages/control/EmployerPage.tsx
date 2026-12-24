import { useMemo, useState, type ReactNode } from 'react'
import { Download, FileUp, Pencil, Plus, Printer, Trash2, Truck, Wrench } from 'lucide-react'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import type { MaterialModel } from '../../lib/control/useMaterialModel'
import { EMPLOYER_STAGE_FA, SOURCE_FA, TEST_ACTION_FA, TEST_KIND_FA, TEST_NEED_FA, TEST_STATUS_FA, goodsText, waitReason, type EmployerRow, type EmployerStage } from '../../lib/control/employer'
import { OUTSIDE_MTO } from '../../lib/control/inquiry'
import { employerListHtml, testRequestHtml } from '../../lib/control/formPapers'
import { nextNo } from '../../lib/control/thirdParty'
import { writeXlsx } from '../../lib/control/xlsx'
import { openPrintDocument } from '../../../../lib/printWindow'
import { todayTehran } from '../../../../lib/today'
import { Chip, DataTable, KpiCard, fmtD, type Col } from '../../../finance/components/fn'
import { FormModal } from '../../../finance/components/FormModal'
import { DocFiles, DocLinks, type DocFile } from '../../components/control/DocFiles'
import { DecInput } from '../../components/control/DecInput'
import { ItemDrawer } from '../../components/control/ItemDrawer'
import { MtoImport } from '../../components/control/MtoImport'
import { fa, qtyText } from '../../components/control/common'
import type { MatTab } from '../../MaterialApp'
import type { EmployerItem, EmployerTest, EmployerTestLine, Material, TestKind } from '../../types'

const useProjectName = (projectId: string) => useMasterDataStore((s) => s.projects.find((p) => p.id === projectId)?.officialName ?? '')
const STAGES = Object.keys(EMPLOYER_STAGE_FA) as EmployerStage[]
const print = (html: string) => openPrintDocument(html, { print: true, delay: 700 })

/** The goods the employer supplies: what they are, whether they need a test, and how far each has come on its way to the site. */
export function EmployerPage({ projectId, model: m, onGo }: { projectId: string; model: MaterialModel; onGo: (t: MatTab, sub?: string) => void }) {
  const cs = useMaterialControlStore()
  const project = useProjectName(projectId)
  const [flt, setFlt] = useState<EmployerStage | 'late' | ''>('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [imp, setImp] = useState(false)
  const [edit, setEdit] = useState<EmployerRow | 'new' | null>(null)
  const [ship, setShip] = useState<EmployerRow | null>(null)
  const [ask, setAsk] = useState<EmployerRow[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const canEdit = cs.can(projectId, 'decide_discrepancy') || cs.can(projectId, 'sync'), canShip = cs.can(projectId, 'edit_packages')
  const isLate = (r: EmployerRow) => r.waiting > 0 && !!r.item.deliveryDate && r.item.deliveryDate < m.today
  const rows = m.employer.filter((r) => !flt || (flt === 'late' ? isLate(r) : r.stage === flt))
  const count = (s: EmployerStage) => m.employer.filter((r) => r.stage === s).length
  const late = m.employer.filter(isLate).length, waiting = m.employer.filter((r) => r.waiting > 0)
  const chosen = m.employer.filter((r) => picked.has(r.item.id) && r.testable > 0)
  const need = async (r: EmployerRow, test_need: string) => { await cs.employerSave(projectId, [{ id: r.item.id, qty: r.item.qty, test_need }]) }
  const cols: Col<EmployerRow>[] = [
    ...(canEdit ? [{ key: 'x', label: '', w: 34, render: (r: EmployerRow) => <input type="checkbox" style={{ width: 'auto' }} aria-label="انتخاب برای درخواست تست" disabled={r.testable <= 0} checked={picked.has(r.item.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(r.item.id); else n.delete(r.item.id); setPicked(n) }} /> } as Col<EmployerRow>] : []),
    { key: 'n', label: 'کالا', render: (r) => { const x = byId.get(r.item.materialId); return <><span className="strong">{x?.description || x?.materialCode || '—'}</span><span className="sub">{[r.item.lineNo && (r.item.lineNo === OUTSIDE_MTO ? `${OUTSIDE_MTO} (${r.item.note})` : `ردیف ${r.item.lineNo}`), goodsText(x), x?.facility].filter(Boolean).join(' · ')}</span></> }, sort: (r) => byId.get(r.item.materialId)?.description ?? '' },
    { key: 'q', label: 'مقدار', num: true, render: (r) => qtyText(r.item.qty, byId.get(r.item.materialId)?.unit ?? '') },
    { key: 's', label: 'از کجا', render: (r) => <>{SOURCE_FA[r.item.source]}{r.item.place && <span className="sub">{r.item.place}</span>}</> },
    { key: 'd', label: 'تحویل کارفرما', render: (r) => { const nd = byId.get(r.item.materialId)?.needDate; return <><span style={{ color: isLate(r) || (r.waiting > 0 && !r.item.deliveryDate) ? 'var(--im-coral)' : undefined }}>{r.item.deliveryDate ? fmtD(r.item.deliveryDate) : 'مشخص نیست'}</span>{nd && <span className="sub">نیاز {fmtD(nd)}</span>}</> }, sort: (r) => r.item.deliveryDate ?? '9' },
    { key: 't', label: 'تست یا اورهال', render: (r) => (r.item.testNeed === 'unknown' && canEdit && r.waiting > 0 ? <span style={{ display: 'inline-flex', gap: 4 }} onClick={(e) => e.stopPropagation()}><button className="im-btn im-btn-sm" onClick={() => setAsk([r])}>لازم است</button><button className="im-btn im-btn-sm" onClick={() => void need(r, 'none')}>لازم نیست</button></span> : <>{TEST_NEED_FA[r.item.testNeed]}{r.item.testNeed === 'required' && <span className="sub">{fa(r.released, 2)} آزاد{r.inTest > 0 ? `، ${fa(r.inTest, 2)} در تست` : ''}</span>}</>) },
    { key: 'w', label: 'وضعیت', render: (r) => { const s = EMPLOYER_STAGE_FA[r.stage]; return <><Chip tone={s.tone}>{s.label}</Chip>{(r.arrived > 0 || r.onWay > 0) && <span className="sub">{[r.arrived > 0 && `${fa(r.arrived, 2)} رسیده`, r.onWay > 0 && `${fa(r.onWay, 2)} در راه`, r.waiting > 0 && `${fa(r.waiting, 2)} مانده`].filter(Boolean).join('، ')}</span>}</> }, sort: (r) => STAGES.indexOf(r.stage) },
    { key: 'a', label: '', render: (r) => <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>{canShip && r.shippable > 0 && r.item.testNeed !== 'unknown' && <button className="im-btn im-btn-sm" onClick={() => setShip(r)}><Truck size={13} /> ارسال</button>}{canEdit && r.testable > 0 && r.stage === 'need_test' && <button className="im-btn im-btn-sm" style={{ whiteSpace: 'nowrap' }} onClick={() => setAsk([r])}><Wrench size={13} /> درخواست تست</button>}<span className="fn-row-actions">{canEdit && <button aria-label="ویرایش" onClick={() => setEdit(r)}><Pencil size={14} /></button>}{canEdit && r.shipped + r.arrived + r.inTest + r.released === 0 && <button className="danger" aria-label="حذف" onClick={() => { if (window.confirm('این ردیف از فهرست کالای کارفرما حذف شود؟')) void cs.employerRemove(r.item.id) }}><Trash2 size={14} /></button>}</span></span> },
  ]
  const toXlsx = () => writeXlsx(rows.map((r) => { const x = byId.get(r.item.materialId); return { 'ردیف پیمان': r.item.lineNo, 'کد': x?.materialCode ?? '', 'شرح': x?.description ?? '', 'مشخصات': goodsText(x), 'واحد': x?.unit ?? '', 'مقدار تعهد کارفرما': r.item.qty, 'روش تأمین': SOURCE_FA[r.item.source], 'انبار یا محل': r.item.place, 'تاریخ تحویل': r.item.deliveryDate ? fmtD(r.item.deliveryDate) : '', 'تست یا اورهال': TEST_NEED_FA[r.item.testNeed], 'آزادشده': r.released, 'ارسال‌شده': r.shipped, 'رسیده به کارگاه': r.arrived, 'پذیرفته‌شده': r.accepted, 'مانده': r.waiting, 'وضعیت': EMPLOYER_STAGE_FA[r.stage].label, 'توضیح': r.waiting > 0 ? waitReason(r, m.today) : r.item.note } }), 'کالای-کارفرما.xlsx', 'کالای کارفرما')
  return (
    <>
      <div className="fn-kpis">
        <KpiCard i={0} label="ردیف در تعهد کارفرما" value={fa(m.employer.length)} sub={`${fa(count('arrived'))} به کارگاه رسیده`} />
        <KpiCard i={1} label="هنوز ارسال نشده" value={fa(waiting.length)} tone={waiting.length ? 'warn' : 'good'} hint="تا ارسال، در کسری محل مصرف و در مغایرت‌ها دیده می‌شود" />
        <KpiCard i={2} label="تاریخ تحویل گذشته" value={fa(late)} tone={late ? 'bad' : 'good'} sub={waiting.some((r) => !r.item.deliveryDate) ? `${fa(waiting.filter((r) => !r.item.deliveryDate).length)} ردیف بدون تاریخ` : undefined} onClick={() => setFlt('late')} />
        <KpiCard i={3} label="منتظر تصمیم دربارهٔ تست" value={fa(count('ask_test') + count('need_test'))} tone={count('ask_test') + count('need_test') ? 'warn' : 'good'} />
      </div>
      <div className="mt-filters no-print">
        <div className="mt-pills"><button className={`mt-pill${!flt ? ' on' : ''}`} onClick={() => setFlt('')}>همه<em>{fa(m.employer.length)}</em></button>{STAGES.filter((s) => count(s)).map((s) => <button key={s} className={`mt-pill${flt === s ? ' on' : ''}`} onClick={() => setFlt(s)}>{EMPLOYER_STAGE_FA[s].label}<em>{fa(count(s))}</em></button>)}{late > 0 && <button className={`mt-pill${flt === 'late' ? ' on' : ''}`} onClick={() => setFlt('late')}>تاریخ گذشته<em>{fa(late)}</em></button>}</div>
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
          {chosen.length > 0 && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setAsk(chosen)}><Wrench size={13} /> درخواست تست برای {fa(chosen.length)} ردیف</button>}
          {canEdit && <button className={`im-btn im-btn-sm${m.employer.length ? '' : ' im-btn-primary'}`} onClick={() => setImp(true)}><FileUp size={13} /> ورود از اکسل</button>}
          {canEdit && <button className="im-btn im-btn-sm" onClick={() => setEdit('new')}><Plus size={13} /> ردیف تازه</button>}
          <button className="im-btn im-btn-sm" disabled={!rows.length} onClick={() => void toXlsx()}><Download size={13} /> اکسل</button>
          <button className="im-btn im-btn-sm" disabled={!rows.length} onClick={() => print(employerListHtml(rows, byId, { project, date: m.today }))}><Printer size={13} /> چاپ فهرست</button>
        </span>
      </div>
      <DataTable cols={cols} rows={rows} rowKey={(r) => r.item.id} onRow={(r) => setOpen(r.item.materialId)} empty={m.employer.length ? 'ردیفی با این فیلتر نیست.' : 'کالایی در تعهد کارفرما ثبت نشده است. اگر پیمان بخشی از کالا را بر عهدهٔ کارفرما گذاشته، فهرست آن را از اکسل وارد کنید.'} />
      <p className="im-helper" style={{ margin: 0 }}>این کالا پس از ارسال، در «رسید، بازرسی و MRS» مثل بقیه بازرسی و امضا می‌شود و به موجودی می‌آید، ولی در صورت‌وضعیت پیمانکار حساب نمی‌شود. <button className="mt-linkbtn" onClick={() => onGo('stock', 'receiving')}>رفتن به رسید انبار</button></p>
      {imp && <MtoImport projectId={projectId} mode="employer" onClose={() => setImp(false)} />}
      {edit && <ItemForm projectId={projectId} row={edit === 'new' ? null : edit} materials={m.materials} onClose={() => setEdit(null)} />}
      {ship && <ShipForm projectId={projectId} row={ship} material={byId.get(ship.item.materialId)} onClose={() => setShip(null)} />}
      {ask && <TestForm projectId={projectId} rows={ask} byId={byId} onClose={(sent) => { setAsk(null); if (sent) { setPicked(new Set()); onGo('mto', 'tests') } }} />}
      {open && <ItemDrawer model={m} materialId={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function ItemForm({ projectId, row, materials, onClose }: { projectId: string; row: EmployerRow | null; materials: Material[]; onClose: () => void }) {
  const save = useMaterialControlStore((s) => s.employerSave)
  const e = row?.item, mat = materials.find((x) => x.id === e?.materialId)
  return (
    <FormModal title={e ? 'ویرایش کالای کارفرما' : 'افزودن کالای کارفرما'} subtitle={mat?.description} submitLabel="ذخیره" onClose={onClose}
      fields={[
        ...(e ? [] : [{ key: 'mat', label: 'قلم بانک متریال', kind: 'select' as const, required: true, span: 2 as const, options: materials.map((x) => ({ value: x.id, label: [x.lineNo && `ردیف ${x.lineNo}`, x.materialCode, x.description, x.size].filter(Boolean).join(' · ') })), hint: 'کالایی که در بانک نیست را با «ورود از اکسل» بیاورید؛ قلم آن خودکار ساخته می‌شود' }]),
        { key: 'qty', label: `مقدار${mat ? ` (${mat.unit})` : ''}`, kind: 'num', required: true }, { key: 'line', label: 'شمارهٔ ردیف در پیمان', kind: 'text' },
        { key: 'source', label: 'چگونه تأمین می‌شود؟', kind: 'select', required: true, options: Object.entries(SOURCE_FA).map(([value, label]) => ({ value, label })) }, { key: 'place', label: 'انبار یا محل کالا', kind: 'text' },
        { key: 'date', label: 'تاریخ تحویل کارفرما', kind: 'date' }, { key: 'need', label: 'تست، اورهال یا تعمیر', kind: 'select', required: true, options: (Object.entries(TEST_NEED_FA) as [EmployerItem['testNeed'], string][]).filter(([k]) => k !== 'unknown' || !e || e.testNeed === 'unknown').map(([value, label]) => ({ value, label })) },
        { key: 'why', label: 'چه کاری لازم دارد؟', kind: 'text', span: 2, show: (v) => v.need === 'required' }, { key: 'note', label: 'توضیح', kind: 'area', span: 2 },
      ]}
      initial={{ mat: '', qty: e?.qty ?? 0, line: e?.lineNo ?? '', source: e?.source ?? 'store', place: e?.place ?? '', date: e?.deliveryDate ?? null, need: e?.testNeed ?? 'unknown', why: e?.testNote ?? '', note: e?.note ?? '' }}
      onSubmit={async (v) => !!(await save(projectId, [{ ...(e ? { id: e.id } : { material_id: v.mat }), qty: Number(v.qty), line_no: String(v.line ?? ''), source: v.source, place: String(v.place ?? ''), delivery_date: v.date || null, test_need: v.need, test_note: String(v.why ?? ''), note: String(v.note ?? '') }]))} />
  )
}

/** Goods leaving the employer's store for the site: on a new shipment or one that is being filled. */
function ShipForm({ projectId, row: r, material: x, onClose }: { projectId: string; row: EmployerRow; material?: Material; onClose: () => void }) {
  const ms = useMaterialStore()
  const ships = ms.shipments.filter((s) => s.masterProjectId === projectId && s.status !== 'delivered')
  const all = ms.shipments.filter((s) => s.masterProjectId === projectId)
  return (
    <FormModal title="ارسال کالای کارفرما به کارگاه" subtitle={`${x?.description ?? ''} · آمادهٔ ارسال ${qtyText(r.shippable, x?.unit ?? '')}`} submitLabel="ثبت ارسال" onClose={onClose}
      fields={[
        { key: 'ship', label: 'محموله', kind: 'select', required: true, span: 2, options: [{ value: 'new', label: 'محمولهٔ جدید' }, ...ships.map((s) => ({ value: s.id, label: s.shipmentNumber }))] },
        { key: 'qty', label: `مقدار (${x?.unit ?? ''})`, kind: 'num', required: true, hint: 'اگر از این بیشتر بفرستید، کالایی می‌رود که تست‌شده یا در تعهد نیست' },
        { key: 'no', label: 'شمارهٔ محموله', kind: 'text', required: true, show: (v) => v.ship === 'new' }, { key: 'date', label: 'تاریخ ارسال', kind: 'date', required: true, show: (v) => v.ship === 'new' },
        { key: 'carrier', label: 'حمل‌کننده', kind: 'text', show: (v) => v.ship === 'new' }, { key: 'eta', label: 'ورود برنامه‌ای', kind: 'date', show: (v) => v.ship === 'new' },
      ]}
      initial={{ ship: 'new', qty: r.shippable, no: nextNo('SH', all.map((s) => s.shipmentNumber)), date: todayTehran(), carrier: '', eta: null }}
      onSubmit={async (v) => {
        const qty = Number(v.qty)
        if (!(qty > 0) || qty > r.shippable + 1e-9) { document.getElementById('ff-qty')?.focus(); return false }
        const id = v.ship === 'new' ? await ms.createShipment(projectId, { shipmentNumber: String(v.no), shipmentDate: String(v.date), carrier: String(v.carrier ?? ''), trackingRef: '', origin: r.item.place || SOURCE_FA[r.item.source], destination: x?.facility || 'کارگاه', status: 'in_transit', eta: (v.eta as string) || null, ata: null }) : String(v.ship)
        if (!id) return false
        await ms.addShipmentLine(id, r.item.materialId, qty, r.item.id)
      }} />
  )
}

const Lines = ({ head, children }: { head: ReactNode[]; children: ReactNode }) => <div className="fn-tbl-wrap" style={{ maxHeight: 280 }}><table className="fn-tbl"><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>

/** The employer or the consultant asks the contractor to test, overhaul or repair goods before they go to site. */
function TestForm({ projectId, rows, byId, onClose }: { projectId: string; rows: EmployerRow[]; byId: Map<string, Material>; onClose: (sent?: boolean) => void }) {
  const cs = useMaterialControlStore()
  const [kinds, setKinds] = useState<Set<TestKind>>(new Set(['test']))
  const [qty, setQty] = useState(new Map(rows.map((r) => [r.item.id, r.testable])))
  const [files, setFiles] = useState<DocFile[]>([])
  const [err, setErr] = useState('')
  const used = cs.employerTests.filter((t) => t.masterProjectId === projectId).map((t) => t.testNo)
  let sent = false
  return (
    <FormModal title="درخواست تست، اورهال یا تعمیر از پیمانکار" subtitle="پیمانکار کالا را تحویل می‌گیرد، کار را انجام می‌دهد و پس از تأیید گزارش آن را به کارگاه می‌برد" submitLabel="ارسال درخواست" onClose={() => onClose(sent)}
      fields={[{ key: 'no', label: 'شمارهٔ درخواست', kind: 'text', required: true }, { key: 'due', label: 'مهلت انجام', kind: 'date' }, { key: 'scope', label: 'شرح کار و الزامات', kind: 'area', span: 2, hint: 'مثلاً: تست هیدرو بدنه و نشتی نشیمنگاه طبق API 598، تعویض پکینگ و گریس‌کاری' }]}
      initial={{ no: nextNo('EMT', used), due: null, scope: rows.map((r) => r.item.testNote).filter((x, i, a) => x && a.indexOf(x) === i).join('\n') }}
      extra={<div style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', gap: 14 }} role="group" aria-label="نوع کار">{(Object.entries(TEST_KIND_FA) as [TestKind, string][]).map(([k, l]) => <label key={k} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', margin: 0 }}><input type="checkbox" style={{ width: 'auto' }} checked={kinds.has(k)} onChange={(e) => { const n = new Set(kinds); if (e.target.checked) n.add(k); else n.delete(k); setKinds(n) }} /> {l}</label>)}</div>
        <Lines head={['کالا', 'محل', 'مقدار']}>{rows.map((r) => { const x = byId.get(r.item.materialId); return <tr key={r.item.id}><td><span className="strong">{x?.description}</span><span className="sub">{goodsText(x)}</span></td><td>{r.item.place || SOURCE_FA[r.item.source]}</td><td style={{ minWidth: 110 }}><DecInput label="مقدار" placeholder="مقدار" value={qty.get(r.item.id) ?? 0} onValue={(n) => setQty(new Map(qty).set(r.item.id, n))} /><span className="sub">حداکثر {qtyText(r.testable, x?.unit ?? '')}</span></td></tr> })}</Lines>
        <div className="im-field"><label>پیوست (مشخصات، عکس، گواهی قبلی)</label><DocFiles projectId={projectId} files={files} onChange={setFiles} /></div>
        {err && <div className="im-err" role="alert">{err}</div>}</div>}
      onSubmit={async (v) => {
        if (!kinds.size) { setErr('نوع کار را انتخاب کنید.'); return false }
        const bad = rows.find((r) => { const q = qty.get(r.item.id) ?? 0; return !(q > 0) || q > r.testable + 1e-9 })
        if (bad) { setErr(`مقدار «${byId.get(bad.item.materialId)?.description ?? ''}» باید بین صفر و ${fa(bad.testable, 2)} باشد.`); return false }
        sent = await cs.testRequest(projectId, { test_no: v.no, kinds: [...kinds], due_on: v.due || null, scope: String(v.scope ?? ''), attachments: files }, rows.map((r) => ({ employer_item_id: r.item.id, qty: qty.get(r.item.id)! })))
        return sent
      }} />
  )
}

type Act = { t: EmployerTest; step: 'take' | 'report' | 'decide' | 'return' | 'cancel' }
const DONE = new Set(['closed', 'cancelled'])
/** Test, overhaul and repair of the employer's goods: the request, the workshop, the report, and the decision that releases them. */
export function EmployerTestsPage({ projectId, model: m }: { projectId: string; model: MaterialModel }) {
  const cs = useMaterialControlStore()
  const project = useProjectName(projectId)
  const [act, setAct] = useState<Act | null>(null)
  const [show, setShow] = useState<'open' | 'all'>('open')
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const rowOf = useMemo(() => new Map(m.employer.map((r) => [r.item.id, r])), [m.employer])
  const tests = cs.employerTests.filter((t) => t.masterProjectId === projectId)
  const linesOf = (id: string) => cs.employerTestLines.filter((l) => l.testId === id)
  const goods = (l: EmployerTestLine) => byId.get(rowOf.get(l.employerItemId)?.item.materialId ?? '')
  const canAsk = cs.can(projectId, 'decide_discrepancy') || cs.can(projectId, 'sync'), canDo = cs.can(projectId, 'submit_stage') || cs.can(projectId, 'edit_packages')
  const rows = tests.filter((t) => show === 'all' || !DONE.has(t.status))
  const n = (s: EmployerTest['status']) => tests.filter((t) => t.status === s).length
  const late = tests.filter((t) => !DONE.has(t.status) && t.status !== 'reported' && t.dueOn && t.dueOn < m.today).length
  const cost = tests.reduce((a, t) => a + (t.cost ?? 0), 0)
  const needs = m.employer.filter((r) => r.stage === 'need_test' || r.stage === 'ask_test').length
  const cols: Col<EmployerTest>[] = [
    { key: 'n', label: 'درخواست', render: (t) => <><span className="strong">{t.testNo}</span><span className="sub">{t.kinds.map((k) => TEST_KIND_FA[k]).join('، ')} · {fmtD(t.requestedOn)}</span><DocLinks files={t.attachments} /></>, sort: (t) => t.testNo },
    { key: 'g', label: 'کالا', render: (t) => <>{linesOf(t.id).map((l) => { const x = goods(l); return <span key={l.id} style={{ display: 'block' }}><b>{x?.description ?? '—'}</b> {qtyText(l.qty, x?.unit ?? '')}{l.passed != null && <span className="sub" style={{ color: l.passed < l.qty ? 'var(--im-coral)' : undefined }}>{fa(l.passed, 2)} قبول{l.passed < l.qty ? `، ${fa(l.qty - l.passed, 2)} قبول نشد` : ''}{l.action ? ` ← ${TEST_ACTION_FA[l.action]}` : ''}{l.resultNote ? ` · ${l.resultNote}` : ''}</span>}</span> })}</> },
    { key: 'w', label: 'کارگاه تعمیر', render: (t) => (t.workshop ? <>{t.workshop}<span className="sub">{t.takenOn ? `تحویل ${fmtD(t.takenOn)}` : ''}{t.expectedOn ? ` · پایان ${fmtD(t.expectedOn)}` : ''}</span></> : '—') },
    { key: 'd', label: 'مهلت', render: (t) => <span style={{ color: !DONE.has(t.status) && t.dueOn && t.dueOn < m.today ? 'var(--im-coral)' : undefined }}>{fmtD(t.dueOn)}</span>, sort: (t) => t.dueOn ?? '9' },
    { key: 'r', label: 'گزارش', render: (t) => (t.reportOn ? <>{t.reportNo || 'بدون شماره'}<span className="sub">{fmtD(t.reportOn)}{t.cost ? ` · ${fa(t.cost)} ریال` : ''}</span><DocLinks files={t.reportFiles} /></> : '—') },
    { key: 's', label: 'وضعیت', render: (t) => { const s = TEST_STATUS_FA[t.status]; return <><Chip tone={s.tone}>{s.label}</Chip>{t.decisionNote && <span className="sub">{t.status === 'taken' ? 'گزارش برگشت: ' : ''}{t.decisionNote}</span>}</> }, sort: (t) => t.status },
    { key: 'a', label: '', render: (t) => <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
      {t.status === 'requested' && canDo && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setAct({ t, step: 'take' })}>تحویل به کارگاه تعمیر</button>}
      {t.status === 'taken' && canDo && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setAct({ t, step: 'report' })}>ثبت گزارش</button>}
      {t.status === 'reported' && canAsk && <><button className="im-btn im-btn-primary im-btn-sm" onClick={() => setAct({ t, step: 'decide' })}>تصمیم</button><button className="im-btn im-btn-sm" onClick={() => setAct({ t, step: 'return' })}>برگشت گزارش</button></>}
      {(t.status === 'requested' || t.status === 'taken') && canAsk && <button className="im-btn im-btn-sm" onClick={() => setAct({ t, step: 'cancel' })}>لغو</button>}
      <button className="im-btn im-btn-sm" aria-label={`چاپ ${t.testNo}`} title="چاپ فرم درخواست" onClick={() => print(testRequestHtml(t, linesOf(t.id), rowOf, byId, { project }))}><Printer size={13} /></button></span> },
  ]
  return (
    <>
      <div className="fn-kpis">
        <KpiCard i={0} label="منتظر تحویل به کارگاه تعمیر" value={fa(n('requested'))} tone={n('requested') ? 'warn' : 'good'} sub="نوبت پیمانکار" />
        <KpiCard i={1} label="نزد کارگاه تعمیر" value={fa(n('taken'))} sub={late ? `${fa(late)} درخواست از مهلت گذشته` : undefined} tone={late ? 'bad' : 'neutral'} />
        <KpiCard i={2} label="منتظر تصمیم روی گزارش" value={fa(n('reported'))} tone={n('reported') ? 'warn' : 'good'} sub="نوبت کارفرما یا مشاور" />
        <KpiCard i={3} label="هزینهٔ ثبت‌شده" value={fa(cost)} unit="ریال" hint="جمع هزینه‌ای که پیمانکار با گزارش‌ها اعلام کرده است" />
      </div>
      <div className="mt-filters no-print"><div className="mt-pills"><button className={`mt-pill${show === 'open' ? ' on' : ''}`} onClick={() => setShow('open')}>در جریان<em>{fa(tests.filter((t) => !DONE.has(t.status)).length)}</em></button><button className={`mt-pill${show === 'all' ? ' on' : ''}`} onClick={() => setShow('all')}>همه<em>{fa(tests.length)}</em></button></div>
        <p className="im-helper" style={{ margin: 0 }}>درخواست تازه را از «کالای کارفرما» با انتخاب ردیف‌ها بفرستید{needs ? `؛ ${fa(needs)} ردیف منتظر تصمیم یا درخواست تست است` : ''}.</p></div>
      <DataTable cols={cols} rows={rows} rowKey={(t) => t.id} empty="درخواست تستی در این فهرست نیست." />
      {act && <StepForm key={`${act.t.id}${act.step}`} {...act} projectId={projectId} lines={linesOf(act.t.id)} goods={goods} onClose={() => setAct(null)} />}
    </>
  )
}

function StepForm({ t, step, projectId, lines, goods, onClose }: Act & { projectId: string; lines: EmployerTestLine[]; goods: (l: EmployerTestLine) => Material | undefined; onClose: () => void }) {
  const run = useMaterialControlStore((s) => s.testStep)
  const [files, setFiles] = useState<DocFile[]>(t.reportFiles)
  const [res, setRes] = useState(new Map(lines.map((l) => [l.id, { passed: l.passed ?? l.qty, note: l.resultNote, action: '' }])))
  const [err, setErr] = useState('')
  const put = (id: string, p: Partial<{ passed: number; note: string; action: string }>) => { setErr(''); setRes(new Map(res).set(id, { ...res.get(id)!, ...p })) }
  const title = `${{ take: 'تحویل به کارگاه تعمیر', report: 'گزارش تست، اورهال یا تعمیر', decide: 'تصمیم روی گزارش', return: 'برگشت گزارش برای اصلاح', cancel: 'لغو درخواست' }[step]} — ${t.testNo}`
  const name = (l: EmployerTestLine) => <td><span className="strong">{goods(l)?.description}</span><span className="sub">{goodsText(goods(l))}</span></td>
  if (step === 'take') return <FormModal title={title} submitLabel="ثبت تحویل" onClose={onClose} fields={[{ key: 'workshop', label: 'کارگاه تعمیر یا آزمایشگاه', kind: 'text', required: true, span: 2 }, { key: 'taken_on', label: 'تاریخ تحویل', kind: 'date', required: true }, { key: 'expected_on', label: 'پایان برنامه‌ای', kind: 'date' }, { key: 'note', label: 'توضیح', kind: 'area', span: 2 }]} initial={{ workshop: t.workshop, taken_on: todayTehran(), expected_on: t.dueOn, note: '' }} onSubmit={(v) => run(t.id, 'take', v)} />
  if (step === 'return' || step === 'cancel') return <FormModal title={title} submitLabel="ثبت" onClose={onClose} fields={[{ key: 'note', label: 'علت', kind: 'area', required: true, span: 2 }]} initial={{ note: '' }} onSubmit={(v) => run(t.id, step, v)} />
  if (step === 'report') return (
    <FormModal title={title} submitLabel="ارسال گزارش" onClose={onClose} fields={[{ key: 'report_no', label: 'شمارهٔ گزارش یا گواهی', kind: 'text' }, { key: 'report_on', label: 'تاریخ گزارش', kind: 'date', required: true }, { key: 'cost', label: 'هزینه (ریال)', kind: 'money' }, { key: 'note', label: 'شرح کار انجام‌شده', kind: 'area', span: 2 }]} initial={{ report_no: t.reportNo, report_on: t.reportOn ?? todayTehran(), cost: t.cost ?? 0, note: t.reportNote }}
      extra={<div style={{ display: 'grid', gap: 10 }}><Lines head={['کالا', 'مقدار', 'قبول', 'نتیجه']}>{lines.map((l) => <tr key={l.id}>{name(l)}<td>{qtyText(l.qty, goods(l)?.unit ?? '')}</td><td style={{ minWidth: 90 }}><DecInput label="مقدار قبول" placeholder="۰" value={res.get(l.id)!.passed} onValue={(x) => put(l.id, { passed: x })} /></td><td><input aria-label="نتیجه" value={res.get(l.id)!.note} onChange={(e) => put(l.id, { note: e.target.value })} placeholder="مثلاً نشتی نشیمنگاه" /></td></tr>)}</Lines>
        <div className="im-field"><label>گزارش و گواهی *</label><DocFiles projectId={projectId} files={files} onChange={(f) => { setErr(''); setFiles(f) }} /></div>{err && <div className="im-err" role="alert">{err}</div>}</div>}
      onSubmit={(v) => {
        if (lines.some((l) => { const p = res.get(l.id)!.passed; return p < 0 || p > l.qty })) { setErr('مقدار قبول نباید از مقدار درخواست بیشتر باشد.'); return false }
        if (!files.length) { setErr('گزارش یا گواهی را پیوست کنید.'); return false }
        return run(t.id, 'report', { ...v, cost: v.cost || null, files, lines: lines.map((l) => ({ id: l.id, passed: res.get(l.id)!.passed, note: res.get(l.id)!.note })) })
      }} />
  )
  const failed = lines.filter((l) => (l.passed ?? 0) < l.qty)
  return (
    <FormModal title={title} subtitle={failed.length ? undefined : 'همه قبول شده‌اند؛ با تأیید، کالا برای ارسال به کارگاه آزاد می‌شود'} submitLabel="تأیید و آزادسازی" onClose={onClose} fields={[{ key: 'note', label: 'توضیح تصمیم', kind: 'area', span: 2 }]} initial={{ note: '' }}
      extra={<div style={{ display: 'grid', gap: 10 }}><Lines head={['کالا', 'قبول', 'قبول‌نشده', 'با قبول‌نشده چه شود؟']}>{lines.map((l) => <tr key={l.id}>{name(l)}<td>{fa(l.passed ?? 0, 2)}</td><td>{fa(l.qty - (l.passed ?? 0), 2)}{l.resultNote && <span className="sub">{l.resultNote}</span>}</td><td>{failed.includes(l) ? <select aria-label="تصمیم" value={res.get(l.id)!.action} onChange={(e) => put(l.id, { action: e.target.value })}><option value="">انتخاب کنید…</option>{Object.entries(TEST_ACTION_FA).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select> : '—'}</td></tr>)}</Lines>
        {failed.some((l) => res.get(l.id)!.action === 'repair') && <p className="im-helper" style={{ margin: 0 }}>برای مقدار «تعمیر» خودکار یک درخواست دنبالهٔ همین شماره برای پیمانکار ثبت می‌شود.</p>}
        <DocLinks files={t.reportFiles} />{err && <div className="im-err" role="alert">{err}</div>}</div>}
      onSubmit={(v) => {
        if (failed.some((l) => !res.get(l.id)!.action)) { setErr('برای هر مقدار قبول‌نشده یک تصمیم انتخاب کنید.'); return false }
        if (failed.some((l) => res.get(l.id)!.action === 'accept') && !String(v.note ?? '').trim()) { setErr('برای پذیرش کالای قبول‌نشده، دلیل را در توضیح بنویسید.'); return false }
        return run(t.id, 'decide', { note: v.note, lines: failed.map((l) => ({ id: l.id, action: res.get(l.id)!.action })) })
      }} />
  )
}
