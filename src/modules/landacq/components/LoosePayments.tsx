import { useMemo, useState } from 'react'
import { Unlink } from 'lucide-react'
import { useLandStore } from '../store/useLandStore'
import { PAYMENT_LABEL } from '../lib/finance'
import { faNum, fmtDateShort, fmtMoney } from '../lib/fa'
import type { Payment } from '../types'
import { Card } from './ui'

/** Payments that belong to no parcel. A general cost may; money paid to an owner must not, so those come first. */
export function LoosePayments({ canLink }: { canLink: boolean }) {
  const data = useLandStore((s) => s.data), link = useLandStore((s) => s.linkPayments)
  const [sel, setSel] = useState<Set<string>>(new Set()), [to, setTo] = useState(''), [busy, setBusy] = useState(false)
  const loose = useMemo(() => (data?.payments ?? []).filter((x) => !x.parcelId).sort((a, b) => Number(b.category === 'owner') - Number(a.category === 'owner') || a.paidDate.localeCompare(b.paidDate)), [data?.payments])
  const owners = loose.filter((x) => x.category === 'owner')
  if (!data || owners.length === 0) return null
  const flip = (x: Payment) => setSel((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n })
  const chosen = loose.filter((x) => sel.has(x.id))
  const go = async () => { setBusy(true); if (await link(chosen.map((x) => x.id), to)) { setSel(new Set()); setTo('') } setBusy(false) }
  return (
    <Card title={`پرداخت‌های بدون قطعه (${faNum(loose.length)})`} hint={`${faNum(owners.length)} پرداخت به مالک به هیچ قطعه‌ای وصل نیست؛ تا وصل نشود، قطعهٔ آن تسویه‌نشده دیده می‌شود. هزینه‌های عمومی می‌توانند بدون قطعه بمانند.`} pad={false}>
      {canLink ? (
        <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
          <select className="la-select" style={{ width: 'auto', minWidth: 220 }} value={to} onChange={(e) => setTo(e.target.value)} aria-label="قطعهٔ مقصد">
            <option value="">قطعهٔ مقصد را انتخاب کنید</option>
            {data.parcels.map((p) => <option key={p.id} value={p.id}>{p.code}{p.title ? ` · ${p.title}` : ''} · کیلومتر {faNum(+p.kmStart.toFixed(2))}</option>)}
          </select>
          <button type="button" className="la-btn la-btn-primary la-btn-sm" disabled={busy || !to || chosen.length === 0} onClick={() => void go()}>وصل کردن {chosen.length ? `${faNum(chosen.length)} پرداخت` : 'پرداخت‌ها'}</button>
          {chosen.length > 0 && <span className="la-eyebrow">جمع {fmtMoney(chosen.reduce((n, x) => n + x.amount, 0))}</span>}
        </div>
      ) : <p className="la-eyebrow px-4 pb-3">وصل کردن پرداخت به قطعه با مدیر پروژه یا مجری طرح است.</p>}
      <ul className="m-0 max-h-[340px] list-none overflow-y-auto p-0">
        {loose.map((x) => (
          <li key={x.id} style={{ borderTop: '1px solid var(--la-line)' }}>
            <label className="flex items-center gap-3 px-4 py-2 text-[12.5px]" style={{ cursor: canLink ? 'pointer' : 'default' }}>
              {canLink ? <input type="checkbox" checked={sel.has(x.id)} onChange={() => flip(x)} /> : <Unlink size={14} aria-hidden />}
              <b className="min-w-0 flex-1 truncate">{x.payee || '—'}</b><span className="la-eyebrow">{PAYMENT_LABEL[x.category]}</span><span className="la-eyebrow">{fmtDateShort(x.paidDate)}</span><span className="la-eyebrow">{x.ref}</span><span className="la-num font-bold">{fmtMoney(x.amount)}</span>
            </label>
          </li>
        ))}
      </ul>
    </Card>
  )
}
