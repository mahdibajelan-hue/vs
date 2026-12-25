import { useMemo, useState } from 'react'
import { ArrowUpFromLine, Printer, X } from 'lucide-react'
import { useRemembered } from '../../../../lib/navMemory'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { openPrintDocument } from '../../../../lib/printWindow'
import { todayTehran } from '../../../../lib/today'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { useMaterialModel, type MaterialModel } from '../../lib/control/useMaterialModel'
import { useLookupOptions } from '../../lib/control/lookups'
import { stationsOf } from '../../lib/control/places'
import { NO_PLACE, type LocationStock } from '../../lib/control/locations'
import { STORE_CLASS_FA, STORE_RULES, binKey, binMap, findScan, isStainless, kitFor, ruleOf, storeRows, type StoreRow } from '../../lib/control/storage'
import { kitHtml, labelsHtml, printPaper, type Label } from '../../lib/control/storePapers'
import { ScanBar } from '../../components/control/ScanBar'
import { ItemDrawer } from '../../components/control/ItemDrawer'
import { fa, qtyText } from '../../components/control/common'
import { Chip, DataTable, Section, fmtD } from '../../../finance/components/fn'
import { INSPECTION_STATUS_LABEL_FA, type Material, type WarehouseLine } from '../../types'
import { usePlaces } from './StoreStock'
import { VoucherForm, type VoucherPreset } from './VoucherPage'

type View = 'shelf' | 'kit' | 'guide'
const VIEWS: [View, string][] = [['shelf', 'نشانی و برچسب'], ['kit', 'چیدن برای ایستگاه'], ['guide', 'راهنمای انبارش']]

/** Where goods lie, how they are kept, their labels, and the gathering of a station's goods. A scanned label opens the item here. */
export function StoragePage({ projectId }: { projectId: string }) {
  const m = useMaterialModel(projectId)
  const bins = useMaterialControlStore((s) => s.bins)
  const receipts = useMaterialStore((s) => s.warehouseReceipts)
  const [view, setView] = useState<View>('shelf')
  const [code, setCode] = useRemembered<string | null>('store-item', null, (v) => v === null || typeof v === 'string', 'r')
  const [drawer, setDrawer] = useState<string | null>(null)
  const [voucher, setVoucher] = useState<VoucherPreset | null>(null)
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const stock = usePlaces(m, projectId)
  const address = useMemo(() => binMap(bins.filter((b) => b.masterProjectId === projectId)), [bins, projectId])
  const storeOf = useMemo(() => { const g = new Map(receipts.map((r) => [r.id, r.warehouseLocation ?? ''])); return (id: string) => g.get(id) ?? '' }, [receipts])
  const rows = useMemo(() => storeRows(stock, m.data.warehouseLines, storeOf).filter((r) => byId.has(r.materialId) && (r.qty > 0 || r.waiting > 0)), [stock, m.data.warehouseLines, storeOf, byId])
  const hit = code ? findScan(code, m.materials, m.data.warehouseLines) : null
  const [miss, setMiss] = useState('')
  const scan = (t: string) => { const found = !!findScan(t, m.materials, m.data.warehouseLines); setMiss(found ? '' : t); if (found) setCode(t) }
  const ctx: Ctx = { projectId, m, byId, stock, rows, address, storeOf }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <ScanBar onCode={scan} />
      {miss && <p className="mt-warn-line" role="status">«<bdi>{miss.slice(0, 80)}</bdi>» در کالاهای این پروژه نیست.</p>}
      {hit ? <ItemCard {...ctx} item={hit.material} line={hit.line} onClose={() => setCode(null)} onFile={() => setDrawer(hit.material.id)} onIssue={setVoucher} />
        : code && m.materials.length > 0 && <p className="im-helper" style={{ margin: 0 }}>کالای این برچسب در پروژهٔ انتخاب‌شده نیست. <button className="im-btn im-btn-sm" onClick={() => setCode(null)}>بستن</button></p>}
      <div className="mt-pills no-print" role="tablist" aria-label="نمای انبارش">{VIEWS.map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={`mt-pill${view === k ? ' on' : ''}`} onClick={() => setView(k)}>{l}</button>)}</div>
      {view === 'shelf' ? <Shelves {...ctx} onOpen={(x) => setCode(x.itemUid)} /> : view === 'kit' ? <Kit {...ctx} onIssue={setVoucher} /> : <Guide {...ctx} />}
      {drawer && <ItemDrawer model={m} materialId={drawer} onClose={() => setDrawer(null)} />}
      {voucher && <VoucherForm projectId={projectId} model={m} preset={voucher} onClose={() => setVoucher(null)} />}
    </div>
  )
}

interface Ctx { projectId: string; m: MaterialModel; byId: Map<string, Material>; stock: LocationStock[]; rows: StoreRow[]; address: Map<string, string>; storeOf: (receiptId: string) => string }
const groupCode = (m: MaterialModel, x: Material) => (x.groupId ? m.groupById.get(x.groupId)?.code : undefined)

function useLabels({ projectId, m, address, storeOf }: Ctx) {
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId))
  const receipts = useMaterialStore((s) => s.warehouseReceipts), orders = useMaterialStore((s) => s.purchaseOrders)
  const labelOf = (x: Material, store: string, line?: WarehouseLine): Label => {
    const at = line ? storeOf(line.receiptId) || store : store, r = line && receipts.find((k) => k.id === line.receiptId), rule = ruleOf(groupCode(m, x))
    return { m: x, line, store: at === NO_PLACE ? '' : at, address: address.get(binKey(at, x.id)) ?? '', po: orders.find((o) => o.id === r?.poId)?.poNumber ?? '', arrived: r ? `ورود ${fmtD(r.receiptDate)}` : '', group: m.groupById.get(x.groupId ?? '')?.title ?? '', care: `${STORE_CLASS_FA[rule.cls]}${isStainless(x) ? '؛ جدا از فولاد کربنی' : ''}` }
  }
  const print = (labels: Label[], roll: boolean, copies: number) => openPrintDocument(labelsHtml(labels, { projectId, project: project?.officialName ?? '', roll, copies }), { print: true, delay: 700 })
  return { labelOf, print, project: project?.officialName ?? '' }
}

/** the receipts of an item still worth a label of their own: each heat or serial apart */
const linesOf = (m: MaterialModel, id: string) => m.data.warehouseLines.filter((l) => l.materialId === id && l.condition === 'ok' && l.inspectionStatus !== 'rejected' && (l.heatNo || l.certNo))

function ItemCard(p: Ctx & { item: Material; line?: WarehouseLine; onClose: () => void; onFile: () => void; onIssue: (v: VoucherPreset) => void }) {
  const { m, item: x, line, address } = p
  const { labelOf, print } = useLabels(p)
  const can = useMaterialControlStore((s) => s.can)
  const pos = m.positions.get(x.id), here = p.rows.filter((r) => r.materialId === x.id), code = groupCode(m, x), rule = ruleOf(code)
  const at = m.cells.filter((c) => c.materialId === x.id && c.need > 0), names = stationsOf(x)
  const facts: [string, string][] = ([['مشخصات فنی', [x.spec, x.size, x.rating].filter(Boolean).join(' · ')], ['تگ', x.tagNumber ?? ''], ['خط / نقشه', [x.pipelineNo, x.isometricNo].filter(Boolean).join(' · ')], ['موجودی قابل مصرف', pos ? qtyText(pos.onHand, x.unit) : ''], ['آزاد', pos ? qtyText(pos.available, x.unit) : ''],
    ...(line ? [['ذوب / سریال', line.heatNo ?? ''], ['گواهی', line.certNo ?? ''], ['بازرسی این رسید', INSPECTION_STATUS_LABEL_FA[line.inspectionStatus]], ['انقضا', line.expiresOn ? fmtD(line.expiresOn) : '']] : [])] as [string, string][]).filter(([, v]) => v)
  return (
    <section className="mt-item-card" aria-label="کالای اسکن‌شده">
      <header><div><h3>{x.description || x.materialCode}</h3><small dir="ltr">{x.itemUid} · {x.materialCode}</small></div><button className="im-btn im-btn-sm" onClick={p.onClose} aria-label="بستن کالا"><X size={14} /></button></header>
      <div className="mt-doc-info">{facts.map(([k, v]) => <div key={k}><small>{k}</small><b><bdi>{v}</bdi></b></div>)}</div>
      <div className="mt-item-two">
        <div><h4>محل مصرف</h4>{at.length ? <ul>{at.map((c, i) => <li key={i}><b>{[c.facility, c.front, c.pipeline || c.usage].filter(Boolean).join(' · ') || 'بدون محل'}</b> — نیاز {qtyText(c.need, x.unit)}{c.consumed > 0 ? `، تحویل‌شده ${fa(c.consumed, 2)}` : ''}</li>)}</ul> : <p>{names.length ? names.join('، ') : 'محل مصرف این کالا ثبت نشده است.'}</p>}</div>
        <div><h4>در انبار</h4>{here.length ? <ul>{here.map((r) => <li key={r.store}><b>{r.store}</b>{address.get(binKey(r.store, x.id)) ? <> — <bdi dir="ltr">{address.get(binKey(r.store, x.id))}</bdi></> : ' — نشانی ثبت نشده'}: {qtyText(r.qty, x.unit)}{r.waiting > 0 ? `، منتظر بازرسی ${fa(r.waiting, 2)}` : ''}</li>)}</ul> : <p>در انبار موجود نیست.</p>}</div>
        <div><h4>نگهداری: {STORE_CLASS_FA[rule.cls]}</h4><ul>{rule.how.map((t) => <li key={t}>{t}</li>)}{isStainless(x) && <li>جدا از فولاد کربنی و ابزار آن</li>}{rule.apart && <li>جدا از: {rule.apart}</li>}</ul></div>
      </div>
      <div className="mt-item-act no-print">
        <button className="im-btn im-btn-sm" onClick={p.onFile}>پروندهٔ کالا</button>
        <button className="im-btn im-btn-sm" onClick={() => print([labelOf(x, here[0]?.store ?? '', line)], true, 1)}><Printer size={13} /> برچسب</button>
        {can(p.projectId, 'post_txn') && here.some((r) => r.qty > 0) && <button className="im-btn im-btn-sm" onClick={() => p.onIssue({ op: 'issue', fromLoc: here.find((r) => r.qty > 0)!.store, facility: names.length === 1 ? names[0] : undefined, lines: [{ materialId: x.id, qty: 0 }] })}><ArrowUpFromLine size={13} /> حوالهٔ خروج</button>}
      </div>
    </section>
  )
}

function Shelves(p: Ctx & { onOpen: (x: Material) => void }) {
  const { projectId, m, rows, byId, address } = p
  const { labelOf, print } = useLabels(p)
  const can = useMaterialControlStore((s) => s.can), setBin = useMaterialControlStore((s) => s.setBin)
  const edit = can(projectId, 'post_txn')
  const [store, setStore] = useState(''), [q, setQ] = useState(''), [group, setGroup] = useState(''), [bare, setBare] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set()), [roll, setRoll] = useState(false), [heats, setHeats] = useState(true), [copies, setCopies] = useState(1)
  const stores = [...new Set(rows.map((r) => r.store))].sort((a, b) => a.localeCompare(b, 'fa')), key = (r: StoreRow) => binKey(r.store, r.materialId)
  const without = rows.filter((r) => r.store !== NO_PLACE && !address.get(key(r))).length
  const shown = rows.filter((r) => { const x = byId.get(r.materialId)!; return (!store || r.store === store) && (!group || x.groupId === group) && (!bare || !address.get(key(r))) && (!q.trim() || [x.itemUid, x.materialCode, x.description, x.tagNumber, address.get(key(r)), ...stationsOf(x)].join(' ').toLowerCase().includes(q.trim().toLowerCase())) })
  const picked = shown.filter((r) => sel.has(key(r))), all = shown.length > 0 && picked.length === shown.length
  const labels = picked.flatMap((r) => { const x = byId.get(r.materialId)!, ls = heats ? linesOf(m, x.id).filter((l) => (p.storeOf(l.receiptId) || NO_PLACE) === r.store) : []; return ls.length ? ls.map((l) => labelOf(x, r.store, l)) : [labelOf(x, r.store)] })
  const toggle = (k: string) => setSel((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n })
  return (
    <>
      <div className="mt-filters no-print">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی کالا، نشانی، ایستگاه…" aria-label="جست‌وجو" />
        <select value={store} onChange={(e) => setStore(e.target.value)} aria-label="انبار"><option value="">همهٔ انبارها</option>{stores.map((s) => <option key={s}>{s}</option>)}</select>
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="گروه کالا"><option value="">همهٔ گروه‌ها</option>{m.groups.filter((g) => rows.some((r) => byId.get(r.materialId)?.groupId === g.id)).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
        {without > 0 && <button className={`mt-pill${bare ? ' on' : ''}`} aria-pressed={bare} onClick={() => setBare((x) => !x)}>بدون نشانی<em>{fa(without)}</em></button>}
      </div>
      {picked.length > 0 && <div className="mt-label-bar no-print">
        <b>{fa(labels.length)} برچسب</b>
        <select value={roll ? 'roll' : 'a4'} onChange={(e) => setRoll(e.target.value === 'roll')} aria-label="اندازهٔ برچسب"><option value="a4">برگهٔ A4 (۱۰ برچسب)</option><option value="roll">لیبل‌پرینتر ۱۰×۶ سانتی‌متر</option></select>
        <label><input type="checkbox" checked={heats} onChange={(e) => setHeats(e.target.checked)} /> هر شمارهٔ ذوب جدا</label>
        <label>نسخه <input type="number" min={1} max={50} value={copies} onChange={(e) => setCopies(Math.min(50, Math.max(1, Number(e.target.value) || 1)))} style={{ width: 60 }} /></label>
        <button className="im-btn im-btn-primary im-btn-sm" onClick={() => print(labels, roll, copies)}><Printer size={13} /> چاپ برچسب</button>
      </div>}
      <DataTable rows={shown} rowKey={key} empty="کالایی در انبار نیست؛ پس از ثبت رسید اینجا می‌آید." cols={[
        { key: 'c', label: <input type="checkbox" checked={all} onChange={() => setSel(all ? new Set() : new Set(shown.map(key)))} aria-label="انتخاب همه" />, w: 34, render: (r) => <input type="checkbox" checked={sel.has(key(r))} onChange={() => toggle(key(r))} aria-label={`انتخاب ${byId.get(r.materialId)?.description}`} /> },
        { key: 'm', label: 'کالا', render: (r) => { const x = byId.get(r.materialId)!; return <button className="mt-link" onClick={() => p.onOpen(x)}><span className="strong">{x.description || x.materialCode}</span><span className="sub fn-code">{x.itemUid}{x.size ? ` · ${x.size}` : ''}</span></button> }, sort: (r) => byId.get(r.materialId)!.description },
        { key: 's', label: 'انبار', render: (r) => r.store, sort: (r) => r.store },
        { key: 'a', label: 'نشانی', sort: (r) => address.get(key(r)) ?? '', render: (r) => (r.store === NO_PLACE ? <span className="sub">انبار در رسید نوشته نشده</span> : edit ? <input key={address.get(key(r)) ?? ''} className="fn-cell-input" dir="ltr" defaultValue={address.get(key(r)) ?? ''} placeholder="A-03-2" aria-label={`نشانی ${byId.get(r.materialId)?.description}`} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (address.get(key(r)) ?? '')) void setBin(r.materialId, r.store, v) }} /> : <bdi dir="ltr">{address.get(key(r)) || '—'}</bdi>) },
        { key: 'q', label: 'موجودی', num: true, render: (r) => <>{qtyText(r.qty, byId.get(r.materialId)!.unit)}{r.waiting > 0 && <span className="sub">منتظر بازرسی {fa(r.waiting, 2)}</span>}</>, sort: (r) => r.qty },
        { key: 'k', label: 'نگهداری', render: (r) => { const x = byId.get(r.materialId)!; return <>{STORE_CLASS_FA[ruleOf(groupCode(m, x)).cls]}{isStainless(x) && <span className="sub">جدا از فولاد کربنی</span>}</> } },
        { key: 'f', label: 'محل مصرف', render: (r) => { const s = stationsOf(byId.get(r.materialId)!); return s.length ? `${s.slice(0, 2).join('، ')}${s.length > 2 ? ` +${fa(s.length - 2)}` : ''}` : '—' } }]} />
    </>
  )
}

function Kit(p: Ctx & { onIssue: (v: VoucherPreset) => void }) {
  const { projectId, m, byId, stock, address } = p
  const { labelOf, print, project } = useLabels(p)
  const can = useMaterialControlStore((s) => s.can)
  const places = useMemo(() => { const g = new Map<string, Set<string>>(); for (const c of m.cells) if (c.facility && c.need - c.consumed > 1e-6) { const s = g.get(c.facility) ?? new Set<string>(); if (c.front) s.add(c.front); g.set(c.facility, s) } return [...g].sort((a, b) => a[0].localeCompare(b[0], 'fa', { numeric: true })) }, [m.cells])
  const [pick, setFacility] = useState(''), [front, setFront] = useState('')
  const facility = places.some(([k]) => k === pick) ? pick : places[0]?.[0] ?? ''
  const fronts = [...(places.find(([k]) => k === facility)?.[1] ?? [])]
  const rows = useMemo(() => (facility ? kitFor({ cells: m.cells, facility, front, stock, bins: address }).filter((k) => byId.has(k.materialId)) : []), [m.cells, facility, front, stock, address, byId])
  const ready = rows.filter((k) => k.pick > 0), place = [facility, front].filter(Boolean).join(' · ')
  // one voucher leaves one store: each store that holds something gets its own button
  const from = [...new Set(ready.map((k) => k.stores[0]?.store).filter((s): s is string => !!s && s !== NO_PLACE))]
  if (!places.length) return <p className="im-helper">کالای تحویل‌نشده‌ای برای ایستگاه‌ها نیست. محل مصرف هر کالا از MTO طراحی می‌آید.</p>
  return (
    <Section title="اقلام یک ایستگاه، آماده برای تحویل" hint="فقط چیزی که هنوز به این محل تحویل نشده، به ترتیب قفسه" flush action={<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <button className="im-btn im-btn-sm" disabled={!rows.length} onClick={() => printPaper(kitHtml({ rows, place, byId, project, date: todayTehran() }))}><Printer size={13} /> برگهٔ جمع‌آوری</button>
      <button className="im-btn im-btn-sm" disabled={!ready.length} onClick={() => print(ready.map((k) => labelOf(byId.get(k.materialId)!, k.stores[0]?.store ?? '')), false, 1)}><Printer size={13} /> برچسب‌ها</button>
      {can(projectId, 'post_txn') && from.map((s) => <button key={s} className="im-btn im-btn-primary im-btn-sm" onClick={() => p.onIssue({ op: 'issue', fromLoc: s, facility, front, lines: ready.filter((k) => k.stores[0]?.store === s).map((k) => ({ materialId: k.materialId, qty: Math.min(k.pick, k.stores[0].qty) })) })}><ArrowUpFromLine size={13} /> حوالهٔ خروج{from.length > 1 ? ` از ${s}` : ''}</button>)}</div>}>
      <div className="mt-filters" style={{ padding: '0 12px' }}>
        <select value={facility} onChange={(e) => { setFacility(e.target.value); setFront('') }} aria-label="ایستگاه">{places.map(([k]) => <option key={k}>{k}</option>)}</select>
        {fronts.length > 0 && <select value={front} onChange={(e) => setFront(e.target.value)} aria-label="جبهه"><option value="">همهٔ جبهه‌ها</option>{fronts.map((f) => <option key={f}>{f}</option>)}</select>}
        <Chip tone={ready.length === rows.length && rows.every((k) => k.short === 0) ? 'good' : 'warn'}>{fa(rows.filter((k) => k.short === 0).length)} از {fa(rows.length)} قلم کامل</Chip>
      </div>
      <DataTable rows={rows} rowKey={(k) => k.materialId} empty="همهٔ اقلام این محل تحویل شده است." cols={[
        { key: 'm', label: 'کالا', render: (k) => <><span className="strong">{byId.get(k.materialId)!.description}</span><span className="sub fn-code">{byId.get(k.materialId)!.itemUid}</span></> },
        { key: 'a', label: 'کجاست', render: (k) => (k.stores.length ? k.stores.map((s) => <div key={s.store}>{s.store}{s.address && <> — <bdi dir="ltr">{s.address}</bdi></>}</div>) : '—') },
        { key: 'n', label: 'نیاز مانده', num: true, render: (k) => qtyText(k.need, byId.get(k.materialId)!.unit) },
        { key: 'p', label: 'قابل تحویل', num: true, render: (k) => fa(k.pick, 2) },
        { key: 's', label: 'کسری', num: true, render: (k) => (k.short > 0 ? <span style={{ color: 'var(--im-coral)' }}>{fa(k.short, 2)}</span> : '—') }]} />
    </Section>
  )
}

function Guide({ m, rows, byId, projectId }: Ctx) {
  const stores = useLookupOptions(projectId, 'warehouse')
  const present = new Set(rows.map((r) => groupCode(m, byId.get(r.materialId)!)))
  const list = m.groups.filter((g) => STORE_RULES[g.code]).sort((a, b) => Number(present.has(b.code)) - Number(present.has(a.code)))
  return (
    <Section title="هر کالا چگونه نگهداری شود" hint="رویهٔ معمول انبار پروژه؛ دستور سازنده و مشخصات پیمان همیشه مقدم است">
      <p style={{ margin: '0 0 10px', lineHeight: 2 }}>کالا بر پایهٔ نوع آن چیده می‌شود، نه ایستگاه؛ لوله، شیر و گسکت شرایط نگهداری یکسانی ندارند. ارتباط با ایستگاه از نشانی و برچسب به دست می‌آید و اقلام یک ایستگاه چند روز پیش از نصب در «محوطهٔ تحویل» کنار هم گذاشته می‌شوند. قرنطینه و مردود هم محل جدا و علامت‌دار می‌خواهند.{!stores.length && ' انبارها را در «تنظیمات ← فهرست‌ها» تعریف کنید.'}</p>
      <div className="mt-care">{list.map((g) => { const r = STORE_RULES[g.code]; return <article key={g.id}><h4>{g.title} <Chip>{STORE_CLASS_FA[r.cls]}</Chip></h4><ul>{r.how.map((t) => <li key={t}>{t}</li>)}{r.apart && <li>جدا از: {r.apart}</li>}</ul></article> })}
        <article><h4>فولاد زنگ‌نزن <Chip>هر گروه</Chip></h4><ul><li>روی چوب یا پلاستیک، جدا از فولاد کربنی؛ شاخک، زنجیر و برس فولادی به آن نخورد</li></ul></article></div>
    </Section>
  )
}
