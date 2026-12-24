import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import type { MaterialModel } from '../../lib/control/useMaterialModel'
import { NO_PLACE, stockByLocation } from '../../lib/control/locations'
import { useLookupOptions } from '../../lib/control/lookups'
import { writeXlsx } from '../../lib/control/xlsx'
import { DataTable, KpiCard } from '../../../finance/components/fn'
import { bn, fa, qtyText } from '../../components/control/common'
import { DecInput } from '../../components/control/DecInput'
import type { Material } from '../../types'
import { VoucherForm, type VoucherPreset } from './VoucherPage'

type P = { model: MaterialModel; byId: Map<string, Material>; projectId: string }
const usePlaces = (m: MaterialModel, projectId: string) => {
  const receipts = useMaterialStore((s) => s.warehouseReceipts)
  return useMemo(() => stockByLocation({ receipts: receipts.filter((r) => r.masterProjectId === projectId), lines: m.data.warehouseLines, txns: m.data.txns }), [receipts, m.data.warehouseLines, m.data.txns, projectId])
}

export function StockByStore({ model: m, byId, projectId }: P) {
  const rows = usePlaces(m, projectId)
  const places = [...new Set(rows.map((r) => r.location))].sort()
  const [loc, setLoc] = useState('')
  const shown = rows.filter((r) => !loc || r.location === loc).sort((a, b) => a.location.localeCompare(b.location, 'fa'))
  const valueOf = (l: string) => rows.filter((r) => r.location === l).reduce((a, r) => a + r.qty * (byId.get(r.materialId)?.unitPrice ?? 0) * (byId.get(r.materialId)?.fxRate ?? 1), 0)
  return (
    <>
      <div className="fn-kpis">{places.slice(0, 4).map((p, i) => <KpiCard key={p} i={i} label={p} value={bn(valueOf(p))} unit="میلیارد ریال" sub={`${fa(rows.filter((r) => r.location === p).length)} قلم`} />)}</div>
      <div className="mt-filters"><select value={loc} onChange={(e) => setLoc(e.target.value)} aria-label="انبار"><option value="">همهٔ انبارها</option>{places.map((p) => <option key={p}>{p}</option>)}</select></div>
      <DataTable rows={shown} rowKey={(r) => `${r.location}|${r.materialId}`} empty="موجودی پذیرفته‌شده‌ای در انبارها نیست." cols={[
        { key: 'l', label: 'انبار / محل', render: (r) => <span className="strong">{r.location}</span>, sort: (r) => r.location },
        { key: 'm', label: 'قلم', render: (r) => byId.get(r.materialId)?.description ?? '—' }, { key: 'q', label: 'موجودی', num: true, render: (r) => <span style={{ color: r.qty < 0 ? 'var(--im-coral)' : undefined }}>{qtyText(r.qty, byId.get(r.materialId)?.unit ?? '')}</span>, sort: (r) => r.qty }]} />
      <p className="im-helper" style={{ margin: 0 }}>حواله‌ای که مبدأ ندارد از انباری کم می‌شود که بیشترین موجودی همان قلم را دارد.</p>
    </>
  )
}

/** Counting a store: the counted quantities are compared with the book, and what differs goes into an adjustment voucher (signed and approved like any other). */
export function StockCount({ model: m, byId, projectId }: P) {
  const rows = usePlaces(m, projectId)
  const canPost = useMaterialControlStore((s) => s.can)(projectId, 'post_txn')
  const stores = useLookupOptions(projectId, 'warehouse')
  const names = [...new Set([...stores.map((o) => o.value), ...rows.map((r) => r.location)])].filter((x) => x !== NO_PLACE)
  const [loc, setLoc] = useState('')
  const [counted, setCounted] = useState<Record<string, number>>({})
  const [extra, setExtra] = useState<string[]>([])
  const [form, setForm] = useState<VoucherPreset | null>(null)
  const book = new Map(rows.filter((r) => r.location === loc).map((r) => [r.materialId, r.qty]))
  const ids = [...book.keys(), ...extra.filter((id) => !book.has(id))]
  const diff = (id: string) => Math.round((counted[id] - (book.get(id) ?? 0)) * 1e6) / 1e6
  const done = ids.filter((id) => counted[id] != null)
  const less = done.filter((id) => diff(id) < 0), more = done.filter((id) => diff(id) > 0)
  const voucher = (sign: 1 | -1) => setForm({ op: 'adjust', sign, fromLoc: loc, reason: `شمارش فیزیکی ${loc}`, lines: (sign < 0 ? less : more).map((id) => ({ materialId: id, qty: Math.abs(diff(id)) })) })
  const sheet = () => writeXlsx(ids.map((id) => ({ 'کد یکتا': byId.get(id)?.itemUid ?? '', 'کد': byId.get(id)?.materialCode ?? '', 'قلم': byId.get(id)?.description ?? '', 'واحد': byId.get(id)?.unit ?? '', 'موجودی دفتر': book.get(id) ?? 0, 'شمارش': counted[id] ?? '', 'اختلاف': counted[id] != null ? diff(id) : '' })), `شمارش-${loc}.xlsx`, 'شمارش')
  return (
    <>
      <div className="mt-filters no-print">
        <select value={loc} onChange={(e) => { setLoc(e.target.value); setCounted({}); setExtra([]) }} aria-label="انباری که شمرده می‌شود"><option value="">انبار را انتخاب کنید…</option>{names.map((p) => <option key={p}>{p}</option>)}</select>
        {loc && <select value="" onChange={(e) => e.target.value && setExtra([...extra, e.target.value])} aria-label="افزودن قلمی که در دفتر این انبار نیست"><option value="">+ قلمی که در دفتر این انبار نیست…</option>{m.materials.filter((x) => !ids.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.materialCode} · {x.description}</option>)}</select>}
        {loc && <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="im-btn im-btn-sm" onClick={() => void sheet()}><Download size={13} /> برگهٔ شمارش (اکسل)</button>
          {canPost && <button className="im-btn im-btn-sm" disabled={!less.length} onClick={() => voucher(-1)}>حوالهٔ کاهش ({fa(less.length)})</button>}
          {canPost && <button className="im-btn im-btn-sm" disabled={!more.length} onClick={() => voucher(1)}>حوالهٔ افزایش ({fa(more.length)})</button>}
        </span>}
      </div>
      {!loc ? <div className="im-card im-empty">انبار را انتخاب کنید، مقدار شمرده‌شدهٔ هر قلم را بنویسید و برای اختلاف‌ها حوالهٔ تعدیل بسازید.</div> : <>
        <DataTable rows={ids} rowKey={(id) => `${loc}|${id}`} empty="در دفتر این انبار موجودی نیست." cols={[
          { key: 'm', label: 'قلم', render: (id) => <><span className="strong">{byId.get(id)?.description ?? '—'}</span><span className="sub fn-code">{byId.get(id)?.materialCode}</span></> },
          { key: 'b', label: 'موجودی دفتر', num: true, render: (id) => qtyText(book.get(id) ?? 0, byId.get(id)?.unit ?? '') },
          { key: 'c', label: 'شمارش', num: true, render: (id) => <span style={{ display: 'inline-flex', gap: 5 }}><DecInput className="fn-cell-input" value={counted[id] ?? 0} placeholder={counted[id] === 0 ? '۰' : ''} onValue={(n) => setCounted((c) => ({ ...c, [id]: n }))} label={`شمارش ${byId.get(id)?.description ?? ''}`} /><button className="im-btn im-btn-sm" title="مقدار شمارش همان موجودی دفتر است" onClick={() => setCounted((c) => ({ ...c, [id]: Math.max(0, book.get(id) ?? 0) }))}>برابر</button></span> },
          { key: 'd', label: 'اختلاف', num: true, render: (id) => counted[id] == null ? '—' : <b style={{ color: diff(id) ? 'var(--im-coral)' : 'var(--im-mint)' }}>{diff(id) > 0 ? '+' : ''}{fa(diff(id), 2)}</b> },
        ]} />
        <p className="im-helper" style={{ margin: 0 }}>{fa(done.length)} از {fa(ids.length)} قلم شمرده شده است. حواله پس از امضا و تأیید، موجودی دفتر را اصلاح می‌کند.</p>
      </>}
      {form && <VoucherForm projectId={projectId} model={m} preset={form} onClose={() => setForm(null)} />}
    </>
  )
}
