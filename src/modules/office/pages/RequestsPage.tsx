import { useMemo, useState } from 'react'
import { FileSpreadsheet, Plus, Printer } from 'lucide-react'
import { useOfficeStore } from '../store/useOfficeStore'
import { CHANNEL, REQUEST_STATUS, REQ_KIND, URGENCY, dateTimeFa } from '../lib/labels'
import { exportExcel, printTable } from '../lib/officeExport'
import { Chip } from '../components/ui'

const OPEN = new Set(['new', 'awaiting_decision'])

/** «تماس‌ها و درخواست‌های ملاقات»: searchable, filterable, newest first; open ones first by default */
export function RequestsPage({ onOpen, onNew }: { onOpen: (id: string) => void; onNew: () => void }) {
  const st = useOfficeStore()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('open')
  const [channel, setChannel] = useState('')
  const rows = useMemo(() => {
    const s = q.trim()
    return st.requests.filter((r) => (status === 'all' ? true : status === 'open' ? OPEN.has(r.status) : r.status === status)
      && (!channel || r.channel === channel)
      && (!s || [r.code, r.requester_name, r.requester_org, r.requester_role, r.subject, r.details, r.requester_phone].some((x) => x?.includes(s))))
  }, [st.requests, q, status, channel])
  const counts = useMemo(() => ({ new: st.requests.filter((r) => r.status === 'new').length, wait: st.requests.filter((r) => r.status === 'awaiting_decision').length }), [st.requests])

  return (
    <section className="ofc-stack">
      <div className="ofc-toolbar">
        <div className="ofc-row is-wrap">
          <input className="ofc-input ofc-search" type="search" placeholder="جستجو: نام، سازمان، موضوع، تلفن…" aria-label="جستجو" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="ofc-input" aria-label="وضعیت" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">باز ({counts.new + counts.wait})</option><option value="all">همه</option>
            {Object.entries(REQUEST_STATUS).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}
          </select>
          <select className="ofc-input" aria-label="کانال" value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="">همهٔ کانال‌ها</option>{Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="ofc-row is-wrap ofc-toolbar-end">
          <button type="button" className="ofc-btn" onClick={() => void exportExcel('requests', rows)}><FileSpreadsheet size={15} /> اکسل</button>
          <button type="button" className="ofc-btn" onClick={() => printTable('requests', rows)}><Printer size={15} /> چاپ</button>
          <button type="button" className="ofc-btn is-primary" onClick={onNew}><Plus size={15} /> ثبت تماس / درخواست</button>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="ofc-empty"><b>{st.requests.length ? 'موردی با این فیلتر نیست' : 'هنوز تماس یا درخواستی ثبت نشده'}</b><p>هر تماس یا درخواست ملاقات را همین‌جا ثبت کنید تا پیگیری و تصمیم آن گم نشود.</p>
          <button type="button" className="ofc-btn is-primary" onClick={onNew}><Plus size={15} /> ثبت نخستین مورد</button></div>
      ) : (
        <div className="ofc-table-wrap">
          <table className="ofc-table">
            <thead><tr><th>کد</th><th>درخواست‌کننده</th><th>موضوع</th><th className="ofc-hide-sm">نوع / کانال</th><th className="ofc-hide-sm">دریافت</th><th>فوریت</th><th>وضعیت</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} tabIndex={0} onClick={() => onOpen(r.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(r.id) }}>
                <td className="ofc-num">{r.code}</td>
                <td><b>{r.requester_name}</b><small>{[r.requester_role, r.requester_org].filter(Boolean).join(' — ')}</small></td>
                <td>{r.subject}</td>
                <td className="ofc-hide-sm">{REQ_KIND[r.kind]}<small>{CHANNEL[r.channel]}</small></td>
                <td className="ofc-hide-sm ofc-num">{dateTimeFa(r.received_at)}</td>
                <td><Chip label={URGENCY[r.urgency].fa} c={URGENCY[r.urgency].c} /></td>
                <td><Chip label={REQUEST_STATUS[r.status].fa} c={REQUEST_STATUS[r.status].c} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
