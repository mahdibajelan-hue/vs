import { useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { todayTehran } from '../../../../lib/today'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { useMaterialStore } from '../../store/useMaterialStore'
import type { MaterialModel } from '../../lib/control/useMaterialModel'
import { packageOrderLines, type OrderLine } from '../../lib/control/orderLines'
import { nextNo } from '../../lib/control/thirdParty'
import { PO_STATUSES, PO_STATUS_LABEL_FA, type PoStatus } from '../../types'
import { DecInput } from './DecInput'
import { bn, fa } from './common'

/** One order in one step: the package already knows its goods, prices and supplier, so nothing is entered twice. */
export function OrderForm({ projectId, model: m, packageId, onClose }: { projectId: string; model: MaterialModel; packageId?: string; onClose: () => void }) {
  const place = useMaterialStore((s) => s.placeOrder)
  const orgs = useMasterDataStore((s) => s.organizations)
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const linesOf = (id: string) => packageOrderLines({ packageId: id, items: m.items, purchaseOrders: m.data.purchaseOrders, poLines: m.data.poLines, positions: m.positions, needDate: (x) => byId.get(x)?.needDate ?? null })
  const supplierOf = (id: string) => m.packages.find((p) => p.id === id)?.supplierOrgId ?? ''
  const [pkg, setPkg] = useState(packageId ?? '')
  const [no, setNo] = useState(() => nextNo('PO', m.data.purchaseOrders.map((p) => p.poNumber)))
  const [date, setDate] = useState(todayTehran())
  const [status, setStatus] = useState<PoStatus>('issued')
  const [org, setOrg] = useState(supplierOf(packageId ?? ''))
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<OrderLine[]>(() => (packageId ? linesOf(packageId) : []))
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const put = (id: string, p: Partial<OrderLine>) => { setDirty(true); setLines((xs) => xs.map((l) => (l.materialId === id ? { ...l, ...p } : l))) }
  const on = lines.filter((l) => l.on)
  const needsReason = (l: OrderLine) => l.qty > l.free + 1e-9
  const lineError = (l: OrderLine) => (!l.on ? '' : !(l.qty > 0) ? 'مقدار لازم است' : needsReason(l) && !l.reason.trim() ? 'علت استثنا لازم است' : '')
  const used = m.data.purchaseOrders.some((p) => p.poNumber.trim() === no.trim())
  // goods of one order are priced in one currency
  const currencies = [...new Set(on.map((l) => l.currency))]
  const bad = !no.trim() || used || !date || (pkg !== '' && !on.length) || currencies.length > 1 || lines.some((l) => lineError(l))
  const save = async () => {
    setTried(true)
    if (bad) return
    setBusy(true)
    const id = await place(projectId, { poNumber: no.trim(), poDate: date, status, supplierOrgId: org || null, packageId: pkg || null, currency: currencies[0] ?? 'IRR', notes }, on.map((l) => ({ materialId: l.materialId, quantityOrdered: l.qty, unitPrice: l.price, plannedDeliveryDate: l.delivery, exceptionReason: needsReason(l) ? l.reason.trim() : '' })))
    setBusy(false)
    if (id) onClose()
  }
  const close = () => { if (!dirty || window.confirm('سفارش ثبت‌نشده از بین می‌رود. بسته شود؟')) onClose() }
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal fn-form" style={{ maxWidth: 1060 }} role="dialog" aria-modal="true" aria-label="سفارش جدید">
          <div className="im-modal-head"><div><div className="im-modal-title">سفارش خرید جدید</div><p className="im-helper" style={{ margin: 0 }}>اقلام از بستهٔ خرید می‌آید. اگر فقط بخشی از بسته را سفارش می‌دهید، تیک بقیه را بردارید یا مقدار را کم کنید.</p></div><button className="im-modal-close" onClick={close} aria-label="بستن">✕</button></div>
          <div className="fn-form-grid">
            <div className="im-field"><label htmlFor="of-pkg">بستهٔ خرید</label><select id="of-pkg" value={pkg} onChange={(e) => { setDirty(true); setPkg(e.target.value); setOrg(supplierOf(e.target.value)); setLines(e.target.value ? linesOf(e.target.value) : []) }}><option value="">بدون بسته (اقلام بعداً اضافه می‌شود)</option>{m.packages.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.title}</option>)}</select></div>
            <div className="im-field"><label htmlFor="of-org">تأمین‌کننده / سازنده</label><select id="of-org" value={org} onChange={(e) => { setDirty(true); setOrg(e.target.value) }}><option value="">—</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>
            <div className="im-field"><label htmlFor="of-no">شمارهٔ سفارش</label><input id="of-no" value={no} onChange={(e) => { setDirty(true); setNo(e.target.value) }} />{tried && (!no.trim() || used) && <span className="im-err">{used ? 'سفارش دیگری با همین شماره ثبت شده است' : 'لازم است'}</span>}</div>
            <div className="im-field"><label>تاریخ</label><JalaliDateInput value={date} onChange={(v) => { setDirty(true); setDate(v) }} />{tried && !date && <span className="im-err">لازم است</span>}</div>
            <div className="im-field"><label htmlFor="of-st">وضعیت</label><select id="of-st" value={status} onChange={(e) => setStatus(e.target.value as PoStatus)}>{PO_STATUSES.filter((s) => s !== 'cancelled').map((s) => <option key={s} value={s}>{PO_STATUS_LABEL_FA[s]}</option>)}</select></div>
            <div className="im-field"><label htmlFor="of-x">یادداشت</label><input id="of-x" value={notes} onChange={(e) => { setDirty(true); setNotes(e.target.value) }} /></div>
          </div>
          {pkg && (lines.length ? (
            <div className="mt-answer" style={{ marginTop: 10 }}>
              <table>
                <thead><tr><th>قلم</th><th>مقدار بسته</th><th>قبلاً سفارش شده</th><th>مقدار این سفارش</th><th>قیمت واحد</th><th>تحویل برنامه‌ای</th></tr></thead>
                <tbody>{lines.map((l) => { const x = byId.get(l.materialId), name = x?.description || x?.materialCode || '—', e = tried ? lineError(l) : ''; return (
                  <tr key={l.materialId} className={e ? 'bad' : ''} style={l.on ? undefined : { opacity: .55 }}>
                    <td><label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0 }}><input type="checkbox" style={{ width: 'auto', minWidth: 0 }} checked={l.on} onChange={(ev) => put(l.materialId, { on: ev.target.checked })} /><span><b>{name}</b><small>{[x?.materialCode, x?.size].filter(Boolean).join(' · ')}</small></span></label>{l.on && needsReason(l) && <input aria-label={`علت استثنا ${name}`} style={{ marginTop: 4 }} value={l.reason} placeholder="بیشتر از نیاز است؛ علت استثنا را بنویسید" onChange={(ev) => put(l.materialId, { reason: ev.target.value })} />}{e && <span className="im-err" style={{ margin: 0 }}>{e}</span>}</td>
                    <td>{fa(l.packaged, 2)} {x?.unit}</td><td>{l.ordered ? fa(l.ordered, 2) : '—'}</td>
                    <td><span className="mt-answer-qty"><DecInput value={l.qty} label={`مقدار ${name}`} onValue={(n) => put(l.materialId, { qty: n, on: n > 0 })} /></span></td>
                    <td><DecInput value={l.price} label={`قیمت ${name}`} onValue={(n) => put(l.materialId, { price: n })} /></td>
                    <td><JalaliDateInput value={l.delivery ?? ''} onChange={(v) => put(l.materialId, { delivery: v || null })} /></td>
                  </tr>) })}</tbody>
              </table>
            </div>
          ) : <p className="im-helper">این بسته هنوز قلمی ندارد. اول در «بسته‌ها و مراحل» اقلام آن را اضافه کنید.</p>)}
          <div className="fn-form-foot">
            <span className={tried && bad ? 'im-err' : 'im-helper'} style={{ margin: 0, marginInlineEnd: 'auto' }}>{currencies.length > 1 ? 'اقلام انتخاب‌شده ارز یکسان ندارند؛ برای هر ارز یک سفارش جدا ثبت کنید.' : tried && pkg && !on.length ? 'دست‌کم یک قلم را انتخاب کنید.' : on.length ? `${fa(on.length)} قلم · ${(currencies[0] ?? 'IRR') === 'IRR' ? `${bn(on.reduce((s, l) => s + l.qty * l.price, 0), 2)} میلیارد ریال` : `${fa(on.reduce((s, l) => s + l.qty * l.price, 0), 2)} ${currencies[0]}`}` : ''}</span>
            <button className="im-btn im-btn-ghost" onClick={close}>انصراف</button>
            <button className="im-btn im-btn-primary" disabled={busy} onClick={() => void save()}>{busy && <Loader2 size={13} className="animate-spin" />} ثبت سفارش</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
